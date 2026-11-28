// Preserve PR #90's original feature snapshots separately from the locked shared scenario universe.
// Migrated from 9ab632a, with independently verified result corrections recorded in the verification notes (#226).
// Original inputs stay unchanged; expectations are never recaptured from the engine.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { computeAll } from "../src/engine/index.ts";
import { type Scenario, toHousehold } from "./golden/adapter.ts";
import { snapshot } from "./golden/snapshot.mjs";

const fixture: {
  scenarios: Scenario[];
  years: Record<string, Record<string, Record<string, unknown>>>;
} = JSON.parse(fs.readFileSync(new URL("./golden/other-income-original.json", import.meta.url), "utf8"));

for (const [year, expected] of Object.entries(fixture.years)) {
  test(`${year}: original other-income golden results for 10 households × 13 provinces`, () => {
    assert.equal(fixture.scenarios.length, 10);
    assert.equal(Object.keys(expected).length, 10);
    const data = loadYear(Number(year));
    // These pre-carbon specimens retain their original rule inputs, like history.test.ts's frozen specimens.
    // Activated carbon interactions have separate independent assertions in features/other-income.json.
    for (const province of data.provinces) delete province.carbon;
    // PR #90's 2025 specimens also predate ordinary fuel activation (#7). Preserve their original data
    // context and exact expectations; the original 2026 snapshots already include ordinary fuel.
    if (Number(year) === 2025) {
      delete data.federal.fuelTax;
      for (const province of data.provinces) delete province.fuelTax;
    }
    let checked = 0;
    for (const s of fixture.scenarios) {
      for (const { p, r } of computeAll(data, toHousehold(s))) {
        assert.deepStrictEqual(snapshot(r), expected[s.id][p.code], `scenario ${s.id}, ${p.code}`);
        checked++;
      }
    }
    assert.equal(checked, 130);
  });
}
