import assert from "node:assert/strict";
import test from "node:test";
import { calculate, candidate } from "../p5/helpers.ts";
import golden from "./golden-nj-anchor-recovery.json" with { type: "json" };
import { child, household, near, stateResult, year } from "./production.ts";

for (const fixture of golden) {
  test(`NJ ANCHOR Schedule 1 line 8z: ${fixture.case}`, () => {
    const result = stateResult(
      household("US-NJ", {
        wages: [100000],
        tenure: "owner",
        entries: { annualMortgageInterest: fixture.interest },
        overrides: { annualPropertyBill: fixture.property, propertyReliefAlreadyIncluded: false },
      }),
    );
    const { federal, elections, stateReturn } = result.income;
    assert.equal(elections.federal, fixture.itemizes ? "itemized-income-tax" : "standard");
    assert.equal(result.credit("nj-anchor-prior-year-proxy"), fixture.award);
    near(federal.additionalLines.schedule1Line8z, fixture.recovery, "taxable recovery");
    assert.equal(federal.additionalLines.federalIncomeWages, 100000);
    assert.equal(federal.additionalLines.earnedIncome, 100000);
    near(federal.adjustedGrossIncome, 100000 + fixture.recovery, "federal AGI");
    assert.equal(stateReturn.bases[0].adjustedGrossIncome, 100000);
    near(federal.taxableIncome, fixture.taxable, "federal taxable income");
    assert.equal(federal.regularIncomeTax, fixture.federalTax);
  });
}

test("Worksheet 2 limits a sales-tax itemizer to the excess over the standard deduction before recovery", () => {
  const scenario = household("US-NJ", {
    wages: [100000],
    tenure: "owner",
    entries: { annualMortgageInterest: 9500, annualUnreimbursedMedical: 8500 },
  });
  const federal = calculate(
    scenario,
    {
      ...candidate("itemized-sales-tax", 0, 2000, 4000),
      priorYearPropertyTaxRefund: 1500,
    },
    year.federal,
  );
  // $6,000 SALT + $9,500 interest + $1,000 medical exceeds $16,100 by $400.
  assert.equal(federal.additionalLines.schedule1Line8z, 400);
  assert.equal(federal.adjustedGrossIncome, 100400);
  assert.equal(federal.allowedSalt, 6000);
  assert.equal(federal.additionalLines.medicalDeduction, 970);
  assert.equal(federal.taxableIncome, 83930);
});

test("Schedule 1 recovery is unearned for EITC and Schedule 8812", () => {
  const scenario = household("US-NJ", {
    wages: [18000],
    tenure: "owner",
    dependents: [child(8), child(10)],
    entries: { annualMortgageInterest: 13500 },
  });
  const federal = calculate(
    scenario,
    {
      ...candidate("itemized-income-tax", 0, 0, 4000),
      priorYearPropertyTaxRefund: 1500,
    },
    year.federal,
  );
  // $17,500 of itemized deductions gives a $1,400 recovery. EITC uses the $18,025 wage midpoint at 40%.
  assert.equal(federal.adjustedGrossIncome, 19400);
  assert.equal(federal.earnedIncomeCredit, 7210);
  assert.equal(federal.additionalLines.actcEarnedIncomeRoute, 2325);
});

test("NJ tenant ANCHOR has no property-tax recovery even when the renter itemizes", () => {
  const result = stateResult(
    household("US-NJ", {
      wages: [100000],
      entries: { annualCharitableGifts: 30000, monthlyQualifyingRent: 2000, qualifyingRentMonths: 12 },
    }),
  );
  assert.equal(result.income.elections.federal, "itemized-income-tax");
  assert.equal(result.credit("nj-anchor-prior-year-proxy"), 450);
  assert.equal(result.income.federal.adjustedGrossIncome, 100000);
});
