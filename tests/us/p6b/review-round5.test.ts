import assert from "node:assert/strict";
import test from "node:test";
import { calculator, type Fixture, inputFor, read } from "./helpers.ts";

test("round 5: Colorado property-only itemization requires the missing high-income component under both elections", () => {
  const fixtures: { cases: Fixture[] } = read("round4-golden.json");
  for (const federalElection of ["itemized-income-tax", "itemized-sales-tax"] as const) {
    const fixture = fixtures.cases.find(f => f.id === `co-property-only-${federalElection}`);
    assert.ok(fixture);
    const input = inputFor(fixture);
    const lines = { ...input.base.returnLines };
    const duplicate = lines.highIncomeDeductionAddback;
    delete lines.highIncomeDeductionAddback;
    input.base.returnLines = lines;
    const missing = calculator(input);
    assert.equal(missing.status, "incomplete", `${federalElection}: ${JSON.stringify(missing)}`);
    if (missing.status === "incomplete") assert.match(missing.gaps[0].reason, /highIncomeDeductionAddback/);

    // A complete duplicate total is the alternative input accepted by the stage contract.
    input.base.returnLines = { ...lines, federalAmtDuplicateAdditions: duplicate };
    const complete = calculator(input);
    assert.equal(complete.status, "complete", JSON.stringify(complete));
    if (complete.status === "complete") {
      assert.ok(fixture.expectedLines);
      for (const key of ["co-alternative-minimum-tax-income", "co-alternative-minimum-tax-tentative"])
        assert.equal(complete.value.returnLines[key], fixture.expectedLines[key]);
    }
  }
});

test("round 5: Colorado state-itemized remaining additions accept an explicit zero high-income component", () => {
  for (const federalElection of ["itemized-income-tax", "itemized-sales-tax"] as const) {
    const input = inputFor({
      id: "co-explicit-zero-itemized-component",
      jurisdiction: "US-CO",
      taxableIncome: 10000,
      additions: 1000,
      election: "itemized",
      federalElection,
      returnLines: {
        federalAlternativeMinimumTaxableIncome: 141100,
        federalAmtExemption: 90100,
        stateIncomeTaxAddback: 0,
        highIncomeDeductionAddback: 0,
      },
      calculation: "Explicit zero identifies unrelated remaining state additions; it is not a missing component",
    });
    assert.equal(calculator(input).status, "complete");
  }
});

test("round 5: Colorado partial state-tax addback still requires the missing high-income component", () => {
  const fixtures: { cases: Fixture[] } = read("round4-golden.json");
  const fixture = fixtures.cases.find(f => f.id === "co-state-tax-and-deduction-overlap");
  assert.ok(fixture);
  const input = inputFor(fixture);
  const lines = { ...input.base.returnLines };
  delete lines.highIncomeDeductionAddback;
  input.base.returnLines = lines;
  const result = calculator(input);
  assert.equal(result.status, "incomplete", JSON.stringify(result));
  if (result.status === "incomplete") assert.match(result.gaps[0].reason, /highIncomeDeductionAddback/);
});

test("round 5: Colorado needs no high-income component when the known state-tax addback exhausts additions", () => {
  const input = inputFor({
    id: "co-state-tax-exhausts-additions",
    jurisdiction: "US-CO",
    taxableIncome: 10000,
    additions: 1000,
    election: "itemized",
    federalElection: "itemized-income-tax",
    returnLines: {
      federalAlternativeMinimumTaxableIncome: 141100,
      federalAmtExemption: 90100,
      stateIncomeTaxAddback: 1000,
    },
    calculation: "No additions remain after the explicit state-tax component; no unidentified deduction addback",
  });
  assert.equal(calculator(input).status, "complete");
});
