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
  if (
    input.quantities.housingSubsidyStatus !== "unsubsidized" &&
    !(facts?.taxablePrivateRental && facts.annualRentalSupplement !== undefined)
  )
    throw new CoverageError(
      "quantities.housingSubsidyStatus",
      `Enter the rental supplement and whether the property is a taxable private rental`,
    );
  if (
    (months !== yearMonths || input.quantities.housingSubsidyStatus !== "unsubsidized") &&
    input.quantities.rentBasis !== "actual-qualifying-rent"
  )
    throw new CoverageError("quantities.monthlyQualifyingRent", `Enter the rent paid under the last lease`);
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

// Within a single IRS row, assistance only reduces H. Cross its two endpoints with
// both refundable credits and the signed tax on each winning federal/state return.
type Payment = { minimum: number; maximum: number };
type Trial = {
  payment?: Payment;
  housing?: CoverageError;
  h: number;
  elc: number;
  hOffset?: number;
  elcOffset?: number;
};
const dcTrial = Symbol("DC rental and care endpoints");
function trialFor(state: CreditInput["jurisdictionInputs"] & { [dcTrial]?: Trial }) {
  return state[dcTrial];
}

// Try the far end first. A dollar of credit can reduce the preliminary SALT payment
// across a federal tax-table boundary, so the two extreme refunds alone do not suffice.
function* offsets(width: number) {
  yield width;
  for (let i = 0; i < width; i++) yield i;
}

function salesTrials(
  q: CreditInput["quantities"],
  state: CreditInput["jurisdictionInputs"],
  unit: CreditInput["filingUnit"],
  housingSpread: () => number,
) {
  // Unreported assistance defaults to zero for sales. Open the payment rows only
  // for confirmed assistance or when the rental answer can materially change H.
  // The shared rows still include every possible split of railroad benefits.
  const dc = dcSpending(q);
  const local: typeof dc =
    dc.dcPayments &&
    !unit.dcRental &&
    q.housingSubsidyStatus === "unknown" &&
    housingSpread() <= materiality.annualTaxUsd
      ? q
      : dc;
  const { spendingRange, dcPayments } = local;
  const rate = state.combinedSalesPercent;
  if (!spendingRange || rate.status !== "available")
    return { local, scale: 1, cells: [{ sales: 0, payment: undefined }] };
  // Keep the printed heading as a common denominator for exact $15 ties.
  return {
    local,
    scale: decimalProduct(100, spendingRange.headingRate),
    cells: spendingRange.cells.map((cell, i) => ({
      sales: decimalProduct(cell, rate.value),
      payment: dcPayments?.[i],
    })),
  };
}

// A filed D-40 fixes federal lines, deduction election and Calculation J allocation.
function checkFiledRange(env: CreditEnvironment, housing: Program, award: HousingAward) {
  const { input } = env;
  const housingSpread = (award.maximum ?? award.amount) - award.amount;
  const { scale, cells } = salesTrials(
    input.quantities,
    input.jurisdictionInputs,
    input.filingUnit,
    () => housingSpread,
  );
  const elc = itemizationCredit(
    input.data.incomeTax.credits,
    "dc-keeping-child-care-affordable-credit-v1",
    input.base.filingStatus,
  );
  const care = (base: CreditInput["base"]) =>
    elc && env.entitlements.has(elc.program) ? scheduleElc({ ...input, base }, elc.params) : { minimum: 0, maximum: 0 };
  const current = care(input.base);

  const set = input.data.incomeTax.base;
  if (set.status !== "available") return;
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
  if (cells.length === 1 && variants.length === 1 && !housingSpread && current.minimum === current.maximum) return;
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
    for (const { sales, payment } of cells) {
      const h =
        !payment && inputs.annualOwnerTax === bill
          ? award
          : scheduleH({ ...input, jurisdictionInputs: inputs }, housing, payment);
      const total = (match: number, refund: number) =>
        decimalSum(decimalProduct(decimalSum(property, Math.max(0, tax - match), -refund), scale), sales);
      low = Math.min(low, total(maxMatch, (h.maximum ?? h.amount) + elcAward.maximum));
      high = Math.max(high, total(minMatch, h.amount + elcAward.minimum));
      if (decimalSum(high, -low) <= decimalProduct(materiality.annualTaxUsd, scale)) continue;
      if (gap) throw new CoverageError(gap.path, gap.reason);
      if (housingSpread && award.error) throw award.error;
      if (payment) throw rentalGap();
      if (cells.length > 1)
        throw new CoverageError("annualTaxableSpending", "Confirm annual spending or the benefit split (#788)");
      throw new CoverageError(
        "dcChildCare",
        "Confirm Schedule ELC eligibility and the Form 2441 amount for D-40 line 21",
      );
    }
  }
}

type ElectionInputs = Parameters<typeof selectElection>[0];

function districtGap({ jurisdictionInputs: state, quantities, scenario }: ElectionInputs, trial: Trial, care: boolean) {
  if ("dcGrossBill" in state && state.annualOwnerTax.status === "available" && !state.annualOwnerTax.value)
    return { path: "annualPropertyBill", reason: dcBillReason };
  if (state.pensionFullyExempt) return pensionGap;
  if (
    Array.isArray(state.dcDisabilityClaimants) &&
    state.dcDisabilityClaimants.length &&
    !Array.isArray(scenario.homeOverrides?.dcDisabilityClaimants)
  )
    return disabilityGap;
  if (!trial.payment && quantities.spendingRange)
    return { path: "annualTaxableSpending", reason: "Confirm annual spending or the benefit split (#788)" };
  const housing = trial.housing ?? (trial.payment && rentalGap());
  if (!care && housing) return { path: housing.path, reason: housing.message };
  if (!care && trial.elc) return { path: "dcChildCare", reason: "Confirm Schedule ELC eligibility (#679)" };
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
  const { local, scale, cells } = salesTrials(quantities, state, unit, () => {
    // Without a row restriction the award spans all possible rental answers.
    const trial: Trial = { h: 0, elc: 0 };
    const jurisdictionInputs = { ...state, [dcTrial]: trial };
    const result = price({ ...inputs, jurisdictionInputs });
    return result.status === "complete" ? trial.h : Infinity;
  });
  const spending = local.spendingRange;
  if (local !== quantities) inputs = { ...inputs, quantities: { ...quantities, ...local, spendingRange: spending } };
  const deduction = inputs.eligibleGeneralSalesTax;
  let common: Covered<ScoredElection> | undefined;
  for (const { sales, payment } of cells) {
    const trial: Trial = { payment, h: 0, elc: 0 };
    const jurisdictionInputs = { ...state, [dcTrial]: trial };
    const eligibleGeneralSalesTax =
      spending && deduction.status === "available" && deduction.origin === "Default"
        ? { ...deduction, value: sales / scale }
        : deduction;
    const candidate = { ...inputs, jurisdictionInputs, eligibleGeneralSalesTax };
    const include = (score: number) => {
      const total = decimalSum(decimalProduct(decimalSum(score, bill, ...payroll), scale), sales);
      range.low = Math.min(range.low, total);
      range.high = Math.max(range.high, total);
    };
    let care = false;
    const election = price(candidate, score => {
      care = true;
      include(score);
    });
    if (election.status === "incomplete") return election;
    if (!spending) common = election;
    include(election.value.score);
    for (const hOffset of offsets(trial.h)) {
      for (const elcOffset of offsets(trial.elc)) {
        if (hOffset || trial.elc) {
          const endpoint = { ...state, [dcTrial]: { ...trial, hOffset, elcOffset } };
          const priced = price({ ...candidate, jurisdictionInputs: endpoint }, include);
          if (priced.status === "incomplete") return priced;
          include(priced.value.score);
        }
        if (decimalSum(range.high, -range.low) > decimalProduct(materiality.annualTaxUsd, scale))
          return { status: "incomplete", gaps: [districtGap(inputs, trial, care)] };
      }
    }
  }
  return common ?? price(inputs);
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
      const trial = trialFor(input.jurisdictionInputs);
      if (trial?.elcOffset !== undefined) return { amount: Math.min(award.maximum, award.minimum + trial.elcOffset) };
      if (trial && !input.jurisdictionInputs.dcMaximumScheduleH)
        trial.elc = Math.max(trial.elc, award.maximum - award.minimum);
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
      const trial = trialFor(env.input.jurisdictionInputs);
      const award = scheduleH(env.input, program, trial?.payment);
      if (trial && !env.input.jurisdictionInputs.dcMaximumScheduleH && award.maximum !== undefined) {
        if (trial.hOffset !== undefined)
          return { amount: Math.min(award.maximum, award.amount + trial.hOffset), evidence: award.evidence };
        if (award.maximum > award.amount) {
          trial.h = Math.max(trial.h, award.maximum - award.amount);
          trial.housing = award.error;
        }
      }
      if (env.input.federalCareSource !== "household") checkFiledRange(env, program, award);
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

function rentalGap() {
  return new CoverageError(
    "quantities.housingSubsidyStatus",
    "Enter the rental supplement and whether the property is a taxable private rental (#702)",
  );
}

interface HousingAward {
  amount: number;
  maximum?: number;
  error?: CoverageError;
  evidence?: Evidence[];
}

function scheduleH(claim: CreditInput, { params, effective }: Program, payments?: Payment): HousingAward {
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
  const band = rows(params["income-contribution-bands"], "income-contribution-bands").findLast(
    row => income >= number(row, "from", "USD/year"),
  );
  if (!band) throw new CoverageError("income-contribution-bands", "No applicable Schedule H income band");
  const ordinaryRate = percentage(band, "rate");
  const seniorRate = senior === false ? ordinaryRate : percentage(params, "senior-income-contribution-rate");
  const maximum = number(params, "maximum", "USD/year");
  const award = (tax: number, rate: number) =>
    Math.max(0, Math.round(Math.min(maximum, decimalSum(tax, -decimalProduct(income, rate)))));
  const ordinary = (tax: number) => (income > ordinaryCap ? 0 : award(tax, ordinaryRate));
  const rentTax = (annual: number) =>
    Math.round(decimalProduct(Math.round(annual), percentage(params, "rent-property-tax-percent")));
  const payers = facts?.eligibleClaimantIds;
  const unconfirmed = !payers && claimants.length < input.filingUnit.adults.length;
  const payerGap = new CoverageError(
    "dcScheduleH.eligibleClaimantIds",
    "Confirm the selected claimant owned the home of record or paid the qualifying rent (#702)",
  );
  if (!renter || input.jurisdictionInputs.dcLaunchLease) {
    const key = renter ? "annualQualifyingRent" : "annualOwnerTax";
    const paid = input.jurisdictionInputs[key];
    const evidence = resolvedEvidence(paid);
    const value = amount(paid, `jurisdictionInputs.${key}`);
    const tax = renter ? rentTax(value) : Math.round(value);
    const high = senior === false ? ordinary(tax) : award(tax, seniorRate);
    if (unconfirmed) return { amount: 0, maximum: high, error: payerGap, evidence };
    if (senior instanceof CoverageError) return { amount: ordinary(tax), maximum: high, error: senior, evidence };
    return { amount: high, evidence };
  }

  // One final lease, annualized. Earlier months can establish eligibility or rule it out.
  // An unknown former owner's bill cannot be bounded by the credit cap.
  const q = input.quantities;
  const monthly = q.monthlyQualifyingRent;
  const prior = facts?.priorDcRentalMonths;
  const owned = facts?.priorDcOwnerMonths;
  const final = facts?.finalDcRentalMonths;
  const months = final ?? amount(q.qualifyingRentMonths, "quantities.qualifyingRentMonths");
  let history: CoverageError | undefined;
  if (final === undefined && (owned !== undefined || prior !== undefined))
    history = new CoverageError("dcScheduleH.finalDcRentalMonths", "Enter the duration of the final DC lease (#702)");
  else if (!months || (monthly.status === "available" && !monthly.value)) return { amount: 0 };
  else if (months + (prior ?? 0) + (owned ?? 0) < entireYear) {
    if (final === undefined)
      history = new CoverageError(
        "quantities.qualifyingRentMonths",
        "Enter the final lease and earlier DC housing history (#702)",
      );
    else if (prior === undefined)
      history = new CoverageError(
        "dcScheduleH.priorDcRentalMonths",
        "Enter earlier qualifying DC rental months (#702)",
      );
    else if (owned === undefined)
      history = new CoverageError(
        "dcScheduleH.priorDcOwnerMonths",
        "Enter earlier months as a DC owner of record (#702)",
      );
    else return { amount: 0 };
  }
  if ((history || months !== entireYear) && params["annualize-final-dc-lease"] !== true)
    throw new CoverageError("dcScheduleH.finalDcRentalMonths", "Establish how to annualize the final lease (#702)");
  if (history && owned === undefined) throw history;

  const full = q.housingSubsidyStatus === "unsubsidized";
  const payment = full ? 0 : facts?.annualRentalSupplement;
  const open = !full && !facts?.taxablePrivateRental;
  const proxy =
    q.rentBasis === "acs-gross-rent-proxy" &&
    !input.filingUnit.adults.some(outsideWorkingAgeCoverage) &&
    (final === undefined || final === entireYear);
  const estimated = q.rentBasis !== "actual-qualifying-rent";
  const known = monthly.status === "available" && (!estimated || proxy);
  const rent = known ? decimalProduct(monthly.value, entireYear) : undefined;
  const shared = input.filingUnit.adults.length > 1 && payers?.length !== 1;
  const share = facts?.rentShare;
  const split = shared && share && payers?.includes(share.id) ? decimalProduct(share.monthly, entireYear) : undefined;
  if (split !== undefined && rent !== undefined && split > rent)
    throw new CoverageError("dcScheduleH.rentShare", "Enter a share within the final monthly rent (#794)");

  // The claimant receives only their own award. Evaluate both age readings, the named payer(s)
  // and the extremes of every possible split before applying the common Title III payment.
  const minimumAge = number(params, "senior-minimum-age", "years");
  const own = (a: (typeof claimants)[number], annual: number, january: boolean) => {
    const tax = rentTax(annual);
    return (january ? attainedAge(a) : a.age) >= minimumAge ? award(tax, seniorRate) : ordinary(tax);
  };
  const candidates = claimants.filter(a => !payers || payers.includes(a.id));
  const best = (annual: number, january: boolean) =>
    Math.max(
      ...candidates.map(a =>
        own(a, split === undefined ? annual : a.id === share?.id ? split : decimalSum(annual, -split), january),
      ),
    );
  const ceiling = rent === undefined ? maximum : best(rent, true);
  let error = history;
  if (open) error ??= rentalGap();
  if (!known || (estimated && !full))
    error ??= new CoverageError("quantities.monthlyQualifyingRent", "Enter the rent paid under the last lease (#702)");
  if (unconfirmed) error ??= payerGap;
  let floor = 0;
  if (rent !== undefined && !error) {
    if (shared && split === undefined) {
      error = new CoverageError(
        "dcScheduleH.rentShare",
        "Identify the rent payer or enter each spouse’s share of the final rent (#794)",
      );
      if (candidates.length === 2 && (payers || input.filingUnit.dcRental))
        floor = minimumLeaseAward(
          rent,
          v => own(candidates[0], v, false),
          v => own(candidates[1], v, false),
        );
    } else {
      floor = best(rent, false);
      if (floor !== ceiling) error = januaryGap();
    }
  }
  const low = payment ?? payments?.minimum ?? 0;
  const high = payment ?? payments?.maximum ?? Infinity;
  return {
    amount: Math.max(0, floor - Math.round(high)),
    maximum: Math.max(0, ceiling - Math.round(low)),
    error: payment === undefined && !history ? rentalGap() : error,
    evidence: !known
      ? []
      : final === undefined && months === entireYear
        ? resolvedEvidence(q.qualifyingRentMonths, input.jurisdictionInputs.annualQualifyingRent)
        : resolvedEvidence(monthly),
  };
}
