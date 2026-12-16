import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange, claimedCareRange } from "../../claimed-care.ts";
import { percentage } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { westVirginiaProperty } from "./rules.ts";
import { propertyAwards } from "./west-virginia-property.ts";

export const westVirginiaCare: CreditComponentDefinition = {
  order: 40,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const [low, high] = claimedCareRange(env, params);
    const rate = percentage(params, "federal-credit-percent");
    const amount = roundProduct(low, rate);
    if (low !== high) {
      const room = Math.max(0, env.input.schedule.taxBeforeCredits - (env.applied.get("wv-family-tax-credit-v1") ?? 0));
      const housing = env.input.data.housingCredits;
      const rule =
        housing.status === "available" &&
        housing.programs.find(
          p =>
            p.program === "wv-homestead-excess-property-tax-credit-v2" ||
            p.program === "wv-homestead-excess-property-tax-credit-v1",
        );
      // A further dollar of care can unlock the minimum homestead refund. Compare both complete offsets.
      const offset = (care: number) => {
        const used = Math.min(room, care);
        if (!rule) return used;
        const applied = new Map(env.applied).set("wv-dependent-care-v1", used);
        if (rule.program === "wv-homestead-excess-property-tax-credit-v2") {
          const awards = propertyAwards({ ...env, applied });
          return used + awards.senior + awards.excess;
        }
        return used + westVirginiaProperty.calculate({ ...env, applied }, rule).amount;
      };
      checkClaimedCareRange(offset(amount), offset(roundProduct(high, rate)), params);
    }
    return { amount };
  },
};
