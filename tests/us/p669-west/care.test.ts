import assert from "node:assert/strict";
import test from "node:test";
import { westCareWorksheet } from "../../../src/us/engine/state/base/care-coverage.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type State = keyof typeof golden;
const ids = { CA: "ca-dependent-care", CO: "co-dependent-care", OR: "or-working-family-dependent-care" };

function scenario(state: State, wages: number[], age: number, netExpenses: number, excluded = 0) {
  const s = household(`US-${state}`, {
    status: wages.length > 1 ? "married-filing-jointly" : "head-of-household",
    wages,
    dependents: [child(age)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: `child-${age}`, ageAtCare: age, netExpenses }],
    excludedDependentCareBenefits: excluded,
    caServiceLocation: "california",
  };
  return s;
}
function data(s: ReturnType<typeof scenario>) {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
}
const result = (s: ReturnType<typeof scenario>) => complete(s, data(s));
const gap = (s: ReturnType<typeof scenario>) =>
  assert.ok(incomplete(s, data(s)).some(g => g.reason.includes("/issues/669")));

for (const state of Object.keys(golden) as State[]) {
  for (const [wages, age, expenses, excluded, expected, applied, addback] of golden[state]) {
    test(`${state} worksheet at ${wages}, age ${age}, net ${expenses}, excluded ${excluded}`, () => {
      const s = scenario(state, [wages], age, expenses, excluded);
      const r = result(s);
      assert.equal(r.line(`credit:${ids[state]}:entitlement`), expected);
      assert.equal(r.line(`credit:${ids[state]}:applied`), applied ?? expected);
      assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, wages + (addback ?? 0));
    });
  }
}

test("CA Form 3506 applies after exemptions and needs a California service location", () => {
  const s = scenario("CA", [50000], 5, 3000);
  const r = result(s);
  assert.equal(r.line("credit:ca-dependent-care:entitlement"), 452);
  assert.equal(r.credit(ids.CA), 0);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.caServiceLocation = "outside-california";
  assert.equal(result(s).line("credit:ca-dependent-care:entitlement"), 0);
  delete care.caServiceLocation;
  gap(s);
  care.caServiceLocation = "mixed";
  gap(s);
});

test("CA inclusive first percentage tier, exclusion threshold and unresolved two-person Part IV", () => {
  const s = scenario("CA", [40000], 5, 3000);
  assert.equal(result(s).line("credit:ca-dependent-care:entitlement"), 555);
  s.filingUnit.adults[0].grossAnnualWages++;
  assert.equal(result(s).line("credit:ca-dependent-care:entitlement"), 477);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.excludedDependentCareBenefits = 5000;
  assert.equal(result(s).income.stateReturn.bases[0].additions, 0);
  care.excludedDependentCareBenefits++;
  assert.equal(result(s).income.stateReturn.bases[0].additions, 1);
  s.filingUnit.dependents.push(child(4));
  care.persons.push({ personId: "child-4", ageAtCare: 4, netExpenses: 2000 });
  gap(s);
});

test("CO refunds the tentative amount; either spouse's earnings and age at service limit it", () => {
  const s = scenario("CO", [20000, 1000], 13, 4000);
  const person = s.filingUnit.dependentCare?.persons[0];
  assert.ok(person);
  person.ageAtCare = 12;
  const r = result(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.credit(ids.CO), 329); // 47% of 1,000, then 70%.
  person.residenceTestMet = false;
  assert.equal(result(s).credit(ids.CO), 0);
  person.residenceTestMet = true;
  person.ageAtCare = 13;
  person.incapableOfSelfCare = true;
  assert.equal(result(s).credit(ids.CO), 329);
});

test("OR uses January age, household members in residence, and the youngest qualifying person", () => {
  const s = scenario("OR", [21640], 6, 1000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  gap(s);
  care.persons[0].orAgeOnJanuary1 = 5;
  assert.equal(result(s).credit(ids.OR), 730);
  care.persons[0].orAgeOnJanuary1 = 6;
  assert.equal(result(s).credit(ids.OR), 700);
  s.filingUnit.dependents.push(child(1, { monthsInHome: 2 }));
  assert.equal(result(s).credit(ids.OR), 700);
  s.filingUnit.dependents[1].monthsInHome = 12;
  assert.equal(result(s).credit(ids.OR), 600); // H for household of three.
  care.persons.push({ personId: "child-1", ageAtCare: 1, netExpenses: 30000 });
  assert.equal(result(s).credit(ids.OR), 14066); // 21,640 lower earnings × 65%.
});

test("OR resolves a released exemption, foster relationship and six months of residence on lines 11–15", () => {
  const s = scenario("OR", [21640], 5, 1000);
  const sibling = child(10, { childTaxCreditQualifyingChild: false, otherDependentCreditEligible: false });
  s.filingUnit.dependents.push(sibling);
  gap(s);
  sibling.orWfhdcHouseholdMember = true; // Custodial parent released the exemption. Row H for three.
  assert.equal(result(s).credit(ids.OR), 630);
  sibling.orWfhdcHouseholdMember = false;
  assert.equal(result(s).credit(ids.OR), 730);
  delete sibling.orWfhdcHouseholdMember;
  sibling.childTaxCreditQualifyingChild = true;
  sibling.relationship = "foster-child";
  gap(s);
  sibling.relationship = "child";
  sibling.monthsInHome = 6;
  gap(s);
});

test("OR caps two-person expenses, limits joint earnings, and flags student and missing identities", () => {
  const s = scenario("OR", [40000, 40000], 5, 18000);
  s.filingUnit.dependents.push(child(1));
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.push({ personId: "child-1", ageAtCare: 1, netExpenses: 8000 });
  assert.equal(result(s).credit(ids.OR), 4800); // U, 20% of 24,000.
  s.filingUnit.adults[1].grossAnnualWages = 1000;
  assert.equal(result(s).credit(ids.OR), 660); // L, 66% of 1,000.
  care.orStudentCare = true;
  gap(s);
  delete care.orStudentCare;
  care.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, actualEarnedIncome: 0 }];
  gap(s);
  care.orStudentCare = false; // The deemed month is for disability; two qualifying persons give a $500 floor.
  assert.equal(result(s).credit(ids.OR), 990);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [1000] };
  gap(s);
});

test("OR incapacity, ITIN and birth-year residence qualify under the shared care attestation", () => {
  const s = scenario("OR", [21640], 18, 1000);
  const person = s.filingUnit.dependentCare?.persons[0];
  assert.ok(person);
  person.incapableOfSelfCare = true;
  person.orAgeOnJanuary1 = 18;
  s.filingUnit.dependents[0].eligibleSsn = false;
  assert.equal(result(s).credit(ids.OR), 550);
  person.orAgeOnJanuary1 = 17;
  assert.equal(result(s).credit(ids.OR), 700);
  const infant = scenario("OR", [21640], 0, 1000);
  infant.filingUnit.dependents[0].monthsInHome = 1;
  assert.equal(result(infant).credit(ids.OR), 750);
});

test("CA carries box 16 wages to CalEITC and YCTC even when there is no care award", () => {
  const s = scenario("CA", [31551], 5, 0, 7500);
  const r = result(s);
  assert.equal(r.income.stateReturn.bases[0].returnLines.dependentCareWageAddback, 2500);
  assert.equal(r.credit("ca-earned-income-credit"), 0);
  assert.equal(r.credit("ca-young-child-credit"), 0);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.excludedDependentCareBenefits = 5000;
  assert.ok(result(s).credit("ca-earned-income-credit") > 0);
  assert.ok(result(s).credit("ca-young-child-credit") > 0);
  care.excludedDependentCareBenefits = 7500;
  s.filingUnit.adults[0].grossAnnualWages = 28500;
  // Form 3514 uses 31,000 earned: (31,000 − 28,357) / 100 = 26.43, times 21.58 = 570.35.
  assert.equal(result(s).credit("ca-young-child-credit"), 659);
  care.persons = [];
  assert.equal(result(s).income.stateReturn.bases[0].adjustedGrossIncome, 31000);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = {
    receivedFederalCredit: false,
    qualifyingExpenses: [0],
    excludedDependentCareBenefits: 7500,
  };
  assert.equal(result(s).income.stateReturn.bases[0].adjustedGrossIncome, 31000);
});

test("CA takes the two-person federal limit and residency at service before its percentage", () => {
  const s = scenario("CA", [70000], 13, 4500);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].ageAtCare = 12;
  s.filingUnit.dependents[0].eligibleSsn = false;
  s.filingUnit.dependents.push(child(0, { monthsInHome: 1 }));
  care.persons.push({ personId: "child-0", ageAtCare: 0, netExpenses: 0 });
  assert.equal(result(s).line("credit:ca-dependent-care:entitlement"), 677);
  care.persons[0].residenceTestMet = false;
  assert.equal(result(s).credit(ids.CA), 0);
});

test("OR uses the household table for eight when more than eight members live at home", () => {
  const s = scenario("OR", [55720], 5, 1000);
  for (let i = 0; i < 7; i++) s.filingUnit.dependents.push(child(11, { id: `sibling-${i}` }));
  assert.equal(result(s).credit(ids.OR), 730);
  s.filingUnit.dependents.pop();
  assert.equal(result(s).credit(ids.OR), 730);
});

test("OR identifies medical overlap, unresolved relatives, and reimbursements without a recipient", () => {
  const s = scenario("OR", [21640], 5, 1000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.household.annualUnreimbursedMedical = 19000;
  care.orCareAlsoClaimedAsMedical = true;
  gap(s);
  care.orCareAlsoClaimedAsMedical = false;
  assert.equal(result(s).credit(ids.OR), 730);
  s.filingUnit.dependents.push(child(17, { relationship: "other" }));
  gap(s);
  s.filingUnit.dependents.pop();
  care.persons[0].orAgeOnJanuary1 = 2;
  gap(s);
  delete care.persons[0].orAgeOnJanuary1;
  care.excludedDependentCareBenefits = 1000;
  care.persons.push({ personId: "nonresident", ageAtCare: 5, netExpenses: 0, residenceTestMet: false });
  gap(s);
  care.persons = [];
  gap(s);
});

test("No care entry or an empty declaration preserves all three prior credit ledgers", () => {
  for (const state of Object.keys(golden) as State[]) {
    const s = scenario(state, [50000], 5, 0);
    delete s.filingUnit.dependentCare;
    assert.equal(result(s).line(`credit:${ids[state]}:applied`), undefined);
    s.filingUnit.dependentCare = { persons: [] };
    assert.equal(result(s).line(`credit:${ids[state]}:applied`), undefined);
  }
});

test("CA applies Form 3506 before the renter credit when both exhaust liability", () => {
  const s = scenario("CA", [70000], 5, 3000);
  s.tenure = "renter";
  delete s.homeOverrides?.annualPropertyBill;
  s.household.monthlyQualifyingRent = 1000;
  s.household.qualifyingRentMonths = 12;
  const r = result(s);
  assert.equal(r.credit(ids.CA), 363);
  assert.equal(r.credit("ca-renter-credit"), 0);
});

test("An incomplete federal worksheet cannot establish zero for an eligible person", () => {
  const s = scenario("CO", [50000], 5, 3000);
  const federal = result(s).income.federal;
  const input = {
    filingUnit: s.filingUnit,
    federal: { pass: "final" as const, lines: { ...federal, additionalLines: {} } },
  };
  assert.throws(() => westCareWorksheet(input, year.federal, ["careTentativeCredit"]), /issues\/669/);
});

test("OR uses the spouse's known January 1 birthday and counts the spouse once", () => {
  const s = scenario("OR", [10820, 10820], 5, 0);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.filingUnit.dependents = [];
  const spouse = s.filingUnit.adults[1];
  spouse.age = 18;
  care.persons = [{ personId: spouse.id, ageAtCare: 18, incapableOfSelfCare: true, netExpenses: 1000 }];
  spouse.januaryFirstBirthday = true;
  assert.equal(result(s).credit(ids.OR), 550);
  spouse.januaryFirstBirthday = false;
  assert.equal(result(s).credit(ids.OR), 700);
  care.persons[0].orAgeOnJanuary1 = 18;
  gap(s);
});

test("OR uses federal AGI before the Oregon charitable subtraction at the poverty ceiling", () => {
  const s = scenario("OR", [64921], 5, 3000);
  s.household.annualCharitableGifts = 100;
  const r = result(s);
  assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 64821);
  assert.equal(r.credit(ids.OR), 0);
});
