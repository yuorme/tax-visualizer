import { federalLines, percentage } from "../../../../src/us/engine/state/credits/shared.ts";
import type { CreditRegistry } from "../../../../src/us/engine/state/credits/types.ts";

/** Review's married-filer example only. #466 owns complete Maryland eligibility and elections. */
export const credits: CreditRegistry = {
  "md-eitc-reconciliation-v1": {
    components: [
      {
        id: "nonrefundable",
        order: 10,
        scope: "filing-unit",
        // The collector's named nonrefundable/refundable percentage fields describe distinct components.
        refundability: program => {
          percentage(program.params, "nonrefundable-federal-percent");
          return false;
        },
        calculate: ({ input }, { params }) => ({
          amount: federalLines(input).earnedIncomeCredit * percentage(params, "nonrefundable-federal-percent"),
        }),
      },
      {
        id: "refundable",
        order: 110,
        scope: "filing-unit",
        refundability: program => {
          percentage(program.params, "refundable-federal-percent");
          return true;
        },
        calculate: ({ input }, { params }) => ({
          amount: Math.max(
            0,
            federalLines(input).earnedIncomeCredit * percentage(params, "refundable-federal-percent") -
              input.schedule.taxBeforeCredits,
          ),
        }),
      },
    ],
  },
};
export const jurisdictions = ["US-MD"] as const;
