import { z } from "zod";
import { count, number, requireThat } from "./shared.ts";

export const bounds = {
  incomeFrom: count,
  incomeThrough: count.nullable(),
  familySizeFrom: count.positive(),
  familySizeThrough: count.positive().nullable(),
};
export const boundsSchema = z.strictObject(bounds);
export const rowSchema = z.strictObject({ ...bounds, value: number });
export type Bounds = z.infer<typeof boundsSchema>;

export function cellKey(b: Bounds) {
  return [b.incomeFrom, b.incomeThrough, b.familySizeFrom, b.familySizeThrough].join(":");
}

export function sortCells<T extends Bounds>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.incomeFrom - b.incomeFrom || a.familySizeFrom - b.familySizeFrom);
}

// The P3 contract uses inclusive whole-dollar bounds. CE income is floored before matching.
export function contains(b: Bounds, income: number, familySize: number) {
  return (
    income >= b.incomeFrom &&
    income <= (b.incomeThrough ?? Infinity) &&
    familySize >= b.familySizeFrom &&
    familySize <= (b.familySizeThrough ?? Infinity)
  );
}

export function orderedBounds(b: Bounds) {
  requireThat(b.incomeThrough === null || b.incomeThrough >= b.incomeFrom, "income bounds reversed");
  requireThat(b.familySizeThrough === null || b.familySizeThrough >= b.familySizeFrom, "family-size bounds reversed");
}
