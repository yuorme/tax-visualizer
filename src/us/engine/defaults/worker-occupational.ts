import type { UsScenario } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

type WorkerLevySchedule = NonNullable<
  Extract<JurisdictionData["localIncome"], { status: "available" }>["workerOccupationalSchedules"]
>["levies"][string];

/** Compute one worker's annual occupational license fee under a capped or thresholded schedule. */
export function workerLevyTax(grossAnnualWages: number, schedule: WorkerLevySchedule): number {
  if (grossAnnualWages <= 0) return 0;
  if (schedule.exemptBelowAnnualWages !== undefined && grossAnnualWages < schedule.exemptBelowAnnualWages) return 0;
  let tax = 0;
  for (const tier of schedule.tiers) {
    const base = tier.maxAnnualWages !== undefined ? Math.min(grossAnnualWages, tier.maxAnnualWages) : grossAnnualWages;
    const raw = decimalProduct(base, tier.rateFraction);
    tax = decimalSum(tax, tier.maxAnnualTax !== undefined ? Math.min(raw, tier.maxAnnualTax) : raw);
  }
  return tax;
}

/**
 * Resident-weighted statewide county or city occupational tax applying per-employee wage limits,
 * fee caps and minimum-wage exemptions to the covered levies while keeping all other levies
 * proportional to household gross wages.
 */
export function workerOccupationalTax(
  data: JurisdictionData,
  adults: UsScenario["filingUnit"]["adults"],
  rate: ResolvedInput<"percent">,
  component: "county" | "city",
): ResolvedInput<"USD/year"> | undefined {
  const local = data.localIncome;
  if (local.status !== "available" || !local.workerOccupationalSchedules) return undefined;
  if (rate.status !== "available" || rate.origin !== "Default") return undefined;
  const { population, benchmark, workerOccupationalSchedules } = local;
  if (
    population?.stateTotal.status !== "available" ||
    !population.stateTotal.value ||
    benchmark?.grossAnnualWages.status !== "available" ||
    !benchmark.grossAnnualWages.value
  ) {
    return {
      status: "missing",
      unit: "USD/year",
      reason: "Worker occupational schedules require statewide resident population and benchmark wages",
    };
  }
  const schedules = workerOccupationalSchedules.levies;
  const stateTotal = population.stateTotal.value;
  const benchmarkWages = benchmark.grossAnnualWages.value;
  const grossWages = decimalSum(...adults.map(a => a.grossAnnualWages));
  // Cache each capped levy's household total once across all areas where that levy applies.
  const cappedTotals = new Map<string, number>();
  const householdLevyTax = (levyId: string, schedule: WorkerLevySchedule) => {
    let total = cappedTotals.get(levyId);
    if (total === undefined) {
      total = 0;
      for (const adult of adults) total = decimalSum(total, workerLevyTax(adult.grossAnnualWages, schedule));
      cappedTotals.set(levyId, total);
    }
    return total;
  };
  let weighted = 0;
  for (const area of population.areas) {
    if (area.residents.status !== "available") {
      return { status: "missing", unit: "USD/year", reason: `Missing resident count for ${area.id}` };
    }
    const residents = area.residents.value;
    if (residents === 0) continue;
    for (const levy of area.levies) {
      if (levy.component !== component) continue;
      if (Object.hasOwn(schedules, levy.id)) {
        weighted += residents * householdLevyTax(levy.id, schedules[levy.id]);
      } else {
        if (levy.annualTaxAtBenchmark.status !== "available") {
          return { status: "missing", unit: "USD/year", reason: `Missing benchmark tax for ${levy.id}` };
        }
        weighted += residents * ((levy.annualTaxAtBenchmark.value * grossWages) / benchmarkWages);
      }
    }
  }
  return {
    ...rate,
    unit: "USD/year",
    value: weighted / stateTotal,
    evidence: workerOccupationalSchedules.evidence,
    assumption:
      "Resident-weighted occupational license fees computed per worker from gross wages before §125 and 401(k) deductions, applying per-employee wage limits, fee caps and exemptions where enacted.",
  };
}
