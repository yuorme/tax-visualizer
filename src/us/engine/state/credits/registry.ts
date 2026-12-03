import { californiaCredits } from "./ca.ts";
import { districtCredits } from "./dc.ts";
import { newYorkCredits } from "./ny.ts";
import * as midwest from "./regions/mw/index.ts";
import * as northeast from "./regions/ne/index.ts";
import * as southAtlantic from "./regions/sa/index.ts";
import * as southCentral from "./regions/sc/index.ts";
import * as west from "./regions/w/index.ts";
import { federalEitcCredit, verifiedZeroCredit } from "./shared.ts";
import type { CreditRegistry } from "./types.ts";

/** Duplicate formula IDs fail during registration instead of silently overriding another region. */
export function combineCreditRegistries(...registries: readonly CreditRegistry[]): CreditRegistry {
  const result: Record<string, CreditRegistry[string]> = {};
  for (const registry of registries) {
    for (const [id, definition] of Object.entries(registry)) {
      if (Object.hasOwn(result, id)) throw new Error(`Duplicate state credit formula: ${id}`);
      result[id] = definition;
    }
  }
  return Object.freeze(result);
}

export const stateCreditRegistry = combineCreditRegistries(
  { "us-state-federal-eitc-v1": federalEitcCredit, "verified-zero": verifiedZeroCredit },
  californiaCredits,
  newYorkCredits,
  districtCredits,
  west.credits,
  southCentral.credits,
  northeast.credits,
  southAtlantic.credits,
  midwest.credits,
);

export const stateCreditJurisdictions = [
  ...new Set([
    "US-CA",
    "US-TX",
    "US-NY",
    "US-DC",
    ...west.jurisdictions,
    ...southCentral.jurisdictions,
    ...northeast.jurisdictions,
    ...southAtlantic.jurisdictions,
    ...midwest.jurisdictions,
  ]),
];
