import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { near, year } from "../p414-south-central/production.ts";
import imports from "./imports.json" with { type: "json" };

const benchmark = 75000;
const fullYear = 365;
const philadelphiaPsd = "510101";
const workbookHash = "cbdeec52fdd9c7c35ae1ac85be792007609619d07a3005a4fb8efe56a5390e10";
const registerParts = ["p4-pa-register-2026-1", "p4-pa-register-2026-2", "p4-pa-register-2026-3"];
const weightsText = readFileSync(new URL("population-weights.csv", import.meta.url), "utf8");

function source(id: string) {
  return readFileSync(new URL(`../../../docs/verification/2026/sources/${id}.txt`, import.meta.url), "utf8");
}

function rows(text: string) {
  // Both pinned projections are comma-delimited with no quoted fields.
  const [, body] = text.split(/\n={8,}\n\n/);
  assert.ok(body);
  const [header, ...records] = body.trimEnd().split("\n");
  const fields = header.split(",");
  return records.map(record => {
    const values = record.split(",");
    assert.equal(values.length, fields.length);
    return Object.fromEntries(fields.map((field, i) => [field, values[i]]));
  });
}

function register(id: string) {
  return rows(source(id)).map(row => {
    assert.equal(Number(row["School District PIT (percent)"]), 0);
    for (const [field, value] of Object.entries(row)) {
      if (field.includes(" LIE ")) assert.ok(Number(value) < benchmark, `${row["PSD Code"]}: ${field}`);
    }
    return {
      psd: row["PSD Code"],
      municipal: Number(row["Municipal Resident EIT (percent)"]),
      municipalFrom: row["Municipal Resident EIT Effective Date"],
      school: Number(row["School District EIT (percent)"]),
      schoolFrom: row["School District EIT Effective Date"],
      nonresident: Number(row["Municipal Nonresident EIT (percent)"]),
      lst: Number(row["Municipal LST (dollars)"]) + Number(row["School District LST (dollars)"]),
    };
  });
}

const official = registerParts.flatMap(register);
const schedules = new Map(official.map(row => [row.psd, row]));
const prior = new Map(register("p4-pa-register-2025-prior").map(row => [row.psd, row]));
const realtime = new Map(register("p4-pa-register-realtime").map(row => [row.psd, row]));
const july = "07/01/2026";
const dayInMs = 86400000;
const firstHalf = (Date.UTC(2026, 6, 1) - Date.UTC(2026, 0, 1)) / dayInMs;
const secondHalf = fullYear - firstHalf;

function required<T>(map: ReadonlyMap<string, T>, id: string): T {
  const item = map.get(id);
  assert.ok(item, id);
  return item;
}

// Keep integer ten-thousandths of percentage points through the annual rate calculation.
function rateDays(first: number, second = first) {
  return Math.round(first * 10000) * firstHalf + Math.round(second * 10000) * secondHalf;
}

function annual(psd: string) {
  const row = required(schedules, psd);
  const earlier = row.municipalFrom === july || row.schoolFrom === july ? required(prior, psd) : row;
  const current = psd === philadelphiaPsd ? required(realtime, psd) : row;
  return {
    eitRateDays: rateDays(earlier.municipal, current.municipal) + rateDays(earlier.school, current.school),
    nonresidentRateDays: rateDays(earlier.nonresident, current.nonresident),
    lst: psd === "360999" ? required(realtime, psd).lst : row.lst,
  };
}

const asDollars = (rateDayTotal: number) => (rateDayTotal * benchmark) / (10000 * fullYear * 100);
const filedEit = (rateDayTotal: number) => Math.round(asDollars(rateDayTotal));
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

test("PA source imports pin the original DCED workbook and the exact cached extracts", () => {
  assert.equal(imports.commit, "3f72e1eb2631f6a670c5b023e9d92e8e2d113460");
  for (const { id, originalSha256, extractSha256 } of imports.sources) {
    const extract = source(id);
    assert.equal(digest(extract), extractSha256, id);
    if (originalSha256) assert.ok(extract.includes(`SHA-256 of the original: ${originalSha256}\n`), id);
    if (registerParts.includes(id)) assert.equal(originalSha256, workbookHash, id);
    assert.ok(year.sources[id], id);
  }
  assert.equal(digest(weightsText), imports.populationWeightsSha256);
  assert.equal(official.length, 2627);
  assert.equal(schedules.size, 2619);
});

test("Philadelphia July 1 Wage Tax transition, resident and nonresident", () => {
  const current = required(realtime, philadelphiaPsd);
  assert.equal(current.municipalFrom, july);
  assert.deepEqual([firstHalf, secondHalf], [181, 184]);
  const history = source("p4-pa-philadelphia-rate-history").split("### Wage Tax and Earnings Tax")[1];
  assert.match(history, /July 1, 2025 through June 30, 2026 \| 3\.74000%.*3\.43000%/);
  assert.match(history, /July 1, 2026 through June 30, 2027 \| 3\.73500%.*3\.42500%/);
  const tax = annual(philadelphiaPsd);
  near(asDollars(tax.eitRateDays), 204627 / 73, "resident wages");
  near(asDollars(tax.nonresidentRateDays), 375309 / 146, "nonresident Philadelphia wages");
  assert.equal(tax.lst, 0);
});

for (const [psd, name, eit, lst, total] of [
  ["700102", "Pittsburgh / Pittsburgh SD", 2250, 52, 2302],
  ["730105", "Pittsburgh / Baldwin-Whitehall SD", 1125, 52, 1177],
  ["151104", "Pennsbury", 234, 52, 286],
  ["091204", "Yardley", 0, 0, 0],
] as const) {
  test(`${name} resident benchmark matches the published municipal and school levies`, () => {
    const tax = annual(psd);
    assert.equal(filedEit(tax.eitRateDays), eit, name);
    assert.equal(tax.lst, lst);
    assert.equal(filedEit(tax.eitRateDays) + tax.lst, total, name);
    if (psd === "151104") assert.equal(asDollars(tax.nonresidentRateDays), 750);
  });
}

test("Penn Hills rounds the combined annual EIT of $1,312.50 to $1,313 before weighting", () => {
  assert.match(source("p4-pa-act32-rounding"), /rounded to the nearest whole dollar/);
  const tax = annual("720501");
  assert.equal(asDollars(tax.eitRateDays), 1312.5);
  assert.equal(filedEit(tax.eitRateDays), 1313);
});

function statewide(text: string) {
  const countyWeights = new Map<string, number>();
  let eitRateDays = 0;
  let act32Dollars = 0;
  let philadelphiaDollars = 0;
  let lstDollars = 0;
  let untaxedResidents = 0;
  const [, ...records] = text.trimEnd().split("\n");
  const seen = new Set<string>();
  for (const line of records) {
    const [county, psd, count] = line.split(",");
    assert.match(line, /^\d{3},\d{6},\d+$/);
    assert.ok(!seen.has(`${county},${psd}`), line);
    seen.add(`${county},${psd}`);
    const residents = Number(count);
    const tax = annual(psd);
    countyWeights.set(county, (countyWeights.get(county) ?? 0) + residents);
    eitRateDays += residents * tax.eitRateDays;
    if (psd === philadelphiaPsd) philadelphiaDollars += residents * asDollars(tax.eitRateDays);
    else act32Dollars += residents * filedEit(tax.eitRateDays);
    lstDollars += residents * tax.lst;
    if (tax.eitRateDays === 0 && tax.lst === 0) untaxedResidents += residents;
  }
  const census = rows(source("p4-pa-census-population"));
  const counties = census.filter(row => row.SUMLEV === "050");
  assert.equal(countyWeights.size, 67);
  assert.equal(counties.length, 67);
  for (const row of counties) assert.equal(countyWeights.get(row.COUNTY), Number(row.POPESTIMATE2025), row.NAME);
  const residents = [...countyWeights.values()].reduce((sum, value) => sum + value, 0);
  assert.equal(residents, Number(census.find(row => row.SUMLEV === "040")?.POPESTIMATE2025));
  assert.equal(residents, 13059432);
  assert.equal(untaxedResidents, 94667);
  assert.equal(eitRateDays, 73289926642425);
  assert.equal(act32Dollars, 10647320913);
  assert.equal(lstDollars, 512970254);
  return {
    residents,
    eitDollars: (act32Dollars + philadelphiaDollars) / residents,
    lstDollars: lstDollars / residents,
  };
}

function amount(datum: { status: string; value?: number }) {
  assert.equal(datum.status, "available");
  assert.equal(typeof datum.value, "number");
  return datum.value as number;
}

function checkSupplement(local: JurisdictionData["localIncome"], text = weightsText) {
  const weighted = statewide(text);
  assert.equal(local.status, "available");
  assert.ok(local.benchmark && local.population);
  assert.equal(amount(local.benchmark.grossAnnualWages), benchmark);
  assert.equal(amount(local.population.stateTotal), weighted.residents);
  assert.equal(local.population.areas.length, 1);
  const [area] = local.population.areas;
  assert.equal(area.id, "pa-statewide-population-weighted");
  assert.equal(amount(area.residents), weighted.residents);
  assert.equal(amount(area.countyAnnualTaxAtBenchmark), 0);
  assert.equal(amount(local.countyEffectivePercentOfGross), 0);
  const [eit, lst] = area.levies;
  assert.equal(area.levies.length, 2);
  assert.equal(eit.statutoryBase.kind, "local-taxable-income");
  assert.equal(lst.statutoryBase.kind, "per-worker");
  assert.ok(area.levies.every(levy => levy.component === "city" && levy.evidence.estimated));
  near(amount(eit.annualTaxAtBenchmark), weighted.eitDollars, "weighted EIT");
  near(amount(eit.effectivePercentOfGross), (weighted.eitDollars * 100) / benchmark, "weighted EIT rate");
  near(amount(lst.annualTaxAtBenchmark), weighted.lstDollars, "weighted LST");
  near(amount(lst.effectivePercentOfGross), (weighted.lstDollars * 100) / benchmark, "weighted LST rate");
  near(amount(area.cityAnnualTaxAtBenchmark), weighted.eitDollars + weighted.lstDollars, "statewide benchmark dollars");
  const totalPercent = 568420826689 / 357501951000;
  near(amount(local.cityEffectivePercentOfGross), totalPercent, "city default");
  near(amount(local.basicEffectivePercentOfGross), totalPercent, "Basic default");
  assert.ok(
    local.basicEffectivePercentOfGross.status === "available" && local.basicEffectivePercentOfGross.evidence.estimated,
  );
}

const pa = year.jurisdictions.find(column => column.jurisdiction === "US-PA");
assert.ok(pa);

test("PA supplement reproduces the 67-county denominator, EIT and LST separately", () => {
  checkSupplement(pa.localIncome);
});

test("dropping untaxed Yardley residents fails the statewide denominator check", () => {
  const withoutYardley = weightsText.replace(/^017,091204,\d+\n/m, "");
  assert.notEqual(withoutYardley, weightsText);
  assert.throws(() => checkSupplement(pa.localIncome, withoutYardley), /Bucks County/);
});
