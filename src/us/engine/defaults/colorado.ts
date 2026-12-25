import type { UsScenario } from "../../contracts/household.ts";
import { derivedEvidence, type ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { decimalProduct } from "../wage-arithmetic.ts";

type FixedMonthlyCityFees = NonNullable<
  Extract<JurisdictionData["localIncome"], { status: "available" }>["fixedMonthlyCityFees"]
>;
type CityFee = FixedMonthlyCityFees["cities"][string];
type Worker = Pick<UsScenario["filingUnit"]["adults"][number], "grossAnnualWages">;

/** Price one worker's annual municipal occupational fee assuming even monthly pay. */
export function workerCityOccupationalFee(worker: Worker, city: CityFee, monthsPerYear: number): number | undefined {
  if (city.monthlyFee.status !== "available" || city.monthlyEarningsMinimum.status !== "available") return undefined;
  const { grossAnnualWages } = worker;
  if (grossAnnualWages <= 0) return 0;
  // Compare annual wages against monthly minimum × months so exact boundaries avoid /12 float error.
  const minimum = decimalProduct(city.monthlyEarningsMinimum.value, monthsPerYear);
  const covered = city.minimumTest === "above" ? grossAnnualWages > minimum : grossAnnualWages >= minimum;
  return covered ? decimalProduct(city.monthlyFee.value, monthsPerYear) : 0;
}

/** Price each worker separately against Colorado's municipal OPT schedules, weighted by residents. */
export function coCityOccupationalFees(
  data: JurisdictionData,
  adults: readonly Worker[],
  rate: ResolvedInput<"percent">,
): ResolvedInput<"USD/year"> | undefined {
  const local = data.localIncome;
  if (local.status !== "available" || !local.fixedMonthlyCityFees) return undefined;
  if (rate.status !== "available" || rate.origin !== "Default") return undefined;
  const schedule = local.fixedMonthlyCityFees;
  if (schedule.program !== "co-city-occupational-fees-v1") return undefined;
  const missing = (reason: string) => ({ status: "missing", unit: "USD/year", reason }) as const;
  const { population } = local;
  if (schedule.monthsPerYear.status !== "available" || !schedule.monthsPerYear.value) {
    return missing("Missing Colorado occupational fee calendar months");
  }
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value) {
    return missing("Missing Colorado population");
  }
  const months = schedule.monthsPerYear.value;
  let weighted = 0;
  let weightedMaximum = 0;
  for (const area of population.areas) {
    if (area.residents.status !== "available") {
      return missing(`Missing Colorado resident count for ${area.id}`);
    }
    const residents = area.residents.value;
    if (residents === 0) continue;
    for (const levy of area.levies) {
      if (levy.component !== "city") continue;
      const city = schedule.cities[levy.id];
      if (!city) return missing(`Missing Colorado occupational fee schedule for ${levy.id}`);
      if (city.monthlyFee.status !== "available" || city.monthlyEarningsMinimum.status !== "available") {
        return missing(`Missing Colorado occupational fee or minimum for ${levy.id}`);
      }
      weightedMaximum += residents * decimalProduct(city.monthlyFee.value, months);
      for (const worker of adults) weighted += residents * (workerCityOccupationalFee(worker, city, months) ?? NaN);
    }
  }
  const stateTotal = population.stateTotal.value;
  const usd = (n: number) => `$${n.toFixed(2)}`;
  const maximum = weightedMaximum / stateTotal;
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: weighted / stateTotal,
    evidence: derivedEvidence(
      [rate, schedule, schedule.monthsPerYear, population.stateTotal],
      "Price each worker separately against each city's monthly occupational privilege tax fee and earnings minimum across full-year months, then weight by residents.",
    ),
    assumption:
      "Fixed monthly fees that Denver, Glendale, Greenwood Village and Sheridan charge each worker, weighted by where residents live. " +
      `Assumes ${months} months of even pay, worked in the city of residence. ` +
      `Fewer or uneven months could change the total by up to ${usd(maximum)} for one worker or ${usd(2 * maximum)} for two.`,
  };
}
