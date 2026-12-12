import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { CoverageGap } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { group, number } from "../../../../federal/parameters.ts";

/** Spouses can split the taxable W-2 benefit. AR's stepped tables and rounded itemized allocations make
 * intermediate splits relevant. Try the endpoints first so a material difference stops the search early. */
export function careElectionOutcome<T extends { score: number }>(
  unit: FilingUnit,
  data: JurisdictionData,
  price: (unit: FilingUnit) => T | undefined,
): T | undefined {
  const base = data.incomeTax.base;
  const credits = data.incomeTax.credits;
  if (credits.status !== "available") return;
  if (data.jurisdiction === "US-LA") {
    const rule = credits.programs.find(p => p.program === "la-workforce-child-care-v1");
    if (!rule) return;
    const rates = group(rule.params["stars-to-multiplier"], "stars-to-multiplier");
    const highest = Math.max(...Object.keys(rates).map(key => Number(key.slice("stars-".length))));
    const [ordinary, maximum] = [0, highest].map(stars =>
      price({
        ...unit,
        dependents: unit.dependents.map(child => ({
          ...child,
          laCertifiedCareStars: child.laCertifiedCareStars ?? stars,
        })),
      }),
    );
    if (
      ordinary &&
      maximum &&
      Math.abs(ordinary.score - maximum.score) <= number(rule.params, "missing-facts-tolerance", "USD/year")
    )
      return ordinary;
    return;
  }
  const baseRule =
    base.status === "available" && base.programs.find(p => p.program === "ar-deduction-election-care-v1");
  const rule = credits.programs.find(p => p.program === "ar-dependent-care-v1");
  if (!rule || !baseRule) return;
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const addition = Math.max(0, excluded - number(baseRule.params, "care-exclusion-limit", "USD/year"));
  const limit = number(rule.params, "missing-facts-tolerance", "USD/year");
  const form = unit.ar2441;
  if (form?.firstSpouseWageAddition !== undefined && form.firstSpouseWageAddition > addition) return;
  const unknownSplit = addition > 0 && unit.adults.length > 1 && form?.firstSpouseWageAddition === undefined;
  const primaryShare = unknownSplit ? addition : form?.firstSpouseWageAddition;
  const young = unit.dependents.some(d => d.age <= number(rule.params, "early-childhood-age-through", "years") + 1);
  const attendances = form?.attendance
    ? [form.attendance]
    : [{ approvedDays: 0, otherDays: 1 }, ...(young ? [{ approvedDays: 1, otherDays: 0 }] : [])];
  // Daily proration moves dollars between refundable and ordinary at a fixed total, so the extrema suffice.
  let defaultReturn: T | undefined;
  let low = Infinity;
  let high = -Infinity;
  function check(firstSpouseWageAddition: number | undefined) {
    for (const attendance of attendances) {
      const result = price({ ...unit, ar2441: { attendance, firstSpouseWageAddition } });
      if (!result) return false;
      defaultReturn ??= result;
      low = Math.min(low, result.score);
      high = Math.max(high, result.score);
      if (high - low > limit) return false;
    }
    return true;
  }
  if (!check(primaryShare)) return;
  if (unknownSplit) {
    if (!check(0)) return;
    // Visit coarse splits first so an interior material difference can end the search early.
    // Success still requires every whole-dollar split, even when the endpoints agree.
    const end = Math.ceil(addition);
    for (let stride = 2 ** Math.floor(Math.log2(end)); stride >= 1; stride /= 2)
      for (let share = stride; share < end; share += 2 * stride) if (!check(share)) return;
  }
  return defaultReturn;
}

export const isSouthCentralCareGap = (gap: CoverageGap) =>
  ["ar2441.firstSpouseWageAddition", "ar2441.attendance", "laCertifiedCareStars"].includes(gap.path);
