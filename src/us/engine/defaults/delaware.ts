import type { SharedHouseholdQuantities, WorkerWageBases } from "../../contracts/stages.ts";
import { derivedEvidence, type ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

type CityWageTaxes = NonNullable<Extract<JurisdictionData["localIncome"], { status: "available" }>["cityWageTaxes"]>;
type CityWageSchedule = CityWageTaxes["cities"][string];
type Worker = Pick<WorkerWageBases, "grossAnnualWages" | "section125Reduction">;

/** Price one worker's annual municipal wage tax on wages after Section 125 pretax health premiums. */
export function workerCityWageTax(worker: Worker, city: CityWageSchedule): number | undefined {
  if (city.rate.status !== "available") return undefined;
  const taxable = Math.max(0, decimalSum(worker.grossAnnualWages, -worker.section125Reduction));
  if (taxable <= 0) return 0;
  return decimalProduct(taxable, city.rate.value);
}

/** Price each worker separately against Delaware's municipal wage tax schedules, weighted by residents. */
export function deCityWageTax(
  data: JurisdictionData,
  workers: SharedHouseholdQuantities["workers"],
  rate: ResolvedInput<"percent">,
): ResolvedInput<"USD/year"> | undefined {
  const local = data.localIncome;
  if (local.status !== "available" || !local.cityWageTaxes) return undefined;
  if (rate.status !== "available" || rate.origin !== "Default") return undefined;
  const schedule = local.cityWageTaxes;
  if (schedule.program !== "de-wilmington-wage-tax-v1") return undefined;
  const missing = (reason: string) => ({ status: "missing", unit: "USD/year", reason }) as const;
  if (workers.status === "incomplete") return missing(workers.gaps.map(g => g.reason).join("; "));
  const { population } = local;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value) {
    return missing("Missing Delaware population");
  }
  const { stateTotal } = population;
  let weighted = 0;
  const cityRates: Extract<CityWageSchedule["rate"], { status: "available" }>[] = [];
  const residentCounts: Extract<
    NonNullable<typeof population>["areas"][number]["residents"],
    { status: "available" }
  >[] = [];
  for (const area of population.areas) {
    if (area.residents.status !== "available") {
      return missing(`Missing Delaware resident count for ${area.id}`);
    }
    residentCounts.push(area.residents);
    const residents = area.residents.value;
    if (residents === 0) continue;
    for (const levy of area.levies) {
      if (levy.component !== "city") continue;
      const city = schedule.cities[levy.id];
      if (!city) return missing(`Missing Delaware city wage tax schedule for ${levy.id}`);
      if (city.rate.status !== "available") {
        return missing(`Missing Delaware city wage tax rate for ${levy.id}`);
      }
      cityRates.push(city.rate);
      for (const worker of workers.value) {
        const tax = workerCityWageTax(worker, city);
        if (tax === undefined) return missing(`Missing Delaware city wage tax rate for ${levy.id}`);
        weighted = decimalSum(weighted, decimalProduct(residents, tax));
      }
    }
  }
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: weighted / stateTotal.value,
    evidence: derivedEvidence(
      [rate, schedule, ...cityRates, stateTotal, ...residentCounts],
      "Price each worker separately on Wilmington taxable earned wages (gross wages less Section 125 pretax health premiums; 401(k) deferrals and after-tax premiums stay taxable), then weight by residents.",
    ),
    assumption:
      "Wilmington’s wage tax on each worker’s pay after Section 125 pretax health premiums, weighted by where Delaware residents live. " +
      "Traditional and Roth 401(k) contributions and after-tax premiums remain taxable; pensions and Social Security are exempt. " +
      "Assumes work in the city of residence.",
  };
}
