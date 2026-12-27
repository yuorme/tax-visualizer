import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import { form2441 } from "../../../src/us/engine/federal/care.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { applyCareDrafts, careDraftsFromScenario, nextCarePerson } from "../../../src/us/ui/topics/care.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { input as stage } from "../p6c-sc/helpers.ts";
import { child, household } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };
import stateGolden from "./state-golden.json" with { type: "json" };

// Independent arithmetic and the state form lines are in docs/verification/2026/us/p1258.md.
const data = productionYear(2026);
const states = data.jurisdictions.map(j => j.jurisdiction).filter(code => code !== "US-DC");

function family(home: Jurisdiction, ages = [4, 9], wages = [75000, 60000]) {
  const s = defaultUsScenario();
  s.home = home;
  s.tenure = "renter";
  s.household = { monthlyQualifyingRent: 0, annualMiles: 0, annualTaxableSpending: 0 };
  s.homeOverrides = { home, year: 2026, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
  const u = s.filingUnit;
  u.filingStatus = wages.length === 1 ? "head-of-household" : "married-filing-jointly";
  u.adults = wages.map((grossAnnualWages, i) => ({
    ...u.adults[0],
    id: `adult-${i}`,
    grossAnnualWages,
    annualHealthPremium: 0,
    healthPremiumTreatment: "section125",
  }));
  u.dependents = ages.map((age, i) => ({
    id: `kid-${i}`,
    age,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
  }));
  u.dependentCare = { persons: [{ personId: "kid-0", ageAtCare: ages[0], netExpenses: 10000 }] };
  if (home === "US-NJ") u.njTaxableRental = false;
  if (home === "US-NE") u.neForm7203ReservedAmount = 0;
  if (home === "US-NM") s.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
  return s;
}

function zero(s: UsScenario) {
  const u = s.filingUnit;
  assert.ok(u.dependentCare);
  const p = { personId: u.dependents[1].id, ageAtCare: u.dependents[1].age, netExpenses: 0 };
  u.dependentCare.persons.push(p);
  return p;
}

function priced(s: UsScenario) {
  const home = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const [r] = calculateHousehold(s, home, { typicalSeniorHomes: [s.home] }).results;
  assert.equal(
    r.incomeTax.status,
    "complete",
    r.incomeTax.status === "incomplete" ? JSON.stringify(r.incomeTax.gaps) : "",
  );
  assert.equal(r.tax.status, "complete");
  assert.ok(r.tax.eligibleForRanking);
  const lines = r.incomeTax.value.federal.additionalLines;
  return {
    count: lines.careQualifyingPersons,
    basis: lines.careExpenseBasis,
    credit: lines.dependentCareCredit,
    // RI's continuous schedule retains a half cent.
    total: Number(r.tax.netYearlyTax.toFixed(6)),
  };
}

for (const [code, total] of Object.entries(golden.couple)) {
  for (const explicit of [true, false]) {
    test(`${code} annual tax with one bill and ${explicit ? "a zero" : "no entry"} for the sibling`, () => {
      const s = family(`US-${code}` as Jurisdiction);
      if (explicit) zero(s);
      assert.deepEqual(priced(s), { ...golden.two, total });
    });
  }
}

test("head of household crosses three steps above $75,000", () => {
  assert.deepEqual(priced(family("US-TX", [4, 9], [80000])), golden.head);
  assert.deepEqual(priced(family("US-MN", [4, 9], [80000])), { ...golden.head, total: golden.minnesota });
});

test("three qualifying people still share one $6,000 ceiling", () => {
  assert.deepEqual(priced(family("US-TX", [4, 9, 11])), golden.three);
  assert.deepEqual(priced(family("US-NY", [4, 9, 11])), { ...golden.three, total: golden.nyThree });
});

test("New York tests age at year end even when the federal ceiling counts a partial year", () => {
  const s = family("US-NY", [4, 13]);
  s.filingUnit.dependents[1].januaryFirstBirthday = false;
  assert.deepEqual(priced(s), { ...golden.two, total: golden.nyBirthday });
});

test("an unpaid child raises the monthly floor when only the incapable spouse has expenses", () => {
  const s = family("US-TX", [9], [60000, 0]);
  s.filingUnit.dependentCare = {
    persons: [{ personId: "adult-1", ageAtCare: 35, incapableOfSelfCare: true, netExpenses: 3000 }],
    deemedEarningsMonths: [{ workerId: "adult-1", month: 5, reason: "incapable", actualEarnedIncome: 0 }],
  };
  assert.deepEqual(priced(s), golden.spouse);
});

test("a qualifying sibling with an ITIN counts without a child tax credit", () => {
  const s = family("US-TX");
  Object.assign(s.filingUnit.dependents[1], {
    eligibleSsn: false,
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
  });
  assert.deepEqual(priced(s), golden.itin);
});

test("a fee after the thirteenth birthday stays out even when the child raises the annual limit", () => {
  const s = family("US-TX", [4, 13]);
  s.filingUnit.dependents[1].januaryFirstBirthday = false;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].netExpenses = 5000;
  zero(s).netExpenses = 1000;
  assert.deepEqual(priced(s), { count: 2, basis: 5000, credit: 1750, total: 16217.5 });
});

for (const [home, total] of [
  ["US-TX", golden.excluded.total],
  ["US-NY", golden.nyExcluded],
] as const) {
  test(`${home} benefits reduce the federal family ceiling once`, () => {
    const s = family(home);
    assert.ok(s.filingUnit.dependentCare);
    s.filingUnit.dependentCare.excludedDependentCareBenefits = 2000;
    assert.deepEqual(priced(s), { ...golden.excluded, total });
  });
}

for (const [home, amount, total] of [
  ["US-HI", 15000, golden.hawaii],
  ["US-WI", 12000, golden.wisconsin],
  ["US-OR", 26000, golden.oregon],
] as const) {
  test(`${home} counts the unpaid younger sibling above its one-person ceiling`, () => {
    const s = family(home, [9, 1], home === "US-OR" ? [40000, 40000] : undefined);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    care.persons[0].netExpenses = amount;
    assert.deepEqual(priced(s), { ...golden.two, total });
  });
}

for (const januaryFirstBirthday of [false, true]) {
  test(`sibling turned 13 on ${januaryFirstBirthday ? "January 1" : "a later birthday"}`, () => {
    const s = family("US-TX", [4, 13]);
    s.filingUnit.dependents[1].januaryFirstBirthday = januaryFirstBirthday;
    assert.deepEqual(priced(s), januaryFirstBirthday ? golden.one : golden.two);
  });
}

test("five months at home fails residence with and without a zero row", () => {
  const s = family("US-TX");
  Object.assign(s.filingUnit.dependents[1], {
    monthsInHome: 5,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
  });
  assert.deepEqual(priced(s), golden.shortStay);
  zero(s);
  assert.deepEqual(priced(s), golden.shortStay);
});

test("explicit No on residence excludes a named child even with twelve ordinary months", () => {
  const s = family("US-TX");
  Object.assign(zero(s), { residenceTestMet: false });
  assert.deepEqual(priced(s), golden.one);
});

test("No on incapacity leaves ordinary age eligibility intact and bars the older exception", () => {
  for (const age of [9, 14]) {
    const s = family("US-TX", [4, age]);
    Object.assign(zero(s), { incapableOfSelfCare: false });
    assert.deepEqual(priced(s), age === 9 ? golden.two : golden.one);
  }
});

test("No to Nebraska qualifying enrollment does not deny federal eligibility", () => {
  const s = family("US-NE", [9, 4]);
  s.filingUnit.dependents[1].neQualifyingCareProgram = false;
  assert.deepEqual(priced(s), { ...golden.two, total: golden.couple.NE });
});

test("the visitor gets the same complete annual tax for omission and $0 in all 50 states", () => {
  assert.equal(new Set(states).size, 50);
  function totals(scenario: UsScenario) {
    const hash = usScenarioHash(scenario);
    const restored = readUsDraft(new URLSearchParams(hash.slice(1)));
    assert.ok(restored);
    assert.deepEqual(restored, scenario);
    const canonical = usScenarioHash(restored);
    const result = topicEstimate({ scenario: restored, chartMembers: states }, data, ["US-DC"]);
    assert.equal(usScenarioHash(restored), canonical);
    return states.map(code => {
      const row = result.states.find(r => r.jurisdiction === code);
      assert.ok(row && row.status === "complete" && Number.isFinite(row.netTax), code);
      return [code, row.netTax];
    });
  }
  const s = family("US-CA");
  const omitted = totals(s);
  zero(s);
  assert.deepEqual(omitted, totals(s));
  for (const birthday of [undefined, false, true]) {
    const teen = family("US-CA", [4, 13]);
    if (birthday !== undefined) teen.filingUnit.dependents[1].januaryFirstBirthday = birthday;
    const annual = totals(teen);
    const row = zero(teen);
    assert.deepEqual(totals(teen), annual);
    row.ageAtCare = 12;
    assert.deepEqual(totals(teen), annual);
    if (birthday === undefined) {
      teen.filingUnit.dependents[1].januaryFirstBirthday = false;
      assert.deepEqual(totals(teen), annual);
    }
  }
});

function reviewFamily(state: "NE" | "WI" | "OR" | "FL", birthday?: boolean) {
  const wi = state === "WI";
  const s = household(`US-${state}`, {
    status: wi ? "married-filing-jointly" : "head-of-household",
    wages: wi ? [130000, 10000] : [140000],
    entries: { monthlyQualifyingRent: 1350 },
    dependents: [child(4), child(13, { januaryFirstBirthday: birthday })],
  });
  const u = s.filingUnit;
  for (const worker of u.adults) worker.age = 41;
  u.dependentCare = {
    persons: [{ personId: "child-4", ageAtCare: 4, netExpenses: 6000 }],
    excludedDependentCareBenefits: wi ? 5500 : 0,
  };
  if (state === "NE") {
    u.neForm7203ReservedAmount = 1000;
    u.dependents[0].neQualifyingCareProgram = true;
  }
  if (state === "OR") u.dependents.push(child(62, { relationship: "other" }));
  if (state === "FL")
    Object.assign(u.adults[0], {
      age: 54,
      annualQualifyingPension: 9400,
      nyPension: "ineligible",
      nyDisabilityPay: 9400,
      nyDisabilityLine5: 0,
    });
  return s;
}

function reviewResult(s: UsScenario) {
  const before = structuredClone(s);
  const [result] = calculateHousehold(
    s,
    { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { typicalSeniorHomes: [s.home] },
  ).results;
  assert.deepEqual(s, before);
  assert.equal(result.incomeTax.status, "complete");
  assert.equal(result.tax.status, "complete");
  return {
    total: Number(result.tax.netYearlyTax.toFixed(2)),
    lines: result.incomeTax.value.federal.additionalLines,
    birthday:
      result.assumedAnswers?.some(
        a => a.effective.includes("turned 13 after January 1") && !a.control && a.note.includes("Not covered"),
      ) ?? false,
    state: result.incomeTax.value.stateTaxes[0].returnLines,
  };
}

for (const state of ["NE", "WI", "OR", "FL"] as const) {
  test(`${state} editor default of 13 and service age 12 preserve the annual limit`, () => {
    for (const birthday of [undefined, false, true]) {
      const s = reviewFamily(state, birthday);
      const u = s.filingUnit;
      const rows = careDraftsFromScenario(u);
      const next = nextCarePerson(u, rows);
      assert.equal(next.ageAtCare, "13");
      assert.equal(next.netExpenses, "0");
      for (const service of [undefined, "13", "12"]) {
        if (service) applyCareDrafts(u, [...rows, { ...next, ageAtCare: service }]);
        const r = reviewResult(s);
        assert.equal(r.total, golden.editor[state][birthday ? 1 : 0]);
        assert.equal(r.lines.careQualifyingPersons, birthday ? 1 : 2);
        assert.equal(r.lines.careNetExpenses, 6000);
        assert.equal(r.birthday, birthday === undefined && service !== "12");
        if (state === "NE") {
          u.neForm7203CertifiedChildIds = ["child-4"];
          assert.equal(reviewResult(s).total, r.total);
          delete u.neForm7203CertifiedChildIds;
        }
      }
    }
  });
}

test("Florida without pension gets the full $1,200 with one care row", () => {
  const s = family("US-FL", [4, 9], [140000]);
  const u = s.filingUnit;
  u.adults[0].age = 41;
  s.household.monthlyQualifyingRent = 1350;
  assert.ok(u.dependentCare);
  u.dependentCare.persons[0].netExpenses = 6000;
  assert.equal(reviewResult(s).total, golden.florida);
  const sibling = zero(s);
  assert.equal(reviewResult(s).total, golden.florida);
  Object.assign(sibling, { residenceTestMet: false });
  assert.equal(reviewResult(s).total, golden.floridaOne);
});

test("Oregon counts the unpaid nine-year-old before any reimbursement question, not the teenager", () => {
  for (const age of [14, 15]) {
    const s = family("US-OR", [2, age, 9], [80627]);
    const u = s.filingUnit;
    u.dependentCare = {
      persons: [{ personId: "kid-0", ageAtCare: 2, netExpenses: 11850 }],
      excludedDependentCareBenefits: 5500,
    };
    const result = reviewResult(s);
    assert.equal(result.lines.careQualifyingPersons, 2);
    assert.equal(result.state["credit:or-working-family-dependent-care:applied"], golden.oregonTeen);
    zero(s);
    assert.equal(reviewResult(s).total, result.total);
    u.dependents.pop();
    const one = reviewResult(s);
    assert.equal(one.lines.careQualifyingPersons, 1);
    assert.equal(one.state["credit:or-working-family-dependent-care:applied"], golden.oregonOne);
  }
});

test("Standalone federal worksheets reuse the annual rule without modifying the payment list", () => {
  const s = family("US-TX");
  const u = s.filingUnit;
  const workers = calculateWageBases(s, data.federal);
  assert.equal(workers.status, "complete");
  const run = () => form2441(u, workers.value, 135000, 12040, data.federal);
  assert.equal(run()?.careExpenseBasis, 6000);
  assert.equal(u.dependentCare?.persons.length, 1);
  u.dependents[1].providedOverHalfOwnSupport = true;
  assert.equal(run()?.careExpenseBasis, 3000);
  u.dependents[1].providedOverHalfOwnSupport = false;
  assert.equal(form2441(u, workers.value, 135000, 12040, data.federal, [10000])?.careExpenseBasis, 3000);
  u.dependentCare = { persons: [] };
  assert.equal(run(), undefined);
  delete u.dependentCare;
  assert.equal(run(), undefined);
  u.paScheduleDC = { qualifyingExpenses: [10000], receivedFederalCredit: true };
  assert.equal(run()?.careExpenseBasis, 3000);
});

test("a newborn's time alive is disclosed when unknown and an entered residence answer wins", () => {
  const s = family("US-TX", [4, 0]);
  s.filingUnit.dependents[1].monthsInHome = 3;
  const home = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const run = () => calculateHousehold(s, home, { typicalSeniorHomes: [s.home] }).results[0];
  assert.ok(run().assumedAnswers?.some(a => a.label === "Newborn residence for care"));
  assert.equal(priced(s).basis, 6000);
  const row = zero(s);
  assert.equal(priced(s).basis, 6000);
  Object.assign(row, { residenceTestMet: false });
  assert.equal(priced(s).basis, 3000);
  Object.assign(row, { residenceTestMet: true });
  assert.equal(priced(s).basis, 6000);
});

const ny = "credit:ny-dependent-care-2026:applied";
const city = "credit:nyc-dependent-care-inventory:applied";
const hi = "credit:hi-dependent-care-credit:applied";
const or = "credit:or-working-family-dependent-care:applied";

function cousin(s: UsScenario, index = 1): UsScenario["filingUnit"]["dependents"][number] {
  return Object.assign(s.filingUnit.dependents[index], {
    relationship: "other" as const,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
    otherDependentCreditEligible: true,
    grossIncome: 0,
  });
}

for (const status of ["head", "joint"] as const) {
  const head = status === "head";
  const amounts = stateGolden[status];
  for (const home of ["US-NY", "US-HI"] as const) {
    test(`${home} ${status} counts a supported cousin independently of Form 2441`, () => {
      const s = head ? family(home, [7, 10], [75000]) : family(home);
      cousin(s);
      const care = s.filingUnit.dependentCare;
      assert.ok(care);
      care.persons[0].netExpenses = head ? (home === "US-NY" ? 6000 : 16000) : 15000;
      const total = home === "US-NY" ? amounts.ny : amounts.hi;
      assert.deepEqual(priced(s), { ...stateGolden.federalOne, total });
      zero(s);
      assert.deepEqual(priced(s), { ...stateGolden.federalOne, total });
      const state = reviewResult(s).state;
      assert.equal(state[home === "US-NY" ? ny : hi], home === "US-NY" ? amounts.nyCredit : amounts.hiCredit);
    });
  }
}

test("a relative's care row never substitutes for the federal qualifying-child relationship", () => {
  const s = family("US-TX");
  const d = cousin(s);
  const row = zero(s);
  assert.equal(priced(s).count, 1);
  row.netExpenses = 1000;
  assert.equal(priced(s).count, 1);
  d.age = row.ageAtCare = 68;
  d.permanentlyDisabled = true;
  Object.assign(row, { incapableOfSelfCare: true });
  assert.equal(priced(s).count, 2);
  Object.assign(row, { residenceTestMet: false });
  assert.equal(priced(s).count, 1);
});

for (const home of ["US-NY", "US-HI"] as const) {
  const id = home === "US-NY" ? ny : hi;
  const both = home === "US-NY" ? stateGolden.joint.nyCredit : stateGolden.joint.hiCredit;
  const one = home === "US-NY" ? stateGolden.nyOne : stateGolden.hiOne;
  function pair() {
    const s = family(home, [4, 12]);
    const d = cousin(s);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    care.persons[0].netExpenses = 15000;
    return { s, d, award: () => reviewResult(s).state[id] };
  }

  test(`${home} tests dependency, home, incapacity and the actual age cutoff`, () => {
    const { s, d, award } = pair();
    d.grossIncome = 5299;
    assert.equal(award(), both);
    d.grossIncome = 5300;
    assert.equal(award(), one);
    d.grossIncome = 0;
    d.dcChildCare = { birthMonth: 1, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: true };
    assert.equal(award(), one);
    delete d.dcChildCare;
    d.monthsInHome = 0;
    assert.equal(award(), one);
    d.monthsInHome = 12;
    d.otherDependentCreditEligible = false; // Another taxpayer's qualifying child.
    assert.equal(award(), one);
    d.otherDependentCreditEligible = true;
    d.age = 13;
    d.januaryFirstBirthday = false;
    assert.equal(award(), home === "US-HI" ? both : one);
    d.januaryFirstBirthday = true;
    assert.equal(award(), one);
    d.age = 68;
    d.permanentlyDisabled = true;
    const p = zero(s);
    Object.assign(p, { incapableOfSelfCare: true });
    assert.equal(award(), both);
    Object.assign(p, { residenceTestMet: false });
    assert.equal(award(), one);
  });

  test(`${home} discloses a newborn relative's residence and respects time alive and explicit answers`, () => {
    const { s, d, award } = pair();
    d.age = 0;
    d.eligibleSsn = false;
    d.monthsInHome = 3;
    const homeData = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === home) };
    const assumed = () =>
      calculateHousehold(s, homeData, { typicalSeniorHomes: [home] }).results[0].assumedAnswers?.some(a =>
        a.label.includes("residence for state care"),
      );
    assert.ok(assumed());
    assert.equal(award(), both);
    d.dcChildCare = { birthMonth: 1, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
    assert.ok(!assumed());
    assert.equal(award(), one);
    d.dcChildCare.birthMonth = 9;
    assert.equal(award(), both);
    Object.assign(zero(s), { residenceTestMet: false });
    assert.equal(award(), one);
  });

  test(`${home} two cousins, one bill and no federal qualifying child`, () => {
    const { s, award } = pair();
    cousin(s, 0);
    assert.equal(award(), both);
    assert.equal(reviewResult(s).lines.dependentCareCredit ?? 0, 0);
    Object.assign(zero(s), { residenceTestMet: false });
    assert.equal(award(), one);
    if (home === "US-NY") {
      s.filingUnit.nyCareWorksheet = { qualifyingPersons: 0, netExpenses: 0 };
      assert.equal(award(), 0);
    }
  });
}

test("NYC allocates IT-216 to actual payments for claimed §21 dependents under four", () => {
  const s = family("US-NY", [2, 3], [25000]);
  const u = s.filingUnit;
  u.nycCareResidence = "full-year";
  cousin(s);
  assert.ok(u.dependentCare);
  const a = u.dependentCare.persons[0];
  const b = zero(s);
  const check = (expected: number) => {
    const r = reviewResult(s);
    assert.equal(r.state[ny], stateGolden.nyc.state);
    assert.equal(r.state[city], expected);
  };
  a.netExpenses = 6000;
  check(stateGolden.nyc.own);
  a.netExpenses = b.netExpenses = 3000;
  check(stateGolden.nyc.shared);
  a.netExpenses = 0;
  b.netExpenses = 6000;
  check(stateGolden.nyc.relative);
  u.nyCareWorksheet = { qualifyingPersons: 2, netExpenses: 6000, underFourDependentExpenses: 3000 };
  check(stateGolden.nyc.shared);
});

test("Schedule X uses its own count for the student monthly floor too", () => {
  const s = family("US-HI", [4, 12], [50000, 0]);
  cousin(s);
  const u = s.filingUnit;
  u.adults[1].careFullTimeStudent = true;
  assert.ok(u.dependentCare);
  u.dependentCare.deemedEarningsMonths = Array.from({ length: 5 }, (_, i) => ({
    workerId: "adult-1",
    month: i + 1,
    actualEarnedIncome: 0,
    reason: "student",
  }));
  const result = reviewResult(s);
  assert.equal(result.lines.careExpenseBasis, 1250);
  assert.equal(result.state[hi], stateGolden.hiStudent);
});

for (const [index, credit] of stateGolden.oregon.credits.entries()) {
  test(`OR household with a released exemption and ${index + 1} ${index ? "children" : "child"}`, () => {
    const s = family("US-OR", [7, 10, 11].slice(0, index + 1), [21640]);
    const u = s.filingUnit;
    const released = u.dependents[0];
    released.childTaxCreditQualifyingChild = false;
    assert.ok(u.dependentCare);
    u.dependentCare.persons[0].netExpenses = 1000;
    const result = reviewResult(s);
    assert.equal(result.state[or], credit);
    if (index < 2) assert.equal(result.total, index ? stateGolden.oregon.two : stateGolden.oregon.one);
    released.orWfhdcHouseholdMember = true;
    assert.equal(reviewResult(s).total, result.total);
    released.orWfhdcHouseholdMember = false;
    assert.equal(reviewResult(s).state[or], index ? stateGolden.oregon.credits[index - 1] : 0);
    if (index) {
      delete released.orWfhdcHouseholdMember;
      u.dependentCare.persons[0].personId = "kid-1";
      u.dependentCare.persons[0].ageAtCare = 10;
      assert.equal(reviewResult(s).state[or], credit);
    }
  });
}

test("OR standalone uses the filed persons and benefits on both passes", () => {
  const input = stage(
    {
      id: "filed",
      jurisdiction: "US-OR",
      income: 84000,
      wages: [49000, 35000],
      tax: 4000,
      status: "married-filing-jointly",
      childAges: [4, 13],
      programs: ["or-working-family-dependent-care-v1"],
      expected: {},
      net: 0,
    },
    data,
  );
  input.federalCareSource = "filed";
  input.filingUnit.dependents[1].januaryFirstBirthday = false;
  input.filingUnit.dependentCare = {
    persons: [{ personId: "child-0", ageAtCare: 4, netExpenses: 13500 }],
    excludedDependentCareBenefits: 2000,
  };
  const calc = createStateCreditCalculator({ federalData: data.federal });
  assert.equal(input.federal.pass, "final");
  const lines = input.federal.lines;
  for (const [count, expected] of [
    [2, stateGolden.oregon.filed],
    [1, stateGolden.oregon.filedOne],
    [0, 0],
  ]) {
    lines.additionalLines = {
      careNetExpenses: count ? 13500 : 0,
      careQualifyingPersons: count,
      careExcludedBenefits: count ? 2000 : 0,
      careExpenseBasis: count === 2 ? 4000 : count ? 1000 : 0,
    };
    for (const federal of [input.federal, { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines }]) {
      const result = calc({ ...input, federal });
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines[or], expected);
    }
  }
});

test("Schedule X discloses a relative's missing birthday and keeps a post-birthday payment out", () => {
  const s = family("US-HI", [4, 13]);
  const d = cousin(s);
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons[0].netExpenses = 15000;
  const home = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const answers = () => calculateHousehold(s, home, { typicalSeniorHomes: [s.home] }).results[0].assumedAnswers;
  assert.ok(answers()?.some(a => a.label.includes("Hawaii care limit") && a.note.includes("January 1")));
  assert.equal(reviewResult(s).state[hi], stateGolden.joint.hiCredit);
  d.januaryFirstBirthday = false;
  const row = zero(s);
  row.netExpenses = 1000;
  assert.ok(!answers()?.some(a => a.label.includes("Hawaii care limit")));
  assert.equal(reviewResult(s).state[hi], stateGolden.joint.hiCredit);
  row.ageAtCare = 12;
  assert.equal(reviewResult(s).state[hi], stateGolden.head.hiCredit);
});

test("Schedule X keeps filed federal amounts and adds a state-only qualifying relative", () => {
  for (const student of [false, true]) {
    const input = stage(
      {
        id: "schedule-x",
        jurisdiction: "US-HI",
        income: student ? 50000 : 135000,
        wages: student ? [50000, 0] : [75000, 60000],
        tax: 4000,
        status: "married-filing-jointly",
        childAges: [4, 9],
        programs: ["hi-schedule-x-care-v1"],
        expected: {},
        net: 0,
      },
      data,
    );
    input.federalCareSource = "filed";
    input.filingUnit.dependents[1] = child(9, {
      relationship: "other",
      eitcQualifyingChild: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    });
    input.filingUnit.dependentCare = {
      persons: [{ personId: "child-0", ageAtCare: 4, netExpenses: 0 }],
      excludedDependentCareBenefits: 2500,
      deemedEarningsMonths: [],
    };
    const calc = createStateCreditCalculator({ federalData: data.federal });
    assert.equal(input.federal.pass, "final");
    const lines = input.federal.lines;
    lines.additionalLines = {
      careNetExpenses: 15000,
      careQualifyingPersons: 1,
      careExcludedBenefits: 0,
      careEarnedIncomeLimit: student ? 1250 : 60000,
      careExpenseBasis: student ? 1250 : 3000,
    };
    for (const federal of [input.federal, { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines }]) {
      const result = calc({ ...input, federal });
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines[hi], student ? stateGolden.hiStudent : stateGolden.joint.hiCredit);
    }
    if (!student) {
      lines.additionalLines = {};
      input.filingUnit.dependentCare.persons[0].netExpenses = 15000;
      const saved = calc(input);
      assert.equal(saved.status, "complete");
      assert.equal(saved.value.returnLines[hi], stateGolden.joint.hiCredit);
    }
  }
});

function splitHawaii(lower = 60000) {
  const wages = [135000 - lower, lower];
  const s = family("US-HI", [4, 9], wages);
  cousin(s);
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons[0].netExpenses = 12000;
  const relative = zero(s);
  relative.netExpenses = 3000;
  const input = stage(
    {
      id: "split",
      jurisdiction: "US-HI",
      income: 135000,
      wages,
      tax: 6478,
      status: "married-filing-jointly",
      programs: ["hi-schedule-x-care-v1"],
      expected: {},
      net: 0,
    },
    data,
  );
  const household = reviewResult(s);
  input.federalCareSource = "filed";
  input.filingUnit = s.filingUnit;
  assert.equal(input.federal.pass, "final");
  const lines = input.federal.lines;
  const filed = { ...household.lines };
  lines.additionalLines = filed;
  const calc = createStateCreditCalculator({ federalData: data.federal });
  function check(expected: number, annual?: number) {
    for (const federal of [input.federal, { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines }]) {
      const result = calc({ ...input, federal });
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines[hi], expected);
      if (annual !== undefined) assert.equal(18617.5 + 675 + result.value.netIncomeTax, annual);
    }
  }
  return { household, input, lines: filed, relative, check };
}

const filedHi = stateGolden.hiFiled;
test("HI split bills agree on household and both filed passes, including a combined filed payment", () => {
  const { household, lines, check } = splitHawaii();
  assert.equal(household.lines.careNetExpenses, 12000);
  assert.equal(household.lines.dependentCareCredit, 1050);
  assert.equal(household.state[hi], filedHi.split);
  assert.equal(household.total, filedHi.total);
  check(filedHi.split, filedHi.total);
  lines.careNetExpenses = 15000;
  check(filedHi.split);
  lines.careQualifyingPersons = 2;
  lines.careExpenseBasis = 6000;
  lines.careTentativeCredit = lines.dependentCareCredit = 2100;
  check(filedHi.split);
});

test("HI split bills keep filed dollars, then apply the exclusion, service date and rounding", () => {
  const { input, lines, relative, check } = splitHawaii();
  lines.careNetExpenses = 10000;
  check(filedHi.stale);
  lines.careNetExpenses = 19000;
  lines.careExcludedBenefits = 2000;
  lines.careExpenseBasis = 1000;
  lines.careTentativeCredit = lines.dependentCareCredit = 350;
  check(filedHi.cap);
  lines.careNetExpenses = 12000;
  lines.careExcludedBenefits = 0;
  lines.careExpenseBasis = 3000;
  lines.careTentativeCredit = lines.dependentCareCredit = 1050;
  Object.assign(input.filingUnit.dependents[1], { age: 13, januaryFirstBirthday: false });
  relative.ageAtCare = 13;
  check(1800);
  relative.ageAtCare = 12;
  relative.netExpenses = 3010;
  check(filedHi.half);
  Object.assign(relative, { residenceTestMet: false });
  check(stateGolden.hiOne);
});

test("HI split bills leave federal line 6 independent of state-only payments", () => {
  const { lines, check } = splitHawaii();
  delete lines.careNetExpenses;
  lines.careExpenseBasis = 2000;
  lines.careTentativeCredit = lines.dependentCareCredit = 700;
  check(filedHi.partial);
  lines.careExpenseBasis = 0;
  lines.careTentativeCredit = lines.dependentCareCredit = 0;
  lines.careNetExpenses = 0;
  check(filedHi.onlyRelative);
  lines.careQualifyingPersons = 0;
  check(filedHi.onlyRelative);
});

test("HI split bills defer to filed Schedule X line 25, including zero", () => {
  const { input, check } = splitHawaii();
  input.jurisdictionInputs.hiScheduleXLine25 = 8000;
  check(filedHi.worksheet);
  input.jurisdictionInputs.hiScheduleXLine25 = 0;
  check(0);
});

test("HI split bills stop at the filed lower wage without student or incapacity months", () => {
  const { check } = splitHawaii(13000);
  check(filedHi.stale);
});

test("HI split bills skip a relative already identified in the filed payments", () => {
  const { input, lines, check } = splitHawaii();
  input.filingUnit.maForm1 = { filedCarePersonIds: ["kid-0", "kid-1"] };
  lines.careQualifyingPersons = 2;
  lines.careExpenseBasis = 6000;
  lines.careNetExpenses = 13000;
  lines.careTentativeCredit = lines.dependentCareCredit = 2100;
  check(filedHi.stale);
  input.filingUnit.maForm1.filedCarePersonIds = ["kid-0"];
  lines.careQualifyingPersons = 1;
  lines.careExpenseBasis = 3000;
  lines.careTentativeCredit = lines.dependentCareCredit = 1050;
  check(stateGolden.head.hiCredit);
});

function releasedTeen(age: number) {
  const s = family("US-OR", [7, age], [21640]);
  const u = s.filingUnit;
  const older = u.dependents[1];
  older.januaryFirstBirthday = true;
  older.childTaxCreditQualifyingChild = false;
  assert.ok(u.dependentCare);
  u.dependentCare.persons[0].netExpenses = 1000;
  const home = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const membership = () =>
    calculateHousehold(s, home, { typicalSeniorHomes: [s.home] }).results[0].assumedAnswers?.find(
      a => a.label === "Oregon care household membership",
    );
  return { s, older, membership };
}

const teen = stateGolden.oregon.olderReleased;
const { selfSupporting, disabledAdult } = stateGolden.oregon;
const excluded = { credit: stateGolden.oregon.credits[0] };
const claimed = { credit: teen.credit };
for (const entry of ["omitted", "$0"] as const) {
  for (const [label, age, facts, expected] of [
    ["child", 14, {}, teen],
    ["stepchild home seven months", 14, { relationship: "stepchild", monthsInHome: 7 }, teen],
    ["sibling", 14, { relationship: "sibling" }, excluded],
    ["six months", 14, { monthsInHome: 6, eitcQualifyingChild: false }, excluded],
    ["supported nonstudent", 18, { grossIncome: 12000, providedOverHalfOwnSupport: false }, teen],
    ["self-supporting nonstudent", 18, { grossIncome: 12000, providedOverHalfOwnSupport: true }, selfSupporting],
    ["nonstudent at 19", 19, { eitcQualifyingChild: false }, excluded],
    ["student at 23", 23, { fullTimeStudent: true }, teen],
    ["student at 24", 24, { fullTimeStudent: true, eitcQualifyingChild: false }, excluded],
    ["permanently disabled at 24", 24, { permanentlyDisabled: true }, disabledAdult],
    [
      "self-supporting with a disability",
      24,
      { permanentlyDisabled: true, providedOverHalfOwnSupport: true },
      selfSupporting,
    ],
    ["CTC claimed here", 14, { childTaxCreditQualifyingChild: true }, claimed],
    ["ODC claimed here", 18, { otherDependentCreditEligible: true }, claimed],
  ] as const) {
    test(`OR release test with ${entry} care entry for ${label}`, () => {
      const { s, older, membership } = releasedTeen(age);
      Object.assign(older, facts);
      if (entry === "$0") zero(s);
      const result = reviewResult(s);
      const note = membership()?.note ?? "";
      assert.equal(result.state[or], expected.credit);
      if ("total" in expected) assert.equal(result.total, expected.total);
      if (expected === teen || expected === disabledAdult) {
        assert.match(note, /Dependent 2 counted in your primary custody after release/);
        assert.match(note, /no joint return.*assumed.*Not covered/i);
      } else {
        assert.doesNotMatch(note, /after release/);
        if (expected === claimed) assert.equal(note, "");
      }
    });
  }

  test(`OR student must be younger than the filer with ${entry} care entry`, () => {
    const { s, older, membership } = releasedTeen(23);
    older.fullTimeStudent = true;
    older.eitcQualifyingChild = false;
    if (entry === "$0") zero(s);
    s.filingUnit.adults[0].age = 23;
    assert.equal(reviewResult(s).state[or], excluded.credit);
    assert.doesNotMatch(membership()?.note ?? "", /after release/);
    s.filingUnit.adults[0].age = 24;
    assert.equal(reviewResult(s).state[or], teen.credit);
    assert.match(membership()?.note ?? "", /after release/);
  });

  test(`OR entered custody controls with ${entry} care entry`, () => {
    const { s, older, membership } = releasedTeen(18);
    if (entry === "$0") zero(s);
    for (const dependency of ["signed-release", "released-to-other-parent"] as const) {
      const resident = dependency === "released-to-other-parent";
      s.filingUnit.maForm1 = { people: { [older.id]: { dependency } } };
      assert.equal(reviewResult(s).total, resident ? teen.total : teen.excluded);
      assert.equal(membership(), undefined);
      older.orWfhdcHouseholdMember = !resident;
      assert.equal(reviewResult(s).total, resident ? teen.excluded : teen.total);
      assert.equal(membership(), undefined);
      delete older.orWfhdcHouseholdMember;
    }
  });
}

test("OR entered residence overrides months at home in either direction", () => {
  const { s, older, membership } = releasedTeen(18);
  const row = zero(s);
  Object.assign(row, { residenceTestMet: false });
  assert.equal(reviewResult(s).total, teen.excluded);
  assert.doesNotMatch(membership()?.note ?? "", /after release/);
  older.monthsInHome = 6;
  Object.assign(row, { residenceTestMet: true });
  assert.equal(reviewResult(s).total, teen.total);
  assert.match(membership()?.note ?? "", /after release/);
});

for (const age of [13, 14, 15, 17]) {
  test(`OR primary custody at ${age} on January 1 is independent of care age`, () => {
    const { s, older, membership } = releasedTeen(age);
    const r = reviewResult(s);
    assert.equal(r.lines.careQualifyingPersons, 1);
    assert.equal(r.state[or], teen.credit);
    assert.equal(r.total, teen.total);
    assert.match(membership()?.note ?? "", /Dependent 2.*primary custody.*assumed.*Not covered/i);
    assert.equal(older.orWfhdcHouseholdMember, undefined);
    zero(s);
    assert.equal(reviewResult(s).total, teen.total);
    older.orWfhdcHouseholdMember = false;
    assert.equal(reviewResult(s).total, teen.excluded);
    assert.equal(membership(), undefined);
    older.orWfhdcHouseholdMember = true;
    assert.equal(reviewResult(s).total, teen.total);
    assert.equal(membership(), undefined);
  });
}

test("OR primary custody uses residence and relationship when no claim or care row identifies the parent", () => {
  const { s, older, membership } = releasedTeen(15);
  older.eitcQualifyingChild = false;
  older.relationship = "stepchild";
  older.monthsInHome = 7;
  assert.equal(reviewResult(s).state[or], teen.credit);
  assert.match(membership()?.effective ?? "", /Dependent 2.*primary custody/i);
  for (const months of [6, 5, 0]) {
    older.monthsInHome = months;
    assert.equal(reviewResult(s).state[or], 700);
  }
  older.monthsInHome = 12;
  older.relationship = "sibling";
  assert.equal(reviewResult(s).state[or], 700);
});

test("OR primary custody respects the direction of a release and explicit membership", () => {
  const { s, older } = releasedTeen(17);
  older.eitcQualifyingChild = false;
  older.otherDependentCreditEligible = true;
  const u = s.filingUnit;
  u.maForm1 = { people: { [older.id]: { dependency: "signed-release" } } };
  assert.equal(reviewResult(s).state[or], 700);
  older.orWfhdcHouseholdMember = true;
  assert.equal(reviewResult(s).state[or], teen.credit);
  delete older.orWfhdcHouseholdMember;
  older.otherDependentCreditEligible = false;
  u.maForm1 = { people: { [older.id]: { dependency: "released-to-other-parent" } } };
  assert.equal(reviewResult(s).state[or], teen.credit);
  older.orWfhdcHouseholdMember = false;
  assert.equal(reviewResult(s).state[or], 700);
});
