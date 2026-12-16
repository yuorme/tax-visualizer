import { federallyClaimable, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { applyCareRange } from "../../care-deductions.ts";
import {
  amount,
  byStatus,
  CoverageError,
  conformWages,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  group,
  limitedItemized,
  makeBase,
  medicalExpenses,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { arizonaSubtraction, idahoDeduction } from "./care.ts";
import {
  cashGiftDeduction,
  conforming,
  electedTax,
  federalParameters,
  itemizedAfterTaxRemoval,
  localIncomeTax,
  matchElection,
  roundedRatio,
  scheduleA,
  section68,
  standard,
} from "./common.ts";
import { hawaiiAdjustments } from "./hawaii.ts";
import { oregonRetirement } from "./oregon.ts";
import { retirement, retirementBase } from "./retirement.ts";

export const arizona: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, conforming);
  income.additions += context.repaymentAddition ?? 0;
  income.adjustedGrossIncome += context.repaymentAddition ?? 0;
  const retired = retirement(context, income.adjustedGrossIncome);
  let deduction: number;
  if (input.elections.state === "standard") {
    deduction =
      byStatus(p, "standard-deduction", input.filingUnit.filingStatus) +
      Math.min(
        amount(input.quantities.annualCharitableGifts, "gifts") *
          number(p, "charitable-standard-percentage", "fraction"),
        byStatus(p, "charitable-standard-cap", input.filingUnit.filingStatus),
      );
  } else {
    const federal = scheduleA(context);
    const total =
      Math.min(federal.allowedSalt, number(p, "itemized-salt-cap", "USD/year")) +
      excess(
        Math.round(medicalExpenses(input)),
        Math.round(income.adjustedGrossIncome * number(p, "medical-agi-floor", "fraction")),
      ) +
      federal.mortgageDeduction +
      federal.charityDeduction;
    deduction = total - section68(context, total);
  }
  const build = (care: number) =>
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome: income.adjustedGrossIncome - care - retired.subtraction,
        subtractions: income.subtractions + care + retired.subtraction,
        deduction,
        exemptions: number(p, "personal-exemption", "USD/year") + retired.exemption,
      },
      care ? { dependentCareSubtraction: care } : {},
    );
  const rule = context.programs.find(r => r.program === "az-dependent-care-subtraction-v1");
  return [rule ? applyCareRange(context, rule.params, arizonaSubtraction(context), build) : build(0)];
};

export const idaho: StateBaseFormula = context => {
  const { input, program, programs } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const health = programs.find(p => p.program === "id-aftertax-health-deduction");
  if (!health) throw new CoverageError("id-aftertax-health-deduction", "Required health deduction component missing");
  const income = conformWages(input, conforming);
  const retired = retirement(context, income.adjustedGrossIncome);
  const premiums = Math.round(
    input.workers.reduce(
      (sum, w) => sum + (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0),
      0,
    ),
  );
  // Health worksheet lines 1 and 3 are separate dollar entries before line 4 adds them.
  const medical = excess(
    premiums + Math.round(amount(input.quantities.annualUnreimbursedMedical, "medical")),
    Math.round(income.adjustedGrossIncome * number(health.params, "medical-agi-floor", "fraction")),
  );
  const healthSubtraction = input.elections.state === "standard" ? premiums : excess(premiums, medical);
  let deduction: number;
  if (input.elections.state === "standard") {
    // Idaho's earlier federal nonitemizer guidance carries the actual federal allowance onto state line 16.
    const charity =
      input.elections.federal === "standard"
        ? finiteAmount(federalLines(input).additionalLines.charityDeduction, "federal.charityDeduction")
        : 0;
    deduction =
      (input.filingUnit.adults.some(outsideWorkingAgeCoverage)
        ? standard(context)
        : byStatus(program.params, "standard-deduction", input.filingUnit.filingStatus)) + charity;
  } else {
    const federal = scheduleA(context);
    // Schedule A lines 5a and 5b are dollar entries; line 5d sums those rounded lines.
    const tax = Math.round(electedTax(context));
    const property = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"));
    const salt = group(federalParameters(context).salt, "salt");
    // Form 40 line 14 branches on Schedule A line 5d, before the MAGI phase-down at line 5e.
    const taxRemoved =
      tax + property <= number(salt, "maximum-deduction", "USD/year") ? tax : excess(federal.allowedSalt, property);
    // Form 40's section 68 worksheet rounds the tax-removal ratio to four decimal places.
    deduction = itemizedAfterTaxRemoval(federal, taxRemoved, 4);
  }
  const build = (care: number) =>
    retirementBase(context, retired, subtraction =>
      makeBase(
        input,
        {
          ...income,
          adjustedGrossIncome: income.adjustedGrossIncome - healthSubtraction - care - subtraction,
          subtractions: income.subtractions + healthSubtraction + care + subtraction,
          deduction:
            deduction +
            (program.program === "id-resident-base-v2"
              ? (federalLines(input).additionalLines.enhancedSeniorDeduction ?? 0)
              : 0),
          exemptions: number(program.params, "personal-exemption", "USD/year"),
        },
        { healthSubtraction, medicalDeduction: Math.round(medical), ...(care && { dependentCareSubtraction: care }) },
      ),
    );
  const rule = context.programs.find(r => r.program === "id-dependent-care-deduction-v1");
  return [rule ? applyCareRange(context, rule.params, idahoDeduction(context, rule.params), build) : build(0)];
};

/** Hawaii and Oregon have their own sourced cash-gift and medical parameters. */
function cashGifts(context: BaseRuleContext, floorKey: string, agi = federalLines(context.input).adjustedGrossIncome) {
  const { input, program } = context;
  return cashGiftDeduction(
    amount(input.quantities.annualCharitableGifts, "gifts"),
    Math.round(agi),
    number(program.params, "cash-charity-agi-cap", "fraction"),
    number(program.params, floorKey, "fraction"),
  );
}

export const hawaii: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, conforming);
  const { subtraction, exemptions } = hawaiiAdjustments(context);
  income.adjustedGrossIncome -= subtraction;
  income.subtractions += subtraction;
  // N-11 line 23 caps a dependent's basic deduction at the larger of earned income and the minimum.
  const full = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  const basic = input.filingUnit.adults.some(federallyClaimable)
    ? Math.min(
        full,
        Math.max(number(p, "dependent-standard-minimum", "USD/year"), Math.round(totalIncomeWages(input.workers))),
      )
    : full;
  let deduction: number;
  let lines = {};
  if (input.elections.state === "standard") {
    deduction =
      basic +
      Math.min(
        amount(input.quantities.annualCharitableGifts, "gifts"),
        Math.max(0, income.adjustedGrossIncome) * number(p, "cash-charity-agi-cap", "fraction"),
        byStatus(p, "nonitemizer-charity-limit", input.filingUnit.filingStatus),
      );
  } else {
    // Worksheet A-1 lines 1 and 3 round separately before the line-4 subtraction.
    const medical = excess(
      Math.round(medicalExpenses(input)),
      Math.round(income.adjustedGrossIncome * number(p, "medical-floor", "fraction")),
    );
    const charity = cashGifts(context, "cash-charity-agi-floor", income.adjustedGrossIncome);
    const tax =
      Math.round(federalLines(input).adjustedGrossIncome) <
      byStatus(p, "income-sales-itemization-agi-cutoff", input.filingUnit.filingStatus)
        ? electedTax(context)
        : 0;
    const total =
      (context.repaymentItemization ?? 0) +
      medical +
      charity +
      Math.round(tax) +
      Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")) +
      Math.round(amount(input.quantities.annualMortgageInterest, "mortgage"));
    const limited = limitedItemized(
      total,
      medical,
      income.adjustedGrossIncome,
      number(p, "itemized-reduction-start", "USD/year"),
      number(p, "itemized-reduction-rate", "fraction"),
      number(p, "itemized-reduction-cap", "fraction"),
    );
    deduction = limited.deduction;
    if (deduction < basic) {
      throw new CoverageError("elections.state", "N-11 directs ordinary filers with smaller itemization to standard");
    }
    lines = {
      medicalDeduction: medical,
      charityDeduction: charity,
      itemizedBeforeLimitation: total,
      itemizedReduction: limited.reduction,
    };
  }
  return [makeBase(input, { ...income, deduction, exemptions }, lines)];
};

export const oregon: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, conforming);
  const updated = program.program === "or-resident-base-v2";
  const retired = updated ? oregonRetirement(context) : undefined;
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus) + (retired?.additional ?? 0);
  const local = input.elections.federal === "itemized-sales-tax" ? 0 : localIncomeTax(context);
  // Local tax is already known when the preliminary pass has no combined payment yet.
  const federal = scheduleA(context, Math.max(electedTax(context), local));
  const property = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"));
  const taxes = Math.min(property + local, federal.saltCap);
  const mortgage = Math.round(amount(input.quantities.annualMortgageInterest, "mortgage"));
  const medical = Math.max(
    Math.round(medicalExpenses(input)),
    input.quantities.annualUnreimbursedMedical.status === "available" &&
      input.quantities.annualUnreimbursedMedical.origin === "Default"
      ? input.filingUnit.adults.reduce((sum, a) => sum + Math.round(a.orMedical ?? 0), 0)
      : 0,
  );
  const medicalFloor = Math.round(income.adjustedGrossIncome * number(p, "medical-floor", "fraction"));
  const charity = cashGifts(context, "cash-charity-floor");
  const total = taxes + mortgage + excess(medical, medicalFloor) + charity + (context.repaymentItemization ?? 0);
  const itemized =
    federal.section68Reduction > 0
      ? // OR-17's section 68 worksheet rounds its tax-removal ratio and removed tax separately.
        itemizedAfterTaxRemoval(federal, excess(federal.itemizedBeforeLimitation, total), 3)
      : // OR-A excludes Oregon tax at line 5, before rounding each eligible form line and adding line 23.
        total;
  const takingStandard = input.elections.state === "standard";
  const deduction = takingStandard ? standard : itemized;
  if (deduction < Math.max(standard, itemized)) {
    throw new CoverageError("elections.state", "OR-40 line 18 requires the larger Oregon deduction");
  }
  // On the Oregon standard path, OR-ASC code 363 reduces line 15 before the line 18 deduction.
  const giftSubtraction =
    takingStandard && input.elections.federal === "standard"
      ? Math.round(
          Math.min(
            amount(input.quantities.annualCharitableGifts, "gifts"),
            income.adjustedGrossIncome * number(p, "cash-charity-agi-cap", "fraction"),
            byStatus(p, "nonitemizer-charity-limit", input.filingUnit.filingStatus),
          ),
        )
      : 0;
  const lines = retired && {
    ...retired.lines(medical, medicalFloor, takingStandard),
    orMedicalDeduction: takingStandard ? 0 : excess(medical, medicalFloor),
  };
  const subtraction =
    giftSubtraction +
    (lines?.socialSecuritySubtraction ?? 0) +
    (lines?.pensionSubtraction ?? 0) +
    (lines?.specialMedical ?? 0);
  return [
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome: income.adjustedGrossIncome - subtraction,
        subtractions: income.subtractions + subtraction,
        deduction,
        exemptions: 0,
      },
      lines,
    ),
  ];
};

export const newMexico: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  matchElection(context);
  const income = conformWages(input, conforming);
  const federal = federalLines(input);
  const retired = retirement(context, income.adjustedGrossIncome);
  const standardAmount = input.filingUnit.adults.some(outsideWorkingAgeCoverage)
    ? standard(context)
    : byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  let addback = 0;
  if (input.elections.federal !== "standard") {
    const tax = Math.round(electedTax(context));
    const totalTax = tax + Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"));
    // PIT-1 line 10 explicitly rounds the tax ratio to four decimal places.
    const scale = 10 ** 4;
    const ratio = totalTax > 0 ? roundedRatio(tax, totalTax, scale) : 0;
    addback = Math.round(
      Math.min(
        roundedRatio(Math.round(federal.allowedSalt), scale, ratio),
        excess(Math.round(federal.deduction), standardAmount),
      ),
    );
  }
  const count = dependentExemptions(input, 1);
  const dependent =
    input.filingUnit.filingStatus === "single" ? 0 : excess(count, 1) * number(p, "dependent-deduction", "USD/year");
  const status = input.filingUnit.filingStatus;
  const perPerson =
    income.adjustedGrossIncome <= byStatus(p, "low-middle-maximum-agi", status)
      ? excess(
          number(p, "low-middle-exemption-per-person", "USD/year"),
          Math.round(
            excess(income.adjustedGrossIncome, byStatus(p, "low-middle-full-exemption-through", status)) *
              number(group(p["low-middle-reduction-rate"], "rate"), status, "fraction"),
          ),
        )
      : 0;
  const lowMiddle = Math.round(perPerson * (input.filingUnit.adults.length + count));
  return [
    retirementBase(context, retired, subtraction =>
      makeBase(
        input,
        {
          ...income,
          adjustedGrossIncome: income.adjustedGrossIncome + addback - subtraction,
          subtractions: income.subtractions + subtraction,
          additions: income.additions + addback,
          deduction: input.elections.state === "standard" ? standardAmount : federal.deduction,
          exemptions: dependent + lowMiddle + retired.exemption,
        },
        {
          stateIncomeTaxAddback: addback,
          dependentDeduction: dependent,
          lowMiddleExemption: lowMiddle,
          ...(retired.medical && { seniorMedicalExemption: retired.medical }),
        },
      ),
    ),
  ];
};

export const utah: StateBaseFormula = context => {
  matchElection(context);
  const { input } = context;
  const income = conformWages(input, conforming);
  const railroad =
    context.program.program === "ut-resident-agi-base-v2"
      ? Math.round(input.filingUnit.adults.reduce((sum, a) => sum + (a.railroadEquivalentBenefits?.taxable ?? 0), 0))
      : 0;
  const exemptPension = input.jurisdictionInputs.pensionFullyExempt
    ? Math.round(input.filingUnit.adults.reduce((sum, a) => sum + (a.annualQualifyingPension ?? 0), 0))
    : 0;
  const enhanced = federalLines(input).additionalLines.enhancedSeniorDeduction ?? 0;
  return [
    makeBase(
      input,
      {
        ...income,
        taxableStartingIncome: income.adjustedGrossIncome - railroad - exemptPension,
        subtractions: railroad + exemptPension,
        deduction: 0,
        exemptions: 0,
      },
      {
        qualifiedExemptThreshold:
          byStatus(context.program.params, "qualified-exempt-threshold", input.filingUnit.filingStatus) + enhanced,
      },
    ),
  ];
};
