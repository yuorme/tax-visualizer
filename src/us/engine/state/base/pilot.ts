import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { StateTaxBase } from "../../../contracts/stages.ts";
import type { StateFilingStatus } from "../../../contracts/values.ts";
import { program as federalProgram } from "../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../federal/seniors.ts";
import { splitCandidates } from "../../household/split-candidates.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { newYorkPropertyCredit } from "../credits/ny.ts";
import { itemizationCredit } from "../credits/shared.ts";
import { dcIncomeBounds, pensionGap } from "../dc/income.ts";
import { dcBillReason, needsDcNetBill } from "../dc/property.ts";
import { calculateStateSchedule } from "../schedules/index.ts";
import { filedRetirement, newYorkSubtraction } from "./regions/ne/retirement.ts";
import {
  amount,
  byStatus,
  CoverageError,
  conformWages,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  flag,
  group,
  limitedItemized,
  makeBase,
  medicalExpenses,
  number,
  positive,
  requireElection,
} from "./shared.ts";
import type { BaseRuleContext, StateBaseCandidate, StateBaseRegistry } from "./types.ts";

const conforming = { section125: true, traditional401k: true, roth401k: false };
const suffix: Record<StateFilingStatus, string> = {
  single: "single",
  "head-of-household": "head",
  "married-filing-jointly": "joint",
  "married-filing-separately": "separate",
};

function california({ input, program }: BaseRuleContext): readonly StateTaxBase[] {
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, {
    section125: flag(p, "section125-health-excluded"),
    traditional401k: flag(p, "traditional401k-excluded"),
    roth401k: flag(p, "roth401k-excluded"),
  });
  const claim = input.filingUnit.dependentCare ?? input.filingUnit.paScheduleDC;
  const excluded = claim?.excludedDependentCareBenefits ?? 0;
  const careAddback = excluded ? excess(excluded, number(p, "dependent-care-exclusion-maximum", "USD/year")) : 0;
  income.additions += careAddback;
  income.adjustedGrossIncome += careAddback;
  let deduction: number;
  let lines = {};
  if (input.elections.state === "standard") {
    deduction = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  } else {
    const agi = federalLines(input).adjustedGrossIncome;
    const medical = Math.round(excess(medicalExpenses(input), agi * number(p, "medical-agi-floor", "fraction")));
    const charity = Math.round(
      Math.min(
        amount(input.quantities.annualCharitableGifts, "gifts"),
        agi * number(p, "charitable-agi-cap", "fraction"),
      ),
    );
    const total =
      medical +
      charity +
      Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
      Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax"));
    const limited = limitedItemized(
      total,
      medical,
      agi,
      byStatus(p, "itemized-reduction-start", input.filingUnit.filingStatus),
      number(p, "itemized-reduction-rate", "fraction"),
      number(p, "itemized-reduction-cap", "fraction"),
    );
    deduction = limited.deduction;
    lines = {
      medicalDeduction: medical,
      charityDeduction: charity,
      itemizedBeforeLimitation: total,
      itemizedReduction: limited.reduction,
    };
  }
  return [
    makeBase(
      input,
      { ...income, deduction, exemptions: number(p, "personal-exemption-deduction", "USD/year") },
      { ...lines, ...(careAddback > 0 && { dependentCareWageAddback: careAddback }) },
    ),
  ];
}

function newYork({
  input,
  program,
  programs,
  options,
  repaymentItemization = 0,
}: BaseRuleContext): readonly StateTaxBase[] {
  const p = program.params;
  const status = suffix[input.filingUnit.filingStatus];
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, conforming);
  const resident = program.program === "ny-resident-base-v2";
  if (resident) {
    const subtraction = newYorkSubtraction(input, p);
    income.adjustedGrossIncome -= subtraction;
    income.subtractions += subtraction;
  }
  const exemptions = dependentExemptions(
    input,
    number(p, "dependent-exemption", "USD/year"),
    number(p, "personal-exemption", "USD/year"),
  );
  if (input.elections.state === "standard") {
    return [
      makeBase(input, {
        ...income,
        deduction: number(p, `standard-${status === "head" ? "head-of-household" : status}`, "USD/year"),
        exemptions,
      }),
    ];
  }
  const itemized = programs.find(p => p.program === "ny-itemized");
  if (!itemized) throw new CoverageError("ny-itemized", "Required itemized program missing");
  const q = itemized.params;
  const agi = federalLines(input).adjustedGrossIncome;
  const medical = Math.round(excess(medicalExpenses(input), (agi * number(q, "medical-floor", "percent")) / 100));
  // Section 615(g)'s current IRC 170 allowance applies before either NY limitation branch.
  const charityOnly = income.adjustedGrossIncome > number(q, "charity-only-over", "USD/year");
  let allowedGifts = amount(input.quantities.annualCharitableGifts, "gifts");
  if (allowedGifts > 0) {
    if (!options.federalData) throw new CoverageError("federalData", "Current IRC charitable parameters required");
    const charitable = group(
      federalProgram(
        options.federalData,
        "incomeTax",
        "us-federal-itemized-deductions-v1",
        input.filingUnit.filingStatus,
      ).params.charity,
      "charity",
    );
    allowedGifts = excess(
      Math.min(allowedGifts, agi * number(charitable, "cash-agi-ceiling-rate", "fraction")),
      agi * number(charitable, "itemized-agi-floor-rate", "fraction"),
    );
  }
  const charity = Math.round(allowedGifts);
  const tax = Math.round(finiteAmount(options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax"));
  const ownerCredit =
    input.quantities.tenure === "owner" &&
    itemizationCredit(
      input.data.housingCredits,
      resident ? "ny-real-property-credit-v2" : "ny-real-property-credit",
      input.filingUnit.filingStatus,
    );
  const property = excess(
    Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax")),
    ownerCredit ? newYorkPropertyCredit(input, ownerCredit.params).amount : 0,
  );
  const total =
    medical +
    charity +
    tax +
    property +
    Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
    repaymentItemization;
  const line40 = limitedItemized(
    total,
    medical,
    agi,
    number(q, `line-40-threshold-${status}`, "USD/year"),
    number(q, "line-40-agi-reduction-rate", "percent") / 100,
    number(q, "line-40-subject-deductions-cap", "percent") / 100,
  );
  const roundRatio = (value: number, key: string) => {
    const scale = 10 ** number(q, key, "count");
    return Math.round(value * scale) / scale;
  };
  const ratio = total > medical ? roundRatio(line40.reduction / (total - medical), "line-41-ratio-decimals") : 0;
  const line41 = tax - Math.round(tax * ratio);
  const line45 = Math.max(0, line40.deduction - line41);
  const secondStart = number(q, "second-phase-start", "USD/year");
  const secondEnd = number(q, "second-phase-end", "USD/year");
  const firstRate = number(q, "first-reduction", "percent") / 100;
  const firstReduction = Math.round(line45 * firstRate);
  const line46 =
    income.adjustedGrossIncome <= secondStart
      ? Math.round(
          roundRatio(
            Math.min(
              1,
              excess(income.adjustedGrossIncome, number(q, `phaseout-start-${status}`, "USD/year")) /
                positive(q, "phaseout-width", "USD/year"),
            ),
            "fraction-decimals",
          ) * firstReduction,
        )
      : income.adjustedGrossIncome <= secondEnd
        ? firstReduction +
          Math.round(
            roundRatio(
              Math.min(1, excess(income.adjustedGrossIncome, secondStart) / (secondEnd - secondStart)),
              "fraction-decimals",
            ) * firstReduction,
          )
        : Math.round((line45 * number(q, "maximum-regular-reduction", "percent")) / 100);
  const deduction = charityOnly
    ? Math.round(
        (charity *
          number(
            q,
            income.adjustedGrossIncome > number(q, "charity-second-over", "USD/year")
              ? "charity-allowed-second"
              : "charity-allowed-first",
            "percent",
          )) /
          100,
      )
    : line45 - line46;
  // Line 46's universal blank-through rule precedes Worksheet 3's strict status threshold.
  const blankLine46 =
    charityOnly ||
    income.adjustedGrossIncome <= number(q, "phaseout-start-single", "USD/year") ||
    income.adjustedGrossIncome < number(q, `phaseout-start-${status}`, "USD/year");
  return [
    makeBase(
      input,
      { ...income, deduction, exemptions },
      {
        medicalDeduction: medical,
        charityDeduction: charity,
        realEstateTaxDeduction: property,
        itemizedBeforeLimitation: total,
        itemizedLine40Reduction: line40.reduction,
        itemizedLine40: line40.deduction,
        itemizedLine41Ratio: ratio,
        itemizedLine41: line41,
        itemizedLine45: line45,
        ...(blankLine46 ? {} : { itemizedLine46: line46 }),
      },
    ),
  ];
}

// D-40 lines 10 and 12 reduce District income only. Calculation J assigns the subtraction to its recipient.
function districtRetirement(input: BaseRuleContext["input"], params: BaseRuleContext["program"]["params"]) {
  const { filingUnit, jurisdictionInputs } = input;
  const survivor = filingUnit.adults.map(adult => {
    const pension = adult.annualQualifyingPension ?? 0;
    const benefit = adult.dcGovernmentSurvivorBenefits ?? (jurisdictionInputs.pensionFullyExempt ? pension : 0);
    if (benefit > pension) throw new CoverageError(pensionGap.path, pensionGap.reason);
    return benefit && adult.age >= number(params, "survivor-minimum-age", "years") ? benefit : 0;
  });
  const benefits = Math.round(taxableBenefitTotal(filingUnit));
  const survivors = Math.round(decimalSum(...survivor));
  const recipients = jurisdictionInputs.dcDisabilityClaimants;
  // Filed callers can bypass saved-link cleanup. Only current adults can take a subtraction.
  const disability = filingUnit.adults.map((a, i) => {
    if (
      recipients === "unconfirmed" ||
      !recipients?.includes(a.id) ||
      federalLines(input).adjustedGrossIncome >= number(params, "disability-income-under", "USD/year")
    )
      return 0;
    // The taxpayer confirms the broader household income test. Never subtract the same income twice.
    const wages = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    return Math.min(
      number(params, "disability-exclusion", "USD/year"),
      decimalSum(wages, a.annualQualifyingPension ?? 0, -survivor[i]),
    );
  });
  return { survivor, benefits, survivors, disability, disabilities: Math.round(decimalSum(...disability)) };
}

function district(ctx: BaseRuleContext): readonly StateTaxBase[] {
  if (ctx.program.program !== "dc-resident-base-2026-v3") return districtBase(ctx);
  const { input } = ctx;
  const variants = dcIncomeBounds(input.filingUnit, input.jurisdictionInputs, ctx.program.params);
  const bases = (jurisdictionInputs: typeof input.jurisdictionInputs) =>
    districtBase({ ...ctx, input: { ...input, jurisdictionInputs } });
  const common = bases(variants[0].inputs);
  // Direct filed worksheets have a fixed allocation. Household elections compare the full returns instead.
  const tax = (rows: readonly StateTaxBase[]) =>
    rows.reduce((sum, base) => {
      const result = calculateStateSchedule({ ...input, base });
      if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
      return sum + result.value.taxBeforeCredits;
    }, 0);
  for (const variant of variants.slice(1)) {
    const gap = variant.gap;
    if (gap && Math.abs(tax(common) - tax(bases(variant.inputs))) > materiality.annualTaxUsd)
      throw new CoverageError(gap.path, gap.reason);
  }
  return common;
}

function districtBase({ input, program, programs, options }: BaseRuleContext): readonly StateTaxBase[] {
  const p = program.params;
  const expected = input.elections.federal === "standard" ? "standard" : "itemized";
  requireElection(input.elections.state, [expected]);
  const split = options.filing === "separate-on-one-return";
  const separate = programs.find(p => p.program === "dc-separate-on-combined-return-calculation-j-v1");
  if (split && (!separate || input.filingUnit.filingStatus !== "married-filing-jointly")) {
    throw new CoverageError("filing", "Separate on one return requires the joint federal unit and Calculation J");
  }
  const income = conformWages(input, conforming);
  const federal = federalLines(input);
  const retirement = program.program === "dc-resident-base-2026-v3" ? districtRetirement(input, p) : undefined;
  if (retirement) {
    const removed = retirement.benefits + retirement.survivors + retirement.disabilities;
    income.adjustedGrossIncome -= removed;
    income.subtractions += removed;
  }
  // DC retains its basic deduction and conforms to the two separate federal senior lines.
  const { additionalStandardDeduction, enhancedSeniorDeduction } = federal.additionalLines;
  if (input.filingUnit.adults.some(outsideWorkingAgeCoverage)) {
    if (
      (!retirement && program.program !== "dc-resident-base-2026-v2") ||
      !Number.isFinite(enhancedSeniorDeduction) ||
      (expected === "standard" && !Number.isFinite(additionalStandardDeduction))
    )
      throw new CoverageError("incomeTax.base", "DC needs the verified D-40 and federal senior deduction lines (#702)");
  }
  let deduction: number;
  let returnLines = {};
  if (expected === "standard") {
    deduction =
      split && separate
        ? number(separate.params, "combined-standard-deduction", "USD/year")
        : byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
    deduction += (additionalStandardDeduction ?? 0) + Math.round(enhancedSeniorDeduction ?? 0);
  } else {
    if (
      retirement &&
      (input.quantities.tenure === "owner" || input.jurisdictionInputs.dcScheduleH?.priorDcOwnerMonths) &&
      needsDcNetBill(input.filingUnit, input.jurisdictionInputs)
    )
      throw new CoverageError("annualPropertyBill", dcBillReason);
    const rawMedical = federal.additionalLines.medicalDeduction;
    if (!Number.isFinite(rawMedical))
      throw new CoverageError("federal.additionalLines.medicalDeduction", "Required federal medical deduction missing");
    const medical = Math.round(finiteAmount(rawMedical, "federal.additionalLines.medicalDeduction"));
    const total =
      Math.round(
        federal.deduction -
          federal.allowedSalt +
          (input.jurisdictionInputs.dcPropertyTaxPaid ??
            amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax")),
      ) + Math.round(enhancedSeniorDeduction ?? 0);
    const limited = limitedItemized(
      total,
      medical,
      income.adjustedGrossIncome,
      byStatus(p, "itemized-phaseout-threshold", split ? "married-filing-separately" : input.filingUnit.filingStatus),
      number(p, "itemized-phaseout-rate", "percent") / 100,
    );
    // Calculation F m floors the unprotected balance; n restores protected expenses afterward.
    deduction = medical + excess(total - medical, limited.reduction);
    returnLines = { itemizedBeforeLimitation: total, itemizedReduction: limited.reduction, medicalDeduction: medical };
  }
  const combined = makeBase(
    input,
    { ...income, deduction, exemptions: number(p, "personal-exemption", "USD/year") },
    {
      ...returnLines,
      ...(retirement && {
        socialSecuritySubtraction: retirement.benefits,
        governmentSurvivorSubtraction: retirement.survivors,
        ...(retirement.disabilities && { disabilitySubtraction: retirement.disabilities }),
      }),
    },
  );
  if (!split) return [combined];
  const half = Math.floor(combined.deduction / input.filingUnit.adults.length);
  const allocation = options.deductionAllocation ?? [half, combined.deduction - half];
  if (
    !allocation ||
    allocation.length !== input.filingUnit.adults.length ||
    allocation.some(a => !Number.isInteger(a) || a < 0) ||
    allocation.reduce((s, a) => s + a, 0) !== combined.deduction
  ) {
    throw new CoverageError(
      "deductionAllocation",
      "Supply nonnegative whole-dollar spouse shares totaling the combined deduction",
    );
  }
  // J a–e belong to each spouse. Reconcile separate rounding to each filed line before allocating line f.
  const portions = (total: number, amounts: number[]) => {
    const second = Math.round(amounts[1]);
    return [total - second, second];
  };
  const adults = input.filingUnit.adults;
  const benefits = adults.map(a =>
    decimalSum(a.socialSecurityBenefits?.taxable ?? 0, a.railroadEquivalentBenefits?.taxable ?? 0),
  );
  const federalShares = portions(
    Math.round(federal.adjustedGrossIncome),
    adults.map((a, i) =>
      decimalSum(
        input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0,
        a.annualQualifyingPension ?? 0,
        benefits[i],
      ),
    ),
  );
  const benefitShares = portions(retirement?.benefits ?? 0, benefits);
  const survivorShares = portions(retirement?.survivors ?? 0, retirement?.survivor ?? [0, 0]);
  const disabledShares = portions(retirement?.disabilities ?? 0, retirement?.disability ?? [0, 0]);
  const spouseIncome = federalShares.map(
    (share, i) => share - benefitShares[i] - survivorShares[i] - disabledShares[i],
  );
  return input.filingUnit.adults.map((a, i) => ({
    ...combined,
    unitId: `state-unit:${a.id}`,
    adultIds: [a.id],
    filingStatus: "married-filing-separately",
    adjustedGrossIncome: spouseIncome[i],
    subtractions: benefitShares[i] + survivorShares[i] + disabledShares[i],
    deduction: allocation[i],
    federalTaxSubtraction: i === 0 ? combined.federalTaxSubtraction : 0,
    exemptions: i === 0 ? combined.exemptions : 0,
    taxableIncome: Math.max(
      0,
      spouseIncome[i] - allocation[i] - (i === 0 ? combined.federalTaxSubtraction + combined.exemptions : 0),
    ),
    returnLines: {
      ...combined.returnLines,
      ...(retirement && {
        federalAdjustedGrossIncome: federalShares[i],
        socialSecuritySubtraction: benefitShares[i],
        governmentSurvivorSubtraction: survivorShares[i],
        ...(retirement.disabilities && { disabilitySubtraction: disabledShares[i] }),
      }),
      separateOnOneReturn: 1,
      combinedAdjustedGrossIncome: combined.adjustedGrossIncome,
      combinedDeduction: combined.deduction,
      creditOwner: i === 0 ? 1 : 0,
    },
  }));
}

function districtCandidates(context: BaseRuleContext): Iterable<StateBaseCandidate> {
  const joint = district(context);
  const allowsSeparate = context.programs.some(p => p.program === "dc-separate-on-combined-return-calculation-j-v1");
  if (!allowsSeparate) return [{ filing: "federal-unit", bases: joint }];
  const separate = district({ ...context, options: { ...context.options, filing: "separate-on-one-return" } });
  const total = separate.reduce((sum, base) => sum + base.deduction, 0);
  const taxable = (base: StateTaxBase, allocation: number) =>
    Math.max(0, base.adjustedGrossIncome - base.federalTaxSubtraction - base.exemptions - allocation);
  // The household search reads each candidate's taxable incomes by index (#734).
  return splitCandidates(
    () => [{ filing: "federal-unit" as const, bases: joint }],
    total + 1,
    (first, into) => {
      for (let i = 0; i < separate.length; i++) into[i] = taxable(separate[i], i === 0 ? first : total - first);
    },
    first => {
      const allocation = [first, total - first];
      return {
        filing: "separate-on-one-return" as const,
        bases: separate.map((base, i) => ({
          ...base,
          deduction: allocation[i],
          taxableIncome: taxable(base, allocation[i]),
        })),
      };
    },
  );
}

export const pilotRules: StateBaseRegistry = {
  "ca-resident-base": california,
  "ny-wage-base": newYork,
  "ny-resident-base-v2": filedRetirement(newYork, "nyPension"),
  "ny-itemized": "component",
  "dc-resident-base-2026-v1": { calculate: district, candidates: districtCandidates },
  "dc-resident-base-2026-v3": { calculate: district, candidates: districtCandidates },
  "dc-resident-base-2026-v2": { calculate: district, candidates: districtCandidates },
  "dc-separate-on-combined-return-calculation-j-v1": "component",
};
