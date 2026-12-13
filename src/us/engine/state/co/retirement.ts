import { CoverageError, federalLines, group, number } from "../base/shared.ts";
import type { BaseRuleContext } from "../base/types.ts";

/** DR 0104AD assigns taxable Social Security in proportion to each spouse's gross benefits. */
export function coloradoRetirement({ input, program }: BaseRuleContext) {
  const p = program.params;
  const adults = input.filingUnit.adults;
  if (!input.jurisdictionInputs.coDisabilityBenefitsRuledOut) {
    const limits = group(p["disability-assistance-income-through"], "disability-assistance-income-through");
    const joint = input.filingUnit.filingStatus === "married-filing-jointly";
    if (federalLines(input).adjustedGrossIncome <= number(limits, joint ? "joint" : "single", "USD/year"))
      throw new CoverageError(
        "coDisabilityAssistance",
        "Colorado disability assistance needs full-year qualifying benefits and PTC election (#696)",
      );
  }
  const totalGross = adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.gross ?? 0), 0);
  const totalTaxable = adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.taxable ?? 0), 0);
  const joint = input.filingUnit.filingStatus === "married-filing-jointly";
  const lowerIncome =
    federalLines(input).adjustedGrossIncome <=
    number(p, joint ? "social-security-joint-limit" : "social-security-single-limit", "USD/year");
  return Math.round(
    adults.reduce((sum, adult) => {
      const railroad = adult.railroadEquivalentBenefits?.taxable ?? 0;
      // The private pension assumption rules out an inherited or military pension.
      const pension = adult.annualQualifyingPension ?? 0;
      const exempt = input.jurisdictionInputs.pensionFullyExempt ? pension : 0;
      if (adult.age < number(p, "pension-minimum-age", "years")) return sum + railroad + exempt;
      const senior = adult.age >= number(p, "senior-age", "years");
      const cap = number(p, senior ? "senior-pension-limit" : "pension-limit", "USD/year");
      const ss = totalGross ? (totalTaxable * (adult.socialSecurityBenefits?.gross ?? 0)) / totalGross : 0;
      const ssDeduction = senior || lowerIncome ? ss : Math.min(ss, cap);
      return sum + railroad + ssDeduction + exempt + Math.min(pension - exempt, Math.max(0, cap - ssDeduction));
    }, 0),
  );
}
