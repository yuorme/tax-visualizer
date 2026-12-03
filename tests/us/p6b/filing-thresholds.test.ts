import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput, StateTaxBase } from "../../../src/us/contracts/stages.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { complete, inputFor as northeastInput } from "../p6a-ne/helpers.ts";
import { inputFor as southAtlanticInput } from "../p6a-sa/helpers.ts";
import { calculator, type Fixture, inputFor, near, read } from "./helpers.ts";

const golden: { year: number; cases: Fixture[] } = read("filing-threshold-golden.json");

function checkSchedule(fixture: Fixture, input = inputFor(fixture)) {
  const before = structuredClone(input);
  const result = complete(calculator(input));
  assert.ok(fixture.expected);
  for (const [key, expected] of Object.entries(fixture.expected))
    near(result[key as keyof typeof fixture.expected], expected);
  const applicable = input.data.incomeTax.schedule;
  assert.equal(applicable.status, "available");
  if (applicable.status === "available") {
    const program = applicable.programs.find(p => p.filingStatuses.includes(input.base.filingStatus));
    assert.ok(program);
    near(result.returnLines[program.id], fixture.expected.taxBeforeCredits);
  }
  assert.equal(result.unitId, input.base.unitId);
  assert.deepEqual(input, before, "Taxable income and P6a return lines must survive for subsequent credits");
}

for (const fixture of golden.cases) {
  test(`P6b filing threshold golden: ${fixture.id}`, () => {
    checkSchedule(fixture);
    // P3 excludes federal MFS; exercise all four schedule statuses directly, and all launch units through P6a.
    if (fixture.filingStatus === "married-filing-separately") return;
    const makeInput = fixture.jurisdiction === "US-NJ" ? northeastInput : southAtlanticInput;
    for (const preliminary of [true, false]) {
      assert.ok(fixture.agi !== undefined);
      const baseInput: StateBaseInput = makeInput({
        jurisdiction: fixture.jurisdiction,
        status: fixture.filingStatus,
        wages: fixture.filingStatus === "married-filing-jointly" ? [fixture.agi, 0] : [fixture.agi],
        dependents: fixture.dependents,
        preliminary,
      });
      const bases: readonly StateTaxBase[] = complete(calculateStateBase(baseInput));
      assert.equal(bases.length, 1);
      const base = bases[0];
      assert.equal(base.adjustedGrossIncome, fixture.agi);
      assert.equal(base.taxableIncome, fixture.taxableIncome);
      for (const [line, expected] of Object.entries(fixture.returnLines ?? {}))
        assert.equal(base.returnLines[line], expected, line);
      const scheduleInput = inputFor(fixture);
      scheduleInput.base = base;
      scheduleInput.filingUnit = baseInput.filingUnit;
      scheduleInput.workers = baseInput.workers;
      scheduleInput.elections = baseInput.elections;
      checkSchedule(fixture, scheduleInput);
    }
  });
}

test("P6b uses the P6a flag when federal income and state gross income straddle the threshold", () => {
  for (const preliminary of [true, false]) {
    const nj = northeastInput({ jurisdiction: "US-NJ", wages: [10001], premiums: [2], preliminary });
    const va = southAtlanticInput({ jurisdiction: "US-VA", wages: [11951], premiums: [2], preliminary });
    for (const [baseInput, expectedTax, expectedFlag] of [
      [nj, 126.014, 0],
      [va, 0, 1],
    ] as const) {
      const base = complete(calculateStateBase(baseInput))[0];
      assert.equal(base.returnLines.belowFilingThreshold, expectedFlag);
      const input = inputFor({
        id: "income-measure-control",
        jurisdiction: baseInput.data.jurisdiction,
        taxableIncome: base.taxableIncome,
        calculation: "NJ includes the premium in gross income; VA excludes it from VAGI.",
      });
      input.base = base;
      near(complete(calculator(input)).taxBeforeCredits, expectedTax);
    }
  }
});
