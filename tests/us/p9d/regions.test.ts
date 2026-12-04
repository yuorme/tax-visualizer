import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear, regions } from "../../../src/us/data/load.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import households from "../p8b/households.json" with { type: "json" };
import tiers from "./golden.json" with { type: "json" };

const data = loadYear(2026);

for (const { adults, dependents, tier, premiums } of tiers) {
  test(`P5 returns the premium tier and payments for ${adults} adult(s) and ${dependents} dependent(s)`, () => {
    const scenario = parseScenario(households[1].scenario);
    const unit = scenario.filingUnit;
    unit.adults.length = adults;
    unit.dependents.length = dependents;
    unit.filingStatus = adults === 2 ? "married-filing-jointly" : "single";
    for (const worker of unit.adults) delete worker.annualHealthPremium;
    const result = calculateWageBases(scenario, data.federal);
    assert.equal(result.status, "complete");
    assert.deepEqual(
      result.value.map(w => w.healthPremiumTier),
      premiums.map(() => tier),
    );
    assert.deepEqual(
      result.value.map(w => w.healthPremium.status === "available" && w.healthPremium.value),
      premiums,
    );
  });
}

test("regional totals use the P8b household, including home defaults and home-only overrides", () => {
  const owner = households[0];
  const scenario = parseScenario(owner.scenario);
  // Keep a home-only property bill and city rate while inspecting a different region and a third-state ledger.
  const request = { scenario, destination: "US-TX" as const };
  const ledger = topicEstimate(request, data);
  for (const [region, code] of [
    ["west", "US-CA"],
    ["northeast", "US-NY"],
    ["south-central", "US-TX"],
  ] as const) {
    const result = topicEstimate({ ...request, chartMembers: regions[region] }, data);
    const amount = result.chart.find(c => c.jurisdiction === code)?.total;
    assert.ok(amount !== undefined && amount !== null);
    assert.ok(Math.abs(amount - owner.expected[code].netYearlyTax) < 1e-8);
    assert.deepEqual(result.quantities, ledger.quantities);
    assert.deepEqual(result.home, ledger.home);
    assert.deepEqual(result.destination, ledger.destination);
    assert.deepEqual(result.sources, ledger.sources);
  }
});

test("renter links reject an explicit mortgage interest entry, including zero", () => {
  const renter = parseScenario(households[1].scenario);
  const read = () => readUsDraft(new URLSearchParams(usScenarioHash(renter).slice(1)));
  assert.deepEqual(read(), renter);
  for (const interest of [40000, 0]) {
    renter.household.annualMortgageInterest = interest;
    assert.throws(() => parseScenario(renter), /annualMortgageInterest/);
    assert.equal(read(), null);
  }
});

test("partial and absent jurisdictions have no full-total bar", () => {
  const scenario = parseScenario(households[0].scenario);
  const ny = structuredClone(data.jurisdictions.find(j => j.jurisdiction === "US-NY"));
  assert.ok(ny);
  ny.employeePayroll = { status: "missing", reason: "Payroll collection pending" };
  const result = topicEstimate({ scenario, chartMembers: ["US-NY", "US-CT"] }, { ...data, jurisdictions: [ny] });
  assert.equal(result.home.status, "available");
  assert.ok(result.home.tax.knownTaxSubtotal > 0);
  assert.deepEqual(result.chart, [
    { jurisdiction: "US-NY", total: null, subtotal: result.home.tax.knownTaxSubtotal },
    { jurisdiction: "US-CT", total: null, subtotal: null },
  ]);
});
