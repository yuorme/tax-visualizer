import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type State = "AR" | "KY" | "LA";

function scenario(code: State, wages: number[], ages: number[], expenses: number[]) {
  const s = household(`US-${code}`, {
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    wages,
    dependents: ages.map((age, i) => child(age, { id: `child-${i}` })),
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  const care = {
    persons: ages.map((age, i) => ({ personId: `child-${i}`, ageAtCare: age, netExpenses: expenses[i] })),
  };
  s.filingUnit.dependentCare = care;
  return s;
}
function care(s: ReturnType<typeof scenario>) {
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  return claim;
}
const data = (s: ReturnType<typeof scenario>) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home),
});
const run = (s: ReturnType<typeof scenario>) => complete(parseScenario(s), data(s));
const gaps = (s: ReturnType<typeof scenario>) => incomplete(parseScenario(s), data(s));

test("AR2441 frozen AGI table, shared expense ceiling and lower spouse wages", () => {
  for (const [income, amount] of [
    [15000, golden.ar.fullRefund],
    [15001, golden.ar.firstStep],
    [43000, golden.ar.lastStep],
    [43001, golden.ar.floor],
    [50000, golden.ar.ordinary],
  ]) {
    const s = scenario("AR", [income], [5], [4000]);
    s.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
    assert.equal(run(s).credit("ar-dependent-care:early-childhood"), amount);
  }
  const two = scenario("AR", [50000], [5, 8], [10000, 0]);
  assert.equal(run(two).credit("ar-dependent-care"), golden.ar.twoPeople);
  const joint = scenario("AR", [2000, 50000], [5, 8], [6000, 0]);
  assert.equal(run(joint).credit("ar-dependent-care"), golden.ar.lowerEarner);
  const fsa = scenario("AR", [50000], [5, 8], [0, 0]);
  care(fsa).excludedDependentCareBenefits = 7500;
  const r = run(fsa);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 52500);
  assert.equal(r.credit("ar-dependent-care"), golden.ar.afterBenefits);
});

test("Arkansas refunds approved attendance days even with zero federal and state liability", () => {
  const s = scenario("AR", [15000], [5], [3000]);
  assert.ok(gaps(s).some(g => g.path === "ar2441.attendance"));
  s.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 3 } };
  const r = run(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.credit("ar-dependent-care:early-childhood"), golden.ar.mixedRefund);
  assert.equal(r.credit("ar-dependent-care:ordinary"), 0);
  delete s.filingUnit.ar2441;
  for (const [net, material] of [
    [220, false],
    [225, true],
  ] as const) {
    care(s).persons[0].netExpenses = net;
    if (material) assert.ok(gaps(s).some(g => g.path === "ar2441.attendance"));
    else assert.equal(run(s).credit("ar-dependent-care"), 0);
  }
});

test("Kentucky Form 740 uses line 11 after the family-size credit and combines both spouse columns", () => {
  assert.equal(run(scenario("KY", [50000], [5], [3000])).credit("ky-dependent-care"), golden.ky.ordinary);
  assert.equal(run(scenario("KY", [15000], [5], [3000])).credit("ky-dependent-care"), golden.ky.lowLiability);
  for (const wages of [
    [2000, 50000],
    [50000, 2000],
  ]) {
    const r = run(scenario("KY", wages, [5], [3000]));
    assert.equal(r.income.stateReturn.bases.length, 2);
    assert.equal(r.credit("ky-dependent-care"), golden.ky.combined);
  }
});

test("Louisiana uses unreduced child care at low income and sums the highest facility rating per child", () => {
  const s = scenario("LA", [25000], [5, 4], [3000, 3000]);
  assert.ok(gaps(s).some(g => g.path === "laCertifiedCareStars"));
  s.filingUnit.dependents[0].laCertifiedCareStars = 4;
  s.filingUnit.dependents[1].laCertifiedCareStars = 3;
  const r = run(s);
  assert.equal(r.credit("la-dependent-care:refundable"), golden.la.twoChildren);
  assert.equal(r.credit("la-workforce-child-care:refundable"), golden.la.twoCertificates);
  const single = scenario("LA", [25000], [8], [3000]);
  assert.equal(run(single).credit("la-dependent-care:refundable"), golden.la.low);
  const nonreceipt = single.filingUnit;
  delete nonreceipt.dependentCare;
  nonreceipt.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.equal(run(single).credit("la-dependent-care"), golden.la.low);
});

test("Louisiana excludes an incapable adult from the refundable child worksheet", () => {
  const s = scenario("LA", [15000], [20], [3000]);
  care(s).persons[0].incapableOfSelfCare = true;
  assert.equal(run(s).credit("la-dependent-care"), 0);
});

test("Louisiana workforce worksheet uses the unrounded sum of rating multiples and whole-dollar award", () => {
  const s = scenario("LA", [50000], [5], [3000]);
  s.filingUnit.dependents[0].laCertifiedCareStars = 2;
  const r = run(s);
  assert.equal(r.credit("la-dependent-care:nonrefundable"), golden.la.lowToHigh);
  assert.equal(r.credit("la-workforce-child-care:nonrefundable"), golden.la.facilityHalf);
});

test("AR2441 rounds each worksheet line and ignores immaterial W-2 splits", () => {
  const half = scenario("AR", [16000], [5], [125]);
  half.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
  assert.equal(run(half).credit("ar-dependent-care:early-childhood"), golden.ar.halfDollar);

  const joint = scenario("AR", [20000, 55000], [8, 9], [1000, 0]);
  care(joint).excludedDependentCareBenefits = 5001;
  const common = run(joint);
  for (const firstSpouseWageAddition of [0, 1]) {
    joint.filingUnit.ar2441 = { firstSpouseWageAddition };
    const explicit = run(joint).bar.tax.netYearlyTax;
    assert.ok(common.bar.tax.netYearlyTax !== null && explicit !== null);
    assert.ok(Math.abs(common.bar.tax.netYearlyTax - explicit) <= 15);
  }
  assert.equal(common.credit("ar-dependent-care"), golden.ar.afterBenefits);
});

test("Louisiana certificates use age during the tax year and apply one combined materiality bound", () => {
  const birthday = scenario("LA", [25000], [6], [3000]);
  care(birthday).persons[0].orAgeOnJanuary1 = 5;
  birthday.filingUnit.dependents[0].laCertifiedCareStars = 5;
  assert.equal(run(birthday).credit("la-workforce-child-care"), golden.la.birthdayFacility);
  care(birthday).persons[0].orAgeOnJanuary1 = 6;
  assert.equal(run(birthday).credit("la-workforce-child-care"), 0);

  const small = scenario("LA", [15000], [5], [28]);
  assert.equal(run(small).credit("la-workforce-child-care"), 0); // At most twice $7.
  care(small).persons[0].netExpenses = 29;
  assert.ok(gaps(small).some(g => g.path === "laCertifiedCareStars")); // Twice $8.
  small.filingUnit.dependents[0].laCertifiedCareStars = 1;
  assert.equal(run(small).credit("la-workforce-child-care"), 0);
  const combined = scenario("LA", [15000], [4, 5], [8, 8]);
  assert.ok(gaps(combined).some(g => g.path === "laCertifiedCareStars")); // Twice $4 per child, $16 combined.
});

test("Kentucky preserves nonreceipt on saved PA claims and the state liability cap", () => {
  const s = scenario("KY", [50000], [5], [3000]);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.equal(run(s).credit("ky-dependent-care"), 0);
  assert.equal(stage("KY", 50000, 795, 20)["credit:ky-dependent-care:applied"], 20);
});

function stage(code: "LA" | "KY", income: number, allowed: number, tax: number) {
  const input = stageInput(
    {
      id: "filed",
      jurisdiction: `US-${code}`,
      income,
      tax,
      status: "head-of-household",
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federal.lines.taxBeforeCredits = allowed;
  input.federal.lines.additionalLines = { careTentativeCredit: 1500, dependentCareCredit: allowed };
  return value(createStateCreditCalculator({ federalData: year.federal })(input)).returnLines;
}

test("filed federal lines determine every Louisiana AGI band, top cap and current-year liability", () => {
  for (const [income, expected] of golden.la.tiers)
    assert.equal(stage("LA", income, 795, 999)["credit:la-dependent-care:applied"], expected);
  assert.equal(stage("LA", 61000, 125, 999)["credit:la-dependent-care:applied"], golden.la.smallHigh);
  assert.equal(stage("LA", 35000, 795, 17)["credit:la-dependent-care:applied"], 17);
  assert.equal(stage("KY", 50000, 125, 999)["credit:ky-dependent-care:applied"], golden.ky.allowedOnly);
});
