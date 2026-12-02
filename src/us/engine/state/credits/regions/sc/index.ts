import type { CreditInput, CreditRegistry } from "../../types.ts";

/** #464 owns South Central additions. */
export const credits: CreditRegistry = {};

/** Add jurisdictions only after this region implements and verifies all in-scope credit programs. */
export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [];
