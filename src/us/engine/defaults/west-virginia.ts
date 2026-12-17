import { derivedEvidence, type ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";

/** The household contract assumes full-year work. Shorter coverage uses the same uniform
 * distribution of chargeable weeks across rate periods as the collector's annual fees. */
export function wvServiceFees(
  data: JurisdictionData,
  workers: readonly { grossAnnualWages: number; coveredWeeks?: number }[],
): ResolvedInput<"USD/year"> {
  const local = data.localIncome;
  const weeks = data.wvServiceFeeWeeks;
  const missing = (reason: string) => ({ status: "missing", unit: "USD/year", reason }) as const;
  if (local.status !== "available" || local.cityEffectivePercentOfGross.status !== "available")
    return missing("Missing West Virginia municipal fee evidence");
  const { population, cityEffectivePercentOfGross } = local;
  if (weeks?.status !== "available" || !weeks.value) return missing("Missing full-year covered weeks");
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    return missing("Missing West Virginia population");

  let covered = 0;
  for (const worker of workers) {
    if (!worker.grossAnnualWages) continue;
    const count = worker.coveredWeeks ?? weeks.value;
    if (!Number.isInteger(count) || count < 0 || count > weeks.value) return missing("Invalid covered weeks");
    covered += count;
  }
  // Period charges (including both Weirton rates) are already annualized for one worker.
  let weighted = 0;
  for (const area of population.areas) {
    if (area.residents.status !== "available" || area.cityAnnualTaxAtBenchmark.status !== "available")
      return missing(`Missing West Virginia municipal fee or population for ${area.id}`);
    weighted += area.residents.value * area.cityAnnualTaxAtBenchmark.value;
  }
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: (weighted / population.stateTotal.value) * (covered / weeks.value),
    evidence: derivedEvidence(
      [cityEffectivePercentOfGross, weeks],
      "Weight each area's annual city service fee by residents, then prorate by covered worker-weeks.",
    ),
    assumption: `Resident-weighted municipal service fees for ${covered} covered worker-weeks. Assumes ${weeks.value} weeks per wage earner for full-year work in the locality of residence. Excluded from deductible income tax.`,
  };
}
