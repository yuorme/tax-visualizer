import type { CreditInput, CreditRegistry } from "../../types.ts";

/** #463 owns West additions; CA pilot formulas are registered separately. */
export const credits: CreditRegistry = {};

/** Add jurisdictions only after this region implements and verifies all in-scope credit programs. */
export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [];
