import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Jurisdiction } from "../../../../../contracts/values.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { CoverageError, excess, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

type Adult = FilingUnit["adults"][number];

export const retirementBases = new Set(["ga-resident-base-v2", "nc-resident-base-v2", "sc-agi-sciad-base-v3"]);

export function pensionType(a: Adult, state: Jurisdiction) {
  if (state === "US-GA") return a.gaPension;
  if (state === "US-NC") return a.ncPension;
  if (state === "US-SC") return a.scPension;
}

// State age tests use the year the birthday occurs. The federal January 1 convention
// affects federal deductions, none of which flow through these AGI starting points.
export function retirement({ input, program }: BaseRuleContext, wages?: { minimumAge: number; cap: number }) {
  const state = input.data.jurisdiction;
  const p = program.params;
  const facts = input.jurisdictionInputs;
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const lines: Record<string, number> = { taxableBenefitsExcluded: benefits };
  let total = benefits;
  for (const adult of input.filingUnit.adults) {
    const pension = Math.round(adult.annualQualifyingPension ?? 0);
    const classification = pensionType(adult, state);
    if (pension && !classification && !facts.ordinaryPrivatePension)
      throw new CoverageError("annualQualifyingPension", "Classify each recipient's pension (#696)");
    const type = classification ?? (facts.pensionFullyExempt ? "railroad" : "ordinary");
    const exempt = type === "railroad" || type === "exempt" || type === "veteran-survivor";
    const own = exempt ? 0 : pension;
    const add = (name: string, value: number) => {
      lines[`${name}:${adult.id}`] = value;
      total += value;
    };
    if (exempt) add("exemptPension", pension);
    if (state === "US-NC") {
      if (type === "bailey" || type === "military") add("exemptPension", own);
      continue;
    }
    const senior = adult.age >= number(p, "senior-age", "years");
    const limit = number(p, senior ? "senior-retirement-limit" : "retirement-limit", "USD/year");
    if (wages) {
      const wage = Math.round(input.workers.find(w => w.workerId === adult.id)?.federalIncomeWages ?? 0);
      if (adult.age >= wages.minimumAge) {
        const earned = Math.min(wage, wages.cap);
        lines.retirementEarnedIncomeExclusion = (lines.retirementEarnedIncomeExclusion ?? 0) + earned;
        add("retirementExclusion", Math.min(limit, earned + own));
      } else if (type === "military") {
        const basic = number(p, "military-exclusion", "USD/year");
        add("militaryRetirement", Math.min(own, basic + (wage > basic ? basic : 0)));
      }
      continue;
    }
    // SC Schedule ADJ g-3/h-3 do not offset the recipient's own age deduction.
    const survivor = type === "survivor" || type === "survivor-senior";
    if (survivor) {
      const cap = number(p, type === "survivor-senior" ? "senior-retirement-limit" : "retirement-limit", "USD/year");
      add("survivorRetirement", Math.min(pension, cap));
    }
    const military = type === "military" ? own : Math.round(adult.scMilitaryPortion ?? 0);
    const general = survivor ? 0 : Math.min(own - military, excess(limit, military));
    add("militaryRetirement", military);
    add("generalRetirement", general);
    add("ageDeduction", senior ? excess(number(p, "age-deduction", "USD/year"), general + military) : 0);
  }
  return { total, lines };
}
