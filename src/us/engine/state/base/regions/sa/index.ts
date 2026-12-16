import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import type { Covered } from "../../../../../contracts/values.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError } from "../../shared.ts";
import type { StateBaseFormula, StateBaseRegistry } from "../../types.ts";
import { retirementGap } from "./retirement.ts";
import { delawareRule, florida, georgia, maryland, northCarolina, southCarolina, westVirginia } from "./rules.ts";
import { virginiaRule } from "./virginia.ts";

function withRetirementBounds(rule: StateBaseFormula): StateBaseFormula {
  return context => {
    const { input, options } = context;
    const gap = retirementGap(input.filingUnit, input.data, input.jurisdictionInputs);
    if (gap) {
      // Fixed federal lines have no SALT feedback. Compare the actual schedule after credits.
      // Household calls already carry a bound and price the full election outside this stage.
      const credit = createStateCreditCalculator({ federalData: options.federalData });
      function value<T>(outcome: Covered<T>) {
        if (outcome.status === "complete") return outcome.value;
        const [problem] = outcome.gaps;
        throw new CoverageError(problem.path, problem.reason);
      }
      const price = (saRetirementBound: "ordinary" | "maximum") => {
        const variant = { ...input, jurisdictionInputs: { ...input.jurisdictionInputs, saRetirementBound } };
        const bases = rule({ ...context, input: variant });
        const [base] = bases;
        const schedule = value(calculateStateSchedule({ ...variant, base }));
        return { bases, tax: value(credit({ ...variant, base, schedule })).netIncomeTax };
      };
      const common = price("ordinary");
      if (Math.abs(common.tax - price("maximum").tax) > materiality.annualTaxUsd)
        throw new CoverageError(gap.path, gap.reason);
      return common.bases;
    }
    return rule(context);
  };
}

/** #461 adds South Atlantic rules here; the DC pilot is already registered. */
export const rules: StateBaseRegistry = {
  "de-resident-base-v1": delawareRule,
  "de-resident-base-v2": delawareRule,
  "fl-no-income-base-v1": florida,
  "ga-resident-base-v1": georgia,
  "ga-resident-base-v2": withRetirementBounds(georgia),
  "ga-retirement-earned-income-exclusion-v1": "component",
  "md-resident-base-v1": maryland,
  "md-resident-base-v2": maryland,
  "md-dependent-care-subtraction-v1": "component",
  "md-dependent-care-subtraction-v2": "component",
  "nc-resident-base-v1": northCarolina,
  "nc-resident-base-v2": withRetirementBounds(northCarolina),
  "sc-agi-sciad-base-v1": southCarolina,
  "sc-agi-sciad-base-v2": southCarolina,
  "sc-agi-sciad-base-v3": withRetirementBounds(southCarolina),
  "sc-special-needs-adoption-deduction-v1": "component",
  "va-resident-base-v1": virginiaRule,
  "va-resident-base-v2": virginiaRule,
  "va-dependent-care-deduction-v1": "component",
  "va-dependent-care-deduction-v2": "component",
  "va-foster-care-deduction-v1": "component",
  "wv-resident-base-v1": westVirginia,
  "wv-resident-base-v2": westVirginia,
  "wv-low-income-earned-income-exclusion-v1": "component",
};

export const coverageLimits = {
  "md-dependent-care-subtraction-v1":
    "Qualifying employment-related care expenses and federal care eligibility absent.",
  "sc-special-needs-adoption-deduction-v1": "Agency certification and special-needs adoption facts absent.",
  "va-dependent-care-deduction-v1": "Actual qualifying care expenses and provider facts absent.",
  "va-foster-care-deduction-v1": "Permanent foster-care eligibility absent.",
} as const;
