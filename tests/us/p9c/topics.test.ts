import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import fixtures from "../p8b/households.json" with { type: "json" };

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

const advanced = viewSchema.parse({ advanced: ["Household", "Home", "Driving", "Retirement"] });
function complete(column: TopicEstimate["home"]) {
  assert.equal(column.status, "available");
  assert.equal(column.tax.status, "complete");
  return column.tax;
}

test("West Virginia county help excludes the city fee from wage rates", () => {
  const scenario = changeHome(parseScenario(fixtures[0].scenario), "US-WV");
  const estimate = topicEstimate({ scenario }, data);
  const county = fieldsFor("Household", scenario, advanced, estimate).find(
    f => f.id === "countyEffectivePercentOfGross",
  );
  assert.match(county?.hint ?? "", /only county income tax/);
  assert.match(county?.hint ?? "", /municipal service fee per worker/);
  assert.doesNotMatch(county?.hint ?? "", /%|Basic county and city rates total/i);
});

test("West Virginia shows the municipal fee without prefilling a city percentage", () => {
  const profile = loadProfiles(2026).profiles.find(p => p.id === "mfj-high-itemizing");
  assert.ok(profile);
  const scenario = profileScenario(profile, "owner", "US-WV");
  const fee = "Municipal service fee $38.54";
  for (const [entry, effective, amount, next] of [
    ["", fee, "38.54", "0"],
    ["0", "0", "0.00", "0.03"],
    ["0.03", "0.03", "135.00", ""],
    ["", fee, "38.54", undefined],
  ] as const) {
    const estimate = topicEstimate({ scenario }, data);
    const field = fieldsFor("Household", scenario, advanced, estimate).find(
      f => f.id === "cityEffectivePercentOfGross",
    );
    assert.ok(field?.set);
    assert.equal(field.entered, entry !== "");
    assert.equal(field.entry, entry);
    assert.equal(field.effective, effective);
    assert.match(field.hint ?? "", /Leave blank to use the municipal service fee/);
    assert.doesNotMatch(field.hint ?? "", /0\.025696|\d%|Basic benchmark uses/);
    const line = complete(estimate.home).lines.find(l => l.id === "city-income");
    assert.equal(line?.amount?.toFixed(2), amount);
    if (next !== undefined) field.set(next);
  }
});

test("Texas owner: distinct sales, county, city and bill entries affect only the home column", () => {
  const s = changeHome(parseScenario(fixtures[0].scenario), "US-TX");
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 100000, annualHealthPremium: 0 });
  s.household = { homeValue: 400000, annualTaxableSpending: 10000, annualMiles: 0 };
  const request = { scenario: s, destination: "US-CA" as const };
  const baseline = topicEstimate(request, data);
  const fields = fieldsFor("Household", s, advanced);
  fields.find(f => f.id === "combinedSalesPercent")?.set?.("5");
  fields.find(f => f.id === "countyEffectivePercentOfGross")?.set?.("1");
  fields.find(f => f.id === "cityEffectivePercentOfGross")?.set?.("2");
  fieldsFor("Home", s, advanced)
    .find(f => f.id === "annualPropertyBill")
    ?.set?.("2999.50");
  const changed = topicEstimate(request, data);
  const tax = complete(changed.home);
  assert.equal(tax.netYearlyTax, 27325.5);
  for (const [id, value] of Object.entries({
    "federal-income": 13176,
    "county-income": 1000,
    "city-income": 2000,
    sales: 500,
    property: 2999.5,
  }))
    assert.equal(tax.lines.find(l => l.id === id)?.amount, value, id);
  assert.deepEqual(changed.destination, baseline.destination);
  assert.deepEqual(changed.quantities, baseline.quantities);
  const returned = changeHome(changeHome(s, "US-NY"), "US-TX");
  assert.equal(returned.homeOverrides, undefined);
  assert.equal(returned.household.annualTaxableSpending, 10000);
  assert.deepEqual(topicEstimate({ ...request, scenario: returned }, data), baseline);
});

test("Texas renting family: spending changes both columns; the rate changes Texas alone", () => {
  const s = parseScenario(fixtures[1].scenario);
  s.filingUnit.caRenterEligible = true;
  const request = { scenario: s, destination: "US-CA" as const };
  const baseline = topicEstimate(request, data);
  assert.equal(complete(baseline.home).netYearlyTax, 13477);
  const fields = fieldsFor("Household", s, advanced);
  fields.find(f => f.id === "annualTaxableSpending")?.set?.("19999.5");
  const edited = topicEstimate(request, data);
  assert.equal(complete(edited.home).netYearlyTax, 19999.5 * 0.082 + 6200 + 1450 + 4843);
  assert.ok(Math.abs(complete(edited.destination).netYearlyTax - 16676.95505) < 1e-8);
  fields.find(f => f.id === "combinedSalesPercent")?.set?.("10");
  const final = topicEstimate(request, data);
  assert.equal(complete(final.home).netYearlyTax, 19999.5 * 0.1 + 6200 + 1450 + 4843);
  assert.deepEqual(final.destination, edited.destination);
});

test("missing comparison data stays missing; the home calculation still resolves its defaults", () => {
  const s = parseScenario(fixtures[0].scenario);
  const onlyHome = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const result = topicEstimate({ scenario: s, destination: "US-CA" }, onlyHome);
  assert.equal(result.destination.status, "missing");
  assert.equal(complete(result.home).netYearlyTax, fixtures[0].expected["US-NY"].netYearlyTax);
});

test("after-tax premiums and traditional versus Roth deferrals change the renting family's tax bases", () => {
  const s = parseScenario(fixtures[1].scenario);
  fieldsFor("Household", s, advanced)
    .find(f => f.id === "treatment-1")
    ?.set?.("after-tax");
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 14263);
  const retirement = fieldsFor("Retirement", s, advanced);
  retirement.find(f => f.id === "traditional401kAnnual-1")?.set?.("4000");
  retirement.find(f => f.id === "roth401kAnnual-1")?.set?.("1000");
  assert.equal(complete(topicEstimate({ scenario: s }, data).home).netYearlyTax, 14383);
});

test("malformed or wrongly scoped saved overrides are rejected before the worker", () => {
  const scenario = parseScenario(fixtures[0].scenario);
  const params = new URLSearchParams(usScenarioHash(scenario).slice(1));
  const draft = JSON.parse(params.get("draft") ?? "");
  for (const patch of [
    { household: { annualTaxableSpending: -1 } },
    { household: { qualifyingRentMonths: 13 } },
    { homeOverrides: { ...draft.homeOverrides, combinedSalesPercent: 101 } },
    { homeOverrides: { ...draft.homeOverrides, countyEffectivePercentOfGross: null } },
    { homeOverrides: { ...draft.homeOverrides, home: "US-CA" } },
    { homeOverrides: { ...draft.homeOverrides, year: 2025 } },
    { homeOverrides: { home: scenario.home, year: scenario.year, propertyReliefAlreadyIncluded: false } },
  ]) {
    params.set("draft", JSON.stringify({ ...draft, ...patch }));
    assert.equal(readUsDraft(params), null);
  }
});
