import assert from "node:assert/strict";
import test from "node:test";
import type { FilingUnit, UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { complete, input } from "../p6c-sc/helpers.ts";
import { child, forState, household, incomplete, stateResult } from "../p414-northeast/production.ts";
import golden from "./golden.json" with { type: "json" };

const home = "US-PA";
const data = forState(home);
const rebate = "pa-property-tax-rent-rebate";
const dc = "pa-child-dependent-care";
const forgiveness = "pa-tax-forgiveness";
const locals = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
type Claim = NonNullable<NonNullable<UsScenario["homeOverrides"]>["pa1000"]>;

function applicant(claim: Claim, tenure: UsScenario["tenure"] = "renter") {
  return household(home, { wages: [8000], tenure, overrides: { ...locals, pa1000: claim } });
}
const rentClaim: Claim = {
  claimantAge: 65,
  permanentlyDisabledUnableToWork: false,
  widowedDuringYear: false,
  householdIncomeLine13: 8000,
  qualifyingRentPaid: 5000,
  landlordPaidTaxOrPilt: true,
};
const award = (scenario: UsScenario, id = rebate) => stateResult(scenario, data).credit(id);

test("PA-1000 uses both sides of every published household income limit", () => {
  for (const [i, [limit, expected]] of golden.renterBands.entries()) {
    for (const [income, amount] of [
      [limit - 1, expected],
      [limit, expected],
      [limit + 1, golden.renterBands[i + 1]?.[1] ?? 0],
    ])
      assert.equal(award(applicant({ ...rentClaim, householdIncomeLine13: income })), amount, String(income));
  }
});

test("PA-1000 uses calendar age for the applicant, resident spouse, widow and disability routes", () => {
  for (const [route, cases] of Object.entries(golden.ageAwards)) {
    for (const [age, expected] of cases) {
      const scenario = applicant({
        ...rentClaim,
        claimantAge: route === "spouse" ? 40 : age,
        coResidentSpouseAge: route === "spouse" ? age : undefined,
        widowedDuringYear: route === "widowed",
        permanentlyDisabledUnableToWork: route === "disabled",
      });
      scenario.filingUnit.adults[0].januaryFirstBirthday = true;
      assert.equal(award(scenario), expected, `${route} at ${age}`);
    }
  }
  for (const claimantAge of [18, 50]) assert.equal(award(applicant({ ...rentClaim, claimantAge })), 0);
  const widow = applicant({ ...rentClaim, claimantAge: undefined, widowedDuringYear: true });
  widow.filingUnit.adults[0].age = 50;
  assert.equal(award(widow), 1000);
});

test("PA-1000 uses actual rent, the landlord's tax or PILT, and the amount paid", () => {
  const scenario = applicant({ ...rentClaim, qualifyingRentPaid: undefined });
  scenario.household.monthlyQualifyingRent = 100.03;
  scenario.household.qualifyingRentMonths = 1;
  assert.equal(award(scenario), 20.01);
  assert.equal(award(applicant({ ...rentClaim, landlordPaidTaxOrPilt: false })), 0);
  assert.equal(award(applicant({ ...rentClaim, qualifyingRentPaid: 0, landlordPaidTaxOrPilt: undefined })), 0);
});

test("PA-1000 owner supplement uses a strict burden test, inclusive income limit and actual payment cap", () => {
  for (const { income, tax, city, award: expected } of golden.owner) {
    const scenario = applicant(
      { claimantAge: 65, householdIncomeLine13: income, supplementalCityResident: city },
      "owner",
    );
    assert.ok(scenario.homeOverrides);
    scenario.homeOverrides.annualPropertyBill = tax;
    assert.equal(award(scenario), expected, JSON.stringify({ income, tax, city }));
  }
  const scenario = applicant(
    { claimantAge: 65, householdIncomeLine13: 20000, qualifyingPropertyTaxPaid: 500, supplementalCityResident: true },
    "owner",
  );
  assert.ok(scenario.homeOverrides);
  scenario.homeOverrides.annualPropertyBill = 1500;
  assert.equal(award(scenario), 500);
});

test("PA-1000 reports missing deciding facts and excludes the rebate from estimated PA income tax paid", () => {
  for (const [key, tenure] of [
    ["householdIncomeLine13", "renter"],
    ["landlordPaidTaxOrPilt", "renter"],
    ["qualifyingRentPaid", "renter"],
    ["qualifyingPropertyTaxPaid", "owner"],
    ["supplementalCityResident", "owner"],
  ] as const) {
    const scenario = applicant(
      {
        ...rentClaim,
        householdIncomeLine13: 20000,
        qualifyingRentPaid: 1500,
        qualifyingPropertyTaxPaid: 1500,
        [key]: undefined,
      },
      tenure,
    );
    assert.ok(
      incomplete(scenario, data).some(gap => gap.path.includes(key)),
      key,
    );
  }
  const base = applicant({ ...rentClaim, claimantAge: 64 });
  const eligible = applicant(rentClaim);
  const before = stateResult(base, data);
  const after = stateResult(eligible, data);
  assert.equal(
    after.income.estimatedStateLocalIncomeTaxPaid.value,
    before.income.estimatedStateLocalIncomeTaxPaid.value,
  );
  assert.equal(before.bar.tax.status, "complete");
  assert.equal(after.bar.tax.status, "complete");
  assert.equal(before.bar.tax.netYearlyTax - after.bar.tax.netYearlyTax, 1000);
});

type Care = NonNullable<FilingUnit["paScheduleDC"]>;
function careHousehold(agi: number, qualifyingExpenses: number[], options: Partial<Care> = {}, spouseWages?: number) {
  const joint = spouseWages !== undefined;
  const scenario = household(home, {
    status: joint ? "married-filing-jointly" : "head-of-household",
    wages: joint ? [agi - spouseWages, spouseWages] : [agi],
    dependents: qualifyingExpenses.map((_, i) => child(2 + i)),
    overrides: { ...locals, pa1000: { permanentlyDisabledUnableToWork: false } },
  });
  scenario.filingUnit.paScheduleDC = { qualifyingExpenses, receivedFederalCredit: true, ...options };
  return scenario;
}

test("PA Schedule DC recomputes the frozen percentage on qualifying expenses and handles both spouse earnings", () => {
  for (const row of golden.care) {
    const options = { excludedDependentCareBenefits: row.benefits, earnedIncomeLimit: row.deemedLimit };
    assert.equal(
      award(careHousehold(row.agi, row.expenses, options, row.spouseWages), dc),
      row.award,
      JSON.stringify(row),
    );
  }
  assert.equal(award(careHousehold(50000, [0]), dc), 0);
  assert.equal(award(careHousehold(50000, [3000], { receivedFederalCredit: false }), dc), 0);
  assert.equal(award(careHousehold(50000, [3000], {}, 0), dc), 0);
  assert.equal(award(careHousehold(25000, [3000]), dc), 900);
  const omitted = careHousehold(50000, [3000]);
  delete omitted.filingUnit.paScheduleDC;
  assert.equal(award(omitted, dc), 0);
});

test("PA Schedule DC uses each inclusive line 8 AGI ceiling, including fractional-dollar return rounding", () => {
  // Hold the other Form 2441 lines fixed to isolate the PA rate at low AGI.
  const stage = input(
    { id: dc, jurisdiction: home, income: 45000, programs: ["pa-schedule-dc"], tax: 0, expected: {}, net: 0 },
    data,
  );
  assert.equal(stage.federal.pass, "final");
  stage.federal.lines.taxBeforeCredits = 1000;
  stage.federal.lines.additionalLines = {
    ...stage.federal.lines.additionalLines,
    dependentCareCredit: 50,
    careQualifyingPersons: 1,
    careNetExpenses: 100,
    careExcludedBenefits: 0,
    careEarnedIncomeLimit: 45000,
  };
  for (let i = 0; i < 15; i++) {
    const ceiling = 15000 + 2000 * i;
    const at = 35 - i;
    for (const [agi, expected] of [
      [ceiling - 1, at],
      [ceiling, at],
      [ceiling + 1, at - 1],
    ]) {
      stage.federal.lines.adjustedGrossIncome = agi;
      assert.equal(complete(calculateStateCredits(stage)).returnLines[`credit:${dc}:applied`], expected, String(agi));
    }
  }
  stage.federal.lines.taxBeforeCredits = 0;
  stage.federal.lines.additionalLines = { ...stage.federal.lines.additionalLines, dependentCareCredit: 0 };
  assert.equal(complete(calculateStateCredits(stage)).returnLines[`credit:${dc}:applied`], 0);
  stage.federal.lines.taxBeforeCredits = 1000;
  stage.base.filingStatus = "married-filing-separately";
  assert.equal(complete(calculateStateCredits(stage)).refundableCredits.length, 0);
  assert.equal(award(careHousehold(35000.49, [100]), dc), 25);
  assert.equal(award(careHousehold(35000.5, [100]), dc), 24);
});

test("PA Schedule DC caps the statutory credit by PA taxable income and the number of qualifying persons", () => {
  for (const { wages, deferral, ages, expenses, award: expected } of golden.careChart) {
    const scenario = household(home, {
      status: wages.length === 2 ? "married-filing-jointly" : "head-of-household",
      wages,
      traditional401k: deferral,
      dependents: ages.map(age => child(age)),
      overrides: { ...locals, pa1000: { permanentlyDisabledUnableToWork: false } },
    });
    scenario.filingUnit.paScheduleDC = { qualifyingExpenses: expenses, receivedFederalCredit: true };
    assert.equal(award(scenario, dc), expected, JSON.stringify({ wages, ages, expenses }));
  }
});

test("the PA income-tax line carries the Schedule DC estimate when the credit is applied", () => {
  for (const [expenses, expectedCredit] of [
    [3000, 600],
    [0, 0],
  ]) {
    const scenario = careHousehold(45000, [expenses]);
    scenario.filingUnit.adults[0].traditional401kAnnual = 5000;
    const { bar, credit } = stateResult(scenario, data);
    assert.equal(credit(dc), expectedCredit);
    const line = bar.tax.lines.find(line => line.id === "state-income");
    assert.ok(line && line.status !== "missing");
    assert.equal(line.status, expectedCredit ? "estimated" : "calculated");
    assert.equal(
      line.evidence.some(e => e.estimated && e.sources.includes("p628-pa-schedule-dc")),
      expectedCredit > 0,
    );
  }
});

test("Schedule SP reads the qualifying relationship from data and asks only when an older save is ambiguous", () => {
  const scenario = household(home, {
    status: "head-of-household",
    wages: [16000],
    dependents: [child(8, { relationship: "descendant" })],
    overrides: { ...locals, pa1000: { widowedDuringYear: false, permanentlyDisabledUnableToWork: false } },
  });
  scenario.filingUnit.adults[0].age = 64;
  assert.ok(incomplete(scenario, data).some(gap => gap.path.includes("paDescendantRelationships")));
  for (const kind of ["grandchild", "other-descendant"] as const) {
    scenario.filingUnit.paDescendantRelationships = { [scenario.filingUnit.dependents[0].id]: kind };
    const result = stateResult(scenario, data);
    assert.deepEqual(
      {
        forgiveness: result.credit(forgiveness),
        working: result.credit("pa-working-pennsylvanians"),
        net: result.tax("state-income"),
      },
      golden.descendant[kind],
    );
  }
  const changed = structuredClone(data);
  const credits = changed.jurisdictions[0].incomeTax.credits;
  assert.equal(credits.status, "available");
  const program = credits.programs.find(p => p.id === forgiveness);
  assert.ok(program);
  program.params["qualifying-relationships"] = ["other-descendant"];
  assert.equal(stateResult(scenario, changed).credit(forgiveness), 491);

  delete scenario.filingUnit.paDescendantRelationships;
  scenario.filingUnit.adults[0].grossAnnualWages = 50000;
  assert.equal(award(scenario, forgiveness), 0);
});
