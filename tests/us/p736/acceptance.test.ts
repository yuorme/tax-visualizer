import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  acceptsRun,
  comparisons,
  differenceFields,
  readTable,
  tolerance,
} from "../../../scripts/us/acceptance/compare.ts";
import { handStates, separateComponents } from "../../../scripts/us/acceptance/scope.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";

test("each home is priced against its pinned signed liabilities and first-wave hand worksheets", () => {
  const inventory = readTable("triage");
  const launch = loadProfiles(2026);
  const runs = new Map<string, boolean[]>();
  for (const result of comparisons()) {
    const saved = inventory.get(result.id);
    assert.ok(saved, result.id);
    inventory.delete(result.id);
    const outcome = !result.complete ? "incomplete" : Math.abs(result.delta) <= tolerance ? "within" : "mismatch";
    assert.ok(!result.complete || Number.isFinite(result.delta), result.id);
    assert.equal(saved.outcome, outcome, result.id);
    assert.equal(saved.gaps, result.gaps, result.id);
    // Each material difference remains a publication failure. A changed or eliminated difference needs retriage.
    // Rows without a complete return can still expose a measurable payroll difference.
    for (const field of differenceFields) {
      const amount = result[field];
      assert.equal(saved[field], Number.isFinite(amount) ? amount.toFixed(2) : "", `${result.id} ${field}`);
    }
    if (outcome === "mismatch") assert.ok(["a", "b", "c", "open"].includes(saved.cause) && saved.finding, result.id);
    if (result.complete || result.state !== "NH") {
      assert.equal(result.handDelta !== undefined, handStates.has(result.state));
    }
    if (result.complete && result.handDelta !== undefined) {
      assert.ok(Math.abs(result.handDelta) < 0.01, `${result.id} hand components differ by ${result.handDelta}`);
    }
    const code = `US-${result.state}`;
    const cases = runs.get(code) ?? [];
    cases.push(acceptsRun(result));
    runs.set(code, cases);
  }
  assert.equal(inventory.size, 0, "unexpected triage rows");
  const profileCount = launch.profiles.reduce((n, profile) => n + profile.tenures.length, 0);
  assert.deepEqual([...runs.keys()].sort(), [...jurisdictionSchema.options].sort());
  for (const [code, cases] of runs) assert.equal(cases.length, profileCount, code);
  const verified = [...runs]
    .filter(([, cases]) => cases.every(Boolean))
    .map(([code]) => code)
    .sort();
  assert.deepEqual([...launch.acceptance.verifiedJurisdictions].sort(), verified);
  for (const [reason, source] of Object.values(separateComponents)) {
    assert.ok(
      reason.length && fs.existsSync(new URL(`../../../docs/verification/2026/sources/${source}`, import.meta.url)),
    );
  }
});

test("acceptance requires a complete return, modeled agreement and the combined signed hand comparison", () => {
  assert.ok(acceptsRun({ complete: true, delta: -15, handDelta: 0 }));
  assert.ok(!acceptsRun({ complete: false, delta: 0, handDelta: 0 }));
  assert.ok(!acceptsRun({ complete: true, delta: 0 }));
  assert.ok(!acceptsRun({ complete: true, delta: 16, handDelta: -2 }));
  assert.ok(!acceptsRun({ complete: true, delta: -9, handDelta: -9 }));
  assert.ok(!acceptsRun({ complete: true, delta: NaN, handDelta: 0 }));
});
