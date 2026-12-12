import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange, claimedCareRange } from "../../claimed-care.ts";
import { federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";

export const oklahomaChildOrCare: CreditComponentDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { input } = env;
    const federal = federalLines(input);
    const agi = Math.round(federal.adjustedGrossIncome);
    if (agi <= 0 || agi > number(params, "federal-agi-maximum", "USD/year")) return { amount: 0 };
    const stateAgi = Math.max(0, Math.min(agi, Math.round(input.base.adjustedGrossIncome)));
    const child = roundProduct(
      federal.childTaxCredit + federal.additionalChildTaxCredit,
      percentage(params, "federal-child-credit-percent"),
    );
    const rate = percentage(params, "federal-care-credit-percent");
    const award = (care: number) => roundShare(Math.max(child, roundProduct(care, rate)), stateAgi, agi);
    const [low, high] = claimedCareRange(env, params);
    const amount = award(low);
    const room = input.schedule.taxBeforeCredits;
    checkClaimedCareRange(Math.min(room, amount), Math.min(room, award(high)), params);
    return { amount };
  },
};
