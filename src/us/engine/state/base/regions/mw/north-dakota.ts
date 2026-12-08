import { decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateStateCredits } from "../../../credits/index.ts";
import {
  invariantAcrossNdPensionClassifications,
  ndPensionClassification,
  ndPensionExclusions,
  ndSubtractions,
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
  const { line8, line15, total } = ndSubtractions(adults);
  const federal = federalLines(input);
  const result = base(context, Math.round(federal.adjustedGrossIncome) - line1b, 0, total);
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

function outcomeKey(context: BaseRuleContext, adults: Adult[], line1b: number) {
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
  return {
    taxBeforeCredits,
    key: JSON.stringify({
      netIncomeTax,
      taxBeforeCredits,
      nonrefundable: nonrefundableCredits.map(c => [c.programId, c.amount]),
      refundable: refundableCredits.map(c => [c.programId, c.amount]),
    }),
  };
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
    const invariant = invariantAcrossNdPensionClassifications({
      adults: input.filingUnit.adults,
      workers: input.workers,
      evaluate: candidate => outcomeKey(context, candidate, line1b),
      same: (a, b) => a.key === b.key,
      skipPartial: baseline =>
        input.filingUnit.filingStatus !== "married-filing-jointly" || baseline.taxBeforeCredits === 0,
    });
    if (!invariant) {
      throw new CoverageError(
        "annualQualifyingPension",
        `Classify ${unclassified.adult.id}'s ND-1 pension exclusions (#703)`,
      );
    }
  }
  return [ndBaseForAdults(context, input.filingUnit.adults, line1b)];
};
