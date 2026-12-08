import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete, household, year } from "../p414-midwest/production.ts";

const nd = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-ND") };

for (const [wages, taxable, state] of [
  [80000, 63900, 280],
  [65000, 48900, 0],
]) {
  test(`single Social Security recipient with $${wages} wages`, () => {
    const s = household("US-ND", { wages: [wages], adultAge: 64 });
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200 };
    const { income, tax } = complete(s, nd);
    const [base] = income.stateReturn.bases;
    assert.equal(income.federal.taxableIncome, taxable + 10200);
    assert.equal(base.returnLines.ndSocialSecurityBenefits, 10200);
    assert.equal(base.returnLines.ndRailroadBenefits, 0);
    assert.equal(base.taxableIncome, taxable);
    assert.equal(tax("state-income"), state);
  });
}

test("joint Tier 1 equivalent belongs to the recipient and leaves the lesser spouse's qualified wages intact", () => {
  const s = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly", adultAge: 64 });
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 12000, taxable: 10200 };
  for (let order = 0; order < 2; order++) {
    const { income, credit, tax } = complete(s, nd);
    const [base] = income.stateReturn.bases;
    assert.equal(income.federal.taxableIncome, 118000);
    assert.equal(base.returnLines.ndRailroadBenefits, 10200);
    assert.equal(base.returnLines.ndSocialSecurityBenefits, 0);
    assert.equal(base.taxableIncome, 107800);
    assert.equal(credit("nd-marriage-credit"), 14);
    assert.equal(tax("state-income"), 474);
    s.filingUnit.adults.reverse();
  }
});

test("mixed benefits use gross shares of line 6b, combine railroad pensions, then round each filed line", () => {
  const s = household("US-ND", { wages: [80000] });
  const adult = s.filingUnit.adults[0];
  adult.socialSecurityBenefits = { gross: 300, taxable: 160 };
  adult.railroadEquivalentBenefits = { gross: 100, taxable: 42 };
  adult.annualQualifyingPension = 10.5;
  adult.ndPensionExclusions = { railroad: 10.5 };
  const result = () => complete(s, nd).income.stateReturn.bases[0];
  const base = result();
  assert.equal(base.returnLines.ndRailroadBenefits, 61);
  assert.equal(base.returnLines.ndSocialSecurityBenefits, 152);
  assert.equal(base.subtractions, 213);
  adult.ndPensionExclusions = {};
  assert.equal(result().subtractions, 203);
});

test("a legacy pension requires classification when it crosses a filed line's rounding boundary", () => {
  const s = household("US-ND", { wages: [80000] });
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 0.49;
  assert.equal(complete(s, nd).income.stateReturn.bases[0].subtractions, 0);
  adult.railroadEquivalentBenefits = { gross: 1, taxable: 0.01 };
  const income = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(income.status === "incomplete" && income.gaps.some(g => g.reason.includes("#703")));
  adult.ndPensionExclusions = { railroad: 0.49 };
  assert.equal(complete(s, nd).income.stateReturn.bases[0].subtractions, 1);
});

test("Tier 1 benefits leave the exempt-pension dispute open only when it changes the marriage credit", () => {
  const s = household("US-ND", { wages: [90000, 40000], status: "married-filing-jointly", adultAge: 64 });
  const spouse = s.filingUnit.adults[1];
  spouse.annualQualifyingPension = 30000;
  spouse.railroadEquivalentBenefits = { gross: 12000, taxable: 10200 };
  spouse.ndPensionExclusions = { military: 20000 };
  const income = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(income.status === "incomplete" && income.gaps.some(g => g.path === "nd-marriage-credit"));
  s.filingUnit.adults[0].grossAnnualWages = 40000;
  assert.equal(complete(s, nd).credit("nd-marriage-credit"), 0);
});

for (const key of ["railroad", "peaceOfficer", "military"] as const) {
  test(`unknown spouse pension can cross the known spouse's ${key} half dollar`, () => {
    const s = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly" });
    const [first, second] = s.filingUnit.adults;
    first.annualQualifyingPension = 100.49;
    first.ndPensionExclusions = { [key]: 100.49 };
    second.annualQualifyingPension = 0.01;
    const income = calculateHousehold(s, nd).results[0].incomeTax;
    assert.ok(income.status === "incomplete" && income.gaps.some(g => g.path === "annualQualifyingPension"));
    second.ndPensionExclusions = { [key]: 0.01 };
    assert.equal(complete(s, nd).income.stateReturn.bases[0].subtractions, 101);
  });
}

test("legacy pension can leave every filed subtraction unchanged but change the marriage award", () => {
  const s = household("US-ND", { wages: [90008, 50000.49], status: "married-filing-jointly" });
  const second = s.filingUnit.adults[1];
  second.annualQualifyingPension = 0.02;
  const income = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(income.status === "incomplete" && income.gaps.some(g => g.path === "annualQualifyingPension"));
  second.ndPensionExclusions = {};
  assert.equal(complete(s, nd).credit("nd-marriage-credit"), 14);
  second.ndPensionExclusions = { railroad: 0.02 };
  assert.equal(complete(s, nd).credit("nd-marriage-credit"), 13);
  delete second.ndPensionExclusions;
  s.filingUnit.adults[0].grossAnnualWages = 90000;
  assert.equal(complete(s, nd).credit("nd-marriage-credit"), 14);
});

test("archived ND resident base keeps its linked taxable-benefit gap", () => {
  const archive = structuredClone(nd);
  const base = archive.jurisdictions[0].incomeTax.base;
  assert.ok(base.status === "available");
  base.programs[0].program = "nd-resident-income-v2";
  const s = household("US-ND", { wages: [80000] });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200 };
  const income = calculateHousehold(s, archive).results[0].incomeTax;
  assert.ok(income.status === "incomplete" && income.gaps.some(g => g.reason.includes("#703")));
});

test("joint mixed-benefit columns add each recipient's filed 6b and remove that recipient's ND line", () => {
  const s = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly" });
  const [first, second] = s.filingUnit.adults;
  first.socialSecurityBenefits = { gross: 10000, taxable: 8000 };
  second.railroadEquivalentBenefits = { gross: 10000, taxable: 2000 };
  for (let order = 0; order < 2; order++) {
    const { income, credit } = complete(s, nd);
    const [base] = income.stateReturn.bases;
    assert.equal(base.returnLines.ndSocialSecurityBenefits, 5000);
    assert.equal(base.returnLines.ndRailroadBenefits, 5000);
    assert.equal(credit("nd-marriage-credit"), 0);
    s.filingUnit.adults.reverse();
  }
});

test("shared line rounding only needs a spouse allocation when the applied credit differs", () => {
  const s = household("US-ND", { wages: [90009, 50000], status: "married-filing-jointly" });
  for (const a of s.filingUnit.adults) a.socialSecurityBenefits = { gross: 1, taxable: 0.5 };
  const income = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(income.status === "incomplete" && income.gaps.some(g => g.path === "ndBenefitAllocation"));
  s.filingUnit.adults[0].grossAnnualWages = 90000;
  assert.equal(complete(s, nd).credit("nd-marriage-credit"), 14);
});
