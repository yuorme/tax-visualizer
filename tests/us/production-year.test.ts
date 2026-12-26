import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
import { packedCopies } from "../../scripts/us/test-fixtures/year-copies.ts";
import { openSnapshot, readSnapshot, writeSnapshot } from "../../scripts/us/test-fixtures/year-snapshot.ts";
import { loadYear } from "../../src/us/data/load.ts";
import { trackEvidence } from "../../src/us/engine/state/credits/evidence.ts";
import { federal, year as parameters } from "./p4-fed/parameters.ts";
import { pilotColumn, pilotPrograms } from "./p4-fed/pilot-parameters.ts";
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

test("the snapshot a test run shares equals a cold load of the whole year", async t => {
  // Check the run's own snapshot. A file run directly has none, so make one.
  let shared = readSnapshot(2026);
  if (!shared) {
    assert.equal(process.env.US_YEAR_SNAPSHOT, undefined);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "tax-us-year-"));
    t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const reference = await writeSnapshot(path.join(folder, "year.v8"), 2026);
    shared = openSnapshot(2026, reference);
  }
  assert.ok(shared);
  assert.deepEqual(packedCopies(shared)(), cold);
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

test("a warm 2026 snapshot cannot satisfy a 2025 request", () => {
  assert.throws(() => productionYear(2025), /US data supports tax year 2026 only/);
});

test("two callers get distinct years, federal defaults and state tables", () => {
  const first = productionYear(2026);
  const second = productionYear(2026);
  assert.notEqual(first, second);
  assert.notEqual(first.federal.defaults, second.federal.defaults);
  assert.notEqual(first.jurisdictions[0].incomeTax.schedule, second.jurisdictions[0].incomeTax.schedule);
});

test("the credit evidence tracker can wrap nested reads on a private fixture", () => {
  const [program] = pilotPrograms(newYork.incomeTax.schedule);
  const used = new Set<typeof program.evidence>();
  const tracked = trackEvidence(program, used);
  assert.deepEqual(Object.keys(tracked.params), Object.keys(program.params));
  assert.ok(used.has(program.evidence));
});

test("a pilot column caller can remove a New York schedule program privately", () => {
  const programs = pilotPrograms(pilotColumn("NY").incomeTax.schedule);
  const count = programs.length;
  assert.ok(programs.pop());
  assert.equal(pilotPrograms(pilotColumn("NY").incomeTax.schedule).length, count - 1);
});

test("a later pilot column lookup still has the complete New York schedule", () => {
  const ny = cold.jurisdictions.find(column => column.jurisdiction === "US-NY");
  assert.ok(ny);
  assert.deepEqual(pilotColumn("NY").incomeTax.schedule, ny.incomeTax.schedule);
});

test("P8b named columns share mutations only within the current test", () => {
  assert.ok(pilotPrograms(newYork.incomeTax.schedule).pop());
  texas.sales.combinedRate = newYork.sales.combinedRate;
  assert.equal(pilot.jurisdictions[2].sales.combinedRate, newYork.sales.combinedRate);
});

test("later P8b consumers still see both original named columns", () => {
  assert.deepEqual(
    newYork,
    cold.jurisdictions.find(j => j.jurisdiction === "US-NY"),
  );
  assert.deepEqual(
    texas,
    cold.jurisdictions.find(j => j.jurisdiction === "US-TX"),
  );
});

// Read the live export inside each test, after the helper has installed its private copy.
for (const [name, current] of Object.entries({
  parameters: () => parameters,
  midwest: () => midwest,
  northeast: () => northeast,
  southCentral: () => southCentral,
  west: () => west,
  pilot: () => pilot,
})) {
  test(`${name} permits nested mutations on this test's copy`, () => {
    const year = current();
    delete year.federal.defaults.health.hawaiiPrepaidHealth;
    assert.ok(year.jurisdictions.pop());
    assert.equal(current().federal.defaults.health.hawaiiPrepaidHealth, undefined);
  });

  test(`${name} still exposes the original defaults and columns in a later test`, () => {
    const year = current();
    assert.deepEqual(year.federal.defaults.health, cold.federal.defaults.health);
    const codes = year === pilot ? ["US-CA", "US-NY", "US-TX"] : cold.jurisdictions.map(j => j.jurisdiction);
    assert.deepEqual(
      year.jurisdictions.map(j => j.jurisdiction),
      codes,
    );
  });
}
