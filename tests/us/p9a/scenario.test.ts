import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadYear } from "../../../src/data/load.ts";
import { usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { portfolioAssumptions } from "../../../src/ui/portfolio.ts";
import { readCountryScenario, readScenario, scenarioDefaults } from "../../../src/ui/scenario-url.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";

const year = loadYear(2026);
const context = {
  years: [2026, 2024],
  provinces: year.provinces.map(p => p.code),
  treatyRate: () => year.federal.investment.foreignWithholding.usTreaty,
  portfolioDefaults: portfolioAssumptions([year]),
};
const readCanada = (hash: string) => readScenario(hash, context);
const read = (hash: string) => readCountryScenario(hash, readCanada);
const fallback = { country: "CA", state: scenarioDefaults(context) };
const household = parseScenario(JSON.parse(readFileSync(new URL("../p3/scenario.json", import.meta.url), "utf8")));

test("markerless Canadian navigation and each generation of countryless links retain their meaning", () => {
  for (const hash of ["", "#notes", "#year=2024"]) assert.equal(read(hash), null);
  for (const hash of [
    "#s=1&year=2026",
    "#s=1&year=2024&historyOpen=true&home=%22NL%22&stjohnsSurvivorAllowance=true",
    "#s=1&year=2026&resultsView=%22detail%22&metric=%22after-tax%22&view=%22dest%22",
  ])
    assert.deepEqual(read(hash), { country: "CA", state: readCanada(hash) });
});

test("a version-one US link restores the P3 household, both earners and the entered zero overrides", () => {
  const hash = usScenarioHash(household);
  assert.match(hash, /^#s=1&country=US&year=2026&/);
  const link = read(hash);
  assert.ok(link?.country === "US");
  assert.deepEqual(link.state, household);
  assert.equal(usScenarioHash(link.state), hash);
});

test("unknown, oversized and ambiguous envelopes open the clean Canadian default", () => {
  for (const hash of [
    "#s=1&country=XX&home=%22QC%22",
    "#country=unknown",
    "#s=8&country=US&year=2026",
    "#s=2&year=2024&home=%22BC%22",
    "#s=1&country=US&country=CA",
    "#s=1&s=1&country=US&year=2026",
    "#country=US&year=2026",
    "#s=1&country=US&year=2024",
    "#s=1&country=US&year=2026&draft=%7Bbad",
    "#s=1&country=US&year=2026&draft=null&draft=42",
    `#s=1&country=US&year=2026&pad=${"a".repeat(50000)}`,
  ])
    assert.deepEqual(read(hash), fallback, hash.slice(0, 90));
});

test("links reject mismatched home overrides and invalid household entries before they reach an editor", () => {
  const params = new URLSearchParams(usScenarioHash(household).slice(1));
  const encoded = params.get("draft");
  assert.ok(encoded);
  const draft = JSON.parse(encoded);
  for (const invalid of [
    { home: "US-CA" },
    { homeOverrides: { ...draft.homeOverrides, year: 2025 } },
    { homeOverrides: { ...draft.homeOverrides, combinedSalesPercent: 101 } },
    { household: { annualTaxableSpending: -1 } },
    { country: "CA" },
  ]) {
    params.set("draft", JSON.stringify({ ...draft, ...invalid }));
    assert.deepEqual(read(`#${params}`), fallback);
  }
});
