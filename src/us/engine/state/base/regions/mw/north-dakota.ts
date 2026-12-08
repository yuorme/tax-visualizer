import { decimalSum } from "../../../../wage-arithmetic.ts";
import { ndBenefitLines, ndPensionClassification } from "../../../north-dakota-pension.ts";
import { rate, rows, number as scheduleNumber } from "../../../schedules/parameters.ts";
import { CoverageError, federalLines, requireElection } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { base } from "./common.ts";

/** Largest ND taxable income guaranteed to produce $0 table/schedule tax for this filing status. */
function zeroTaxCeiling(input: BaseRuleContext["input"]): number {
  const schedule = input.data.incomeTax.schedule;
  if (schedule.status !== "available") return 0;
  const program = schedule.programs.find(p => p.filingStatuses.includes(input.filingUnit.filingStatus));
  if (!program) return 0;
  try {
    const firstTaxed = rows(program.params.brackets).find(b => rate(b.rate) > 0);
    if (!firstTaxed) return 0;
    const bandWidth = program.params["table-band-width"]
      ? scheduleNumber(program.params["table-band-width"], "USD/year")
      : 0;
    return Math.max(0, scheduleNumber(firstTaxed.from, "USD/year") - Math.ceil(bandWidth / 2));
  } catch {
    return 0;
  }
}

export const northDakota: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  const classified = input.filingUnit.adults.map(adult => ({
    adult,
    ...ndPensionClassification(adult),
  }));
  const railroadPension = decimalSum(...classified.map(c => c.exclusions.railroad ?? 0));
  const { line8, line15 } = ndBenefitLines(input.filingUnit.adults, railroadPension);
  // Combine spouses within each filed line before rounding the separate subtractions.
  const line9 = Math.round(decimalSum(...classified.map(c => c.exclusions.peaceOfficer ?? 0)));
  const line14 = Math.round(decimalSum(...classified.map(c => c.exclusions.military ?? 0)));
  const subtractions = decimalSum(line8, line9, line14, line15);
  const federal = federalLines(input);
  // ND-1 line 1b requests the signed Form 1040 line 15, even when the federal return displays zero.
  const signedIncome =
    federal.taxableIncome ||
    decimalSum(
      federal.adjustedGrossIncome,
      -federal.deduction,
      -(federal.additionalLines.enhancedSeniorDeduction ?? 0),
    );
  const line1b = Math.sign(signedIncome) * Math.round(Math.abs(signedIncome)) || 0;
  // An unclassified pension only affects ND tax when remaining taxable income exceeds the zero-rate band.
  if (line1b - subtractions > zeroTaxCeiling(input)) {
    const unclassified = classified.find(c => c.unclassified);
    if (unclassified)
      throw new CoverageError(
        "annualQualifyingPension",
        `Classify ${unclassified.adult.id}'s ND-1 pension exclusions (#703)`,
      );
  }
  const result = base(context, Math.round(federal.adjustedGrossIncome) - line1b, 0, subtractions);
  return [
    {
      ...result,
      returnLines: {
        ...result.returnLines,
        ndFederalTaxableIncome: line1b,
        ndRailroadBenefitsExclusion: line8,
        ndSocialSecurityExclusion: line15,
      },
    },
  ];
};
