import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { federalDataSchema } from "../../../src/us/data/schema.ts";
import { calculate, candidate, child, scenario } from "../p5/helpers.ts";

const federal = federalDataSchema.parse(
  parse(readFileSync(new URL("../../../data/us/2026/federal.yaml", import.meta.url), "utf8")),
);
const itemized = candidate("itemized-sales-tax");

function senior(wages: number[]) {
  const s = scenario(wages);
  s.filingUnit.adults[0].age = 65;
  return s;
}

test("single golden uses the filed nontaxable portion after repayments, before multiplying by 15%", () => {
  const s = senior([15000]);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 900, taxable: 0, nontaxable: 500 };
  const result = calculate(parseScenario(s), itemized, federal);
  assert.equal(result.adjustedGrossIncome, 15000);
  assert.equal(result.additionalLines.elderlyCredit, 112.5);
});

test("joint golden includes both kinds on both spouses, including the spouse under 65", () => {
  const s = senior([10000, 4000]);
  const [older, younger] = s.filingUnit.adults;
  younger.age = 62;
  older.socialSecurityBenefits = { gross: 120, taxable: 0, nontaxable: 120 };
  older.railroadEquivalentBenefits = { gross: 80, taxable: 0, nontaxable: 80 };
  younger.socialSecurityBenefits = { gross: 300, taxable: 0, nontaxable: 300 };
  younger.railroadEquivalentBenefits = { gross: 500, taxable: 0, nontaxable: 500 };
  for (const [age, expected] of [
    [62, 300],
    [65, 201],
  ] as const) {
    younger.age = age;
    const r = calculate(parseScenario(s), itemized, federal);
    assert.equal(r.adjustedGrossIncome, 14000);
    assert.equal(r.additionalLines.elderlyCredit, expected);
  }
});

test("elimination golden and the dollar immediately below line 19's stopping point", () => {
  const s = senior([15000]);
  for (const [benefits, expected] of [
    [1249, 0.15],
    [1250, 0],
    [1251, 0],
  ]) {
    s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: benefits, taxable: 0, nontaxable: benefits };
    assert.equal(calculate(s, itemized, federal).additionalLines.elderlyCredit, expected);
  }
});

test("line 6b portions enter AGI once and stay out of earned income", () => {
  const s = senior([35000, 22000]);
  s.filingUnit.adults[1].socialSecurityBenefits = { gross: 4000, taxable: 3400, nontaxable: 600 };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 2000, taxable: 1700, nontaxable: 300 };
  const r = calculate(s, itemized, federal);
  assert.equal(r.adjustedGrossIncome, 62100);
  assert.equal(r.additionalLines.earnedIncome, 57000);
  assert.equal(r.additionalLines.elderlyCredit, 0);
  assert.throws(() => calculate(s, itemized), /#717/);
});

test("an unknown portion only gaps if the applied credit can change", () => {
  const s = senior([15000]);
  const a = s.filingUnit.adults[0];
  const credit = () => calculate(s, itemized, federal).additionalLines.elderlyCredit;
  s.household.annualMortgageInterest = 8500;
  a.socialSecurityBenefits = { gross: 910, taxable: 0 };
  assert.equal(credit(), 51);
  a.socialSecurityBenefits.gross++;
  assert.throws(credit, /socialSecurityBenefits.nontaxable.*#717/);
  a.socialSecurityBenefits.nontaxable = 0;
  assert.equal(credit(), 51);
  delete a.socialSecurityBenefits.nontaxable;
  assert.equal(calculate(s, candidate(), federal).additionalLines.elderlyCredit, 0);
  a.railroadEquivalentBenefits = { gross: 1250, taxable: 0, nontaxable: 1250 };
  assert.equal(credit(), 0);
  delete a.railroadEquivalentBenefits;
  a.grossAnnualWages = 17500;
  assert.equal(credit(), 0);
});

test("the statement contract rejects negative or overlapping amounts", () => {
  const s = senior([15000]);
  const a = s.filingUnit.adults[0];
  for (const statement of [
    { gross: 100, taxable: -1 },
    { gross: 100, taxable: 101 },
    { gross: 100, taxable: 85, nontaxable: 15.01 },
  ]) {
    a.socialSecurityBenefits = statement;
    assert.throws(() => parseScenario(s));
  }
});

test("line 21 uses remaining tax after the dependent care credit", () => {
  const s = senior([15000]);
  s.filingUnit.dependents = [child("kid")];
  s.filingUnit.dependentCare = { persons: [{ personId: "kid", ageAtCare: 10, netExpenses: 3000 }] };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 1200, taxable: 0 };
  const result = calculate(parseScenario(s), itemized, federal);
  assert.equal(result.regularIncomeTax, 903);
  assert.equal(result.additionalLines.dependentCareCredit, 903);
  assert.equal(result.additionalLines.elderlyCredit, 0);
});

test("the earlier senior program still calculates wage-only returns", () => {
  const archive = structuredClone(federal);
  assert.ok(archive.incomeTax.status === "available");
  const rule = archive.incomeTax.programs.find(rule => rule.id === "federal-senior-return");
  assert.ok(rule);
  rule.program = "us-federal-senior-return-v1";
  const s = senior([15000]);
  assert.equal(calculate(s, itemized, archive).additionalLines.elderlyCredit, 187.5);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 500, taxable: 0, nontaxable: 500 };
  assert.throws(() => calculate(s, itemized, archive), /#717/);
});
