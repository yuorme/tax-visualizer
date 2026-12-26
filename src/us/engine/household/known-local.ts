import type { UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { CoverageGap } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { missingDisabilityWages } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { missingOregonService, westGrossBill } from "../state/west/bounds.ts";
import type { ScoredElection } from "./elections.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// Once 1h is fixed the sick-pay split changes only FICA wages. The local
// worksheets below use neither FICA base. Keep the actual trial lines, including
// refunds, only if the two payroll treatments agree and nothing else is open.
export function payrollLocals(scenario: UsScenario, data: JurisdictionData) {
  const { adults } = scenario.filingUnit;
  if (!["US-IA", "US-MD", "US-NY", "US-OR"].includes(data.jurisdiction) || adults.some(missingDisabilityWages)) return;
  let count = 0;
  let fixed: Result["tax"]["lines"] = [];
  const missing: CoverageGap[] = [];
  return {
    missing,
    record(result: Result) {
      count++;
      if (result.incomeTax.status === "incomplete") missing.push(...result.incomeTax.gaps);
      if (result.tax.status !== "complete" || result.incomeTax.status !== "complete") {
        fixed = [];
        return;
      }
      const refund = result.incomeTax.value.stateTaxes[0].localSupplement?.programId;
      const local = result.tax.lines.filter(l => l.category === "local-income" || l.id === refund);
      fixed =
        count === 1 ? local : fixed.filter(l => local.some(other => other.id === l.id && other.amount === l.amount));
    },
    lines(gaps: readonly CoverageGap[]) {
      if (count >= 2 && gaps.every(g => g.path === "disabilityPayrollExempt")) return fixed;
    },
  };
}

// OR-40 subtracts the exempt portion of a pension. The local wage calculation
// removes the rest. With no federal subtraction or section 68 adjustment, only
// the deduction election can then change the wage base. Compare every legal
// route, including losing elections, before keeping a local charge.
export function oregonPensionLocals(s: UsScenario, data: JurisdictionData, inputs: JurisdictionInputs) {
  if (
    data.jurisdiction !== "US-OR" ||
    !s.filingUnit.adults.some(a => (a.annualQualifyingPension && !a.orPension) || missingOregonService(a)) ||
    westGrossBill(data, s.filingUnit, inputs)
  )
    return;
  let first: ScoredElection["stateTaxes"][number] | undefined;
  let county = true,
    city = true;
  return {
    observeRoute(route: ScoredElection) {
      if (route.stateReturn.bases[0].federalTaxSubtraction || route.federal.additionalLines.section68Reduction) {
        county = city = false;
        return;
      }
      const tax = route.stateTaxes[0];
      first ??= tax;
      county &&= tax.returnLines.countyIncomeTax === first.returnLines.countyIncomeTax;
      city &&= tax.returnLines.cityIncomeTax === first.returnLines.cityIncomeTax;
    },
    known(gaps: readonly CoverageGap[]) {
      if (
        !first?.localEstimates ||
        !gaps.every(g => ["orPriorService", "orTotalService", "annualQualifyingPension"].includes(g.path))
      )
        return;
      // The unclassified filed path keeps #1203's payroll-only city line.
      return {
        tax: first,
        county,
        city: city && gaps.some(g => g.path === "orPriorService" || g.path === "orTotalService"),
      };
    },
  };
}
