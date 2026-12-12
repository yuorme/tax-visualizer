import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine, filedCareUpperBound, reportedCareCredit } from "../../form-2441-match.ts";
import { federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { careRoom } from "./care-room.ts";

export const kentuckyCare: CreditComponentDefinition = {
  order: 40,
  scope: "state-unit",
  calculate: (env, { params }) => {
    const claimed = reportedCareCredit(env.input);
    if (claimed === 0) return { amount: 0 };
    const room = careRoom(env);
    if (!room.total) return { amount: 0 };
    const rate = percentage(params, "federal-credit-percent");
    const federal = federalLines(env.input);
    // A known tentative amount determines the allowed line after the federal liability cap.
    if (claimed === undefined && federal.additionalLines.careTentativeCredit === undefined) {
      const upper = filedCareUpperBound(env);
      if (Math.min(room.total, roundProduct(upper, rate)) <= number(params, "missing-facts-tolerance", "USD/year"))
        return { amount: 0 };
    }
    const award = roundProduct(claimed ?? federalCareLine(env, "dependentCareCredit", 669), rate);
    return { amount: room.allocate(award) };
  },
};
