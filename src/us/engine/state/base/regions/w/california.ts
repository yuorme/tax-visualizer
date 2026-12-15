import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import {
  amount,
  byStatus,
  conformWages,
  excess,
  federalLines,
  flag,
  limitedItemized,
  makeBase,
  medicalExpenses,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";

/** Schedule CA line 6b removes taxable SSA and Tier 1 benefits. Version 3 adds line 5b pensions. */
export const california: StateBaseFormula = ({ input, program }: BaseRuleContext): readonly StateTaxBase[] => {
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = conformWages(input, {
    section125: flag(p, "section125-health-excluded"),
    traditional401k: flag(p, "traditional401k-excluded"),
    roth401k: flag(p, "roth401k-excluded"),
  });
  const benefitsSubtraction = Math.round(taxableBenefitTotal(input.filingUnit));
  let pensions = 0;
  if (program.program === "ca-resident-base-v3") {
    const payments = (kind: "railroad" | "military" | "survivor") =>
      Math.round(
        decimalSum(
          ...input.filingUnit.adults.map(a =>
            (a.caPension ?? (input.jurisdictionInputs.pensionFullyExempt ? "railroad" : "ordinary")) === kind
              ? (a.annualQualifyingPension ?? 0)
              : 0,
          ),
        ),
      );
    pensions = payments("railroad");
    // Schedule CA line 5b caps each payment type once on the joint return.
    if (
      Math.round(federalLines(input).adjustedGrossIncome) <=
      byStatus(p, "military-agi-limit", input.filingUnit.filingStatus)
    ) {
      const cap = number(p, "military-cap", "USD/year");
      pensions += Math.min(cap, payments("military")) + Math.min(cap, payments("survivor"));
    }
  }
  income.subtractions = decimalSum(income.subtractions, benefitsSubtraction, pensions);
  income.adjustedGrossIncome -= benefitsSubtraction + pensions;
  const claim = input.filingUnit.dependentCare ?? input.filingUnit.paScheduleDC;
  const excluded = claim?.excludedDependentCareBenefits ?? 0;
  const careAddback = excluded ? excess(excluded, number(p, "dependent-care-exclusion-maximum", "USD/year")) : 0;
  income.additions = decimalSum(income.additions, careAddback);
  income.adjustedGrossIncome += careAddback;
  let deduction: number;
  let lines = {};
  if (input.elections.state === "standard") {
    deduction = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  } else {
    // Schedule CA (540) Part II medical floor, charity cap, and line 29 reduction all use Form 540 line 13 (federal AGI).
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
      {
        ...lines,
        ...(pensions && { pensionSubtraction: pensions }),
        ...(benefitsSubtraction > 0 && { socialSecuritySubtraction: benefitsSubtraction }),
        ...(careAddback > 0 && { dependentCareWageAddback: careAddback }),
      },
    ),
  ];
};
