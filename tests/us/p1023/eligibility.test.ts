import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input } from "../p6c-sc/helpers.ts";
import { complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./eligibility.json" with { type: "json" };

const { property, sales } = golden;
const ok = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK") };
const credits = createStateCreditCalculator({ federalData: year.federal });

test("538-S disability remains unresolved after entering both payments", () => {
  const s = household("US-OK", { wages: [sales.wages] });
  const filed = input(
    { id: "538-S", jurisdiction: "US-OK", tenure: "renter", income: sales.wages, tax: sales.tax, net: 0, expected: {} },
    year,
  );
  const unit = s.filingUnit;
  filed.filingUnit = unit;
  unit.okOtherReceipts = 0;
  function settled(expected: typeof sales.ordinary) {
    const result = credits(filed);
    assert.equal(result.status, "complete");
    assert.equal(result.value.returnLines["credit:ok-sales-relief:applied"], expected.relief);
    assert.equal(result.value.netIncomeTax, expected.state);
    const home = complete(s, ok);
    assert.equal(home.credit("ok-sales-relief"), expected.relief);
    assert.equal(home.tax("state-income"), expected.state);
    near(home.bar.tax.netYearlyTax, expected.annual, "annual");
  }
  for (const received of [
    { federal: 0, oklahoma: 0 },
    { federal: 0.24, oklahoma: 1.25 },
  ]) {
    delete unit.okSalesClaim;
    unit.okEitcReceived = received;
    const result = credits(filed);
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, sales.gap);
    assert.ok(incomplete(s, ok).some(g => g.path === sales.gap));
    unit.okSalesClaim = "ordinary";
    settled(sales.ordinary);
    unit.okSalesClaim = "disability";
    settled(sales.disability);
  }
  delete unit.okSalesClaim;
  unit.okEitcReceived = { federal: 0.25, oklahoma: 1.25 };
  settled(sales.ordinary);
});

for (const row of property.cases) {
  test(`538-H year-end age and missing payments on a $${row.bill} bill`, () => {
    const s = household("US-OK", {
      wages: [0],
      tenure: "owner",
      overrides: { annualPropertyBill: row.bill, propertyReliefAlreadyIncluded: true },
    });
    const filed = input(
      {
        id: "538-H",
        jurisdiction: "US-OK",
        tenure: "owner",
        income: 0,
        tax: 0,
        ownerTax: row.bill,
        net: 0,
        expected: {},
      },
      year,
    );
    const unit = s.filingUnit;
    filed.filingUnit = unit;
    const adult = unit.adults[0];
    adult.age = 64;
    adult.januaryFirstBirthday = true;
    unit.okOtherReceipts = property.other;
    unit.okSalesClaim = "excluded";
    unit.okPropertyClaim = "eligible";
    function gap(path: string) {
      const result = credits(filed);
      assert.equal(result.status, "incomplete");
      assert.equal(result.gaps[0].path, path);
      assert.ok(incomplete(s, ok).some(g => g.path === path));
    }
    function settled(refund: number, annual: number) {
      const result = credits(filed);
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines["credit:ok-property-refund:applied"], refund);
      assert.equal(result.value.netIncomeTax, 0 - refund);
      const home = complete(s, ok);
      assert.equal(home.credit("ok-property-refund"), refund);
      assert.equal(home.bar.tax.netYearlyTax, annual);
    }
    s.seniorResidence = "launch-2026";
    filed.jurisdictionInputs.okLaunchClaims = true;
    if (row.gap !== undefined) {
      gap(row.gap);
      unit.okEitcReceived = { federal: 0 };
      gap(row.gap);
      delete unit.okEitcReceived;
      delete unit.okPropertyClaim;
      gap("okPropertyClaim");
      unit.okPropertyClaim = "eligible";
      delete unit.okOtherReceipts;
      gap("okOtherReceipts");
      unit.okOtherReceipts = property.other;
    } else {
      settled(0, row.missing);
    }
    unit.okEitcReceived = { federal: 0, oklahoma: 0 };
    settled(row.refund, row.zero);
    unit.okEitcReceived = { federal: property.federal, oklahoma: 0 };
    settled(0, row.paid);
    delete unit.okEitcReceived;
    adult.age = 65;
    settled(row.refund, row.zero);
  });
}
