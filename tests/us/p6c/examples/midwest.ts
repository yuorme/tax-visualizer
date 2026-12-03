import { federalEitcMatch } from "../../../../src/us/engine/state/credits/shared.ts";
import type { CreditRegistry } from "../../../../src/us/engine/state/credits/types.ts";

/** Interface example only. #467 owns real MI/OH eligibility and ordering. */
export const credits: CreditRegistry = { "federal-eitc-match": federalEitcMatch };
export const jurisdictions = ["US-MI", "US-OH"] as const;
