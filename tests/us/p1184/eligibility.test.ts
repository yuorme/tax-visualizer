import assert from "node:assert/strict";
import test from "node:test";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import golden from "./eligibility.json" with { type: "json" };

const md = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };
const wages = [golden.wages];
const grant = "montgomery-working-families-income-supplement";

test("A gross-wage county entry reaches Schedule A and the Maryland care refund", () => {
  for (const { rate, paid, allowed, refund, annual } of golden.care) {
    const s = household("US-MD", {
      wages: [15877],
      status: "head-of-household",
      dependents: [child(9), child(3), child(14)],
      entries: { annualTaxableSpending: 10000, monthlyQualifyingRent: 0 },
      overrides: { countyEffectivePercentOfGross: rate },
    });
    s.filingUnit.adults[0].annualHealthPremium = 7471;
    s.filingUnit.dependentCare = { persons: [{ personId: "child-9", ageAtCare: 9, netExpenses: 7945 }] };
    const r = complete(s, md);
    assert.equal(r.tax("county-income"), paid);
    assert.equal(r.income.federal.allowedSalt, paid);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, allowed);
    assert.equal(r.credit("md-dependent-care:refundable"), refund);
    assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), annual);
  }
});

// Actual age on December 31. Pub. 596 counts a January 1 birthday for the lower age test.
for (const eligibleSsn of [true, false]) {
  for (const [age, januaryFirstBirthday, qualifies] of [
    [23, false, false],
    [24, false, false],
    [24, true, true],
    [25, false, true],
    [25, true, true],
  ] as const) {
    test(`Montgomery, age ${age}, January 1 ${januaryFirstBirthday}, SSN ${eligibleSsn}`, () => {
      const expected = !qualifies ? golden.ineligible : eligibleSsn ? golden.ordinary : golden.itin;
      for (const named of [false, true]) {
        const s = household("US-MD", {
          wages,
          adultAge: age,
          entries: { monthlyQualifyingRent: 0 },
          overrides: named ? { marylandLocality: "montgomery" } : {},
        });
        Object.assign(s.filingUnit.adults[0], { januaryFirstBirthday, eligibleSsn });
        const r = complete(s, md);
        assert.equal(r.income.federal.earnedIncomeCredit, qualifies && eligibleSsn ? golden.refund : 0);
        assert.equal(r.credit("md-eitc-reconciliation:refundable"), golden.refund);
        assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), named ? expected.named : expected.average);
        near(r.tax(grant) ?? 0, -expected.county * (named ? 1 : 1074582 / 6265347), "grant");
        if (!named) {
          if (!qualifies) assert.equal(r.tax(grant), undefined);
          const county = r.bar.tax.lines.find(l => l.id === "county-income");
          assert.ok(county && county.amount !== undefined);
          assert.match(county.assumption ?? "", /federal earned income credit.*ITIN/i);
        }
      }
    });
  }
}

for (const { county, city, paid, annual } of golden.entries) {
  test(`Refund-only Maryland return with county ${county} and city ${city}`, () => {
    const s = household("US-MD", {
      wages,
      entries: { monthlyQualifyingRent: 0 },
      overrides: { countyEffectivePercentOfGross: county, cityEffectivePercentOfGross: city },
    });
    const r = complete(s, md);
    assert.equal(r.tax("county-income"), (county ?? 0) * 90);
    assert.equal(r.tax("city-income"), (city ?? 0) * 90);
    assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, paid);
    assert.equal(r.credit("md-eitc-reconciliation:refundable"), golden.refund);
    assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), annual);
    if (county === undefined) near(r.tax(grant), (-372 * 1074582) / 6265347, "city preserves grant");
    else assert.equal(r.tax(grant), undefined);
  });
}
