import type { StateBaseRegistry } from "../../types.ts";
import { delawareRule, florida, georgia, maryland, northCarolina, southCarolina, westVirginia } from "./rules.ts";
import { virginiaRule } from "./virginia.ts";

/** #461 adds South Atlantic rules here; the DC pilot is already registered. */
export const rules: StateBaseRegistry = {
  "de-resident-base-v1": delawareRule,
  "fl-no-income-base-v1": florida,
  "ga-resident-base-v1": georgia,
  "ga-resident-base-v2": georgia,
  "ga-retirement-earned-income-exclusion-v1": "component",
  "md-resident-base-v1": maryland,
  "md-dependent-care-subtraction-v1": "component",
  "md-dependent-care-subtraction-v2": "component",
  "nc-resident-base-v1": northCarolina,
  "nc-resident-base-v2": northCarolina,
  "sc-agi-sciad-base-v1": southCarolina,
  "sc-agi-sciad-base-v2": southCarolina,
  "sc-agi-sciad-base-v3": southCarolina,
  "sc-special-needs-adoption-deduction-v1": "component",
  "va-resident-base-v1": virginiaRule,
  "va-dependent-care-deduction-v1": "component",
  "va-dependent-care-deduction-v2": "component",
  "va-foster-care-deduction-v1": "component",
  "wv-resident-base-v1": westVirginia,
  "wv-low-income-earned-income-exclusion-v1": "component",
};

export const coverageLimits = {
  "md-dependent-care-subtraction-v1":
    "Qualifying employment-related care expenses and federal care eligibility absent.",
  "sc-special-needs-adoption-deduction-v1": "Agency certification and special-needs adoption facts absent.",
  "va-dependent-care-deduction-v1": "Actual qualifying care expenses and provider facts absent.",
  "va-foster-care-deduction-v1": "Permanent foster-care eligibility absent.",
} as const;
