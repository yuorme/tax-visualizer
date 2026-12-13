import type { CreditInput, CreditRegistry } from "../../types.ts";
import { careCredits } from "./care.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { maineCare } from "./maine-care.ts";
import { massachusettsFamily } from "./massachusetts-family.ts";
import { pennsylvaniaCredits } from "./pennsylvania.ts";
import { rhodeIslandCare } from "./rhode-island-care.ts";
import { vermontCredits } from "./vermont.ts";

export { newJerseyPropertyCredit } from "./housing.ts";

/** NY pilot formulas are registered separately. */
export const credits: CreditRegistry = {
  ...incomeCredits,
  "ma-child-family-2026": massachusettsFamily,
  ...careCredits,
  ...maineCare,
  "ri-schedule-i-care-v1": rhodeIslandCare,
  ...housingCredits,
  ...pennsylvaniaCredits,
  ...vermontCredits,
};

/** NH and VT owner relief require town facts for potentially eligible homeowners. */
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
