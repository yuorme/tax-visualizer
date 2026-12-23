import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import { CoverageError } from "../../shared.ts";

/**
 * Trial answer to who paid for care, in dollars of Form 502 line 14 above its lowest possible amount.
 * Zero charges all care to the lower earner. Infinity uses the split that leaves the largest subtraction.
 */
export type CarePayerInputs = JurisdictionInputs & { mdTwoIncomeOffset?: number };

export function carePayerGap() {
  return new CoverageError(
    "mdDependentCarePayer",
    "Worksheet 13D requires each spouse's share of care expenses (https://github.com/yuorme/tax-visualizer/issues/669).",
  );
}

/**
 * Price both ends of a whole-dollar range, then every step between results that differ. The priced amounts
 * must be constant between two equal keys. Returns one key covering both ends, for use in an outer scan.
 */
export function scanSteps(last: number, price: (step: number) => string): string {
  const first = price(0);
  if (last <= 0) return first;
  const end = price(last);
  const pending: [number, string, number, string][] = [[0, first, last, end]];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const [from, left, to, right] = next;
    if (left === right || to - from <= 1) continue;
    const middle = Math.floor((from + to) / 2);
    const key = price(middle);
    pending.push([from, left, middle, key], [middle, key, to, right]);
  }
  return `${first}|${end}`;
}
