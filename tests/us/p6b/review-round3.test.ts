import assert from "node:assert/strict";
import test from "node:test";
import { calculator, inputFor, programs } from "./helpers.ts";

test("round 3: Arkansas selects both schedule and adjustment using raw income", () => {
  for (const [taxableIncome, expected, recapture] of [
    [94700.99, 3134.9, 0],
    [94701, 3136, -290],
  ]) {
    const tax = calculator(
      inputFor({
        id: "ar-raw-boundary",
        jurisdiction: "US-AR",
        taxableIncome,
        election: "itemized",
        calculation: "AR1000ES pages 2–3: preceding published bracket versus first adjustment band",
      }),
    );
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") {
      assert.equal(tax.value.taxBeforeCredits, expected);
      assert.equal(tax.value.recapture, recapture);
    }
  }
});

test("round 3: Colorado excludes the standard deduction already restored in federal AMTI", () => {
  const tax = calculator(
    inputFor({
      id: "co-standard-duplicate",
      jurisdiction: "US-CO",
      taxableIncome: 399000,
      agi: 400000,
      deduction: 16100,
      additions: 15100,
      returnLines: {
        federalAlternativeMinimumTaxableIncome: 400000,
        federalAmtExemption: 90100,
        standardDeductionAddback: 15100,
      },
      calculation: "DR0104AMT forbids duplicate federal AMT adjustments: 309900 × .0347 rounds to 10754",
    }),
  );
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.scheduleTax, 17556);
    assert.equal(tax.value.surcharges, 0);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 309900);
    assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 10754);
  }
});

test("round 3: Colorado and Connecticut positive AMT remains available to credits", () => {
  for (const jurisdiction of ["US-CO", "US-CT"] as const) {
    const tax = calculator(
      inputFor({
        id: "amt-credit-order",
        jurisdiction,
        taxableIncome: jurisdiction === "US-CO" ? 10000 : 13000,
        returnLines: {
          federalAlternativeMinimumTax: 283,
          federalAlternativeMinimumTaxableIncome: jurisdiction === "US-CO" ? 141100 : 240000,
          federalAmtExemption: 90100,
          federalTentativeMinimumTax: 38974,
        },
        calculation: "CO DR0104 lines 13–17 and CT1040 lines 9–12 include AMT before credits",
      }),
    );
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") {
      assert.equal(tax.value.surcharges, jurisdiction === "US-CO" ? 1330 : 7070);
      assert.equal(tax.value.returnLines.creditsCannotOffsetSurcharges, 0);
    }
  }
});

test("round 3: existing WI/MN table rows require an independent cutoff", () => {
  for (const [jurisdiction, taxableIncome] of [
    ["US-WI", 1000],
    ["US-MN", 51300],
  ] as const) {
    for (const income of [taxableIncome, 100000]) {
      const input = inputFor({
        id: "missing-table-cutoff",
        jurisdiction,
        taxableIncome: income,
        calculation: "Removing only the cutoff must not silently select the provisional bracket calculation",
      });
      for (const p of programs(input.data)) delete p.params["table-below"];
      assert.equal(calculator(input).status, "incomplete", `${jurisdiction} at ${income}`);
    }
  }
});

test("round 3: Colorado never treats a missing or invalid duplicate addback as zero", () => {
  for (const federalElection of ["standard", "itemized-income-tax"] as const) {
    const key = federalElection === "standard" ? "standardDeductionAddback" : "stateIncomeTaxAddback";
    const input = inputFor({
      id: "missing-co-addback",
      jurisdiction: "US-CO",
      taxableIncome: 10000,
      additions: 1000,
      federalElection,
      returnLines: { federalAlternativeMinimumTaxableIncome: 141100, federalAmtExemption: 90100 },
      calculation: "State additions need their duplicate federal AMT component, explicitly including zero",
    });
    assert.equal(calculator(input).status, "incomplete", key);
    input.base.returnLines = { ...input.base.returnLines, [key]: Number.NaN };
    assert.equal(calculator(input).status, "incomplete", `${key}: invalid`);
    input.base.returnLines = { ...input.base.returnLines, [key]: 0 };
    const tax = calculator(input);
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") {
      assert.equal(tax.value.returnLines["co-alternative-minimum-tax-income"], 52000);
      assert.equal(tax.value.returnLines["co-alternative-minimum-tax-tentative"], 1804);
    }
  }
});
