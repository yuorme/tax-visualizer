import type { UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction, ResolvedInput } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../engine/household.ts";

export interface EstimateRequest {
  scenario: UsScenario;
  destination?: UsScenario["home"];
  chartMembers?: readonly Jurisdiction[];
}

/** One P8b call resolves shared quantities from home and applies the relevant overrides to each column. */
export function topicEstimate({ scenario, destination, chartMembers = [] }: EstimateRequest, data: UsYearData) {
  const requested = new Set([scenario.home, destination, ...chartMembers]);
  const jurisdictions = data.jurisdictions.filter(j => requested.has(j.jurisdiction));
  const { quantities, results } = calculateHousehold(scenario, { ...data, jurisdictions });
  const home = results.find(r => r.jurisdiction === scenario.home);
  const away = results.find(r => r.jurisdiction === destination);
  const local = jurisdictions.find(j => j.jurisdiction === scenario.home)?.localIncome;
  const benchmark = local?.status === "available" ? local.benchmark?.grossAnnualWages : undefined;
  const basicLocalRate = local?.status === "available" ? local.basicEffectivePercentOfGross : undefined;
  const aboveBenchmark =
    local?.status === "available"
      ? [
          ...new Set(
            local.population?.areas.flatMap(area => area.levies.filter(l => l.onlyAboveBenchmark).map(l => l.id)),
          ),
        ]
      : [];
  const sources: Record<string, string> = {};
  function collect(input: ResolvedInput) {
    if ("evidence" in input) for (const id of input.evidence.sources) sources[id] = data.sources[id]?.label ?? id;
  }
  for (const input of Object.values(quantities))
    if (input && typeof input === "object" && "unit" in input) collect(input);

  const assumptions: { label: string; input: ResolvedInput; sources: string[] }[] = [];
  function add(label: string, input: ResolvedInput) {
    collect(input);
    assumptions.push({
      label,
      input,
      sources: "evidence" in input ? input.evidence.sources.map(id => sources[id]) : [],
    });
  }
  add("Taxable spending", quantities.annualTaxableSpending);
  if (scenario.tenure === "owner") add("Home value", quantities.homeValue);
  else add("Qualifying rent", quantities.monthlyQualifyingRent);
  add("Driving distance", quantities.annualMiles);
  add("Fuel consumption", quantities.litresPer100Km);
  if (quantities.workers.status === "complete")
    for (const [i, worker] of quantities.workers.value.entries()) {
      add(`Earner ${i + 1} health premium`, worker.healthPremium);
      add(`Earner ${i + 1} traditional 401(k)`, worker.traditional401k);
      add(`Earner ${i + 1} Roth 401(k)`, worker.roth401k);
    }
  function column(result?: HouseholdJurisdictionResult) {
    if (!result) return { status: "missing" } as const;
    for (const input of Object.values(result.inputs)) if (typeof input === "object") collect(input);
    return {
      status: "available",
      tax: result.tax,
      inputs: result.inputs,
      assumptions,
      gallons: quantities.annualGasolineUsGallons,
    } as const;
  }
  return {
    home: column(home),
    destination: column(away),
    chart: chartMembers.map(jurisdiction => {
      const tax = results.find(r => r.jurisdiction === jurisdiction)?.tax;
      return { jurisdiction, total: tax?.netYearlyTax ?? null, subtotal: tax?.knownTaxSubtotal ?? null };
    }),
    quantities,
    sources,
    benchmark,
    basicLocalRate,
    aboveBenchmark,
  };
}
export type TopicEstimate = ReturnType<typeof topicEstimate>;
