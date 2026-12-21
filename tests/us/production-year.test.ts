import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
import { loadYear } from "../../src/us/data/load.ts";
import { federal, year as parameters } from "./p4-fed/parameters.ts";
import { pilotColumn } from "./p4-fed/pilot-parameters.ts";
import { newYork, pilot, texas } from "./p8b/production.ts";
import { year as midwest } from "./p414-midwest/production.ts";
import { year as northeast } from "./p414-northeast/production.ts";
import { year as southCentral } from "./p414-south-central/production.ts";
import { year as west } from "./p414-west/production.ts";

const cold = loadYear(2026);

test("regional and federal helpers match a cold production load and own separate graphs", () => {
  const years = [parameters, midwest, southCentral, west];
  assert.equal(new Set(years.map(year => year.federal.defaults)).size, years.length);
  for (const year of years) {
    assert.deepEqual(year, cold);
    // validateYear attaches the same limits to each non-Michigan column.
    const [first, second] = year.jurisdictions.filter(column => column.jurisdiction !== "US-MI");
    assert.ok(first.federalBenefitLimits);
    assert.equal(first.federalBenefitLimits, second.federalBenefitLimits);
  }
  assert.equal(northeast, southCentral);
  assert.equal(federal, parameters.federal);
  assert.equal(
    pilotColumn("NY"),
    parameters.jurisdictions.find(column => column.jurisdiction === "US-NY"),
  );
});

test("P8b preserves cold pilot order and shares its own NY and TX columns", () => {
  const jurisdictions = ["US-CA", "US-NY", "US-TX"].map(code => cold.jurisdictions.find(j => j.jurisdiction === code));
  assert.deepEqual(pilot, { ...cold, jurisdictions });
  assert.equal(pilot.jurisdictions[1], newYork);
  assert.equal(pilot.jurisdictions[2], texas);
  assert.notEqual(newYork, pilotColumn("NY"));
});

test("mutating a private year cannot affect existing or future copies, even without disk access", t => {
  const reads = t.mock.method(fs, "readFileSync");
  const copy = productionYear(2026);
  copy.jurisdictions[0].federalBenefitLimits = undefined;
  copy.jurisdictions.pop();
  delete copy.federal.defaults.health.hawaiiPrepaidHealth;
  assert.deepEqual(midwest, cold);
  assert.deepEqual(productionYear(2026), cold);
  assert.equal(reads.mock.callCount(), 0);
});
