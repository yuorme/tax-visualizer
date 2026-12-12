import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange, claimedCareRange } from "../../claimed-care.ts";
import { CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";

export const mississippiCare: CreditComponentDefinition = {
  order: 40,
  scope: "state-unit",
  calculate: (env, { params }) => {
    const { input } = env;
    if (Math.round(federalLines(input).adjustedGrossIncome) > number(params, "federal-agi-maximum", "USD/year"))
      return { amount: 0 };
    const [low, high] = claimedCareRange(env, params);
    if (!high) return { amount: 0 };
    const rate = percentage(params, "federal-credit-percent");
    const award = roundProduct(low, rate);
    const own = input.schedule.taxBeforeCredits;
    const split = input.base.adultIds.length < input.filingUnit.adults.length;
    const other = split && env.selectedUnits?.find(unit => unit.base.unitId !== input.base.unitId);
    if (split && !other)
      throw new CoverageError("selectedUnits", "Mississippi Form 80-105 requires both spouse columns for code 44.");
    const otherTax = other ? other.schedule.taxBeforeCredits : 0;
    const room = own + otherTax;
    checkClaimedCareRange(Math.min(room, award), Math.min(room, roundProduct(high, rate)), params);
    // Form 80-105 sums the column taxes on line 17 before applying code 44 once.
    if (!split) return { amount: award };
    const primary = input.base.adultIds.includes(input.filingUnit.adults[0].id);
    return { amount: primary ? Math.min(award, own) : Math.max(0, award - otherTax) };
  },
};
