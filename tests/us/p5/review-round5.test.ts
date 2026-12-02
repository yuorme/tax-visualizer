import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import type { FilingStatus } from "../../../src/us/contracts/values.ts";
import { federalDataSchema } from "../../../src/us/data/schema.ts";
import {
  calculateFederal,
  calculateFederalPayroll,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import { candidate, child, complete, data, near, scenario } from "./helpers.ts";

const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));

function withUnknownIncomeProgram(filingStatuses: FilingStatus[]) {
  const federal = structuredClone(data);
  if (federal.incomeTax.status !== "available") throw new Error("Missing fixture income tax");
  federal.incomeTax.programs.push({
    ...federal.incomeTax.programs[0],
    id: "unknown-income",
    program: "unknown-income-v1",
    filingStatuses,
  });
  return federalDataSchema.parse(federal);
}

for (const fixture of golden.reviewRound5)
  test(`round 5 golden: ${fixture.name}`, () => {
    const s = scenario(fixture.wages);
    s.filingUnit.adults.forEach((adult, i) => {
      if (fixture.defaultHealth) delete adult.annualHealthPremium;
      Object.assign(adult, fixture.workers?.[i]);
    });
    s.filingUnit.dependents = Array.from({ length: fixture.children ?? 0 }, (_, i) => child(`child-${i}`));
    const federal = fixture.unknownIncomeStatuses ? withUnknownIncomeProgram(fixture.unknownIncomeStatuses) : data;
    const workers = complete(calculateWageBases(s, federal));
    if (fixture.workerExpected) {
      for (const [key, expected] of Object.entries(fixture.workerExpected)) {
        const actual = workers[0][key as keyof (typeof workers)[number]];
        assert.equal(typeof actual, "number", key);
        near(actual as number, expected as number);
      }
    }
    const input = { filingUnit: s.filingUnit, workers, scenario: s, data: federal, candidate: candidate() };
    if (fixture.payrollExpected) {
      const premium = workers[0].healthPremium;
      assert.ok(premium.status === "available" && premium.origin === "Default");
      assert.equal(premium.evidence.estimated, true);
      const payroll = calculateFederalPayroll(input);
      assert.equal(payroll.length, Object.keys(fixture.payrollExpected).length);
      for (const [id, expected] of Object.entries(fixture.payrollExpected)) {
        const line = payroll.find(line => line.id === id);
        assert.equal(line?.status, "estimated");
        if (line?.status !== "estimated") throw new Error(`Missing estimated ${id}`);
        near(line.amount, expected as number);
        assert.ok(
          line.evidence.some(evidence => isDeepStrictEqual(evidence, premium.evidence)),
          id,
        );
      }
    }
    const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = input.candidate;
    const final = complete(calculateFederal(input));
    const provisional = complete(calculateFederalProvisional({ ...input, candidate: provisionalCandidate }));
    assert.equal(provisional.pass, "preliminary");
    for (const result of [final, provisional.linesBeforeIncomeTaxSalt]) {
      for (const [key, expected] of Object.entries(fixture.expected)) {
        const [first, second] = key.split(".");
        const actual = second ? result.additionalLines[second] : result[first as keyof typeof result];
        assert.equal(typeof actual, "number", key);
        near(actual as number, expected as number);
      }
    }
  });

test("applicable unknown income program reports its named gap on both returns", () => {
  const federal = withUnknownIncomeProgram(["head-of-household", "single"]);
  if (federal.incomeTax.status !== "available") throw new Error("Missing fixture income tax");
  federal.incomeTax.programs.unshift({
    ...federal.incomeTax.programs[0],
    id: "unknown-joint-income",
    program: "unknown-joint-income-v1",
    filingStatuses: ["married-filing-jointly"],
  });
  const s = scenario([100000]);
  const input = {
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, federal)),
    scenario: s,
    data: federal,
    candidate: candidate(),
  };
  const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = input.candidate;
  for (const result of [
    calculateFederal(input),
    calculateFederalProvisional({ ...input, candidate: provisionalCandidate }),
  ]) {
    assert.equal(result.status, "incomplete");
    if (result.status !== "incomplete") throw new Error("Applicable unsupported formulas must remain a gap");
    assert.deepEqual(result.gaps, [{ path: "unknown-income-v1", reason: "Unsupported federal income program" }]);
  }
});
