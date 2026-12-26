import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { number } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { newEntry, readFilingUnit, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";
import cases from "./golden.json" with { type: "json" };

const data = productionYear(2026);
const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-ID");

function household(g: (typeof cases)[number]) {
  const s = defaultUsScenario();
  s.home = "US-ID";
  s.tenure = "renter";
  s.household = { monthlyQualifyingRent: 1100, annualTaxableSpending: 8000, annualMiles: 6000, litresPer100Km: 8 };
  const u = s.filingUnit;
  u.filingStatus = g.joint ? "married-filing-jointly" : "head-of-household";
  Object.assign(u.adults[0], {
    age: 40,
    grossAnnualWages: g.wages ?? 50000,
    annualHealthPremium: 0,
    traditional401kAnnual: 0,
    roth401kAnnual: 0,
  });
  if (g.joint) u.adults.push({ ...u.adults[0], id: "adult-2", grossAnnualWages: 0 });
  u.dependents = g.months.map((monthsInHome, i) => ({
    id: `child-${i + 1}`,
    age: g.age,
    monthsInHome,
    relationship: "other",
    eligibleSsn: true,
    grossIncome: g.income ?? 0,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    providedOverHalfOwnSupport: g.self,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
    otherDependentCreditEligible: !g.self && !g.income,
  }));
  return s;
}

function returns(s: ReturnType<typeof household>) {
  const {
    quantities,
    results: [bar],
  } = calculateHousehold(s, { ...data, jurisdictions });
  assert.equal(bar.incomeTax.status, "complete");
  assert.equal(quantities.workers.status, "complete");
  const income = bar.incomeTax.value;
  const state = income.stateTaxes[0];
  const input = {
    filingUnit: s.filingUnit,
    workers: quantities.workers.value,
    quantities,
    jurisdictionInputs: bar.inputs,
    data: jurisdictions[0],
    elections: income.elections,
    base: income.stateReturn.bases[0],
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  const filed = createStateCreditCalculator({ federalData: data.federal })({
    ...input,
    schedule: schedule.value,
    federal: { pass: "final", lines: income.federal },
  });
  assert.equal(filed.status, "complete");
  assert.equal(filed.value.netIncomeTax, state.netIncomeTax);
  assert.equal(
    filed.value.returnLines["credit:id-elder-family:applied"],
    state.returnLines["credit:id-elder-family:applied"],
  );
  return {
    state: state.netIncomeTax,
    credit: state.returnLines["credit:id-elder-family:applied"],
    annual: bar.tax.netYearlyTax,
  };
}

for (const g of cases) {
  test(`Idaho Form 40 line 44 · ${g.name}`, () => {
    const s = household(g);
    const before = usScenarioHash(s);
    const result = returns(s);
    assert.equal(result.credit, g.credit);
    assert.equal(result.state, g.state);
    if (g.annual !== undefined) assert.equal(result.annual?.toFixed(2), g.annual.toFixed(2));
    const {
      states: [row],
      chart: [bar],
    } = topicEstimate({ scenario: s, chartMembers: ["US-ID"] }, data, []);
    assert.equal(row.netTax, result.annual);
    assert.equal(bar.total, row.netTax);
    const note = row.assumedAnswers.find(a => a.note.includes("Idaho elder credit"));
    assert.equal(!!note, g.credit > 0);
    if (note) {
      assert.equal(note.control, "");
      assert.match(note.note, /assumed.*Not covered/);
      assert.ok(bar.assumption?.includes(note.note));
    }
    assert.equal(usScenarioHash(s), before);
  });
}

test("untouched months in the wage editor mean a year, including in a comparison", () => {
  const s = household(cases[0]);
  s.home = "US-TX";
  s.filingUnit.dependents = [];
  const roster = { adults: ["adult-1"], dependents: ["child-1"] };
  const entered = new Map<string, string | number>([
    ["filing", "head-of-household"],
    ["age-1", 40],
    ["wages-1", 50000],
    ["dependent-age-1", 68],
    ["relationship-1", "other"],
    ["dependent-income-1", 0],
  ]);
  const defaults = new Set([
    "otherDependentCreditEligible-1",
    "childTaxCreditQualifyingChild-1",
    "eitcQualifyingChild-1",
  ]);
  const entries = withCreditDefaults(key => entered.get(key) ?? newEntry(key), defaults, roster, s.filingUnit);
  s.filingUnit = readFilingUnit(s.filingUnit, entries, roster);
  assert.equal(s.filingUnit.dependents[0].monthsInHome, 12);
  assert.equal(s.filingUnit.dependents[0].otherDependentCreditEligible, true);
  const {
    chart: [home, away],
  } = topicEstimate({ scenario: s, chartMembers: ["US-TX", "US-ID"] }, data, []);
  assert.doesNotMatch(home.assumption ?? "", /Idaho elder/);
  assert.match(away.assumption ?? "", /Idaho elder credit/);
  assert.equal(away.total?.toFixed(2), "7110.29");
});

test("age alone excludes filers, and permanent disability alone does not establish developmental disability", () => {
  const s = household(cases[1]);
  const d = s.filingUnit.dependents[0];
  d.permanentlyDisabled = true;
  d.januaryFirstBirthday = true;
  Object.assign(s.filingUnit.adults[0], { age: 70, idFoodMonths: 12 });
  d.idFoodMonths = 12;
  assert.equal(returns(s).credit, 0);
  Object.assign(d, { age: 65, relationship: "sibling", eligibleSsn: false, idFoodMonths: 0 });
  assert.equal(returns(s).credit, 100);
});

test("the refundable payment always beats the deduction even with rounding", () => {
  const { credits, schedule } = jurisdictions[0].incomeTax;
  assert.equal(credits.status, "available");
  assert.equal(schedule.status, "available");
  const rule = credits.programs.find(p => p.id === "id-elder-family");
  const tax = schedule.programs.find(p => p.id === "id-flat-income-tax");
  assert.ok(rule && tax);
  const p = rule.params;
  assert.deepEqual(
    [
      number(p, "minimum-aged-person-age", "years"),
      number(p, "maximum-members", "count"),
      number(p, "full-year-months", "months"),
    ],
    [65, 3, 12],
  );
  const rate = number(tax.params, "rate", "fraction");
  assert.equal(rate, 0.053);
  assert.deepEqual(
    [
      number(p, "alternative-deduction-per-member", "USD/year"),
      number(p, "alternative-monthly-deduction", "USD/month"),
    ],
    [1000, 83.33],
  );
  assert.deepEqual(
    [number(p, "per-family-member", "USD/year"), number(p, "monthly-proration", "USD/month")],
    [100, 8.33],
  );
  for (let months = 1; months <= 12; months++) {
    const deduction = months === 12 ? 1000 : months * 83.33;
    const credit = months === 12 ? 100 : months * 8.33;
    assert.ok(Math.floor(credit) > Math.ceil(Math.ceil(deduction) * rate));
  }
});
