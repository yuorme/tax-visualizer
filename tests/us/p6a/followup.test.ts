import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { StateScheduleTax } from "../../../src/us/contracts/stages.ts";
import type { FilingStatus } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { assertExpected, complete, type GoldenCase, inputFor } from "./helpers.ts";

const golden: {
  ct: Omit<GoldenCase, "id"> & {
    expectedSchedule: Partial<StateScheduleTax>;
    expectedScheduleLines: Record<string, number>;
  };
  ny: { status: FilingStatus; agi: number; line46: number | null; deduction: number; taxableIncome: number }[];
} = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "followup-golden.json"), "utf8"));

for (const [key, source, value] of [
  ["federalAlternativeMinimumTax", "alternativeMinimumTax", 283.25],
  ["federalAlternativeMinimumTaxableIncome", "alternativeMinimumTaxableIncome", 240000.5],
  ["federalAmtExemption", "amtExemption", 90100.75],
  ["federalTentativeMinimumTax", "tentativeMinimumTax", 38974.125],
] as const) {
  test(`P6a forwards ${key} exactly from the selected P5 pass, including zero`, () => {
    for (const preliminary of [true, false]) {
      for (const expected of [0, value]) {
        const input = inputFor({ jurisdiction: "US-CA", wages: [100000], preliminary });
        const federal = federalLines(input);
        // Distinct fractional sentinels detect rounding, defaulting and wrong-source forwarding.
        if (source === "alternativeMinimumTax") federal.alternativeMinimumTax = expected;
        else federal.additionalLines = { ...federal.additionalLines, [source]: expected };
        const [base] = complete(calculateStateBase(input));
        assert.ok(Object.hasOwn(base.returnLines, key));
        assert.equal(base.returnLines[key], expected);
        const [candidate] = complete(stateBaseCandidates(input));
        assert.equal(candidate.bases[0].returnLines[key], expected);
      }
    }
  });
}

test("P5 positive federal AMT flows through production CT P6a and P6b without supplied federal return lines", () => {
  const baseData = loadYear(2026, path.join(import.meta.dirname, "../p6a-ne/inputs"));
  const scheduleData = loadYear(2026, path.join(import.meta.dirname, "../p6b/inputs"));
  const input = inputFor(golden.ct, baseData);
  const schedule = scheduleData.jurisdictions.find(j => j.jurisdiction === "US-CT");
  assert.ok(schedule);
  // Combine the existing sourced stage projections without altering either fixture.
  input.data.incomeTax.schedule = schedule.incomeTax.schedule;
  const [base] = complete(calculateStateBase(input));
  assertExpected([base], golden.ct.expected);
  assert.equal(federalLines(input).regularIncomeTax, 38691);
  const tax = complete(calculateStateSchedule({ ...input, base }));
  for (const [key, expected] of Object.entries(golden.ct.expectedSchedule)) {
    assert.equal(tax[key as keyof StateScheduleTax], expected, key);
  }
  for (const [key, expected] of Object.entries(golden.ct.expectedScheduleLines)) {
    assert.equal(tax.returnLines[key], expected, key);
  }
});

for (const fixture of golden.ny) {
  test(`NY Worksheet 3 independent golden: ${fixture.status} AGI ${fixture.agi}`, () => {
    for (const preliminary of [true, false]) {
      const input = inputFor({
        jurisdiction: "US-NY",
        wages: fixture.status === "married-filing-jointly" ? [fixture.agi, 0] : [fixture.agi],
        status: fixture.status,
        stateElection: "itemized",
        ownerTax: 20000,
        preliminary,
      });
      const [base] = complete(calculateStateBase(input));
      assert.equal(Object.hasOwn(base.returnLines, "itemizedLine46"), fixture.line46 !== null);
      if (fixture.line46 !== null) assert.equal(base.returnLines.itemizedLine46, fixture.line46);
      assertExpected([base], [{ deduction: fixture.deduction, taxableIncome: fixture.taxableIncome }]);
    }
  });
}
