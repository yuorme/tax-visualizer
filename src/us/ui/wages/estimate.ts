import type { UsScenario } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold } from "../../engine/household.ts";

export function wageEstimate(scenario: UsScenario, data: UsYearData) {
  const home = data.jurisdictions.find(column => column.jurisdiction === scenario.home);
  if (!home) return { status: "missing" } as const;
  const {
    quantities,
    results: [result],
  } = calculateHousehold(scenario, { ...data, jurisdictions: [home] });
  const assumptions: { label: string; input: ResolvedInput; sources: string[] }[] = [];
  function add(label: string, input: ResolvedInput) {
    const sources = "evidence" in input ? input.evidence.sources.map(id => data.sources[id]?.label ?? id) : [];
    assumptions.push({ label, input, sources });
  }
  add("Taxable spending", quantities.annualTaxableSpending);
  if (quantities.tenure === "owner") add("Home value", quantities.homeValue);
  else add("Qualifying rent", quantities.monthlyQualifyingRent);
  add("Driving distance", quantities.annualMiles);
  add("Fuel consumption", quantities.litresPer100Km);
  if (quantities.workers.status === "complete") {
    for (const [index, worker] of quantities.workers.value.entries()) {
      add(`Earner ${index + 1} health premium`, worker.healthPremium);
      add(`Earner ${index + 1} traditional 401(k)`, worker.traditional401k);
      add(`Earner ${index + 1} Roth 401(k)`, worker.roth401k);
    }
  }
  return { status: "available", tax: result.tax, assumptions } as const;
}
export type WageEstimate = ReturnType<typeof wageEstimate>;
