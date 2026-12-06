import type { FilingUnit } from "../../contracts/household.ts";
import { CoverageError } from "../federal/parameters.ts";
import { decimalSum } from "../wage-arithmetic.ts";

/** The same classification supplies ND-1 lines 8, 9 and 14 and both columns on the marriage worksheet. */
export function ndPensionExclusions(adult: FilingUnit["adults"][number]) {
  const pension = adult.annualQualifyingPension ?? 0;
  const excluded = adult.ndPensionExclusions;
  if (pension && !excluded)
    throw new CoverageError("annualQualifyingPension", `Classify ${adult.id}'s ND-1 pension exclusions (#703)`);
  if (excluded && decimalSum(excluded.railroad ?? 0, excluded.peaceOfficer ?? 0, excluded.military ?? 0) > pension)
    throw new CoverageError("ndPensionExclusions", `Exclusions exceed ${adult.id}'s taxable pension (#703)`);
  return excluded ?? {};
}
