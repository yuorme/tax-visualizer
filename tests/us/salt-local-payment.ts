import assert from "node:assert/strict";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import references from "./p4-mw/reference-values.json" with { type: "json" };
import { amount } from "./salt-return-method.ts";

const michiganWholeDollarCities = new Set(["battle-creek", "benton-harbor", "detroit", "saginaw", "springfield"]);

function michiganBenchmarkTax(id: string, benchmarkWages: number) {
  const city = id.slice(3) as keyof typeof references.MI.cityRatesAndExemptions;
  const terms = references.MI.cityRatesAndExemptions[city];
  assert.ok(terms, `Missing published Michigan return parameters for ${id}`);
  const [rate, exemption] = terms;
  const tax = Math.max(0, benchmarkWages - exemption) * rate;
  return michiganWholeDollarCities.has(city) ? Math.round(tax) : tax;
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
      const tax =
        data.jurisdiction === "US-MI"
          ? michiganBenchmarkTax(levy.id, benchmarkWages)
          : amount(levy.annualTaxAtBenchmark);
      return sum + tax;
    }, 0);
    return total + amount(area.residents) * benchmarkTax;
  }, 0);
  return (residentTaxDollars / amount(local.population.stateTotal)) * (wages / benchmarkWages);
}
