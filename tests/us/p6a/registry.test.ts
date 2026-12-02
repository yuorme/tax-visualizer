import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  type BaseRuleContext,
  calculateStateBase,
  createStateBaseCalculator,
  type StateBaseRegistry,
} from "../../../src/us/engine/state/base/index.ts";
import { arAgiProrated } from "./examples/ar-agi-prorated.ts";
import { kyFixedStandard } from "./examples/ky-fixed-standard.ts";
import { assertExpected, complete, type GoldenCase, inputFor } from "./helpers.ts";

const rules: StateBaseRegistry = {
  "example-ky-fixed-standard": kyFixedStandard,
  "example-ar-agi-prorated": arAgiProrated,
};
const examples: (Omit<GoldenCase, "expected"> & {
  program: string;
  params: BaseRuleContext["program"]["params"];
  evidence: BaseRuleContext["program"]["evidence"];
  expectedCandidates: GoldenCase["expected"][];
})[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "regional-golden.json"), "utf8"));

for (const example of examples) {
  test(`regional candidate API independent golden: ${example.id}`, () => {
    const input = inputFor({ ...example, jurisdiction: "US-CA" });
    input.data.jurisdiction = example.jurisdiction;
    if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
    const primary = input.data.incomeTax.base.programs[0];
    input.data.incomeTax.base.programs = [
      { ...primary, program: example.program, params: example.params, evidence: example.evidence },
    ];
    const calculate = createStateBaseCalculator(rules);
    const before = structuredClone(input);
    const iterable = complete(calculate.candidates(input));
    const candidates = [...iterable];
    assert.equal(candidates.length, 2, "one ordinary and one prescribed split, with no companion or enumeration");
    assert.deepEqual(
      candidates.map(c => c.filing),
      ["federal-unit", "separate-on-one-return"],
    );
    candidates.forEach((candidate, i) => {
      assertExpected(candidate.bases, example.expectedCandidates[i]);
    });
    assert.deepEqual([...iterable], candidates, "candidate iterables can be scored more than once");
    assert.deepEqual(complete(calculate(input)), candidates[0].bases);
    const split = complete(calculate(input, { filing: "separate-on-one-return" }));
    assert.deepEqual(split, candidates[1].bases);
    assert.deepEqual(
      split.map(base => base.adultIds),
      [["adult-0"], ["adult-1"]],
    );
    assert.ok(split.every(base => base.filingStatus === "married-filing-separately"));
    assert.ok(split.every(base => base.election === example.stateElection));
    assert.equal(new Set(split.map(base => base.unitId)).size, 2);
    assert.equal(
      split.reduce((sum, base) => sum + base.returnLines.creditOwner, 0),
      1,
    );
    const allocation = split.map(base => base.deduction);
    assert.deepEqual(
      complete(calculate(input, { filing: "separate-on-one-return", deductionAllocation: allocation })),
      split,
    );
    assert.equal(
      calculate(input, {
        filing: "separate-on-one-return",
        deductionAllocation: [allocation[0] - 1, allocation[1] + 1],
      }).status,
      "incomplete",
      "other nonnegative shares with the same sum are still illegal",
    );
    assert.deepEqual(input, before);
    assert.equal(calculateStateBase(input).status, "incomplete", "examples are never production registrations");
  });
}

test("verified-zero is shared once by production and isolated regional calculators", () => {
  const calculate = createStateBaseCalculator({}, rules, {});
  for (const jurisdiction of ["US-AK", "US-NV", "US-WA", "US-WY", "US-NH", "US-SD"] as const) {
    const input = inputFor({ jurisdiction: "US-CA", wages: [100000], stateElection: "no-deduction" });
    if (input.pass !== "final") throw new Error("fixture");
    input.data.jurisdiction = jurisdiction;
    if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
    input.data.incomeTax.base.programs[0].program = "verified-zero";
    const expected = [{ adjustedGrossIncome: 0, deduction: 0, exemptions: 0, taxableIncome: 0 }];
    assertExpected(complete(calculate(input)), expected);
    assertExpected(complete(calculateStateBase(input)), expected);
    const candidates = [...complete(calculate.candidates(input))];
    assert.equal(candidates.length, 1);
    assertExpected(candidates[0].bases, expected);
    assert.equal(calculate(input, { filing: "separate-on-one-return" }).status, "incomplete");
    assert.equal(calculate({ ...input, elections: { ...input.elections, state: "standard" } }).status, "incomplete");
    assert.equal(calculate({ ...input, federalTaxSubtraction: 1 }).status, "incomplete");
  }
  assert.throws(() => createStateBaseCalculator({ "verified-zero": kyFixedStandard }), /Duplicate/);
});

test("candidate providers keep eager coverage failures inside the public Covered result", () => {
  const input = inputFor({ jurisdiction: "US-DC", wages: [70000, 70000] });
  input.elections.state = "itemized";
  assert.equal(calculateStateBase.candidates(input).status, "incomplete");
  input.elections.state = "standard";
  if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
  input.data.incomeTax.base.programs[1].program = "unregistered-component";
  assert.equal(calculateStateBase.candidates(input).status, "incomplete");
});
