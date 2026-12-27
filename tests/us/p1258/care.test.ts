import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import golden from "./golden.json" with { type: "json" };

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
});
