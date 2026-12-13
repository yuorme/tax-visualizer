import { checkClaimedCareRange } from "../../claimed-care.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { matchedCare } from "../sa/care.ts";

/** RI-1040 Schedule I lines 19–22. §44-30-2.6(c)(3)(F)(I)(g) matches the allowable federal credit. */
export const rhodeIslandCare: CreditComponentDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate(env, { params }) {
    const [low, high] = matchedCare(env, params, "allowable");
    const tax = env.input.schedule.taxBeforeCredits;
    checkClaimedCareRange(Math.min(low, tax), Math.min(high, tax), params);
    return { amount: Math.min(low, tax) };
  },
};
