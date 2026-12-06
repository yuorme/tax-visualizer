import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { FederalReturnLines, WorkerWageBases } from "../../../../../contracts/stages.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { form2441 } from "../../../../federal/care.ts";
import { CoverageError, number, program } from "../../../../federal/parameters.ts";

const issue = "https://github.com/yuorme/tax-visualizer/issues/700";

/** The NJ taxable portion and first W-2 are lower bounds on the household exclusion. */
export function njCareTotals(unit: FilingUnit, federal: FederalData) {
  const total = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  const first = unit.njFirstWorkerExcludedCareBenefits;
  const taxable = unit.njTaxableCareBenefits;
  if (total !== undefined || (taxable === undefined && first === undefined)) return;
  const plan = program(federal, "incomeTax", "us-federal-dependent-care-fsa-v1", unit.filingStatus);
  const limit = number(plan.params, "annual-exclusion-limit", "USD/year");
  const minimum = Math.max(taxable ?? 0, first ?? 0);
  const maximum = unit.adults.length === 1 && first !== undefined ? Math.min(first, limit) : limit;
  if (minimum > maximum)
    throw new CoverageError(
      "excludedDependentCareBenefits",
      `Reconcile the NJ benefits with the federal exclusion. See ${issue}.`,
    );
  return { minimum, maximum };
}

function withTotal(unit: FilingUnit, total: number): FilingUnit {
  return unit.paScheduleDC
    ? { ...unit, paScheduleDC: { ...unit.paScheduleDC, excludedDependentCareBenefits: total } }
    : { ...unit, dependentCare: { persons: [], ...unit.dependentCare, excludedDependentCareBenefits: total } };
}

/** Only a household comparison synthesizes Form 2441. Standalone state stages consume the filed return. */
export function njCareComparison(unit: FilingUnit, federal: FederalData) {
  const bounds = njCareTotals(unit, federal);
  if (!bounds) return;
  if (unit.njTaxableCareBenefits === undefined && bounds.maximum > 0)
    throw new CoverageError(
      "nj-gross-income-wage-base",
      `Enter the NJ-taxable portion of excluded care benefits. See ${issue}.`,
    );
  const minimum = withTotal(unit, bounds.minimum);
  return {
    minimum,
    check(lines: FederalReturnLines, workers: readonly WorkerWageBases[]) {
      if (bounds.minimum === bounds.maximum || !lines.additionalLines.dependentCareCredit) return;
      const other = form2441(
        withTotal(unit, bounds.maximum),
        workers,
        lines.adjustedGrossIncome,
        lines.taxBeforeCredits,
        federal,
      );
      if (other?.dependentCareCredit !== lines.additionalLines.dependentCareCredit)
        throw new CoverageError(
          "excludedDependentCareBenefits",
          `Enter the federal exclusion for Form 2441 and NJ Worksheet J. See ${issue}.`,
        );
    },
  };
}
