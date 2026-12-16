import type { CreditInput, CreditRegistry } from "../../types.ts";
import { careCredits } from "./care.ts";
import { ctRenter, riProperty } from "./ct-ri.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { maineCare } from "./maine-care.ts";
import { massachusettsFamily } from "./massachusetts-family.ts";
import { pennsylvaniaCredits } from "./pennsylvania.ts";
import { rhodeIslandCare } from "./rhode-island-care.ts";
import { circuitBreaker } from "./seniors.ts";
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
  "ct-renter-grant-v1": ctRenter,
  "ri-1040h-v1": riProperty,
  ...pennsylvaniaCredits,
  ...vermontCredits,
  "me-earned-income-v2": incomeCredits["me-earned-income"],
  "me-property-fairness-v2": housingCredits["me-property-fairness"],
  "me-sales-fairness-v2": incomeCredits["me-sales-fairness"],
  "ma-senior-circuit-breaker-v1": circuitBreaker,
  "vt-owner-property-credit-v2": vermontCredits["vt-owner-property-credit"],
  "vt-renter-credit-v2": vermontCredits["vt-renter-credit"],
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
