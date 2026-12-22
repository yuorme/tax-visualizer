import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const ok = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK") };
const credits = createStateCreditCalculator({ federalData: year.federal });

function family() {
  const s = household("US-OK", { status: "head-of-household", wages: [golden.gross], dependents: [child(8)] });
  s.filingUnit.adults[0].annualHealthPremium = golden.premium;
  return s;
}

for (const row of golden.cases) {
  test(`538-S excludes the health election before adding $${row.federal} and $${row.oklahoma}`, () => {
    const s = family();
    s.filingUnit.okEitcReceived = { federal: row.federal, oklahoma: row.oklahoma };
    const result = complete(s, ok);
    assert.equal(result.income.federal.adjustedGrossIncome, golden.line1);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, 1008);
    assert.equal(result.credit("ok-sales-relief"), row.relief);
    assert.equal(result.tax("state-income"), row.state);
    near(result.bar.tax.netYearlyTax, row.annual, "signed annual tax");

    const filed = input(
      {
        id: "538-S",
        jurisdiction: "US-OK",
        tenure: "renter",
        status: "head-of-household",
        wages: [golden.gross],
        premium: golden.premium,
        income: golden.line1,
        childAges: [8],
        federalChild: 2200,
        federalEitc: 650,
        tax: 1198,
        net: 0,
        expected: {},
      },
      year,
    );
    filed.filingUnit.okEitcReceived = s.filingUnit.okEitcReceived;
    const returnLines = credits(filed);
    assert.equal(returnLines.status, "complete");
    assert.equal(returnLines.value.returnLines["credit:ok-sales-relief:applied"], row.relief);
    assert.equal(returnLines.value.netIncomeTax, row.state);
  });
}

test("538-S subtracts both workers' health elections at the joint income limit", () => {
  const s = household("US-OK", { status: "married-filing-jointly", wages: [35000, 20000], dependents: [child(8)] });
  s.filingUnit.adults[0].annualHealthPremium = 4000;
  s.filingUnit.adults[1].annualHealthPremium = 1000;
  s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  const result = complete(s, ok);
  assert.equal(result.income.federal.adjustedGrossIncome, 50000);
  assert.equal(result.credit("ok-sales-relief"), 120);
  assert.equal(result.tax("state-income"), 885);
  near(result.bar.tax.netYearlyTax, 2881, "joint signed annual tax");
});

test("538-S requires material receipts after the reduction and keeps after-tax premiums in wages", () => {
  const s = family();
  assert.ok(incomplete(s, ok).some(g => g.path === "okEitcReceived"));
  s.filingUnit.okEitcReceived = { federal: 0 };
  assert.ok(incomplete(s, ok).some(g => g.path === "okEitcReceived"));
  s.filingUnit.adults[0].healthPremiumTreatment = "after-tax";
  assert.equal(complete(s, ok).credit("ok-sales-relief"), 0);
});

test("538-H still counts gross wages even when 538-S excludes the salary reduction", () => {
  const s = household("US-OK", {
    wages: [13000],
    tenure: "owner",
    overrides: { annualPropertyBill: 500, propertyReliefAlreadyIncluded: true },
  });
  s.filingUnit.adults[0].annualHealthPremium = 2000;
  s.filingUnit.okSalesClaim = "disability";
  s.filingUnit.okPropertyClaim = "eligible";
  s.filingUnit.okOtherReceipts = 0;
  s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  const result = complete(s, ok);
  assert.equal(result.credit("ok-sales-relief"), 40);
  assert.equal(result.line("credit:ok-property-refund:applied"), 0);
});
