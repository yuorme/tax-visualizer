import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { FederalReturnLines } from "../../../src/us/contracts/stages.ts";
import {
  calculateFederal,
  calculateFederalPayroll,
  calculateFederalProvisional,
  calculateWageBases,
  federalCoverage,
} from "../../../src/us/engine/federal/index.ts";
import { candidate, child, complete, data, near, scenario } from "./helpers.ts";

const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));

function expectLines(result: FederalReturnLines, expected: Record<string, number>) {
  for (const [key, value] of Object.entries(expected)) {
    const [first, second] = key.split(".");
    const actual = second ? result.additionalLines[second] : result[first as keyof typeof result];
    assert.equal(typeof actual, "number", key);
    near(actual as number, value);
  }
}

for (const fixture of golden.reviewRound4)
  test(`round 4 golden: ${fixture.name}`, () => {
    const s = scenario(fixture.wages);
    s.filingUnit.adults.forEach((adult, i) => {
      Object.assign(adult, fixture.workers?.[i]);
    });
    s.filingUnit.dependents = Array.from({ length: fixture.children ?? 0 }, (_, i) =>
      child(`child-${i}`, {
        eligibleSsn: fixture.dependentSsns?.[i] ?? true,
        eitcQualifyingChild: fixture.dependentQualifiesForEitc ?? true,
      }),
    );
    const federal = structuredClone(data);
    if (fixture.missingPayroll) federal.payroll = { status: "missing", reason: "Not collected" };
    if (fixture.unrelatedPayrollStatuses) {
      assert.equal(federal.payroll.status, "available");
      if (federal.payroll.status !== "available") throw new Error("Missing fixture payroll");
      federal.payroll.programs.push({
        ...federal.payroll.programs[0],
        id: "unrelated-payroll",
        program: "unknown-unrelated-payroll-v1",
        filingStatuses: fixture.unrelatedPayrollStatuses,
      });
    }
    const input = {
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, federal)),
      scenario: s,
      data: federal,
      candidate: candidate(fixture.election, 0, 0, fixture.propertyTax),
    };
    const payroll = calculateFederalPayroll(input);
    if (fixture.payrollExpected) {
      for (const [id, expected] of Object.entries(fixture.payrollExpected)) {
        const line = payroll.find(line => line.id === id);
        assert.equal(line?.status, "calculated");
        if (line?.status !== "calculated") throw new Error(`Missing ${id}`);
        near(line.amount, expected as number);
      }
      const gaps = payroll.filter(line => line.status === "missing");
      assert.deepEqual(
        gaps.map(line => line.id),
        fixture.unrelatedPayrollGap ? ["unrelated-payroll"] : [],
      );
      if (fixture.unrelatedPayrollGap) assert.match(gaps[0].reason, /unknown-unrelated-payroll-v1/);
      assert.equal(payroll.length, Object.keys(fixture.payrollExpected).length + gaps.length);
    }
    expectLines(complete(calculateFederal(input)), fixture.expected);
    const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = input.candidate;
    const provisional = complete(calculateFederalProvisional({ ...input, candidate: provisionalCandidate }));
    assert.equal(provisional.pass, "preliminary");
    expectLines(provisional.linesBeforeIncomeTaxSalt, fixture.expected);
  });

for (const [formula, parameter, id] of [
  ["us-federal-social-security-v1", "employee-rate", "federal-social-security"],
  ["us-federal-medicare-v1", "employee-rate", "federal-medicare"],
  ["us-federal-medicare-v1", "additional-rate", "federal-additional-medicare"],
])
  test(`ACTC payroll alternative requires ${id} on final and provisional returns`, () => {
    const federal = structuredClone(data);
    if (federal.payroll.status !== "available") throw new Error("Missing fixture payroll");
    const rule = federal.payroll.programs.find(rule => rule.program === formula);
    assert.ok(rule);
    rule.params[parameter] = { status: "missing", unit: "fraction", reason: "Uncollected FICA input" };
    const s = scenario([31000]);
    Object.assign(s.filingUnit.adults[0], { age: 60, traditional401kAnnual: 30000 });
    s.filingUnit.dependents = [child("a"), child("b"), child("c")];
    const input = {
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, federal)),
      scenario: s,
      data: federal,
      candidate: candidate(),
    };
    const payroll = calculateFederalPayroll(input);
    assert.deepEqual(
      payroll.filter(line => line.status === "missing").map(line => line.id),
      [id],
    );
    const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = input.candidate;
    for (const result of [
      calculateFederal(input),
      calculateFederalProvisional({ ...input, candidate: provisionalCandidate }),
    ]) {
      assert.equal(result.status, "incomplete");
      if (result.status !== "incomplete") throw new Error("Missing FICA must remain a dependency");
      assert.deepEqual(
        result.gaps.map(gap => gap.path),
        [id],
      );
      assert.match(result.gaps[0].reason, /Uncollected FICA input/);
    }
  });

test("ACTC needs payroll immediately below equality on final and provisional returns", () => {
  const federal = structuredClone(data);
  federal.payroll = { status: "missing", reason: "Uncollected FICA data" };
  const s = scenario([36499, 0]);
  s.filingUnit.dependents = [child("a"), child("b"), child("c")];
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
    if (result.status !== "incomplete") throw new Error("Payroll is required below the refundable limit");
    assert.deepEqual(
      result.gaps.map(gap => gap.path),
      ["federal-social-security"],
    );
  }
});

test("tooltip copy explains the dependent-qualification attestation", () => {
  const text = federalCoverage.assumptions.find(text => /Dependent qualification flags/.test(text));
  assert.ok(text);
  for (const fact of ["relationship", "support", "residency", "citizenship", "student", "disability"])
    assert.ok(text.includes(fact), fact);
  assert.match(text, /ODC.*non-identification/);
});
