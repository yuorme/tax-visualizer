import assert from "node:assert/strict";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import michiganLevyData from "./p4-mw/inputs/MI-local-income.json" with { type: "json" };
import references from "./p4-mw/reference-values.json" with { type: "json" };
import { amount } from "./salt-return-method.ts";

const michiganLevyMethods = new Map(michiganLevyData.levies.map(levy => [levy.id, levy.calculation.kind]));

function michiganBenchmarkTax(id: string, benchmarkWages: number) {
  // The sourced packet records whole-dollar city returns as worksheets and the other levies as schedules.
  const method = michiganLevyMethods.get(id);
  assert.ok(method === "worksheet" || method === "schedule", `Missing Michigan levy method for ${id}`);
  const city = id.slice(3) as keyof typeof references.MI.cityRatesAndExemptions;
  const terms = references.MI.cityRatesAndExemptions[city];
  assert.ok(terms, `Missing published Michigan return parameters for ${id}`);
  const [rate, exemption] = terms;
  const tax = Math.max(0, benchmarkWages - exemption) * rate;
  return method === "worksheet" ? Math.round(tax) : tax;
}

function yonkersBenchmarkTax(benchmarkWages: number) {
  // The IT-201 resident worksheet applies 16.75% to the $3,363 of NY tax independently verified
  // for the $75,000 local benchmark in docs/verification/2026/us/p4-ne.md. Round before weighting.
  assert.equal(benchmarkWages, 75000, "Yonkers resident worksheet benchmark wages");
  return Math.round(3363 * 0.1675);
}

/** Rebuild the modeled benchmark from return dollars and census weights before scaling to fixture wages. */
export function localIncomePayment(data: JurisdictionData, wages: number): number {
  const local = data.localIncome;
  if (local.status === "inapplicable") return 0;
  assert.equal(local.status, "available", `${data.jurisdiction} local income coverage`);
  if (!local.population) {
    // The data contract requires a benchmark and population for positive local estimates.
    return 0;
  }
  assert.ok(local.benchmark);
  const benchmarkWages = amount(local.benchmark.grossAnnualWages);
  const residentTaxDollars = local.population.areas.reduce((total, area) => {
    const benchmarkTax = area.levies.reduce((sum, levy) => {
      if (levy.statutoryBase.kind === "per-worker") return sum;
      if (data.jurisdiction === "US-MI") return sum + michiganBenchmarkTax(levy.id, benchmarkWages);
      if (levy.id === "yonkers-resident") return sum + yonkersBenchmarkTax(benchmarkWages);
      return sum + amount(levy.annualTaxAtBenchmark);
    }, 0);
    return total + amount(area.residents) * benchmarkTax;
  }, 0);
  return (residentTaxDollars / amount(local.population.stateTotal)) * (wages / benchmarkWages);
}
