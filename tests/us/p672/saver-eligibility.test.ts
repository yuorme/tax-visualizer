import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculate, candidate } from "../p5/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./saver-eligibility.json" with { type: "json" };

const indiana = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-IN") };
const renter = { entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 }, overrides: { inCountyFips: "057" } };

function jointCare() {
  const g = golden.jointCare;
  const s = household("US-IN", { ...renter, status: "married-filing-jointly", wages: g.wages });
  const [contributor, spouse] = s.filingUnit.adults;
  Object.assign(contributor, { age: g.ages[0], roth401kAnnual: g.roth });
  spouse.age = g.ages[1];
  s.filingUnit.dependentCare = {
    persons: [{ personId: spouse.id, ageAtCare: spouse.age, incapableOfSelfCare: true, netExpenses: g.careExpense }],
    deemedEarningsMonths: [{ workerId: contributor.id, month: 1 }],
  };
  return s;
}

test("Without student answers or care months the household keeps its Form 8880 credit", () => {
  const s = household("US-IN", { ...renter, status: "married-filing-jointly", wages: [24000, 24000] });
  s.filingUnit.adults[0].roth401kAnnual = 3000;
  s.filingUnit.adults[1].roth401kAnnual = 1000;
  const { income } = complete(s, indiana);
  // As in the P5 joint fixture, 50% of ($2,000 + $1,000) offsets $1,583 of tax.
  assert.equal(income.federal.additionalLines.saversCredit, 1500);
  assert.equal(income.federal.netIncomeTax, 83);
});

test("An unclassified Form 2441 month leaves a material Form 8880 credit incomplete", () => {
  const g = golden.jointCare;
  const s = jointCare();
  const contributor = s.filingUnit.adults[0];
  const row = calculateHousehold(s, indiana).results[0];
  assert.ok(
    row.incomeTax.status === "incomplete" &&
      row.incomeTax.gaps.some(gap => gap.reason.includes("#696") && gap.path.includes("careFullTimeStudent")),
  );
  assert.equal(row.tax.netYearlyTax, null);
  assert.equal(row.tax.eligibleForRanking, false);
  assert.equal(row.tax.knownTaxSubtotal, g.payroll + 462);

  const month = s.filingUnit.dependentCare?.deemedEarningsMonths?.[0];
  assert.ok(month);
  for (const [student, reason, expected] of [
    [true, undefined, g.student],
    [false, undefined, g.nonstudent],
    [undefined, "incapable", g.nonstudent],
    [undefined, "student", g.student],
  ] as const) {
    contributor.careFullTimeStudent = student;
    month.reason = reason;
    const { income, bar } = complete(s, indiana);
    assert.equal(income.federal.regularIncomeTax, g.regular);
    assert.equal(income.federal.additionalLines.dependentCareCredit, g.careCredit);
    assert.equal(income.federal.additionalLines.saversCredit, expected.saver);
    assert.equal(income.federal.netIncomeTax, expected.netFederal);
    assert.equal(bar.tax.netYearlyTax, expected.yearly);
  }
});

test("Unknown student status is immaterial to an already exhausted Form 8880 liability limit", () => {
  const s = jointCare();
  s.filingUnit.adults[1].roth401kAnnual = 1000;
  const result = calculate(s, candidate(), year.federal);
  assert.equal(result.additionalLines.saversCredit, golden.jointCare.nonstudent.saver);
  assert.equal(result.netIncomeTax, 0);
});

test("Form 8880 includes the blind January 1, 2009 filer and excludes the next birthday", () => {
  const g = golden.blindYoungFiler;
  const s = household("US-IN", { ...renter, wages: [g.wages], adultAge: g.age });
  const adult = s.filingUnit.adults[0];
  Object.assign(adult, {
    legallyBlind: true,
    claimableAsDependent: false,
    careFullTimeStudent: false,
    roth401kAnnual: g.roth,
  });
  for (const january of [true, false]) {
    adult.januaryFirstBirthday = january;
    const expected = january ? g.januaryFirst : g.januarySecond;
    const { income, bar } = complete(s, indiana);
    assert.equal(income.federal.regularIncomeTax, g.regular);
    assert.equal(income.federal.additionalLines.saversCredit, expected.saver);
    assert.equal(income.federal.netIncomeTax, expected.netFederal);
    assert.equal(bar.tax.netYearlyTax, expected.yearly);
  }
});
