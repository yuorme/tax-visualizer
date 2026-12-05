import assert from "node:assert/strict";
import test from "node:test";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const delaware = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DE") };

for (const c of golden) {
  test(`Delaware PIT-RES: ${c.name}`, () => {
    const base = household("US-DE", {
      status: "married-filing-jointly",
      wages: c.wages,
      dependents: c.ages.map(age => child(age)),
    });
    const adults = base.filingUnit.adults.map((a, i) => ({ ...a, age: c.adultAges?.[i] ?? a.age }));
    const result = complete({ ...base, filingUnit: { ...base.filingUnit, adults } }, delaware);
    const { federal, stateReturn, stateTaxes } = result.income;
    const column = (id: string) => stateTaxes.map(tax => tax.returnLines[id]);
    assert.deepEqual(
      stateReturn.bases.map(base => base.taxableIncome),
      c.taxable,
    );
    assert.equal(stateReturn.filing, c.taxable.length === 1 ? "federal-unit" : "separate-on-one-return");
    assert.deepEqual(column("de-resident-schedule"), c.schedule);
    assert.deepEqual(column("credit:de-personal-credit:applied"), c.personal);
    assert.equal(federal.earnedIncomeCredit, c.federalEitc);
    assert.deepEqual(column("credit:de-eitc-election:nonrefundable:applied"), c.offset);
    assert.deepEqual(column("credit:de-eitc-election:refundable:applied"), c.refund);
    assert.equal(result.tax("state-income"), c.net);
  });
}

test("Delaware line 27a counts a claimed ITIN dependent once and excludes an EITC-only child", () => {
  const result = complete(
    household("US-DE", {
      status: "married-filing-jointly",
      wages: [4925, 80000],
      dependents: [child(18, { eligibleSsn: false }), child(6, { childTaxCreditQualifyingChild: false })],
    }),
    delaware,
  );
  assert.deepEqual(
    result.income.stateTaxes.map(t => t.returnLines["credit:de-personal-credit:entitlement"]),
    [110, 220],
  );
  assert.equal(result.tax("state-income"), 3829);
});
