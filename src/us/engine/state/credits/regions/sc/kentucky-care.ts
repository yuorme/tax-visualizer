import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine } from "../../form-2441-match.ts";
import { percentage } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { careRoom } from "./care-room.ts";

export const kentuckyCare: CreditComponentDefinition = {
  order: 40,
  scope: "state-unit",
  calculate: (env, { params }) => {
    if (env.input.filingUnit.paScheduleDC?.receivedFederalCredit === false) return { amount: 0 };
    const room = careRoom(env);
    if (!room.total) return { amount: 0 };
    const award = roundProduct(
      federalCareLine(env, "dependentCareCredit", 669),
      percentage(params, "federal-credit-percent"),
    );
    return { amount: room.allocate(award) };
  },
};
