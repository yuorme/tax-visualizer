import { decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateStateCredits } from "../../../credits/index.ts";
import {
  ndAdmissiblePensionExclusions,
  ndBenefitLines,
  ndPensionClassification,
  ndPensionExclusions,
} from "../../../north-dakota-pension.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, federalLines, requireElection } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { base } from "./common.ts";

type Adult = BaseRuleContext["input"]["filingUnit"]["adults"][number];

function ndFederalLine1b(input: BaseRuleContext["input"]): number {
  const federal = federalLines(input);
  // ND-1 line 1b requests the signed Form 1040 line 15, even when the federal return displays zero.
  const signedIncome =
    federal.taxableIncome ||
    decimalSum(
      federal.adjustedGrossIncome,
      -federal.deduction,
      -(federal.additionalLines.enhancedSeniorDeduction ?? 0),
    );
  return Math.sign(signedIncome) * Math.round(Math.abs(signedIncome)) || 0;
}

/** Archived v2 formula (#673): wages and classified pensions without Social Security or Tier 1 benefits. */
export const northDakotaV2: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  const pensions = input.filingUnit.adults.map(ndPensionExclusions);
  // Combine spouses within each filed line before rounding the three separate subtractions.
  const exclusions = (["railroad", "peaceOfficer", "military"] as const).map(key =>
    Math.round(decimalSum(...pensions.map(p => p[key] ?? 0))),
  );
  const federal = federalLines(input);
  const line1b = ndFederalLine1b(input);
  const result = base(context, Math.round(federal.adjustedGrossIncome) - line1b, 0, decimalSum(...exclusions));
  return [{ ...result, returnLines: { ...result.returnLines, ndFederalTaxableIncome: line1b } }];
};

function ndBaseForAdults(context: BaseRuleContext, adults: readonly Adult[], line1b: number) {
  const { input } = context;
  const classified = adults.map(adult => ndPensionClassification(adult));
  const railroadPension = decimalSum(...classified.map(c => c.exclusions.railroad ?? 0));
  const { line8, line15 } = ndBenefitLines(adults, railroadPension);
  // Combine spouses within each filed line before rounding the separate subtractions.
  const line9 = Math.round(decimalSum(...classified.map(c => c.exclusions.peaceOfficer ?? 0)));
  const line14 = Math.round(decimalSum(...classified.map(c => c.exclusions.military ?? 0)));
  const subtractions = decimalSum(line8, line9, line14, line15);
  const federal = federalLines(input);
  const result = base(context, Math.round(federal.adjustedGrossIncome) - line1b, 0, subtractions);
  return {
    ...result,
    returnLines: {
      ...result.returnLines,
      ndFederalTaxableIncome: line1b,
      ndRailroadBenefitsExclusion: line8,
      ndSocialSecurityExclusion: line15,
    },
  };
}

function adultClassifications(adults: readonly Adult[]): Adult[][] {
  let combinations: Adult[][] = [[]];
  for (const adult of adults) {
    const options = ndAdmissiblePensionExclusions(adult);
    combinations = combinations.flatMap(prefix =>
      options.map(exclusions => [...prefix, { ...adult, ndPensionExclusions: exclusions }]),
    );
  }
  return combinations;
}

function outcomeKey(context: BaseRuleContext, adults: Adult[], line1b: number): string | undefined {
  const candidateBase = ndBaseForAdults(context, adults, line1b);
  const candidateInput = {
    ...context.input,
    filingUnit: { ...context.input.filingUnit, adults },
  };
  const schedule = calculateStateSchedule({ ...candidateInput, base: candidateBase });
  if (schedule.status !== "complete") return undefined;
  const credits = calculateStateCredits({ ...candidateInput, base: candidateBase, schedule: schedule.value });
  if (credits.status !== "complete") return undefined;
  const { netIncomeTax, taxBeforeCredits, nonrefundableCredits, refundableCredits } = credits.value;
  return JSON.stringify({
    netIncomeTax,
    taxBeforeCredits,
    nonrefundable: nonrefundableCredits.map(c => [c.programId, c.amount]),
    refundable: refundableCredits.map(c => [c.programId, c.amount]),
  });
}

/** Current v3 formula (#703): adds ND-1 lines 8 and 15 and checks unclassified pensions against the real schedule. */
export const northDakota: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  const classified = input.filingUnit.adults.map(adult => ({
    adult,
    ...ndPensionClassification(adult),
  }));
  const line1b = ndFederalLine1b(input);
  const unclassified = classified.find(c => c.unclassified);
  if (unclassified) {
    const combinations = adultClassifications(input.filingUnit.adults);
    const baseline = outcomeKey(context, combinations[0], line1b);
    if (
      baseline === undefined ||
      combinations.slice(1).some(candidate => outcomeKey(context, candidate, line1b) !== baseline)
    ) {
      throw new CoverageError(
        "annualQualifyingPension",
        `Classify ${unclassified.adult.id}'s ND-1 pension exclusions (#703)`,
      );
    }
  }
  return [ndBaseForAdults(context, input.filingUnit.adults, line1b)];
};
