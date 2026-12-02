import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  calculateFederal,
  calculateFederalPayroll,
  calculateFederalProvisional,
  calculateWageBases,
  federalCoverage,
} from "../../../src/us/engine/federal/index.ts";
import { candidate, child, complete, data, near, scenario } from "./helpers.ts";

const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));

for (const fixture of golden.reviewRound3)
  test(`round 3 golden: ${fixture.name}`, () => {
    const s = scenario(fixture.wages, fixture.status);
    s.household = fixture.household ?? {};
    s.filingUnit.adults.forEach((adult, i) => {
      if (fixture.defaultHealth) delete adult.annualHealthPremium;
      Object.assign(adult, fixture.workers?.[i]);
    });
    s.filingUnit.dependents = Array.from({ length: fixture.children ?? 0 }, (_, i) =>
      child(`child-${i}`, { eligibleSsn: fixture.dependentSsns?.[i] ?? true }),
    );
    const federal = structuredClone(data);
    if (fixture.missingPayroll) federal.payroll = { status: "missing", reason: "Not collected" };
    const workers = complete(calculateWageBases(s, federal));
    const result = complete(
      calculateFederal({
        filingUnit: s.filingUnit,
        workers,
        scenario: s,
        data: federal,
        candidate: candidate(fixture.election, fixture.incomeTax, fixture.salesTax, fixture.propertyTax),
      }),
    );
    for (const [key, expected] of Object.entries(fixture.expected)) {
      const [first, second] = key.split(".");
      const actual = second ? result.additionalLines[second] : result[first as keyof typeof result];
      assert.equal(typeof actual, "number", key);
      near(actual as number, expected as number);
    }
    fixture.workerExpected?.forEach((expected: Record<string, number>, i: number) => {
      for (const [key, value] of Object.entries(expected)) {
        const actual =
          key === "healthPremium"
            ? workers[i].healthPremium.status === "available"
              ? workers[i].healthPremium.value
              : undefined
            : workers[i][key as keyof (typeof workers)[number]];
        assert.equal(typeof actual, "number", key);
        near(actual as number, value);
      }
    });
  });

test("payroll rejects missing, duplicate, extra and mismatched worker IDs", () => {
  const s = scenario([100000, 50000]);
  const workers = complete(calculateWageBases(s, data));
  for (const invalid of [
    [],
    workers.slice(0, 1),
    [workers[0], workers[0]],
    [...workers, { ...workers[0], workerId: "extra" }],
    [workers[0], { ...workers[1], workerId: "wrong" }],
  ]) {
    const lines = calculateFederalPayroll({ filingUnit: s.filingUnit, workers: invalid, data });
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.equal(line.status, "missing");
      assert.match("reason" in line ? line.reason : "", /workers/);
      assert.equal("amount" in line, false);
    }
  }
});

test("FICA gaps affect only returns that need the ACTC payroll alternative", () => {
  const federal = structuredClone(data);
  federal.payroll = { status: "missing", reason: "Unavailable FICA data" };
  const s = scenario([100000]);
  const input = () => ({
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, federal)),
    scenario: s,
    data: federal,
    candidate: candidate(),
  });
  assert.equal(complete(calculateFederal(input())).netIncomeTax, 13176);
  const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = candidate();
  assert.equal(
    complete(calculateFederalProvisional({ ...input(), candidate: provisionalCandidate })).linesBeforeIncomeTaxSalt
      .netIncomeTax,
    13176,
  );
  s.filingUnit.dependents = [child("a"), child("b"), child("c")];
  // No remaining refundable entitlement at this income: do not require FICA merely for three children.
  assert.equal(calculateFederal(input()).status, "complete");
  s.filingUnit.adults[0].grossAnnualWages = 40000;
  // Earned-income route alone supplies the refundable ceiling; Part II-B is unnecessary.
  assert.equal(complete(calculateFederal(input())).additionalChildTaxCredit, 3977);
  s.filingUnit.adults[0].grossAnnualWages = 31000;
  s.filingUnit.adults[0].age = 60;
  s.filingUnit.adults[0].traditional401kAnnual = 30000;
  assert.equal(calculateFederal(input()).status, "incomplete");
  s.filingUnit.dependents.pop();
  assert.equal(calculateFederal(input()).status, "complete");
});

test("tooltip copy discloses traditional-first allocation and medical premium coordination", () => {
  assert.ok(federalCoverage.assumptions.some(text => /traditional contributions first/.test(text)));
  assert.ok(federalCoverage.assumptions.some(text => /after-tax worker premiums added once/.test(text)));
});

test("an explicit zero medical entry still includes accepted after-tax premiums once", () => {
  const s = scenario([60000, 0]);
  s.household.annualUnreimbursedMedical = 0;
  s.filingUnit.adults[0].annualHealthPremium = 25000;
  s.filingUnit.adults[0].healthPremiumTreatment = "after-tax";
  const result = complete(
    calculateFederal({
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, data)),
      scenario: s,
      data,
      candidate: candidate("itemized-income-tax", 0, 0, 16000),
    }),
  );
  assert.equal(result.additionalLines.medicalDeduction, 20500);
  assert.equal(result.netIncomeTax, 2353);
});
