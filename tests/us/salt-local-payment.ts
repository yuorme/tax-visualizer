import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import references from "./p4-mw/reference-values.json" with { type: "json" };
import { amount } from "./salt-return-method.ts";

// Rebuild line 19 from the collector's statutory rates and each area's resident count.
const iowaRates = new Map<string, number>(
  (
    JSON.parse(readFileSync(new URL("./p4-mw/inputs/IA-local-income.json.fixture", import.meta.url), "utf8"))
      .levies as { id: string; calculation: { brackets: { rateFraction: number }[] } }[]
  ).map(l => [l.id, Math.round(l.calculation.brackets[0].rateFraction * 100)]),
);
export function iowaFiledSurtax(data: JurisdictionData, line18: number) {
  const local = data.localIncome;
  assert.ok(local.status === "available" && local.population);
  return (
    local.population.areas.reduce((sum, area) => {
      const percent = area.levies.reduce((rate, levy) => {
        const value = iowaRates.get(levy.id);
        assert.notEqual(value, undefined);
        return rate + (value ?? 0);
      }, 0);
      return sum + amount(area.residents) * Math.round((line18 * percent) / 100);
    }, 0) / amount(local.population.stateTotal)
  );
}

function michiganSingleTax(id: string, wages: number) {
  const city = id.slice(3) as keyof typeof references.MI.cityRatesAndExemptions;
  const [rate, exemption] = references.MI.cityRatesAndExemptions[city];
  const tax = Math.max(0, wages - exemption) * rate;
  return city === "hudson" ? Math.round(tax * 100) / 100 : Math.round(tax);
}

/** IT-201 lines 47, 55, 69 and 69a for a single filer over $50,000 of taxable income and under
 * $250,000 of federal AGI, from IT-2105-I pp. 8 and 10. Round each return before weighting residents. */
export function newYorkPayment(taxable: number, stateTax: number) {
  assert.ok(taxable > 50000 && taxable < 242000);
  const nyc = Math.round(1813 + 0.03876 * (taxable - 50000)) - 63 - 21 - Math.round(0.00228 * (taxable - 12000));
  return (8_584_629 * nyc + 212_603 * Math.round(0.1675 * stateTax)) / 20_002_427;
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
      if (data.jurisdiction === "US-MI") return sum + michiganSingleTax(levy.id, wages);
      return sum + amount(levy.annualTaxAtBenchmark);
    }, 0);
    return total + amount(area.residents) * benchmarkTax;
  }, 0);
  const weighted = residentTaxDollars / amount(local.population.stateTotal);
  return data.jurisdiction === "US-MI" ? weighted : weighted * (wages / benchmarkWages);
}
