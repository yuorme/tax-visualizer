import type { UsScenario } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

type WorkerLevySchedule = NonNullable<
  Extract<JurisdictionData["localIncome"], { status: "available" }>["workerOccupationalSchedules"]
>["levies"][string];

type Worker = Pick<UsScenario["filingUnit"]["adults"][number], "grossAnnualWages" | "age" | "januaryFirstBirthday">;

/** Net annual charge assuming the worker claims any available wage refund. */
export function workerLevyTax(worker: Worker, schedule: WorkerLevySchedule): number {
  const { grossAnnualWages, age, januaryFirstBirthday } = worker;
  if (grossAnnualWages < (schedule.exemptBelowAnnualWages ?? 0)) return 0;
  const relief = schedule.seniorExemption;
  // Local ordinances use actual age. A January 1 birthday has already occurred at year start.
  const ageAtTest = relief?.ageAt === "year-start" && !januaryFirstBirthday ? age - 1 : age;
  let wages = grossAnnualWages;
  if (relief && ageAtTest >= relief.minimumAge) {
    if (relief.exemptWages === "all") return 0;
    wages = Math.max(0, decimalSum(wages, -relief.exemptWages));
  }
  return decimalSum(
    ...schedule.tiers.map(({ rateFraction, maxAnnualWages = Infinity, maxAnnualTax }) => {
      // At the wage ceiling use the published cent maximum, which may round either way.
      if (wages >= maxAnnualWages && maxAnnualTax !== undefined) return maxAnnualTax;
      return Math.min(decimalProduct(Math.min(wages, maxAnnualWages), rateFraction), maxAnnualTax ?? Infinity);
    }),
  );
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
  const stateTotal = population.stateTotal.value;
  const benchmarkWages = benchmark.grossAnnualWages.value;
  const grossWages = decimalSum(...adults.map(a => a.grossAnnualWages));
  // Cache each capped levy's household total once across all areas where that levy applies.
  const cappedTotals = new Map<string, number>();
  let weighted = 0;
  for (const area of population.areas) {
    if (area.residents.status !== "available") {
      return { status: "missing", unit: "USD/year", reason: `Missing resident count for ${area.id}` };
    }
    const residents = area.residents.value;
    if (residents === 0) continue;
    for (const levy of area.levies) {
      if (levy.component !== component) continue;
      const schedule = workerOccupationalSchedules.levies[levy.id];
      if (
        schedule &&
        Object.hasOwn(workerOccupationalSchedules.levies, levy.id) &&
        !schedule.excludedAreaIds?.includes(area.id)
      ) {
        const tax = cappedTotals.get(levy.id) ?? decimalSum(...adults.map(a => workerLevyTax(a, schedule)));
        cappedTotals.set(levy.id, tax);
        weighted += residents * tax;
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
    evidence: {
      ...workerOccupationalSchedules.evidence,
      sources: [...new Set([...rate.evidence.sources, ...workerOccupationalSchedules.evidence.sources])],
    },
    assumption: "We average local wage taxes by where residents live. Some taxes have a limit for each worker.",
  };
}
