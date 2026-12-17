import assert from "node:assert/strict";
import test from "node:test";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { filedSeniorState } from "../filed-senior-state.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };
const profile = loadProfiles(2026).profiles.find(p => p.id === "single-senior-working-pension");

function owner(wages: number) {
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-MD");
  const adult = s.filingUnit.adults[0];
  delete adult.annualQualifyingPension;
  delete adult.socialSecurityBenefits;
  adult.grossAnnualWages = wages;
  return s;
}

for (const row of golden.single) {
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits", "none"] as const) {
    for (const view of ["allegany", "default"] as const) {
      test(`MD ${view} liability and preliminary payment at ${row.wages} with ${kind}`, () => {
        const s = owner(row.wages);
        if (kind !== "none") s.filingUnit.adults[0][kind] = row.benefits;
        if (view === "allegany") s.homeOverrides = { home: s.home, year: s.year, marylandLocality: view };
        const expected = row[view];
        const r = complete(s, data);
        assert.equal(r.income.federal.adjustedGrossIncome, kind === "none" ? row.wages : row.agi);
        assert.equal(r.income.stateReturn.bases[0].returnLines.belowFilingThreshold, row.below);
        assert.equal(r.income.stateTaxes[0].taxBeforeCredits, row.schedule);
        assert.equal(r.tax("state-income"), 0);
        assert.equal(r.tax("federal-income"), 0);
        near(r.tax("county-income"), expected.county, "county");
        near(r.tax("city-income"), expected.city, "city");
        near(r.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "payment");
        assert.equal(
          Number(r.bar.tax.netYearlyTax?.toFixed(2)),
          kind === "none" ? expected.withoutBenefits : expected.annual,
        );
      });
    }
    test(`MD filed federal AGI at ${row.wages} with ${kind} controls over saved wages`, () => {
      const s = owner(row.below ? 18150 : 18149);
      if (kind !== "none") s.filingUnit.adults[0][kind] = row.benefits;
      const { base, schedule } = filedSeniorState(s, kind === "none" ? row.wages : row.agi);
      assert.equal(base.returnLines.belowFilingThreshold, row.below);
      assert.equal(schedule.taxBeforeCredits, row.schedule);
    });
  }
}

test("MD rounds the remainder after excluding the taxable benefits", () => {
  const s = owner(18149.5);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 2574.75 };
  for (const [agi, below] of [
    [20724.24, 1],
    [20724.25, 0],
  ]) {
    assert.equal(filedSeniorState(s, agi).base.returnLines.belowFilingThreshold, below);
  }
});

test("MD January 1 age increment applies with zero and taxable benefits", () => {
  const s = owner(18149);
  const adult = s.filingUnit.adults[0];
  adult.age = 64;
  for (const benefits of [{ gross: 0, taxable: 0 }, golden.single[0].benefits]) {
    adult.socialSecurityBenefits = benefits;
    for (const januaryFirst of [false, true]) {
      adult.januaryFirstBirthday = januaryFirst;
      const { base } = filedSeniorState(s, 18149 + benefits.taxable);
      assert.equal(base.returnLines.belowFilingThreshold, Number(januaryFirst));
    }
  }
});

test("MD combines both spouses' taxable benefits before the joint filing test", () => {
  const s = household("US-MD", { wages: [20000, 15499], status: "married-filing-jointly" });
  const [a, b] = s.filingUnit.adults;
  a.age = 70;
  b.age = 70;
  a.socialSecurityBenefits = { gross: 12000, taxable: 4487.07 };
  b.railroadEquivalentBenefits = { gross: 12000, taxable: 4487.08 };
  const { base, schedule } = filedSeniorState(s, 44473.15);
  assert.equal(base.returnLines.filingThreshold, 35500);
  assert.equal(base.returnLines.belowFilingThreshold, 1);
  assert.equal(schedule.taxBeforeCredits, 0);
});

test("MD counts an ordinary pension but excludes a railroad pension even when both are fully subtracted", () => {
  const s = owner(17150);
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 1000;
  s.homeOverrides = { home: s.home, year: s.year, marylandLocality: "allegany" };
  for (const kind of ["ordinary", "railroad"] as const) {
    adult.mdPension = kind;
    const r = complete(s, data);
    assert.equal(r.income.stateReturn.bases[0].returnLines.pensionExclusion, 1000);
    assert.equal(r.income.stateTaxes[0].taxBeforeCredits, kind === "ordinary" ? 402 : 0);
    assert.equal(r.tax("county-income"), kind === "ordinary" ? 306 : 0);
  }
  // A one-dollar pension cannot materially change taxable income, but its
  // classification alone can switch the full local liability on or off.
  adult.grossAnnualWages = 18149;
  adult.annualQualifyingPension = 1;
  adult.mdPension = "unclassified";
  assert.ok(incomplete(s, data).some(g => g.path === "annualQualifyingPension"));
});

test("MD joint filing starts before pension, care and two-income subtractions", () => {
  const row = golden.joint;
  const s = household("US-MD", {
    wages: row.wages,
    status: "married-filing-jointly",
    dependents: [child(5)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  Object.assign(s.filingUnit.adults[1], { age: 70, annualQualifyingPension: row.pension, mdPension: "ordinary" });
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, incapableOfSelfCare: false, netExpenses: row.care }],
    excludedDependentCareBenefits: 0,
  };
  const r = complete(s, data);
  const base = r.income.stateReturn.bases[0];
  assert.equal(base.returnLines.filingThreshold, 33850);
  assert.equal(base.returnLines.pensionExclusion, row.pension);
  assert.equal(base.returnLines.dependentCareSubtraction, row.care);
  assert.equal(base.returnLines.twoIncomeSubtraction, row.twoIncome);
  assert.equal(base.adjustedGrossIncome, row.agi);
  assert.equal(r.income.stateTaxes[0].taxBeforeCredits, row.schedule);
});

test("MD refund-only return keeps the earned income credit and Montgomery supplement", () => {
  const row = golden.refund;
  const s = household("US-MD", {
    wages: [row.wages],
    status: "head-of-household",
    dependents: [child(10)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, marylandLocality: "montgomery" },
  });
  s.filingUnit.adults[0].socialSecurityBenefits = row.benefits;
  const r = complete(s, data);
  assert.equal(r.income.federal.earnedIncomeCredit, row.federalEic);
  assert.equal(r.income.stateTaxes[0].taxBeforeCredits, 0);
  assert.equal(r.tax("state-income"), -row.stateRefund);
  assert.equal(r.tax("county-income"), 0);
  assert.equal(r.tax("montgomery-working-families-income-supplement"), -row.supplement);
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, 0);
});
