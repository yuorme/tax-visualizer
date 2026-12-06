import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type State = keyof typeof golden;
function scenario(state: State, wages: number[], expenses: number[], excluded = 0) {
  const dependents = expenses.map((_, i) => child(5 + i));
  const s = household(`US-${state}`, {
    wages,
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    dependents,
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = {
    persons: expenses.map((netExpenses, i) => ({
      personId: dependents[i].id,
      ageAtCare: dependents[i].age,
      netExpenses,
    })),
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
const column = (s: ReturnType<typeof scenario>) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home),
});
const result = (s: ReturnType<typeof scenario>) => complete(parseScenario(s), column(s));
const gaps = (s: ReturnType<typeof scenario>) => incomplete(parseScenario(s), column(s));
for (const state of ["MN", "WI", "IA"] as const) {
  const id = `${state.toLowerCase()}-dependent-care`;
  test(`${state} filed care awards and benefits, including phaseout boundaries`, () => {
    for (const row of golden[state]) {
      const s = scenario(state, row.wages, row.expenses, row.excluded);
      const r = result(s);
      assert.equal(r.line(`credit:${id}:applied`), row.credit, JSON.stringify(row));
      assert.equal(r.income.stateReturn.bases[0].additions, state === "WI" ? Math.max(0, row.excluded - 5000) : 0);
      const ledger =
        state === "WI" ? r.income.stateTaxes[0].nonrefundableCredits : r.income.stateTaxes[0].refundableCredits;
      assert.ok(ledger.some(c => c.programId === id && c.amount === row.credit));
    }
  });
  test(`${state} uses age at service, residence and incapacity with a timely ITIN`, () => {
    const s = scenario(state, [50000], [3000]);
    const dependent = s.filingUnit.dependents[0];
    dependent.age = 13;
    dependent.eligibleSsn = false;
    const claim = s.filingUnit.dependentCare;
    assert.ok(claim);
    const person = claim.persons[0];
    person.ageAtCare = 12;
    const award = { MN: 600, WI: 1050, IA: 525 }[state];
    assert.equal(result(s).credit(id), award);
    person.ageAtCare = 13;
    assert.equal(result(s).credit(id), 0);
    person.incapableOfSelfCare = true;
    assert.equal(result(s).credit(id), award);
    person.residenceTestMet = false;
    assert.equal(result(s).credit(id), 0);
    claim.excludedDependentCareBenefits = 7501;
    assert.ok(gaps(s).some(g => g.reason.includes("/issues/667")));
  });
}

test("Minnesota and Iowa flag separately elected worksheets even without payments", () => {
  const s = scenario("MN", [50000], [0]);
  s.filingUnit.dependents[0].age = 0;
  delete s.filingUnit.dependentCare;
  assert.equal(result(s).credit("mn-dependent-care"), 0);
  s.filingUnit.mnClaimsLicensedDayCareExpenses = true;
  assert.ok(gaps(s).some(g => g.path === "mnClaimsLicensedDayCareExpenses" && g.reason.includes("/issues/669")));
  const ia = scenario("IA", [50000], [3000]);
  ia.filingUnit.iaClaimsEarlyChildhoodDevelopment = true;
  assert.ok(gaps(ia).some(g => g.path === "iaClaimsEarlyChildhoodDevelopment" && g.reason.includes("/issues/669")));
});

test("Wisconsin's addback reprices the state deduction and EIC; WI-2441 still uses federal AGI", () => {
  const s = scenario("WI", [50000], [0], 7500);
  const r = result(s);
  const base = r.income.stateReturn.bases[0];
  const matched = result(scenario("WI", [52500], [0]));
  assert.equal(base.adjustedGrossIncome, 52500);
  assert.equal(base.deduction, matched.income.stateReturn.bases[0].deduction);
  assert.equal(base.taxableIncome, matched.income.stateReturn.bases[0].taxableIncome);
  assert.equal(r.income.federal.adjustedGrossIncome, 50000);
  assert.equal(r.income.federal.earnedIncomeCredit, 251);
  assert.equal(r.line("credit:wi-eitc:applied"), 0);
  assert.equal(result(scenario("WI", [75000], [0], 7500)).credit("wi-dependent-care"), 875);
  const phaseIn = result(scenario("WI", [9000], [0], 7500));
  assert.equal(phaseIn.income.federal.earnedIncomeCredit, 3069);
  assert.equal(phaseIn.line("credit:wi-eitc:applied"), 157);
});

test("Wisconsin allocates taxable benefits to married wages while leaving WI-2441 earnings federal", () => {
  const s = scenario("WI", [70000, 7000], [12000], 7500);
  assert.ok(gaps(s).some(g => g.path === "wiFirstSpouseCareWageAddition" && g.reason.includes("/issues/669")));
  for (const [first, expected] of [
    [0, 285],
    [1000, 255],
    [2500, 210],
  ]) {
    s.filingUnit.wiFirstSpouseCareWageAddition = first;
    const r = result(s);
    assert.equal(r.line("credit:wi-married-couple-credit:entitlement"), expected);
    assert.equal(r.line("credit:wi-dependent-care:entitlement"), 2450);
  }
  s.filingUnit.wiFirstSpouseCareWageAddition = 2501;
  assert.ok(gaps(s).some(g => g.path === "wiFirstSpouseCareWageAddition"));
});

test("Wisconsin applies both rate steps, whole-dollar ties and the liability limit", () => {
  for (const [wage, net, entitlement] of [
    [15000, 1001, 501],
    [15001, 1000, 490],
    [17001, 1000, 480],
    [43001, 30, 11],
  ]) {
    const r = result(scenario("WI", [wage], [net]));
    assert.equal(r.line("credit:wi-dependent-care:entitlement"), entitlement);
    if (wage === 15000) assert.equal(r.credit("wi-dependent-care"), 0);
  }
});

test("Iowa tiers use IA 1040 line 4 after the standard deduction and before low-income tax relief", () => {
  for (const [line4, below, at] of [
    [10000, 75, 65],
    [20000, 65, 55],
    [25000, 55, 50],
    [35000, 50, 40],
    [40000, 40, 30],
    [90000, 30, 0],
  ]) {
    for (const [offset, percent] of [
      [-1, below],
      [0, at],
    ]) {
      const r = result(scenario("IA", [24150 + line4 + offset], [3000]));
      const tentative = r.income.federal.additionalLines.careTentativeCredit;
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, line4 + offset);
      assert.equal(r.credit("ia-dependent-care"), Math.round((tentative * percent) / 100));
    }
  }
});

test("Wisconsin Form 1 line 14 takes the available tax before the school property tax credit", () => {
  const s = scenario("WI", [30000], [10000]);
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 4000 };
  const r = result(s);
  assert.equal(r.income.stateTaxes[0].taxBeforeCredits, 450);
  assert.equal(r.line("credit:wi-dependent-care:entitlement"), 4200);
  assert.equal(r.credit("wi-dependent-care"), 450);
  assert.equal(r.line("credit:wi-school-property-credit:entitlement"), 300);
  assert.equal(r.credit("wi-school-property-credit"), 0);
});

test("MN, WI and IA include deemed earnings for an eligible spouse with no wages", () => {
  for (const state of ["MN", "WI", "IA"] as const) {
    const s = scenario(state, [60000, 0], [5000, 0]);
    const claim = s.filingUnit.dependentCare;
    assert.ok(claim);
    claim.deemedEarningsMonths = [{ month: 1, workerId: "adult-1", actualEarnedIncome: 0 }];
    // $500 x .20 (MN) or .35 (WI). Iowa line 4 = $27,800; 50% x $175 rounds up.
    assert.equal(result(s).credit(`${state.toLowerCase()}-dependent-care`), { MN: 100, WI: 175, IA: 88 }[state]);
  }
});

test("Wisconsin needs the reimbursed person's qualification when excess benefits remain", () => {
  const s = scenario("WI", [50000], [], 7500);
  assert.ok(gaps(s).some(g => g.path === "dependentCare.persons" && g.reason.includes("/issues/669")));
});
