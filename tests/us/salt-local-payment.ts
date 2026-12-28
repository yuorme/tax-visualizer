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

/** IT-201 lines 47–55 before refundable credits for a single filer over $50,000 of taxable income and under
 * $250,000 of federal AGI, from IT-2105-I pp. 8 and 10. Round each return before weighting residents. */
export function newYorkPayment(taxable: number, stateTax: number) {
  assert.ok(taxable > 50000 && taxable < 242000);
  const nyc = Math.round(1813 + 0.03876 * (taxable - 50000));
  return (8_584_629 * nyc + 212_603 * Math.round(0.1675 * stateTax)) / 20_002_427;
}

function kentuckySingleTax(
  area: string,
  id: string,
  wages: number,
  age: number,
  yearStartAge: number,
): number | undefined {
  // County-only exclusions, fully credited city payments and Corbin’s shared collection.
  if (
    id.startsWith("ky-county-") &&
    [
      "019-place-02368",
      "019-place-13420",
      "049-place-83676",
      "059-place-82830",
      "073-place-28900",
      "083-place-50898",
      "101-place-35866",
      "107-place-20224",
      "107-place-23230",
      "107-place-49368",
      "107-place-56910",
      "125-place-17362",
      "173-place-40240",
      "195-place-16110",
      "195-place-24382",
      "195-place-60852",
      "211-place-70050",
      "227-place-71454-school",
      "235-place-17362",
    ].includes(area.slice("ky-county-".length))
  )
    return 0;
  switch (id) {
    case "ky-county-081":
      return (wages * (181 * 0.025 + 184 * 0.02)) / 365;
    case "ky-county-015":
      return Math.min(wages * 0.008, 635.95) + (wages >= 16666 ? 25 : wages * 0.0015);
    case "ky-county-117":
      return wages >= 184500 ? 1290.95 : wages * 0.006997;
    case "ky-county-037":
      return Math.min(wages, 184500) * 0.009 + Math.min(wages, 184500) * 0.001 + Math.min(wages, 50000) * 0.0005;
    case "ky-city-27856":
      return wages * 0.015; // Flemingsburg withholding, p1195-ky-flemingsburg.txt
    case "ky-city-17848":
      return Math.min(wages, 184500) * 0.0245;
    case "ky-city-80490":
    case "ky-city-78384":
    case "ky-city-27982":
      return Math.min(wages, 184500) * 0.02;
    case "ky-city-55884":
      return Math.min(wages, 184500) * 0.025;
    case "ky-city-00802":
    case "ky-city-36604":
      return Math.min(wages, 184500) * 0.015;
    case "ky-city-83172":
      return Math.min(wages, 184500) * 0.0225;
    case "ky-city-16372":
      return Math.min(wages, 184500) * 0.01;
    case "ky-city-28612":
      return Math.min(wages, 184500) * 0.0099;
    case "ky-city-18442":
      return Math.min(wages, 184500) * 0.0115;
    case "ky-county-179":
      return Math.min(wages * 0.005, 75);
    case "ky-county-107":
      return wages < 2500 ? 0 : Math.min(wages, 500000) * 0.005;
    case "ky-county-149":
      return Math.min(wages * 0.01, 750);
    case "ky-county-057":
      return Math.min(wages * 0.0125, 750);
    case "ky-cumberland-school":
      return Math.min(wages, 100000) * 0.005;
    case "ky-county-183":
      return wages < 1000 ? 0 : Math.min(wages * 0.0125, 10000);
    case "ky-county-099":
      return Math.min(wages * 0.008, 10000);
    case "ky-county-041":
      return Math.min(wages * 0.015, 250000);
    case "ky-city-39952":
      return Math.min(wages, 184500) * 0.015;
    case "ky-city-11098":
      return Math.min(wages * 0.02, 750);
    case "ky-city-10000":
      return Math.min(wages * 0.0175, 900);
    case "ky-city-81624":
      return Math.min(wages * 0.015, 50000);
    case "ky-city-15742":
      return Math.min(wages * 0.01, 400);
    case "ky-city-80706":
      return wages * 0.0175;
    case "ky-city-02674":
      return wages * 0.013;
    case "ky-city-02638":
      return Math.min(wages * 0.015, 5000);
    case "ky-city-23968":
      return Math.min(wages, 184500) * 0.015;
    case "ky-city-39664":
      return wages < 25000 ? 0 : wages * 0.0025;
    case "ky-county-125":
      return age >= 65 ? Math.max(0, wages - 2000) * 0.01 : wages * 0.01;
    case "ky-county-147":
      return age >= 65 ? Math.min(Math.max(0, wages - 2000) * 0.015, 50000) : Math.min(wages * 0.015, 50000);
    case "ky-county-199":
      return (area.endsWith("-71688") ? 0.008 : 0.01) * (age >= 65 ? Math.max(0, wages - 2000) : wages);
    case "ky-county-203":
      return age >= 65 ? Math.max(0, wages - 4000) * 0.015 : wages * 0.015;
    case "ky-county-217":
      return age >= 65 ? Math.max(0, wages - 2000) * 0.01 : wages * 0.01;
    case "ky-city-12160":
      return age >= 65 ? Math.max(0, wages - 2000) * 0.015 : wages * 0.015;
    case "ky-county-049":
      return age >= 65 ? Math.max(0, wages - 10000) * 0.015 : wages * 0.015;
    case "ky-county-067":
      return age >= 65 ? Math.max(0, wages - 3000) * 0.0225 : wages * 0.0225;
    case "ky-county-173":
      if (area.endsWith("-12052")) return age >= 65 && yearStartAge < 65 ? Math.min(10000, wages) * 0.02 : 0;
      return yearStartAge >= 65 ? Math.max(0, wages - 10000) * 0.02 : wages * 0.02;
    case "ky-city-12052":
      return age >= 65 ? Math.max(0, wages - 10000) * 0.02 : wages * 0.02;
    case "ky-city-54174":
      return age >= 65 ? 0 : wages * 0.01;
    case "ky-county-209":
      return age >= 65 ? Math.max(0, wages - 10000) * 0.01 : wages * 0.01;
    case "ky-city-30700":
      return age >= 65 ? Math.max(0, wages - 10000) * 0.01 : wages * 0.01;
    case "ky-city-81930":
      return Math.min(wages * 0.01, 500);
    case "ky-city-09226":
      return wages < 20000 ? 0 : Math.min(wages, 200000) * 0.00333;
    default:
      return undefined;
  }
}

/** Rebuild the modeled benchmark from return dollars and census weights before scaling to fixture wages. */
export function localIncomePayment(data: JurisdictionData, wages: number, age = 40, januaryFirst = false): number {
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
    const areaTax = area.levies.reduce((sum, levy) => {
      if (levy.statutoryBase.kind === "per-worker") return sum;
      if (data.jurisdiction === "US-MI") return sum + michiganSingleTax(levy.id, wages);
      if (data.jurisdiction === "US-KY") {
        const capped = kentuckySingleTax(area.id, levy.id, wages, age, januaryFirst ? age : age - 1);
        return sum + (capped ?? amount(levy.annualTaxAtBenchmark) * (wages / benchmarkWages));
      }
      return sum + amount(levy.annualTaxAtBenchmark);
    }, 0);
    return total + amount(area.residents) * areaTax;
  }, 0);
  const weighted = residentTaxDollars / amount(local.population.stateTotal);
  return data.jurisdiction === "US-MI" || data.jurisdiction === "US-KY"
    ? weighted
    : weighted * (wages / benchmarkWages);
}
