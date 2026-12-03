import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type GoldenCase, inputFor } from "../p6a-sc/helpers.ts";
import golden from "./arkansas-low-income-golden.json" with { type: "json" };

function arkansasProjection(file: string) {
  return jurisdictionDataSchema.parse(parse(fs.readFileSync(new URL(file, import.meta.url), "utf8")));
}
const scheduleData = arkansasProjection("inputs/2026/south-central/AR.yaml").incomeTax.schedule;
const creditData = arkansasProjection("../p6c-ar/inputs/AR.yaml");
const credits = createStateCreditCalculator();

interface Example {
  id: string;
  wages: number[];
  dependentFacts: GoldenCase["dependentFacts"];
  gap?: string;
  expected?: {
    status: string;
    taxable: number;
    line28: number;
    tax: number;
  } & ({ personalEntitlement: number; additionalEntitlement: number; net: number } | { creditGap: string });
}

const examples = golden as Example[];
for (const f of examples) {
  test(`AR1000F low-income table: ${f.id}`, async t => {
    const input = inputFor({
      ...f,
      jurisdiction: "US-AR",
      status: f.wages.length === 2 ? "married-filing-jointly" : "head-of-household",
    });
    input.data.incomeTax.schedule = scheduleData;
    input.data.incomeTax.credits = creditData.incomeTax.credits;
    input.data.housingCredits = creditData.housingCredits;
    const bases = calculateStateBase(input);
    if (bases.status === "incomplete") {
      assert.equal(bases.gaps[0].path, f.gap);
      return;
    }
    const [base] = bases.value;
    const result = calculateStateSchedule({ ...input, base });
    if (result.status === "incomplete") {
      assert.equal(result.gaps[0].path, f.gap);
      return;
    }
    const schedule = result.value;
    assert.ok(f.expected, f.id);
    const { status, taxable, line28, tax, ...expectedCredit } = f.expected;
    await t.test("base and schedule", () => {
      assert.deepEqual(
        {
          status: base.filingStatus,
          taxable: base.taxableIncome,
          line28: schedule.returnLines.arLine28,
          tax: schedule.taxBeforeCredits,
        },
        { status, taxable, line28, tax },
      );
    });
    await t.test("line 7B and net tax", () => {
      const result = credits({ ...input, base, schedule });
      if ("creditGap" in expectedCredit) {
        assert.equal(result.status, "incomplete");
        assert.equal(result.gaps[0].path, expectedCredit.creditGap);
        return;
      }
      const tax = complete(result);
      const { personalEntitlement, additionalEntitlement, net } = expectedCredit;
      assert.equal(tax.returnLines["credit:ar-personal-credit:entitlement"], personalEntitlement);
      assert.equal(tax.returnLines["credit:ar-additional-credit:entitlement"], additionalEntitlement);
      assert.equal(tax.netIncomeTax, net);
    });
  });
}

test("unresolved line 7B claims only block schedules with different possible outcomes", () => {
  const child = {};
  const newborn = { relationship: "foster-child" as const, age: 0, monthsInHome: 2 };
  function schedule(wages: number, dependentFacts: GoldenCase["dependentFacts"]) {
    const input = inputFor({ jurisdiction: "US-AR", status: "head-of-household", wages: [wages], dependentFacts });
    const [base] = complete(calculateStateBase(input));
    input.data.incomeTax.schedule = scheduleData;
    return calculateStateSchedule({ ...input, base });
  }
  // The newborn might be the second claim. Both low-income tables give zero at $20,000,
  // and both revert to the ordinary schedule at $30,000.
  for (const [wages, line28, tax] of [
    [20000, 20000, 0],
    [30000, 27530, 652],
  ]) {
    const result = complete(schedule(wages, [child, newborn]));
    assert.equal(result.returnLines.arLine28, line28);
    assert.equal(result.taxBeforeCredits, tax);
  }
  assert.equal(complete(schedule(20850, [child, child, newborn])).taxBeforeCredits, 0);
  const gap = schedule(20850, [child, newborn]);
  assert.equal(gap.status, "incomplete");
  if (gap.status === "incomplete") assert.match(gap.gaps[0].reason, /residence since birth/);
});
