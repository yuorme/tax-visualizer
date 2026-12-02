import { CoverageError } from "../../federal/parameters.ts";

/** Use the datum's decimal spelling, so a worksheet tie is not nudged down by binary multiplication. */
function fraction(value: number): [bigint, bigint] {
  if (!Number.isFinite(value) || value < 0) {
    throw new CoverageError("worksheet", "Expected a finite nonnegative worksheet amount or ratio");
  }
  const [coefficient, exponent = "0"] = value.toString().split("e");
  const [integer, decimals = ""] = coefficient.split(".");
  const places = decimals.length - Number(exponent);
  return [BigInt(integer + decimals) * 10n ** BigInt(Math.max(0, -places)), 10n ** BigInt(Math.max(0, places))];
}

function halfUp(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) throw new CoverageError("worksheet", "Expected a positive worksheet denominator");
  const rounded = Number((numerator * 2n + denominator) / (denominator * 2n));
  if (!Number.isSafeInteger(rounded)) throw new CoverageError("worksheet", "Worksheet amount exceeds safe integers");
  return rounded;
}

export function roundProduct(amount: number, rate: number): number {
  const [a, aScale] = fraction(amount);
  const [b, bScale] = fraction(rate);
  return halfUp(a * b, aScale * bScale);
}

/** Keep the allocation ratio exact until the separately entered worksheet amount is rounded. */
export function roundShare(amount: number, numerator: number, denominator: number): number {
  const [a, aScale] = fraction(amount);
  const [b, bScale] = fraction(numerator);
  const [c, cScale] = fraction(denominator);
  return halfUp(a * b * cScale, aScale * bScale * c);
}

/** Whole percent is a unit conversion, independent of any statutory tax rate. */
export function roundPercent(numerator: number, denominator: number): number {
  const [a, aScale] = fraction(numerator);
  const [b, bScale] = fraction(denominator);
  return halfUp(a * bScale * 100n, aScale * b);
}
