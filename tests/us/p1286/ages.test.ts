import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { input as stage } from "../p6c-sc/helpers.ts";
import golden from "./golden.json" with { type: "json" };

// Independent returns in docs/verification/2026/us/p1286.md.
const year = productionYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-TX", "US-OR"].includes(j.jurisdiction)) };
const typicalSeniorHomes = data.jurisdictions.map(j => j.jurisdiction);

function family(wages: number, ages: number[]) {
  const s = defaultUsScenario();
  s.home = "US-TX";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  const u = s.filingUnit;
  u.filingStatus = "head-of-household";
  Object.assign(u.adults[0], { grossAnnualWages: wages, annualHealthPremium: 0 });
  u.dependents = ages.map((age, i) => ({
    id: `child-${i + 1}`,
    age,
    relationship: "child",
    monthsInHome: 12,
    eligibleSsn: true,
    permanentlyDisabled: false,
    fullTimeStudent: false,
    childTaxCreditQualifyingChild: i === 0,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: true,
  }));
  return s;
}

function mixed() {
  const s = family(77285, [4, 12, 14, 13, 12]);
  const u = s.filingUnit;
  for (const [i, d] of u.dependents.entries()) {
    if (i > 0 && i < 4) d.relationship = "stepchild";
    d.monthsInHome = [12, 7, 12, 10, 7][i];
    d.eitcQualifyingChild = i === 0 || i === 2;
  }
  u.dependentCare = { persons: [{ personId: "child-1", ageAtCare: 4, netExpenses: 3546 }] };
  return s;
}

function page(s: UsScenario) {
  const before = structuredClone(s);
  const destination = s.home === "US-TX" ? "US-OR" : "US-TX";
  const view = topicEstimate({ scenario: s, destination, chartMembers: typicalSeniorHomes }, year, ["US-DC"]);
  assert.deepEqual(s, before);
  for (const r of view.states) {
    const chart = view.chart.find(c => c.jurisdiction === r.jurisdiction);
    for (const answer of r.assumedAnswers.filter(a => /additional care limit|January 1 age/.test(a.label))) {
      assert.equal(chart?.assumption?.split(answer.note).length, 2);
    }
  }
  return view.states;
}

test("a possible thirteenth birthday leaves only the separate Oregon custody question", () => {
  const s = mixed();
  const states = page(s);
  assert.equal(states.find(r => r.jurisdiction === "US-TX")?.netTax?.toFixed(2), golden.one.texas.toFixed(2));
  const or = states.find(r => r.jurisdiction === "US-OR");
  assert.equal(or?.status, "blank");
  assert.deepEqual(
    or.questions.map(q => q.path),
    ["orWfhdcHouseholdMember"],
  );
  for (const child of s.filingUnit.dependents.slice(1)) child.orWfhdcHouseholdMember = false;
  for (const r of page(s)) {
    assert.equal(
      r.netTax?.toFixed(2),
      (r.jurisdiction === "US-TX" ? golden.one.texas : golden.one.oregonNo).toFixed(2),
    );
    assert.deepEqual(
      r.assumedAnswers.filter(a => a.label === "Birthday for the additional care limit").map(a => a.effective),
      ["Child 4 turned 13 after January 1"],
    );
  }
  const strict = calculateHousehold(s, data, { requireExplicitAnswers: true }).results;
  for (const r of strict) {
    assert.equal(r.incomeTax.status, "incomplete");
    assert.ok(r.incomeTax.gaps.some(g => g.path === "dependentCare.persons"));
  }
});

test("only a qualifying child under 13 during the year raises the ceiling", () => {
  for (const [age, eligible, birthday, expected] of [
    [12, false, undefined, golden.one],
    [14, true, undefined, golden.one],
    [13, false, false, golden.one],
    [13, false, true, golden.one],
    [13, true, true, golden.one],
    [13, true, false, golden.two],
    [13, true, undefined, golden.two],
    [13, false, undefined, golden.one],
  ] as const) {
    const s = mixed();
    Object.assign(s.filingUnit.dependents[3], { age, eitcQualifyingChild: eligible, januaryFirstBirthday: birthday });
    const result = calculateHousehold(s, data, { typicalSeniorHomes }).results.find(r => r.jurisdiction === "US-TX");
    assert.equal(result?.incomeTax.status, "complete");
    assert.equal(result.incomeTax.value.federal.additionalLines.dependentCareCredit, expected.credit);
    assert.equal(result.tax.netYearlyTax?.toFixed(2), expected.texas.toFixed(2));
    const notes = result.assumedAnswers?.filter(a => a.label === "Birthday for the additional care limit");
    assert.equal(notes?.length ?? 0, Number(age === 13 && birthday === undefined));
  }
});

test("Oregon uses the same birthday once for an unpaid child, even with a zero care row", () => {
  const s = family(30000, [7, 13, 15]);
  const u = s.filingUnit;
  u.dependents[1].childTaxCreditQualifyingChild = true;
  u.dependentCare = {
    persons: [{ personId: "child-1", ageAtCare: 7, netExpenses: 1000 }],
    excludedDependentCareBenefits: 7000,
  };
  for (const member of [false, true]) {
    u.dependents[2].orWfhdcHouseholdMember = member;
    for (const birthday of [undefined, false, true]) {
      u.dependents[1].januaryFirstBirthday = birthday;
      const or = page(s).find(r => r.jurisdiction === "US-OR");
      const expected = birthday ? golden.excluded.january : golden.excluded.later;
      assert.ok(or);
      assert.equal(or.netTax?.toFixed(2), expected.toFixed(2));
      assert.deepEqual(
        or.assumedAnswers.filter(a => /turned 13|Oregon child 2 January/.test(a.note)).map(a => a.effective),
        birthday === undefined ? ["Child 2 turned 13 after January 1"] : [],
      );
    }
  }
  delete u.dependents[1].januaryFirstBirthday;
  const row = { personId: "child-2", ageAtCare: 13, netExpenses: 0 };
  u.dependentCare.persons.push(row);
  for (const age of [13, 12]) {
    row.ageAtCare = age;
    const or = page(s).find(r => r.jurisdiction === "US-OR");
    assert.ok(or);
    assert.equal(or.netTax?.toFixed(2), golden.excluded.later.toFixed(2));
    assert.equal(
      or.assumedAnswers.some(a => a.effective.includes("turned 13")),
      age === 13,
    );
    assert.ok(!or.assumedAnswers.some(a => a.label.includes("recipient 2 January")));
  }
});

function outside(wage: number, ages: number[]) {
  const s = family(wage, ages);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults[0].orSevereDisability = false;
  u.adults.push({ ...u.adults[0], id: "spouse" });
  s.orWbfHours = { "adult-1": 2080, spouse: 2080 };
  for (const [i, d] of u.dependents.entries()) d.childTaxCreditQualifyingChild = i > 0;
  u.dependentCare = { persons: [{ personId: "outside", ageAtCare: 6, netExpenses: 10000 }] };
  return s;
}

const january = "Oregon care recipient 1 January 1 age";
for (const { wage, ages, six } of golden.outside) {
  test(`Someone else at $${wage} per spouse has one January age and no open custody question`, () => {
    const s = outside(wage, ages);
    const u = s.filingUnit;
    u.nmPitRc = { custodialYearEndAges: { outside: 7 } };
    for (const home of ["US-OR", "US-TX"] as const) {
      s.home = home;
      for (const member of [undefined, true, false]) {
        u.dependents[0].orWfhdcHouseholdMember = member;
        const or = page(s).find(r => r.jurisdiction === "US-OR");
        assert.ok(or);
        assert.equal(or.netTax?.toFixed(2), six.toFixed(2));
        assert.ok(!or.assumedAnswers.some(a => a.label === january));
        const result = calculateHousehold(s, data, { requireExplicitAnswers: true }).results.find(
          r => r.jurisdiction === "US-OR",
        );
        assert.equal(result?.incomeTax.status, "complete");
        assert.equal(
          result.incomeTax.value.stateTaxes[0].returnLines["credit:or-working-family-dependent-care:applied"],
          400,
        );
        assert.equal(result.tax.netYearlyTax?.toFixed(2), six.toFixed(2));
      }
    }
  });
}

test("Someone else uses saved NY and MA ages and distinguishes a fact from the usual answer", () => {
  const { wage, ages, five, six } = golden.outside[0];
  const s = outside(wage, ages);
  const u = s.filingUnit;
  u.dependents[0].orWfhdcHouseholdMember = true;
  assert.ok(u.dependentCare);
  const row = u.dependentCare.persons[0];
  function check(total: number, assumed = false) {
    const or = page(s).find(r => r.jurisdiction === "US-OR");
    assert.ok(or);
    assert.equal(or.netTax?.toFixed(2), total.toFixed(2));
    assert.deepEqual(
      or.assumedAnswers.filter(a => a.label === january).map(a => a.effective),
      assumed ? ["5"] : [],
    );
  }
  check(five, true);
  row.nyAgeAtYearEnd = 7;
  check(six);
  delete row.nyAgeAtYearEnd;
  u.maForm1 = { people: { outside: { ageAtYearEnd: 7 } } };
  check(six);
  delete u.maForm1;
  u.nmPitRc = { custodialYearEndAges: { outside: 6 } };
  check(five, true);
  row.orAgeOnJanuary1 = 6;
  check(six);
  row.orAgeOnJanuary1 = 5;
  check(five);
});

test("both filed passes use December age with the filed expense and count", () => {
  const { wage, ages } = golden.outside[0];
  const input = stage(
    {
      id: "outside",
      jurisdiction: "US-OR",
      income: 2 * wage,
      wages: [wage, wage],
      status: "married-filing-jointly",
      tax: 0,
      childAges: ages,
      programs: ["or-working-family-dependent-care-v1"],
      expected: {},
      net: 0,
    },
    year,
  );
  input.federalCareSource = "filed";
  const u = input.filingUnit;
  u.dependents[0].childTaxCreditQualifyingChild = false;
  u.dependents[0].orWfhdcHouseholdMember = true;
  u.dependentCare = { persons: [{ personId: "outside", ageAtCare: 6, netExpenses: 8000 }] };
  u.nmPitRc = { custodialYearEndAges: { outside: 7 } };
  assert.equal(input.federal.pass, "final");
  const lines = input.federal.lines;
  lines.additionalLines = {
    careQualifyingPersons: 1,
    careNetExpenses: 10000,
    careExcludedBenefits: 0,
    careExpenseBasis: 3000,
  };
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  for (const federal of [input.federal, { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines }]) {
    const result = calculate({ ...input, federal });
    assert.equal(result.status, "complete");
    assert.equal(result.value.returnLines["credit:or-working-family-dependent-care:applied"], 400);
  }
});
