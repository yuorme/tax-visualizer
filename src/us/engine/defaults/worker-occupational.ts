import type { UsScenario } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

type WorkerLevySchedule = NonNullable<
  Extract<JurisdictionData["localIncome"], { status: "available" }>["workerOccupationalSchedules"]
>["levies"][string];

type Worker = Pick<UsScenario["filingUnit"]["adults"][number], "grossAnnualWages" | "age" | "januaryFirstBirthday">;

// Uniform daily wages. The first day of the new rate belongs to the second period.
function annualRate({ rateFraction, rateChange }: WorkerLevySchedule["tiers"][number]): number {
  if (!rateChange) return rateFraction;
  const change = new Date(rateChange.from);
  const year = change.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const oldShare = (change.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start);
  return rateFraction * oldShare + rateChange.rateFraction * (1 - oldShare);
}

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
    ...schedule.tiers.map(tier => {
      const { maxAnnualWages = Infinity, maxAnnualTax } = tier;
      // At the wage ceiling use the published cent maximum, which may round either way.
      if (wages >= maxAnnualWages && maxAnnualTax !== undefined) return maxAnnualTax;
      return Math.min(decimalProduct(Math.min(wages, maxAnnualWages), annualRate(tier)), maxAnnualTax ?? Infinity);
    }),
  );
}

/** Price each worker and area before weighting. A city credit reduces only its county levy. */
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
  type Levy = (typeof population.areas)[number]["levies"][number];
  const { levies, countyAdjustments } = workerOccupationalSchedules;
  const totals = new Map<string, number>();
  function workerFee(worker: Worker, levy: Levy): number | undefined {
    if (Object.hasOwn(levies, levy.id)) return workerLevyTax(worker, levies[levy.id]);
    if (levy.annualTaxAtBenchmark.status !== "available") return undefined;
    return (levy.annualTaxAtBenchmark.value * worker.grossAnnualWages) / benchmarkWages;
  }
  let weighted = 0;
  let credited = 0;
  for (const area of population.areas) {
    if (area.residents.status !== "available") {
      return { status: "missing", unit: "USD/year", reason: `Missing resident count for ${area.id}` };
    }
    const residents = area.residents.value;
    if (residents === 0) continue;
    const rule = countyAdjustments[area.id];
    for (const levy of area.levies) {
      if (levy.component !== component) continue;
      const treatment = rule?.countyLevyId === levy.id ? rule.treatment : undefined;
      if (treatment === "exclude") continue;
      if (treatment === "credit-city") {
        const city = area.levies.find(l => l.component === "city");
        for (const worker of adults) {
          const due = workerFee(worker, levy);
          const credit = city && workerFee(worker, city);
          if (due === undefined || credit === undefined) {
            return { status: "missing", unit: "USD/year", reason: `Missing city credit inputs for ${area.id}` };
          }
          const applied = Math.min(due, credit);
          weighted += residents * (due - applied);
          credited += residents * applied;
        }
      } else if (treatment) {
        const schedule = { ...levies[levy.id], tiers: [treatment] };
        weighted += residents * decimalSum(...adults.map(a => workerLevyTax(a, schedule)));
      } else if (Object.hasOwn(levies, levy.id)) {
        // Only the unadjusted household fee can be shared across areas.
        const tax = totals.get(levy.id) ?? decimalSum(...adults.map(a => workerLevyTax(a, levies[levy.id])));
        totals.set(levy.id, tax);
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
    credits: [{ programId: "city-fee-credit-on-county-fee", refundable: false, amount: credited / stateTotal }],
    evidence: {
      ...workerOccupationalSchedules.evidence,
      sources: [...new Set([...rate.evidence.sources, ...workerOccupationalSchedules.evidence.sources])],
    },
    assumption:
      "We estimate local wage taxes from each worker’s pay and age, weighted by where residents live. Some worker limits and city credits are unverified.",
  };
}
