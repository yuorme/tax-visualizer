import type { Fields } from "../../../../federal/parameters.ts";
import { roundPercent, roundShare } from "../../../federal-deduction/rounding.ts";
import { number, positive, rows } from "../../shared.ts";

/** ARM 42.19.206: rounded tier rates, then separately rounded eligible/excess effective rates. */
export function ptapBenefit(value: number, bill: number, reduction: number, p: Fields): number {
  if (value <= 0 || bill <= 0) return 0;
  const scale = 1 / positive(p, "effective-rate-rounding-increment", "fraction");
  const tiers = rows(p["taxable-value-tiers"], "taxable-value-tiers");
  const remainingPercent = 100 - roundPercent(reduction, 1);
  function effectiveRateUnits(low: number, high: number, percent: number): number {
    if (high <= low) return 0;
    let taxableValue = 0;
    for (let i = 0; i < tiers.length; i++) {
      const from = Math.max(low, number(tiers[i], "from", "USD"));
      const through = Math.min(high, i + 1 < tiers.length ? number(tiers[i + 1], "from", "USD") : high);
      if (through <= from) continue;
      const rateUnits = roundShare(number(tiers[i], "rate", "fraction"), percent * scale, 100);
      taxableValue += roundShare(through - from, rateUnits, scale);
    }
    return roundShare(taxableValue, scale, high - low);
  }
  const eligible = Math.min(value, number(p, "value-limit", "USD"));
  const baseline = value * effectiveRateUnits(0, value, 100);
  if (baseline <= 0) return 0;
  const reduced =
    eligible * effectiveRateUnits(0, eligible, remainingPercent) +
    (value - eligible) * effectiveRateUnits(eligible, value, 100);
  // Infer parcel millage from the supplied bill and its unreduced taxable value. The scale cancels in this ratio.
  return Math.min(bill, Math.max(0, (bill * (baseline - reduced)) / baseline));
}
