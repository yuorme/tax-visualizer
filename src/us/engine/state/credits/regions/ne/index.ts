import type { CreditInput, CreditRegistry } from "../../types.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";

export { newJerseyPropertyCredit } from "./housing.ts";

/** NY pilot formulas are registered separately. */
export const credits: CreditRegistry = { ...incomeCredits, ...housingCredits };

/** NH/VT town-specific owner relief and NJ's pending election have explicit coverage gaps. */
export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [
  "US-CT",
  "US-MA",
  "US-ME",
  "US-NH",
  "US-NJ",
  "US-PA",
  "US-RI",
  "US-VT",
];
