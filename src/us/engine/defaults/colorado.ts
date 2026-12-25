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
  if (worker.grossAnnualWages <= 0) return 0;
  // Compare annual wages against monthly minimum × months so exact boundaries avoid /12 float error.
  if (worker.grossAnnualWages < decimalProduct(city.monthlyEarningsMinimum.value, monthsPerYear)) return 0;
  return decimalProduct(city.monthlyFee.value, monthsPerYear);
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
  let maxAnnualFee = 0;
  let maxMonthlyFee = 0;
  let maxWeightedAnnualNumerator = 0;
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
      const annualFee = decimalProduct(city.monthlyFee.value, months);
      if (annualFee > maxAnnualFee) {
        maxAnnualFee = annualFee;
        maxMonthlyFee = city.monthlyFee.value;
      }
      maxWeightedAnnualNumerator += residents * annualFee;
      for (const worker of adults) {
        const fee = workerCityOccupationalFee(worker, city, months);
        if (fee === undefined) return missing(`Missing Colorado occupational fee or minimum for ${levy.id}`);
        weighted += residents * fee;
      }
    }
  }
  const stateTotal = population.stateTotal.value;
  const maxWeightedAnnual = maxWeightedAnnualNumerator / stateTotal;
  const maxLessOneMonth = decimalProduct(maxMonthlyFee, months - 1);
  const maxWeightedLessOneMonth = (maxWeightedAnnual * (months - 1)) / months;
  const usd = (n: number) => `$${n.toFixed(2)}`;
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
      `We estimate Colorado city occupational privilege taxes per worker, weighted by residents. ` +
      `Assumes full-year work (${months} months; worth up to ${usd(maxLessOneMonth)}/worker in Denver, or ${usd(maxWeightedLessOneMonth)}/worker statewide, for fewer months), ` +
      `working in the city of residence ($0 outside Denver, Glendale, Greenwood Village and Sheridan, or up to ${usd(maxAnnualFee)}/worker in Denver vs ${usd(maxWeightedAnnual)}/worker statewide), ` +
      `and even monthly pay (worth up to ${usd(maxLessOneMonth)}/worker in Denver, or ${usd(maxWeightedLessOneMonth)}/worker statewide, if pay falls in fewer months).`,
  };
}
