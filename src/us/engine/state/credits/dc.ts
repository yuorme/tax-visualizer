import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, dcRentalPayers, outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { StateBaseInput } from "../../../contracts/stages.ts";
import type { Covered, Evidence } from "../../../contracts/values.ts";
import { type dcElectionRange, dcSpending } from "../../defaults/resolve.ts";
import { type Fields, program as federalProgram, type Program } from "../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../federal/payroll.ts";
import { earnedIncomeCredit, eitcTableAmount } from "../../federal/tables.ts";
import type { ScoredElection, selectElection } from "../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { pilotRules } from "../base/pilot.ts";
import { dcIncomeBounds, disabilityGap, pensionGap } from "../dc/income.ts";
import { dcBillReason, needsDcNetBill } from "../dc/property.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../schedules/index.ts";
import { federalCareLine, filedCareBasisRange, nonrefundableCareMatch } from "./form-2441-match.ts";
import {
  amount,
  byStatus,
  CoverageError,
  earnedIncome,
  federalEitc,
  federalLines,
  itemizationCredit,
  number,
  percentage,
  qualifyingChildren,
  resolvedEvidence,
  rows,
  section24Dependent,
} from "./shared.ts";
import type { CreditEnvironment, CreditInput, CreditRegistry } from "./types.ts";

// Pre-launch US coverage policy. This is a bound on uncertainty, independent of the statutory credit cap.
const elcMateriality = materiality.annualTaxUsd;
type CarePayment = NonNullable<
  NonNullable<CreditInput["filingUnit"]["dependents"][number]["dcChildCare"]>["payments"]
>[number];

function elcExpenses(payments: readonly CarePayment[], lastServiceMonth: number, firstServiceMonth: number) {
  const paid = payments
    .filter(p => p.qualifiedDcFacility && p.serviceMonth <= lastServiceMonth && p.serviceMonth >= firstServiceMonth)
    .map(p => p.amountPaid);
  return Math.round(decimalSum(...paid));
}

function monthEnd(params: Fields, key: string): number {
  const date = params[key];
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new CoverageError(key, "Expected a Schedule ELC month-end date");
  const end = new Date(date);
  end.setUTCDate(end.getUTCDate() + 1);
  if (end.getUTCDate() !== 1) throw new CoverageError(key, "Schedule ELC requires a month-end cutoff");
  return Number(date.slice(5, 7));
}

/** Rent at the final lease, annualized only when the other DC leases establish the rest of the year. */
function legacyScheduleHRent(
  input: CreditInput,
  yearMonths: number,
  annualizeFinalLease: boolean,
  readAmount: typeof amount,
) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  if (facts?.priorDcRentalMonths !== undefined && facts.finalDcRentalMonths === undefined)
    throw new CoverageError("dcScheduleH.finalDcRentalMonths", "Enter the duration of the final DC lease");
  const months =
    facts?.finalDcRentalMonths ?? readAmount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
  if (months !== yearMonths && (!annualizeFinalLease || facts?.priorDcRentalMonths === undefined))
    throw new CoverageError(
      facts?.finalDcRentalMonths === undefined ? "quantities.qualifyingRentMonths" : "dcScheduleH.priorDcRentalMonths",
      "Earlier DC tenancies are required to establish the full year",
    );
  if (!months || months + (facts?.priorDcRentalMonths ?? 0) !== yearMonths) return 0;
  return qualifyingRent(input, months, yearMonths, readAmount, "v1");
}

function qualifyingRent(
  input: CreditInput,
  months: number,
  yearMonths: number,
  readAmount: typeof amount,
  version: "v1" | "v2",
) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  const issue = version === "v2" ? " (#702)" : "";
  if (
    input.quantities.housingSubsidyStatus !== "unsubsidized" &&
    !(facts?.taxablePrivateRental && facts.annualRentalSupplement !== undefined)
  )
    throw new CoverageError(
      "quantities.housingSubsidyStatus",
      `Enter the rental supplement and whether the property is a taxable private rental${issue}`,
    );
  if (
    (months !== yearMonths ||
      input.quantities.housingSubsidyStatus !== "unsubsidized" ||
      (version === "v2" && input.filingUnit.adults.some(outsideWorkingAgeCoverage))) &&
    input.quantities.rentBasis !== "actual-qualifying-rent"
  )
    throw new CoverageError("quantities.monthlyQualifyingRent", `Enter the rent paid under the last lease${issue}`);
  return facts?.finalDcRentalMonths === undefined
    ? readAmount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent")
    : decimalProduct(
        readAmount(input.quantities.monthlyQualifyingRent, "quantities.monthlyQualifyingRent"),
        yearMonths,
      );
}

function legacyScheduleHSenior(input: CreditInput, params: Fields) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  const adults = input.filingUnit.adults;
  const named = facts?.claimantId ? adults.filter(adult => adult.id === facts.claimantId) : adults;
  if (!named.length)
    throw new CoverageError("dcScheduleH.claimantId", "Select a current filing adult for the saved Schedule H claim");
  const claimants = named.filter(adult => facts?.claimantAge === undefined || adult.age === facts.claimantAge);
  if (!claimants.length)
    throw new CoverageError(
      "dcScheduleH.claimantAge",
      "Match the Schedule H claimant to a filing adult's calendar age. Senior household coverage: #683.",
    );
  if (params["senior-minimum-age"] === undefined) return false;
  const minimum = number(params, "senior-minimum-age", "years");
  const senior = claimants[0].age >= minimum;
  if (claimants.some(adult => adult.age >= minimum !== senior))
    throw new CoverageError("dcScheduleH.claimantId", "Identify the filing adult claiming Schedule H");
  return senior;
}

function scheduleHRent(
  input: CreditInput,
  yearMonths: number,
  annualizeFinalLease: boolean,
  readAmount: typeof amount,
) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  if (input.jurisdictionInputs.dcLaunchLease)
    return readAmount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent");
  const priorRent = facts?.priorDcRentalMonths;
  const priorOwned = facts?.priorDcOwnerMonths;
  if ((priorRent !== undefined || priorOwned !== undefined) && facts?.finalDcRentalMonths === undefined)
    throw new CoverageError("dcScheduleH.finalDcRentalMonths", "Enter the duration of the final DC lease (#702)");
  const months =
    facts?.finalDcRentalMonths ?? readAmount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
  if (!months) return 0;
  if (months !== yearMonths && !annualizeFinalLease)
    throw new CoverageError(
      "dcScheduleH.finalDcRentalMonths",
      "The Schedule H program must establish how to annualize the final lease (#702)",
    );
  if (months + (priorRent ?? 0) + (priorOwned ?? 0) < yearMonths) {
    if (facts?.finalDcRentalMonths === undefined)
      throw new CoverageError(
        "quantities.qualifyingRentMonths",
        "Enter the final lease and earlier DC housing history (#702)",
      );
    if (priorRent === undefined)
      throw new CoverageError("dcScheduleH.priorDcRentalMonths", "Enter earlier qualifying DC rental months (#702)");
    if (priorOwned === undefined)
      throw new CoverageError("dcScheduleH.priorDcOwnerMonths", "Enter earlier months as a DC owner of record (#702)");
    return 0;
  }
  return qualifyingRent(input, months, yearMonths, readAmount, "v2");
}

// With two confirmed payers, minimize the better credit. As the first share grows its award
// rises and the second falls, so only the two sides of the crossing can minimize their maximum.
function minimumLeaseAward(rent: number, first: (annual: number) => number, second: (annual: number) => number) {
  // Each share rounds to dollars before conversion to deemed tax. Rounded shares sum to at least
  // floor(rent), and any integer partition of that floor is attainable by sharing the fractional remainder.
  const total = Math.floor(rent);
  let low = 0;
  let high = total;
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2);
    if (mid === low || mid === high) break;
    if (first(mid) < second(total - mid)) low = mid;
    else high = mid;
  }
  const best = (share: number) => Math.max(first(share), second(total - share));
  return Math.min(best(low), best(high));
}

function matchingClaimants(input: CreditInput) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  const adults = input.filingUnit.adults.filter(adult => !facts?.claimantId || adult.id === facts.claimantId);
  if (facts?.claimantAge === undefined) return adults;
  const matched = adults.filter(
    adult =>
      adult.age === facts.claimantAge &&
      (facts.claimantId || !facts.eligibleClaimantIds?.length || facts.eligibleClaimantIds.includes(adult.id)),
  );
  if (!matched.length)
    throw new CoverageError(
      "dcScheduleH.claimantAge",
      "Match the saved Schedule H age to the claimant’s calendar age (#702)",
    );
  return matched;
}

function scheduleHSenior(input: CreditInput, params: Fields, claimants: ReturnType<typeof matchingClaimants>) {
  const facts = input.jurisdictionInputs.dcScheduleH;
  const eligible = facts?.eligibleClaimantIds;
  if (!claimants.length)
    throw new CoverageError(
      "dcScheduleH.claimantId",
      "Select a current filing adult for the saved Schedule H claim (#702)",
    );
  if (eligible?.some(id => !input.filingUnit.adults.some(adult => adult.id === id)))
    throw new CoverageError(
      "dcScheduleH.eligibleClaimantIds",
      "Update the filing adults eligible for the housing payment (#702)",
    );
  const candidates = input.jurisdictionInputs.dcLaunchLease
    ? claimants.slice(0, 1)
    : eligible
      ? claimants.filter(adult => eligible.includes(adult.id))
      : claimants;
  if (!candidates.length) return null;
  const minimum = number(params, "senior-minimum-age", "years");
  if (candidates.every(adult => adult.age >= minimum) || (eligible && candidates.some(adult => adult.age >= minimum)))
    return true;
  if (candidates.every(adult => attainedAge(adult) < minimum)) return false;
  if (candidates.some(adult => adult.age >= minimum))
    return new CoverageError("dcScheduleH.claimantId", "Identify the eligible owner of record or rent payer (#702)");
  return januaryGap();
}

function januaryGap() {
  return new CoverageError(
    "dcScheduleH.claimantAge",
    "The Schedule H age-70 rule for a January 1 birthday needs OTR confirmation (#702). https://github.com/yuorme/tax-visualizer/issues/686",
  );
}

function scheduleElc(input: CreditInput, params: Fields) {
  const { base, filingUnit } = input;
  const excluded = (filingUnit.dependentCare ?? filingUnit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  if (!excluded && !filingUnit.dependentCare?.persons.length && !filingUnit.dependents.some(child => child.dcChildCare))
    return { amount: 0, minimum: 0, maximum: 0 };
  const taxable = base.returnLines.separateOnOneReturn
    ? base.returnLines.combinedAdjustedGrossIncome - base.returnLines.combinedDeduction
    : base.taxableIncome;
  if (taxable > byStatus(params, "keeping-care-income-limit", filingUnit.filingStatus))
    return { amount: 0, minimum: 0, maximum: 0 };
  const testMonth = monthEnd(params, "age-test-date");
  const lastPreKMonth = monthEnd(params, "pre-k-eligible-expenses-through");
  const maximum = number(params, "keeping-care-maximum", "USD/year");
  const ageLimit = number(params, "keeping-care-age-under", "years");
  const preKAge = number(params, "pre-k-minimum-age", "years");
  const lastService = (age: number) => (age >= preKAge ? lastPreKMonth : 12);
  const employerGap = () =>
    new CoverageError(
      "dcChildCare.employerBenefits",
      "Schedule ELC needs the eligible payments behind the employer benefit. See #679 (https://github.com/yuorme/tax-visualizer/issues/679).",
    );
  let total = 0;
  let guaranteedAward = 0;
  let possibleAward = 0;
  let knownExpenses = 0;
  let possibleExpenses = 0;
  let knownCap = 0;
  let possibleCap = 0;
  const childFactsGap = () =>
    new CoverageError("dcChildCare", "Enter the child's birth month, subsidy and claimant facts for Schedule ELC");
  for (const child of filingUnit.dependents) {
    const care = child.dcChildCare;
    if (!section24Dependent(child) || care?.claimedByAnotherTaxpayer || care?.receivedDistrictSubsidy) continue;
    const birthMonth = care?.birthMonth ?? 1;
    const age = child.age - Number(birthMonth > testMonth);
    const youngest = care ? age : child.age - 1;
    if (youngest >= ageLimit) continue;

    const shared = filingUnit.dependentCare?.persons.find(p => p.personId === child.id)?.netExpenses;
    const payments = Array.isArray(shared) ? shared : care?.payments;
    // A federal work-related amount (including zero) places no ceiling on District facility payments.
    if (!payments && excluded && !care && shared === undefined) throw employerGap();
    if (!payments && (care || shared !== undefined)) {
      if (!care) throw childFactsGap();
      throw new CoverageError(
        "dcChildCare.payments",
        "Itemize the child's care payments by service month and facility",
      );
    }
    const firstService = child.age === 0 ? birthMonth : 1;
    const upper = elcExpenses(payments ?? [], lastService(youngest), firstService);
    const award = Math.min(maximum, upper);
    possibleExpenses += upper;
    possibleCap += maximum;
    possibleAward += award;
    if (care) {
      knownExpenses += upper;
      knownCap += maximum;
      guaranteedAward += award;
      total += award;
    } else if (age < ageLimit) {
      total += Math.min(maximum, elcExpenses(payments ?? [], lastService(age), firstService));
    }
  }
  // The form caps each column. Under §47-1806.15(b)(2) an additional eligible child can also
  // raise the cap on another child's expenses. Bound changes under both readings pending #690.
  const pooledMinimum = Math.min(knownExpenses, knownCap);
  const uncertainty = (benefit: number) =>
    Math.max(
      Math.min(possibleAward + benefit, possibleCap) - guaranteedAward,
      Math.min(possibleExpenses + benefit, possibleCap) - pooledMinimum,
    );
  if (uncertainty(0) > elcMateriality) throw childFactsGap();
  // The unallocated benefit is a single household amount.
  const spread = uncertainty(excluded);
  if (spread > elcMateriality) throw employerGap();
  return { amount: total, minimum: guaranteedAward, maximum: guaranteedAward + spread };
}

// Line 21 is one match against both spouses' liability. A partial Form 2441 can leave a
// range even after the credit ledger accepts its lower endpoint.
function filedCareRange(env: CreditEnvironment) {
  const { input } = env;
  const care = itemizationCredit(input.data.incomeTax.credits, "dc-dependent-care-v1", input.base.filingStatus);
  if (!care || !env.entitlements.has(care.program)) return [0, 0];
  const rate = percentage(care.params, "federal-credit-percent");
  try {
    const match = roundProduct(federalCareLine(env, "careTentativeCredit"), rate);
    return [match, match];
  } catch (error) {
    if (!(error instanceof CoverageError) || error.path !== "dependentCare") throw error;
    const minimum = nonrefundableCareMatch(env, "careTentativeCredit", rate).amount;
    const [, high] = filedCareBasisRange(input, env.federalData);
    const maximum = federalCareLine(env, "careTentativeCredit", undefined, high);
    return [minimum, roundProduct(maximum, rate)];
  }
}

// Schedule H runs last, including when a known zero is returned. Check the whole D-40 here so a
// resolved housing question cannot short-circuit the other credits or the Schedule I alternatives.
function checkDistrictRange(env: CreditEnvironment, housing: Program, award: HousingAward) {
  const { input } = env;
  const housingSpread = (award.maximum ?? award.amount) - award.amount;
  // A fixed H cannot widen the household election range. Avoid attributing unrelated
  // child-care sources to it. Filed returns still need the complete comparison below.
  if (input.federalCareSource === "household" && !housingSpread) return;
  const elc = itemizationCredit(
    input.data.incomeTax.credits,
    "dc-keeping-child-care-affordable-credit-v1",
    input.base.filingStatus,
  );
  const care = (base: CreditInput["base"]) =>
    elc && env.entitlements.has(elc.program) ? scheduleElc({ ...input, base }, elc.params) : { minimum: 0, maximum: 0 };
  const current = care(input.base);
  if (award.error && housingSpread + current.maximum - current.minimum > materiality.annualTaxUsd) throw award.error;

  // Household candidates have their own complete election scores. A filed D-40 holds the federal
  // lines, deduction election and Calculation J allocation fixed for every income reading.
  const set = input.data.incomeTax.base;
  if (input.federalCareSource === "household" || set.status !== "available") return;
  const program = set.programs.find(p => p.program === "dc-resident-base-2026-v3");
  if (!program) return;
  const variants = dcIncomeBounds(input.filingUnit, input.jurisdictionInputs, program.params);
  const bill = input.jurisdictionInputs.annualOwnerTax;
  if (
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0 &&
    // A direct filer can replace the resolved bill with a different, confirmed net payment.
    (!input.jurisdictionInputs.propertyReliefAlreadyIncluded ||
      ("dcGrossBill" in input.jurisdictionInputs && input.jurisdictionInputs.dcGrossBill === bill.value)) &&
    (input.jurisdictionInputs.dcDisabledOwner || input.filingUnit.adults.some(outsideWorkingAgeCoverage))
  ) {
    variants.push(
      ...variants.map(v => ({
        inputs: { ...v.inputs, annualOwnerTax: { ...bill, value: 0 } },
        gap: { path: "annualPropertyBill", reason: dcBillReason },
      })),
    );
  }
  if (variants.length === 1 && !housingSpread && current.minimum === current.maximum) return;
  const [minMatch, maxMatch] = filedCareRange(env);
  const rule = pilotRules[program.program];
  if (typeof rule !== "object") throw new CoverageError(program.id, "Missing DC resident base");
  const split = input.base.returnLines.separateOnOneReturn;
  const first = input.base.deduction;
  const options = split
    ? {
        filing: "separate-on-one-return" as const,
        deductionAllocation: [first, input.base.returnLines.combinedDeduction - first],
      }
    : {};
  const scheduleTax = (inputs: CreditInput["jurisdictionInputs"]) => {
    const baseInput: StateBaseInput = {
      ...input,
      jurisdictionInputs: inputs,
      ...(input.federal.pass === "final"
        ? { pass: "final", federal: input.federal, federalTaxSubtraction: input.base.federalTaxSubtraction }
        : { pass: "preliminary", federal: input.federal, federalTaxSubtraction: 0 }),
    };
    const bases = rule.calculate({ input: baseInput, options, program, programs: set.programs });
    const tax = bases.reduce((sum, base) => {
      const schedule = calculateStateSchedule({ ...baseInput, base });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      return sum + schedule.value.taxBeforeCredits;
    }, 0);
    return { tax, base: bases[0] };
  };
  let low = Infinity;
  let high = -Infinity;
  for (const { inputs, gap } of variants) {
    const { tax, base } =
      gap || split ? scheduleTax(inputs) : { tax: input.schedule.taxBeforeCredits, base: input.base };
    const elcAward = gap ? care(base) : current;
    const property = inputs.annualOwnerTax.status === "available" ? inputs.annualOwnerTax.value : 0;
    const h = inputs.annualOwnerTax === bill ? award : scheduleH({ ...input, jurisdictionInputs: inputs }, housing);
    // Apply line 21 once against combined liability. Both refundable credits may make the total negative.
    low = Math.min(low, decimalSum(property, Math.max(0, tax - maxMatch), -(h.maximum ?? h.amount), -elcAward.maximum));
    high = Math.max(high, decimalSum(property, Math.max(0, tax - minMatch), -h.amount, -elcAward.minimum));
    if (decimalSum(high, -low) > materiality.annualTaxUsd) {
      if (gap) throw new CoverageError(gap.path, gap.reason);
      if (housingSpread && award.error) throw award.error;
      throw new CoverageError(
        "dcChildCare",
        "Confirm Schedule ELC eligibility and the Form 2441 amount for D-40 line 21",
      );
    }
  }
}

type ElectionInputs = Parameters<typeof selectElection>[0];

function districtGap({ jurisdictionInputs: state, quantities, scenario }: ElectionInputs) {
  if ("dcGrossBill" in state && state.annualOwnerTax.status === "available" && !state.annualOwnerTax.value)
    return { path: "annualPropertyBill", reason: dcBillReason };
  if (state.pensionFullyExempt) return pensionGap;
  if (
    Array.isArray(state.dcDisabilityClaimants) &&
    state.dcDisabilityClaimants.length &&
    !Array.isArray(scenario.homeOverrides?.dcDisabilityClaimants)
  )
    return disabilityGap;
  if (dcSpending(quantities).missingDcSupplement)
    return {
      path: "quantities.housingSubsidyStatus",
      reason: "Enter the annual Title III rental supplement or zero for a voucher (#928)",
    };
  if (quantities.spendingRange)
    return { path: "annualTaxableSpending", reason: "Confirm annual spending or the benefit split (#788)" };
  return {
    path: "deemedEarningsMonths",
    reason: "Complete the monthly earnings for the dependent care credit (#669)",
  };
}

// The outer household loops vary payroll, Schedule I and the net bill. Within each such
// trial, compare the winning return at every care basis and each refundable-credit endpoint.
// Never use a losing election or add an independently computed care spread to a winner.
export function dcHouseholdElection(
  inputs: ElectionInputs,
  range: ReturnType<typeof dcElectionRange>,
  price: (inputs: ElectionInputs, recordMinimum?: (score: number) => void) => Covered<ScoredElection>,
): Covered<ScoredElection> {
  const { jurisdictionInputs: state, quantities, scenario, data, federalData, workers } = inputs;
  if (
    data.housingCredits.status !== "available" ||
    !data.housingCredits.programs.some(p => p.program === "dc-schedule-h-v2")
  )
    return price(inputs);
  const unit = scenario.filingUnit;
  const bill = state.annualOwnerTax.status === "available" ? state.annualOwnerTax.value : 0;
  const payroll = range.payroll
    ? calculateFederalPayroll({ filingUnit: unit, workers, data: federalData }).map(line => line.amount ?? 0)
    : [];
  const local = dcSpending(quantities);
  const spending = local.spendingRange;
  if (local !== quantities) inputs = { ...inputs, quantities: { ...quantities, ...local, spendingRange: spending } };
  const rate = state.combinedSalesPercent;
  // Retain the IRS heading as a common denominator so an exact materiality tie stays exact.
  const scale = spending ? decimalProduct(100, spending.headingRate) : 1;
  const cells = spending && rate.status === "available" ? spending.cells : [0];
  let commonMinimum: number | undefined;
  const common = price(inputs, score => {
    commonMinimum = score;
  });
  if (common.status === "incomplete") return common;
  for (const cell of cells) {
    const sales = spending && rate.status === "available" ? decimalProduct(cell, rate.value) : 0;
    const deduction = inputs.eligibleGeneralSalesTax;
    const trial =
      spending && deduction.status === "available" && deduction.origin === "Default"
        ? { ...inputs, eligibleGeneralSalesTax: { ...deduction, value: sales / scale } }
        : inputs;
    const include = (score: number) => {
      const total = decimalSum(decimalProduct(decimalSum(score, bill, ...payroll), scale), sales);
      range.low = Math.min(range.low, total);
      range.high = Math.max(range.high, total);
    };
    let careMinimum = trial === inputs ? commonMinimum : undefined;
    const election =
      trial === inputs
        ? common
        : price(trial, score => {
            careMinimum = score;
          });
    if (election.status === "incomplete") return election;
    include(election.value.score);
    if (careMinimum !== undefined) include(careMinimum);
    if (!state.dcMaximumScheduleH) {
      // A missing declaration can leave the January service window in the displayed ELC
      // amount even though the minimum award is zero.
      const elc =
        unit.dependents.some(child => !child.dcChildCare) &&
        election.value.stateTaxes.some(t =>
          t.refundableCredits.some(c => c.programId === "dc-keeping-child-care-affordable-credit" && c.amount > 0),
        );
      if (elc) {
        const jurisdictionInputs = { ...state, dcMinimumElc: true };
        const minimum = price({ ...trial, jurisdictionInputs }, include);
        if (minimum.status === "incomplete") return minimum;
        include(minimum.value.score);
      }
      // The outer Schedule I / bill loop already requests the maximum when it has alternatives.
      // Care, payroll and sales can vary even when that loop only visits the common return.
      if (careMinimum !== undefined || range.payroll || spending) {
        const maximum = price({ ...trial, jurisdictionInputs: { ...state, dcMaximumScheduleH: true } }, include);
        if (maximum.status === "incomplete") return maximum;
        include(maximum.value.score);
      }
    }
    if (decimalSum(range.high, -range.low) > decimalProduct(materiality.annualTaxUsd, scale))
      return { status: "incomplete", gaps: [districtGap(inputs)] };
  }
  return common;
}

export const districtCredits: CreditRegistry = {
  "dc-dependent-care-v1": {
    order: 21,
    scope: "state-unit",
    calculate: (environment, { params }) => {
      const { input } = environment;
      const match = nonrefundableCareMatch(
        environment,
        "careTentativeCredit",
        percentage(params, "federal-credit-percent"),
      );
      if (match.unresolvedEntitlement) return match;
      const award = match.amount;
      // D-40 line 21 permits any split on one return. Fill the first spouse's liability, then the other's.
      if (!award || input.base.adultIds.length === input.filingUnit.adults.length) return { amount: award };
      const firstAdult = input.filingUnit.adults[0].id;
      if (input.base.adultIds.includes(firstAdult)) return { amount: Math.min(award, input.schedule.taxBeforeCredits) };
      const first = environment.selectedUnits?.find(unit => unit.base.adultIds.includes(firstAdult));
      if (!first)
        throw new CoverageError(
          "selectedUnits",
          "Calculation J needs both spouses' tax for line 21 (https://github.com/yuorme/tax-visualizer/issues/669).",
        );
      return { amount: Math.max(0, award - first.schedule.taxBeforeCredits) };
    },
  },
  "dc-eitc-with-children-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input, federalData } = environment;
      if (!qualifyingChildren(input).length) return { amount: 0 };
      // DC Code 47-1806.04(f)(1)(D) permits timely ITINs for filers, spouses and children.
      const itin =
        input.filingUnit.adults.some(a => !a.eligibleSsn) || qualifyingChildren(input).some(c => !c.eligibleSsn);
      if (!itin) return { amount: Math.round(federalEitc(environment, params)) };
      if (!federalData) throw new CoverageError("federalData", "DC ITIN EITC requires shared federal parameters");
      const unit = {
        ...input.filingUnit,
        adults: input.filingUnit.adults.map(a => ({ ...a, eligibleSsn: true })),
        dependents: input.filingUnit.dependents.map(d => ({ ...d, eligibleSsn: true })),
      };
      const federal = earnedIncomeCredit(
        unit,
        earnedIncome(input),
        federalLines(input).adjustedGrossIncome,
        federalData,
      );
      return { amount: Math.round(federal * percentage(params, "federal-credit-percent")) };
    },
  },
  "dc-eitc-without-children-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      if (
        qualifyingChildren(input).length ||
        !input.filingUnit.adults.some(
          a => attainedAge(a) >= number(params, "minimum-age", "years") && a.age < number(params, "age-under", "years"),
        )
      )
        return { amount: 0 };
      const earned = earnedIncome(input);
      if (earned <= 0) return { amount: 0 };
      if (!federalData)
        throw new CoverageError(
          "federalData",
          "DC childless EITC requires shared federal parameters; use createStateCreditCalculator({ federalData })",
        );
      const eitc = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", input.filingUnit.filingStatus);
      const childless = rows(eitc.params.categories, "categories").find(
        row => number(row, "qualifying-children", "count") === 0,
      );
      if (!childless) throw new CoverageError("categories", "No federal childless EITC category");
      const tentative = Math.min(
        earned * percentage(params, "phasein-rate"),
        number(childless, "maximum-credit", "USD/year"),
      );
      const maximum = childless["maximum-credit"];
      return {
        amount: Math.round(
          Math.max(
            0,
            tentative -
              Math.max(
                0,
                Math.max(earned, federalLines(input).adjustedGrossIncome) -
                  number(params, "phaseout-start", "USD/year"),
              ) *
                percentage(params, "phaseout-rate"),
          ),
        ),
        evidence: typeof maximum === "object" && "evidence" in maximum ? [maximum.evidence] : [],
      };
    },
  },
  "dc-child-tax-credit-conservative-default-v1": {
    order: 110,
    scope: "filing-unit",
    calculate: (_environment, { params }) => ({ amount: number(params, "annual-default", "USD/year") }),
  },
  "dc-noncustodial-parent-eitc-v1": {
    order: 105,
    scope: "filing-unit",
    calculate: ({ input, federalData, entitlements }, { params }) => {
      const claim = input.filingUnit.dcScheduleN;
      if (
        !claim?.minorChildrenLivingApartUnderOrder ||
        federalLines(input).earnedIncomeCredit > 0 ||
        entitlements.get("dc-eitc-with-children-v1") ||
        entitlements.get("dc-eitc-without-children-v1")
      )
        return { amount: 0 };
      const parent = input.filingUnit.adults.find(a => a.id === claim.claimantId);
      if (
        !parent ||
        parent.age < number(params, "minimum-age", "years") ||
        parent.age > number(params, "maximum-age", "years") ||
        claim.courtOrderDays < number(params, "projected-minimum-order-days", "days") ||
        (params["government-collection-required"] && !claim.governmentCollection) ||
        claim.currentSupportDue <= 0 ||
        claim.supportPaidByYearEnd <
          decimalProduct(claim.currentSupportDue, percentage(params, "minimum-current-support-percent-paid"))
      )
        return { amount: 0 };
      if (!federalData) throw new CoverageError("federalData", "Schedule N line 14 requires the federal EIC table");
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const federal = eitcTableAmount(
        input.filingUnit.filingStatus,
        claim.minorChildrenLivingApartUnderOrder,
        income,
        income,
        federalData,
      );
      return { amount: Math.round(decimalProduct(federal, percentage(params, "projected-federal-credit-percent"))) };
    },
  },
  "dc-keeping-child-care-affordable-credit-v1": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const award = scheduleElc(input, params);
      if ("dcMinimumElc" in input.jurisdictionInputs) return { amount: award.minimum };
      return { amount: input.jurisdictionInputs.dcMaximumScheduleH ? award.maximum : award.amount };
    },
  },
  "dc-schedule-h-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params, effective }) => {
      const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome));
      const facts = input.jurisdictionInputs.dcScheduleH;
      const renter = input.quantities.tenure === "renter";
      if (renter && facts?.taxablePrivateRental === false) return { amount: 0 };
      const ordinaryCap = number(params, "non-senior-income-cap", "USD/year");
      if (
        income > ordinaryCap &&
        (params["senior-minimum-age"] === undefined || income > number(params, "senior-income-cap", "USD/year"))
      )
        return { amount: 0 };
      const senior = legacyScheduleHSenior(input, params);
      if (income > (senior ? number(params, "senior-income-cap", "USD/year") : ordinaryCap)) return { amount: 0 };
      const entireYear = Number(effective.through.slice(5, 7)) - Number(effective.from.slice(5, 7)) + 1;
      const evidence: Evidence[] = [];
      const readHousingAmount: typeof amount = (field, path) => {
        evidence.push(...resolvedEvidence(field));
        return amount(field, path);
      };
      const tax =
        input.quantities.tenure === "owner"
          ? Math.round(readHousingAmount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"))
          : Math.round(
              decimalProduct(
                Math.round(
                  legacyScheduleHRent(
                    input,
                    entireYear,
                    params["annualize-final-dc-lease"] === true,
                    readHousingAmount,
                  ),
                ),
                percentage(params, "rent-property-tax-percent"),
              ),
            );
      const band = rows(params["income-contribution-bands"], "income-contribution-bands").findLast(
        row => income >= number(row, "from", "USD/year"),
      );
      if (!band) throw new CoverageError("income-contribution-bands", "No applicable Schedule H income band");
      // The owner bill is net of bill relief. Schedule H is a separate income-tax refund, even when that flag is true.
      const rate = senior ? percentage(params, "senior-income-contribution-rate") : percentage(band, "rate");
      const excess = decimalSum(tax, -decimalProduct(income, rate));
      const credit = Math.round(Math.min(number(params, "maximum", "USD/year"), Math.max(0, excess)));
      const supplement = renter ? Math.round(facts?.annualRentalSupplement ?? 0) : 0;
      return { amount: Math.max(0, credit - supplement), evidence };
    },
  },
  "dc-schedule-h-v2": {
    order: 120,
    scope: "filing-unit",
    calculate: (env, program) => {
      const award = scheduleH(env.input, program);
      checkDistrictRange(env, program, award);
      const amount = env.input.jurisdictionInputs.dcMaximumScheduleH ? (award.maximum ?? award.amount) : award.amount;
      return { amount, evidence: award.evidence };
    },
  },
};

/** State the filing unit's rental answer in Schedule H terms. It outranks the shared subsidy status, which in a
 * comparison describes the lease at home. Lease terms and the named claimant stay with a DC home. */
function withRentalAnswer(input: CreditInput): CreditInput {
  const rental = input.quantities.tenure === "renter" ? input.filingUnit.dcRental : undefined;
  if (!rental) return input;
  const saved = dcRentalPayers(input.filingUnit, input.jurisdictionInputs.dcScheduleH);
  if (rental.housing === "public-or-exempt")
    return {
      ...input,
      jurisdictionInputs: { ...input.jurisdictionInputs, dcScheduleH: { ...saved, taxablePrivateRental: false } },
    };
  const assisted = rental.housing === "taxable-assisted";
  const payers =
    rental.eligibleClaimantIds || rental.rentShare
      ? { eligibleClaimantIds: rental.eligibleClaimantIds, rentShare: rental.rentShare }
      : {};
  return {
    ...input,
    quantities: { ...input.quantities, housingSubsidyStatus: assisted ? "subsidized" : "unsubsidized" },
    jurisdictionInputs: {
      ...input.jurisdictionInputs,
      dcScheduleH: {
        ...saved,
        ...payers,
        taxablePrivateRental: true,
        annualRentalSupplement: assisted ? rental.annualRentalSupplement : 0,
      },
    },
  };
}

interface HousingAward {
  amount: number;
  maximum?: number;
  error?: CoverageError;
  evidence?: Evidence[];
}

function scheduleH(claim: CreditInput, { params, effective }: Program): HousingAward {
  const input = withRentalAnswer(claim);
  const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome));
  const facts = input.jurisdictionInputs.dcScheduleH;
  const claimants = matchingClaimants(input);
  if (input.quantities.tenure === "owner" && needsDcNetBill(input.filingUnit, input.jurisdictionInputs))
    throw new CoverageError("annualPropertyBill", dcBillReason);
  const renter = input.quantities.tenure === "renter";
  if (renter && facts?.taxablePrivateRental === false) return { amount: 0 };
  const ordinaryCap = number(params, "non-senior-income-cap", "USD/year");
  if (income > number(params, "senior-income-cap", "USD/year")) return { amount: 0 };
  const senior = scheduleHSenior(input, params, claimants);
  if (senior === null) return { amount: 0 };
  if (senior === false && income > ordinaryCap) return { amount: 0 };
  const entireYear = Number(effective.through.slice(5, 7)) - Number(effective.from.slice(5, 7)) + 1;
  const evidence: Evidence[] = [];
  const readHousingAmount: typeof amount = (field, path) => {
    evidence.push(...resolvedEvidence(field));
    return amount(field, path);
  };
  const band = rows(params["income-contribution-bands"], "income-contribution-bands").findLast(
    row => income >= number(row, "from", "USD/year"),
  );
  if (!band) throw new CoverageError("income-contribution-bands", "No applicable Schedule H income band");
  const ordinaryRate = percentage(band, "rate");
  const seniorRate = senior === false ? ordinaryRate : percentage(params, "senior-income-contribution-rate");
  const maximum = number(params, "maximum", "USD/year");
  const supplement = renter ? Math.round(facts?.annualRentalSupplement ?? 0) : 0;
  const award = (tax: number, rate: number) => {
    const excess = decimalSum(tax, -decimalProduct(income, rate));
    return Math.max(0, Math.round(Math.min(maximum, excess)) - supplement);
  };
  const rentTax = (rent: number) =>
    Math.round(decimalProduct(Math.round(rent), percentage(params, "rent-property-tax-percent")));
  const uncertain = (common: number, other: number, error: CoverageError) => {
    if (Math.abs(common - other) > materiality.annualTaxUsd) throw error;
    return { amount: common, maximum: Math.max(common, other), error, evidence };
  };
  const ordinary = (value: number) => (income > ordinaryCap ? 0 : award(value, ordinaryRate));
  const payers = facts?.eligibleClaimantIds;
  const sharedLease =
    renter && !input.jurisdictionInputs.dcLaunchLease && input.filingUnit.adults.length > 1 && payers?.length !== 1;
  const ownAward = (a: (typeof claimants)[number], annual: number, january: boolean) => {
    const own = rentTax(annual);
    const minimum = number(params, "senior-minimum-age", "years");
    return (january ? attainedAge(a) : a.age) >= minimum ? award(own, seniorRate) : ordinary(own);
  };
  // One claim per return. Apply the same confirmed payer shares to the upper bound and the award.
  const sharedAward = (rent: number) => {
    const share = facts?.rentShare;
    if (!sharedLease || !share || !payers?.includes(share.id)) return;
    const first = decimalProduct(share.monthly, entireYear);
    if (first > rent) return;
    return (january: boolean) =>
      Math.max(...claimants.map(a => ownAward(a, a.id === share.id ? first : decimalSum(rent, -first), january)));
  };
  let maxRentAward: number | undefined;
  let boundEvidence: Evidence[] = [];
  if (renter) {
    if (supplement >= maximum) return { amount: 0 };
    if (facts?.annualRentalSupplement !== undefined) maxRentAward = maximum - supplement;
    const monthly = input.quantities.monthlyQualifyingRent;
    // The state median stands in for a working-age renter's full lease. Assistance or an exempt landlord can only
    // lower the rent this household pays, so the estimate bounds a full-year claim the same way an entry does.
    const fullYear = input.quantities.qualifyingRentMonths;
    const estimate =
      input.quantities.rentBasis === "acs-gross-rent-proxy" &&
      !input.jurisdictionInputs.dcLaunchLease &&
      !input.filingUnit.adults.some(outsideWorkingAgeCoverage) &&
      (facts?.finalDcRentalMonths === undefined || facts.finalDcRentalMonths === entireYear) &&
      fullYear.status === "available";
    if (monthly.status === "available" && (monthly.origin === "User-entered" || estimate)) {
      // Even a full qualifying year at the final lease cannot pay more than this.
      const lowestRate = senior === true || income > ordinaryCap ? seniorRate : Math.min(ordinaryRate, seniorRate);
      const annual = decimalProduct(monthly.value, entireYear);
      const byRent = sharedAward(annual)?.(true) ?? award(rentTax(annual), lowestRate);
      // A completed worksheet records the actual rent inputs itself. Cite this bound only if it decides the claim.
      boundEvidence = resolvedEvidence(monthly);
      if (!byRent) return { amount: 0, evidence: boundEvidence };
      // Annualizing the last lease can prove zero even for a partial year. A positive
      // estimate still needs a full year before it can replace the housing history.
      if (!estimate || fullYear.value === entireYear)
        maxRentAward = maxRentAward === undefined ? byRent : Math.min(maxRentAward, byRent);
    }
  }
  // The owner bill is net of bill relief. Schedule H is a separate income-tax refund.
  let rent = 0;
  if (renter) {
    try {
      rent = scheduleHRent(input, entireYear, params["annualize-final-dc-lease"] === true, readHousingAmount);
    } catch (error) {
      if (
        maxRentAward !== undefined &&
        error instanceof CoverageError &&
        (error.path === "quantities.housingSubsidyStatus" ||
          error.path === "quantities.monthlyQualifyingRent" ||
          (facts?.priorDcOwnerMonths !== undefined &&
            (error.path === "dcScheduleH.priorDcRentalMonths" ||
              (error.path === "dcScheduleH.finalDcRentalMonths" && params["annualize-final-dc-lease"] === true))))
      ) {
        evidence.push(...boundEvidence);
        return uncertain(0, maxRentAward, error);
      }
      throw error;
    }
  }
  const tax = renter
    ? rentTax(rent)
    : Math.round(readHousingAmount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
  const seniorAward = senior === false ? ordinary(tax) : award(tax, seniorRate);
  // A named adult may have no payment at all. Include zero even when both age readings pay the cap.
  if (!payers && claimants.length < input.filingUnit.adults.length)
    return uncertain(
      0,
      seniorAward,
      new CoverageError(
        "dcScheduleH.eligibleClaimantIds",
        "Confirm the selected claimant owned the home of record or paid the qualifying rent (#702)",
      ),
    );
  if (rent && sharedLease) {
    const best = sharedAward(rent);
    if (!best) {
      // The filing unit's own answer says its adults pay the rent. A sole payer is one end of the possible splits.
      const attested = !payers && input.filingUnit.dcRental !== undefined;
      const both = claimants.length === 2 && (attested || claimants.every(a => payers?.includes(a.id)));
      const guaranteed = both
        ? minimumLeaseAward(
            rent,
            v => ownAward(claimants[0], v, false),
            v => ownAward(claimants[1], v, false),
          )
        : 0;
      return uncertain(
        guaranteed,
        Math.max(...claimants.map(a => ownAward(a, rent, true))),
        new CoverageError(
          "dcScheduleH.rentShare",
          "Identify the rent payer or enter each spouse’s share of the final rent (#794)",
        ),
      );
    }
    return uncertain(best(false), best(true), januaryGap());
  }
  if (senior instanceof CoverageError) return uncertain(ordinary(tax), seniorAward, senior);
  return { amount: seniorAward, evidence };
}
