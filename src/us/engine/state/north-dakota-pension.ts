import type { FilingUnit } from "../../contracts/household.ts";
import { CoverageError } from "../federal/parameters.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Adult = FilingUnit["adults"][number];
type PensionExclusions = NonNullable<Adult["ndPensionExclusions"]>;

/** Validates any entered ND pension exclusions and reports whether a positive pension is unclassified. */
export function ndPensionClassification(adult: Adult): { exclusions: PensionExclusions; unclassified: boolean } {
  const pension = adult.annualQualifyingPension ?? 0;
  const excluded = adult.ndPensionExclusions;
  if (excluded && decimalSum(excluded.railroad ?? 0, excluded.peaceOfficer ?? 0, excluded.military ?? 0) > pension)
    throw new CoverageError("ndPensionExclusions", `Exclusions exceed ${adult.id}'s taxable pension (#703)`);
  return { exclusions: excluded ?? {}, unclassified: pension > 0 && !excluded };
}

/** The same classification supplies ND-1 lines 8, 9 and 14 and both columns on the marriage worksheet. */
export function ndPensionExclusions(adult: Adult): PensionExclusions {
  const { exclusions, unclassified } = ndPensionClassification(adult);
  if (unclassified)
    throw new CoverageError("annualQualifyingPension", `Classify ${adult.id}'s ND-1 pension exclusions (#703)`);
  return exclusions;
}

function roundRatio(numerator: bigint, denominator: bigint): number {
  return Number((numerator * 2n + denominator) / (2n * denominator));
}

function toCents(amount: number): bigint | undefined {
  const scaled = amount * 100;
  const rounded = Math.round(scaled);
  return Math.abs(scaled - rounded) < 1e-9 ? BigInt(rounded) : undefined;
}

/**
 * Computes rounded ND-1 lines 8 (railroad pension + Tier 1 equivalent) and 15 (Social Security).
 * Per ND-1 line 15 instructions, when both SSA-1099 and RRB-1099 Tier 1 are received, allocate
 * Form 1040 line 6b between lines 8 and 15 by each benefit type's share of combined gross benefits.
 */
export function ndBenefitLines(adults: readonly Adult[], railroadPension: number): { line8: number; line15: number } {
  const ssGross = decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
  const rrbGross = decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0));
  const line6b = decimalSum(
    ...adults.map(a => a.socialSecurityBenefits?.taxable ?? 0),
    ...adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0),
  );
  if (line6b === 0) return { line8: Math.round(railroadPension), line15: 0 };
  if (rrbGross === 0) return { line8: Math.round(railroadPension), line15: Math.round(line6b) };
  if (ssGross === 0) return { line8: Math.round(decimalSum(railroadPension, line6b)), line15: 0 };
  const ssGrossCents = BigInt(Math.round(ssGross * 100));
  const rrbGrossCents = BigInt(Math.round(rrbGross * 100));
  const totalGrossCents = ssGrossCents + rrbGrossCents;
  const line6bCents = BigInt(Math.round(line6b * 100));
  const den = totalGrossCents * 100n;
  const line15 = roundRatio(line6bCents * ssGrossCents, den);
  const pensionCents = toCents(railroadPension);
  const line8 =
    pensionCents !== undefined
      ? roundRatio(pensionCents * totalGrossCents + line6bCents * rrbGrossCents, den)
      : Math.round(railroadPension + (line6b * rrbGross) / decimalSum(ssGross, rrbGross));
  return { line8, line15 };
}

/** Admissible corner ND pension classifications for an adult with an unclassified pension. */
export function ndAdmissiblePensionExclusions(adult: Adult): readonly PensionExclusions[] {
  const { exclusions, unclassified } = ndPensionClassification(adult);
  if (!unclassified) return [exclusions];
  const pension = adult.annualQualifyingPension ?? 0;
  return [{}, { railroad: pension }, { peaceOfficer: pension }, { military: pension }];
}

/**
 * Per-spouse net adjustment from adding Form 1040 line 6b and subtracting ND-1 lines 8 (Tier 1 share)
 * and 15 on the printed Marriage Penalty Credit Worksheet.
 */
export function ndWorksheetBenefitAdjustments(adults: readonly Adult[]): readonly number[] {
  const ssGross = decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
  const rrbGross = decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0));
  const { line8: tier1Line8, line15 } = ndBenefitLines(adults, 0);
  return adults.map(adult => {
    const taxable = decimalSum(
      adult.socialSecurityBenefits?.taxable ?? 0,
      adult.railroadEquivalentBenefits?.taxable ?? 0,
    );
    const ssShare = ssGross > 0 ? (line15 * (adult.socialSecurityBenefits?.gross ?? 0)) / ssGross : 0;
    const rrbShare = rrbGross > 0 ? (tier1Line8 * (adult.railroadEquivalentBenefits?.gross ?? 0)) / rrbGross : 0;
    return decimalSum(taxable, -ssShare, -rrbShare);
  });
}
