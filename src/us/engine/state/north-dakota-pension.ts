import type { FilingUnit } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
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

/** Computes ND-1 lines 8, 9, 14, and 15 and their total subtraction for classified or ordinary-default adults. */
export function ndSubtractions(adults: readonly Adult[]) {
  const classified = adults.map(adult => ndPensionClassification(adult));
  const railroadPension = decimalSum(...classified.map(c => c.exclusions.railroad ?? 0));
  const { line8, line15 } = ndBenefitLines(adults, railroadPension);
  // Combine spouses within each filed line before rounding the separate subtractions.
  const line9 = Math.round(decimalSum(...classified.map(c => c.exclusions.peaceOfficer ?? 0)));
  const line14 = Math.round(decimalSum(...classified.map(c => c.exclusions.military ?? 0)));
  return { line8, line9, line14, line15, total: decimalSum(line8, line9, line14, line15) };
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
 * and 15 on the printed Marriage Penalty Credit Worksheet. When only one benefit type is present,
 * each recipient's own taxable amount cancels with their own subtraction.
 */
export function ndWorksheetBenefitAdjustments(adults: readonly Adult[]): readonly number[] {
  const ssGross = decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
  const rrbGross = decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0));
  if (ssGross === 0 || rrbGross === 0) return adults.map(() => 0);
  const { line8: tier1Line8, line15 } = ndBenefitLines(adults, 0);
  return adults.map(adult => {
    const taxable = decimalSum(
      adult.socialSecurityBenefits?.taxable ?? 0,
      adult.railroadEquivalentBenefits?.taxable ?? 0,
    );
    const ssShare = (line15 * (adult.socialSecurityBenefits?.gross ?? 0)) / ssGross;
    const rrbShare = (tier1Line8 * (adult.railroadEquivalentBenefits?.gross ?? 0)) / rrbGross;
    return decimalSum(taxable, -ssShare, -rrbShare);
  });
}

// Positive-tax ND schedule plateaus are < $100 wide (at most two $50 table bands on the 1.95% bracket).
const maxNdPartialSpan = 100;

function classifyAdults(adults: readonly Adult[], exclusions: readonly PensionExclusions[]): Adult[] {
  return adults.map((adult, i) => ({ ...adult, ndPensionExclusions: exclusions[i] }));
}

function cornerExclusions(adults: readonly Adult[]): PensionExclusions[][] {
  let combinations: PensionExclusions[][] = [[]];
  for (const adult of adults) {
    const options = ndAdmissiblePensionExclusions(adult);
    combinations = combinations.flatMap(prefix => options.map(opt => [...prefix, opt]));
  }
  return combinations;
}

function exclusionFor(adult: Adult, unclassified: boolean, railroad: number, military: number): PensionExclusions {
  if (!unclassified) return adult.ndPensionExclusions ?? {};
  return {
    ...(railroad > 0 && { railroad }),
    ...(military > 0 && { military }),
  };
}

function* partialClassifications(adults: readonly Adult[], workers: readonly WorkerWageBases[]): Generator<Adult[]> {
  const flags = adults.map(a => ndPensionClassification(a).unclassified);
  const wholeMax = adults.map((a, i) => (flags[i] ? Math.floor(a.annualQualifyingPension ?? 0) : 0));
  const totalWhole = wholeMax.reduce((sum, v) => sum + v, 0);
  if (totalWhole === 0) return;
  if (adults.length === 1) {
    for (let e = 1; e < totalWhole; e++) yield classifyAdults(adults, [{ military: e }]);
    return;
  }
  if (adults.length !== 2) return;
  const benefitAdj = ndWorksheetBenefitAdjustments(adults);
  const wsBase = adults.map((adult, i) => {
    const worker = workers.find(w => w.workerId === adult.id);
    const wages = worker?.federalIncomeWages ?? 0;
    const pension = adult.annualQualifyingPension ?? 0;
    const fixedRailroad = flags[i] ? 0 : (adult.ndPensionExclusions?.railroad ?? 0);
    return Math.round(decimalSum(wages, pension, -fixedRailroad, benefitAdj[i]));
  });
  const lMax = Math.min(wsBase[0], wsBase[1]);
  const [p0, p1] = wholeMax;
  for (let total = 1; total <= totalWhole; total++) {
    const e0Min = Math.max(0, total - p1);
    const e0Max = Math.min(p0, total);
    for (let e0 = e0Min; e0 <= e0Max; e0++) {
      const e1 = total - e0;
      yield classifyAdults(adults, [
        exclusionFor(adults[0], flags[0], e0, 0),
        exclusionFor(adults[1], flags[1], e1, 0),
      ]);
      yield classifyAdults(adults, [
        exclusionFor(adults[0], flags[0], 0, e0),
        exclusionFor(adults[1], flags[1], 0, e1),
      ]);
    }
    const lMin = Math.min(wsBase[0] - Math.min(p0, total), wsBase[1] - Math.min(p1, total));
    for (let lesser = lMin + 1; lesser < lMax; lesser++) {
      let r0 = 0;
      let r1 = 0;
      let m0 = 0;
      let m1 = 0;
      if (wsBase[0] >= lesser && wsBase[0] - lesser <= Math.min(p0, total)) {
        r0 = wsBase[0] - lesser;
        const rem = total - r0;
        m0 = Math.min(p0 - r0, rem);
        m1 = rem - m0;
      } else {
        r1 = wsBase[1] - lesser;
        const rem = total - r1;
        m1 = Math.min(p1 - r1, rem);
        m0 = rem - m1;
      }
      yield classifyAdults(adults, [
        exclusionFor(adults[0], flags[0], r0, m0),
        exclusionFor(adults[1], flags[1], r1, m1),
      ]);
    }
  }
}

export interface NdPensionInvariantOptions<T> {
  adults: readonly Adult[];
  workers: readonly WorkerWageBases[];
  /** Evaluate one fully classified adult list; return undefined if that classification is incomplete. */
  evaluate: (adults: Adult[]) => T | undefined;
  /** Return true when two complete outcomes agree on all observable results. */
  same: (a: T, b: T) => boolean;
  /** Return true when all corners agreeing already proves invariance across every partial exclusion. */
  skipPartial?: (baseline: T, corners: readonly T[]) => boolean;
}

/**
 * Compares `evaluate` across all admissible ND pension classifications (corners first, then partial
 * exclusions when needed). Returns `{ baseline, outcomes }` when every admissible classification
 * completes and matches `baseline`, or `undefined` when any classification is incomplete or differs.
 */
export function invariantAcrossNdPensionClassifications<T>({
  adults,
  workers,
  evaluate,
  same,
  skipPartial,
}: NdPensionInvariantOptions<T>): { baseline: T; outcomes: T[] } | undefined {
  const corners = cornerExclusions(adults);
  const baseline = evaluate(classifyAdults(adults, corners[0]));
  if (baseline === undefined) return undefined;
  const outcomes: T[] = [baseline];
  for (const combo of corners.slice(1)) {
    const next = evaluate(classifyAdults(adults, combo));
    if (next === undefined || !same(baseline, next)) return undefined;
    outcomes.push(next);
  }
  if (skipPartial?.(baseline, outcomes)) return { baseline, outcomes };
  const totalWhole = adults.reduce(
    (sum, a) => sum + (ndPensionClassification(a).unclassified ? Math.floor(a.annualQualifyingPension ?? 0) : 0),
    0,
  );
  if (totalWhole > maxNdPartialSpan) return undefined;
  for (const candidate of partialClassifications(adults, workers)) {
    const next = evaluate(candidate);
    if (next === undefined || !same(baseline, next)) return undefined;
    outcomes.push(next);
  }
  return { baseline, outcomes };
}
