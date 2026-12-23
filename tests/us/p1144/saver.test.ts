import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-IN") };
function renter(wages = golden.single.wages) {
  return household("US-IN", {
    wages,
    adultAge: 18,
    status: wages.length === 1 ? "single" : "married-filing-jointly",
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 },
    overrides: { inCountyFips: "057" },
  });
}

test("Form 8880 excludes a dependent even when student status is blank", () => {
  const s = renter();
  const adult = s.filingUnit.adults[0];
  adult.roth401kAnnual = golden.single.roth;
  for (const claimable of [true, false, undefined]) {
    adult.claimableAsDependent = claimable;
    const expected = claimable ? golden.single : golden.blank;
    const { income, bar, tax } = complete(s, data);
    assert.equal(income.federal.additionalLines.saversCredit, expected.saver);
    assert.equal(income.federal.netIncomeTax, expected.federal);
    assert.equal(tax("state-income"), golden.single.state);
    assert.equal(tax("county-income"), golden.single.county);
    assert.equal(bar.tax.netYearlyTax, expected.annual);
  }
});

test("Only the eligible spouse's contributions count in either joint column", () => {
  const g = golden.joint;
  const s = renter(g.wages);
  for (const [dependent, eligible] of [s.filingUnit.adults, [...s.filingUnit.adults].reverse()]) {
    Object.assign(dependent, { claimableAsDependent: true, roth401kAnnual: g.roth[0] });
    Object.assign(eligible, { claimableAsDependent: false, roth401kAnnual: g.roth[1] });
    const { income, bar } = complete(s, data);
    assert.equal(income.federal.additionalLines.saversCredit, g.saver);
    assert.equal(income.federal.netIncomeTax, g.federal);
    assert.equal(bar.tax.netYearlyTax, g.annual);
  }
});

test("A blank federal answer keeps the ordinary default on both sides of $15", () => {
  const s = renter();
  const adult = s.filingUnit.adults[0];
  for (const amount of [30, 32]) {
    adult.traditional401kAnnual = amount;
    adult.claimableAsDependent = undefined;
    const independent = complete(s, data);
    adult.claimableAsDependent = true;
    const dependent = complete(s, data);
    assert.equal(independent.income.federal.additionalLines.saversCredit, amount / 2);
    assert.equal(dependent.income.federal.additionalLines.saversCredit, 0);
    assert.equal(Number(dependent.bar.tax.netYearlyTax) - Number(independent.bar.tax.netYearlyTax), amount / 2);
  }
});

test("An Ohio exemption establishes dependency and a negative answer leaves a material credit unresolved", () => {
  const s = renter();
  const adult = s.filingUnit.adults[0];
  adult.roth401kAnnual = golden.single.roth;
  adult.ohExemptionAllowableToAnother = true;
  assert.equal(complete(s, data).bar.tax.netYearlyTax, golden.single.annual);
  adult.ohExemptionAllowableToAnother = false;
  const [row] = calculateHousehold(s, data).results;
  assert.equal(row.incomeTax.status, "incomplete");
  assert.ok(row.incomeTax.gaps.some(g => g.path === golden.unknown.gap));
  assert.equal(row.tax.netYearlyTax, golden.unknown.annual);
});
