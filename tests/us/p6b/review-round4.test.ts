import assert from "node:assert/strict";
import test from "node:test";
import { calculator, inputFor, programs } from "./helpers.ts";

test("round 4: Colorado excludes itemized adjustments already restored by federal AMTI", () => {
  const tax = calculator(
    inputFor({
      id: "co-itemized-duplicate",
      jurisdiction: "US-CO",
      taxableIncome: 399000,
      agi: 400000,
      deduction: 25000,
      additions: 24000,
      election: "itemized",
      federalElection: "itemized-sales-tax",
      ownerTax: 25000,
      returnLines: {
        federalAlternativeMinimumTaxableIncome: 400000,
        federalAmtExemption: 90100,
        highIncomeDeductionAddback: 24000,
      },
      calculation: "Federal AMTI restores property tax; Colorado must not repeat its 24000 deduction addback",
    }),
  );
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 309900);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 10754);
    assert.equal(tax.value.taxBeforeCredits, 17556);
  }
});

test("round 4: Colorado itemized overlap preserves retained deductions and other modifications", () => {
  for (const [federalIncome, highIncomeAddback, deduction, expectedIncome, expectedTentative] of [
    [390000, 34000, 35000, 308900, 10719],
    [365000, 34000, 35000, 308900, 10719],
    [390000, 33000, 34000, 308900, 10719],
  ]) {
    const tax = calculator(
      inputFor({
        id: "co-itemized-partial-or-zero-overlap",
        jurisdiction: "US-CO",
        taxableIncome: 399000,
        agi: 400000,
        deduction,
        additions: highIncomeAddback,
        election: "itemized",
        federalElection: "itemized-sales-tax",
        returnLines: {
          federalAlternativeMinimumTaxableIncome: federalIncome,
          federalAmtExemption: 90100,
          highIncomeDeductionAddback: highIncomeAddback,
        },
        calculation:
          "Isolated vectors: retained deductions stay; net restoration accounts for a 1000 section-68 reduction in the third vector",
      }),
    );
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") {
      assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], expectedIncome);
      assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], expectedTentative);
    }
  }
});

test("round 4: Colorado complete duplicate components are finite, bounded and counted once", () => {
  const input = inputFor({
    id: "co-explicit-overlap",
    jurisdiction: "US-CO",
    taxableIncome: 399000,
    agi: 400000,
    additions: 44000,
    election: "itemized",
    federalElection: "itemized-income-tax",
    returnLines: {
      federalAlternativeMinimumTaxableIncome: 390000,
      federalAmtExemption: 90100,
      stateIncomeTaxAddback: 10000,
      highIncomeDeductionAddback: 34000,
      federalAmtDuplicateAdditions: 35000,
    },
    calculation: "Complete duplicate total includes state tax; do not exclude it again",
  });
  const tax = calculator(input);
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 308900);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 10719);
  }
  for (const value of [Number.NaN, -1, 44001]) {
    input.base.returnLines = { ...input.base.returnLines, federalAmtDuplicateAdditions: value };
    assert.equal(calculator(input).status, "incomplete");
  }
});

test("round 4: Colorado does not subtract a federally removed refund twice", () => {
  const input = inputFor({
    id: "co-duplicate-subtractions",
    jurisdiction: "US-CO",
    taxableIncome: 10000,
    subtractions: 1500,
    returnLines: {
      federalAlternativeMinimumTaxableIncome: 141100,
      federalAmtExemption: 90100,
      federalAmtDuplicateSubtractions: 1000,
    },
    calculation: "Only 500 of 1500 state subtractions remains after federal AMTI removes the 1000 refund",
  });
  const tax = calculator(input);
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 50500);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 1752);
  }
  for (const value of [Number.NaN, -1, 1501]) {
    input.base.returnLines = { ...input.base.returnLines, federalAmtDuplicateSubtractions: value };
    assert.equal(calculator(input).status, "incomplete");
  }
});

test("round 4: Colorado requires the unfloored federal line when deduction overlap is ambiguous", () => {
  const input = inputFor({
    id: "co-unfloored-overlap",
    jurisdiction: "US-CO",
    taxableIncome: 449000,
    agi: 400000,
    deduction: 450000,
    additions: 449000,
    election: "itemized",
    federalElection: "itemized-sales-tax",
    returnLines: {
      federalAlternativeMinimumTaxableIncome: 100000,
      federalAmtExemption: 90100,
      highIncomeDeductionAddback: 449000,
    },
    calculation: "450000 deductions include 150000 SALT and 300000 retained; raw federal taxable is -50000",
  });
  assert.equal(calculator(input).status, "incomplete");
  input.base.returnLines = { ...input.base.returnLines, federalUnflooredTaxableIncome: -50000 };
  const tax = calculator(input);
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 308900);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 10719);
  }
});

test("round 4: Colorado sales-tax itemization distinguishes absent overlap facts from explicit zero", () => {
  const input = inputFor({
    id: "co-missing-itemized-component",
    jurisdiction: "US-CO",
    taxableIncome: 10000,
    additions: 1000,
    election: "itemized",
    federalElection: "itemized-sales-tax",
    returnLines: { federalAlternativeMinimumTaxableIncome: 141100, federalAmtExemption: 90100 },
    calculation: "Unknown itemized overlap is incomplete; explicit zero identifies wholly unrelated additions",
  });
  assert.equal(calculator(input).status, "incomplete");
  input.base.returnLines = { ...input.base.returnLines, highIncomeDeductionAddback: 0 };
  const tax = calculator(input);
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 52000);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 1804);
  }
});

test("round 4: Arkansas uses adjoining published rows at 80000 and 80001", () => {
  for (const [taxableIncome, expected] of [
    [80000, 2591],
    [80000.99, 2591.04],
    [80001, 2591],
  ]) {
    const tax = calculator(
      inputFor({
        id: "ar-published-row-transition",
        jurisdiction: "US-AR",
        taxableIncome,
        election: "itemized",
        calculation: "AR1000ES page 2: preceding 2221-base row and adjoining 2591-base row give 2591",
      }),
    );
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, expected);
  }
});

test("round 4: Arkansas other transitions preserve independent provisional or published calculations", () => {
  for (const [below, at, before, after] of [
    [5599.99, 5600, 0, 1],
    [11199.99, 11200, 111, 114],
    [15999.99, 16000, 255, 258],
    [26399.99, 26400, 608, 611],
    [29999.99, 30000, 741, 745],
    [39999.99, 40000, 1111, 1115],
    [49999.99, 50000, 1481, 1485],
    [59999.99, 60000, 1851, 1855],
    [69999.99, 70000, 2221, 2221],
    [94700.99, 94701, 3134.9, 3136],
    [97600.99, 97601, 3519, 3533],
    [99999.99, 100000, 3618, 3620],
    [100000, 100001, 3620, 3620],
  ]) {
    for (const [taxableIncome, expected] of [
      [below, before],
      [at, after],
    ]) {
      const tax = calculator(
        inputFor({
          id: "ar-transition-audit",
          jurisdiction: "US-AR",
          taxableIncome,
          election: "itemized",
          calculation: "Independent sums of collector provisional brackets or direct published rows; see audit note",
        }),
      );
      assert.equal(tax.status, "complete", JSON.stringify(tax));
      if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, expected, String(taxableIncome));
    }
  }
});

test("round 4: missing adjoining Arkansas rows cannot restore the provisional midpoint", () => {
  for (const [taxableIncome, removedRow] of [
    [80000, 0],
    [94700.99, 1],
  ]) {
    const input = inputFor({
      id: "ar-missing-published-row",
      jurisdiction: "US-AR",
      taxableIncome,
      election: "itemized",
      calculation: "Published regular-schedule range is independent of surviving rows",
    });
    const p = programs(input.data)[0];
    assert.ok(Array.isArray(p.params["regular-published-rows"]));
    p.params["regular-published-rows"].splice(removedRow, 1);
    assert.equal(calculator(input).status, "incomplete");
  }
});
