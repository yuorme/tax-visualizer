import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { createHouseholdDefaultsResolver, resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as value } from "../p6a-sa/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import g from "./review.json" with { type: "json" };

const options = { federalData: year.federal };
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const result = (s: UsScenario) => complete(saved(s), data(s));
const total = (s: UsScenario) => Number(result(s).bar.tax.netYearlyTax?.toFixed(2));
function gap(s: UsScenario, path: string) {
  const r = calculateHousehold(saved(s), data(s)).results[0].incomeTax;
  assert.equal(r.status, "incomplete");
  assert.ok(
    r.gaps.some(g => g.path === path),
    JSON.stringify(r.gaps),
  );
}
function filed(s: UsScenario) {
  const scenario = saved(s);
  const input = inputFor({
    jurisdiction: s.home,
    status: s.filingUnit.filingStatus,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    dependentAges: s.filingUnit.dependents.map(d => d.age),
  });
  input.data = data(s).jurisdictions[0];
  input.filingUnit = scenario.filingUnit;
  input.quantities = createHouseholdDefaultsResolver(calculateWageBases)(scenario, data(s));
  input.jurisdictionInputs = resolveJurisdictionInputs({ scenario, quantities: input.quantities, data: input.data });
  return input;
}
function credit(s: UsScenario) {
  const input = filed(s);
  const [base] = value(calculateStateBase(input, options));
  const schedule = value(calculateStateSchedule({ ...input, base }));
  return createStateCreditCalculator(options)({ ...input, base, schedule });
}
const rent = { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 };
const allegany = { marylandLocality: "allegany" as const };
const rtc = "credit:md-renters-credit:applied";
for (const home of ["US-DE", "US-MD"] as const) {
  for (const path of ["household", "filed"]) {
    test(`${home} zero claimable ${path}`, () => {
      const s = household(home, { adultAge: 65, wages: [0], entries: { monthlyQualifyingRent: 0 } });
      s.filingUnit.adults[0].claimableAsDependent = true;
      if (path === "household") assert.equal(total(s), 0);
      else {
        const input = filed(s);
        assert.equal(value(calculateStateBase(input, options))[0].taxableIncome, 0);
        assert.equal(stateBaseCandidates(input, options).status, "complete");
      }
    });
  }
}

for (const [age, wages, pension, interest, bill] of [
  [67, 110000, 380, 30034, 2000],
  [59, 105004, 350, 30000, 0],
]) {
  test(`DE mixed pension SALT step age ${age}`, () => {
    const s = household("US-DE", {
      adultAge: age,
      wages: [wages],
      tenure: "owner",
      entries: { annualMortgageInterest: interest },
      overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: pension, dePension: "unclassified" });
    gap(s, "annualQualifyingPension");
    // Fixed federal lines cannot cross a new federal table step.
    const input = filed(s);
    assert.equal(input.federal.pass, "final");
    input.federal.lines.adjustedGrossIncome = wages + pension;
    assert.equal(calculateStateBase(input, options).status, "incomplete");
  });
}
test("MD mixed pension crosses a federal table step after county SALT", () => {
  const s = household("US-MD", {
    adultAge: 67,
    wages: [90000],
    entries: { monthlyQualifyingRent: 0, annualCharitableGifts: 24980 },
    overrides: allegany,
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 300;
  gap(s, "annualQualifyingPension");
  a.mdPension = "ordinary";
  const ordinary = total(s);
  a.mdPension = "ineligible";
  assert.equal(total(s) - ordinary, 12);
  a.mdPension = "unclassified";
  const input = filed(s);
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 90300;
  assert.equal(calculateStateBase(input, options).status, "incomplete");
});
test("DE June deadline for a January birthday in either column", () => {
  for (const wages of [[50000], [50000, 0]]) {
    const s = household("US-DE", {
      adultAge: 45,
      wages,
      status: wages.length === 1 ? "single" : "married-filing-jointly",
      tenure: "owner",
    });
    s.seniorResidence = "launch-2026";
    const a = s.filingUnit.adults[0];
    a.age = 65;
    gap(s, "annualPropertyBill");
    a.januaryFirstBirthday = true;
    assert.equal(result(s).tax("property"), g.school[0]);
    if (wages.length === 1) assert.equal(total(s), g.school[1]);
    s.filingUnit.adults.reverse();
    assert.equal(result(s).tax("property"), g.school[0]);
  }
});
test("DE separate itemization weights pension after exclusion", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [30000, 0], mortgage: 20000, stateElection: "itemized" });
  input.data = data(household("US-DE", { wages: [0] })).jurisdictions[0];
  for (const adult of input.filingUnit.adults) adult.age = 65;
  Object.assign(input.filingUnit.adults[1], { annualQualifyingPension: 100000, dePension: "ordinary" });
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 130000;
  assert.deepEqual(
    value(calculateStateBase(input, { ...options, filing: "separate-on-one-return" })).map(b => b.deduction),
    g.columns,
  );
});
test("DE blind filed itemizer needs disability without pension", () => {
  const s = household("US-DE", { wages: [2000] });
  s.filingUnit.adults[0].legallyBlind = true;
  const input = filed(s);
  input.elections.state = "itemized";
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 10000;
  assert.equal(calculateStateBase(input, options).status, "incomplete");
  assert.equal(stateBaseCandidates(input, options).status, "incomplete");
  for (const disabled of [true, false]) {
    input.filingUnit.adults[0].deDisabled = disabled;
    assert.equal(value(calculateStateBase(input, options))[0].taxableIncome, disabled ? 8000 : 10000);
  }
});

for (const path of ["household", "filed"]) {
  test(`MD prior tenant now owner ${path}`, () => {
    const s = household("US-MD", {
      adultAge: 63,
      wages: [20000],
      tenure: "owner",
      entries: rent,
      overrides: { ...allegany, annualPropertyBill: 1500 },
    });
    Object.assign(s.filingUnit, { mdRtcEligible: true, mdRtcIncome: 20000 });
    if (path === "filed") assert.equal(value(credit(s)).returnLines[rtc], g.purchases[0]);
    else {
      assert.equal(total(s), g.purchases[1]);
      const fields = fieldsFor("Home", s, viewSchema.parse({ destination: "US-MD" }));
      for (const id of ["mdRtcEligible", "mdRtcIncome", "monthlyQualifyingRent", "qualifyingRentMonths"])
        assert.ok(
          fields.some(f => f.id === id),
          id,
        );
    }
  });
  test(`MD family after No to senior/disability ${path}`, () => {
    const s = household("US-MD", {
      wages: [16000],
      status: "head-of-household",
      dependents: [child(8)],
      entries: { ...rent, monthlyQualifyingRent: 900 },
      overrides: allegany,
    });
    s.filingUnit.mdRtcEligible = false;
    s.filingUnit.mdRtcIncome = 16000;
    if (path === "filed") assert.equal(value(credit(s)).returnLines[rtc], g.family[0]);
    else {
      assert.equal(total(s), g.family[1]);
      s.filingUnit.mdRtcIncome = 60000;
      assert.equal(result(s).line(rtc), 0);
    }
  });
  test(`MD missing prior facts from RTC age ${path}`, () => {
    const s = household("US-MD", { adultAge: 63, wages: [20000], entries: rent, overrides: allegany });
    if (path === "filed") assert.equal(credit(s).status, "incomplete");
    else gap(s, "mdRtcIncome");
    Object.assign(s.filingUnit, { mdRtcEligible: true, mdRtcIncome: 60000 });
    assert.equal(total(s), g.prior);
  });
  test(`MD independent RTC payment ${path}`, () => {
    const s = household("US-MD", {
      adultAge: 67,
      wages: [90000],
      entries: { ...rent, monthlyQualifyingRent: 900, annualCharitableGifts: 25000 },
      overrides: allegany,
    });
    Object.assign(s.filingUnit, { mdRtcEligible: true, mdRtcIncome: 0 });
    if (path === "filed") {
      const state = value(credit(s));
      assert.equal(state.returnLines.incomeTaxAfterCredits - state.netIncomeTax, 1000);
    } else {
      const r = result(s);
      assert.deepEqual(
        [r.line("incomeTaxAfterCredits"), r.tax("county-income"), r.income.federal.netIncomeTax, total(s)],
        g.itemizer,
      );
    }
  });
  test(`MD Schedule 502SU reader ${path}`, () => {
    const s = household("US-MD", { wages: [90000], entries: { monthlyQualifyingRent: 0 }, overrides: allegany });
    const a = s.filingUnit.adults[0];
    a.legallyBlind = true;
    const before = result(s);
    for (const cost of [5000, 6000]) {
      Object.assign(a, { mdReaderExpenses: cost });
      if (path === "filed") assert.equal(value(calculateStateBase(filed(s), options))[0].taxableIncome, g.reader[0]);
      else {
        const after = result(s);
        assert.deepEqual(
          [
            after.income.stateReturn.bases[0].taxableIncome,
            before.income.stateTaxes[0].netIncomeTax - after.income.stateTaxes[0].netIncomeTax,
            (before.tax("county-income") ?? 0) - (after.tax("county-income") ?? 0),
          ],
          g.reader,
        );
      }
    }
  });
  test(`MD Montgomery match ${path}`, () => {
    const s = household("US-MD", {
      wages: [25000],
      status: "head-of-household",
      dependents: [child(8)],
      entries: { monthlyQualifyingRent: 0 },
      overrides: { marylandLocality: "montgomery" },
    });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 250;
    if (path === "filed") {
      const input = filed(s);
      assert.equal(input.federal.pass, "final");
      Object.assign(input.federal.lines, { adjustedGrossIncome: 25250, earnedIncomeCredit: 4206 });
      assert.equal(calculateStateBase(input, options).status, "incomplete");
      assert.equal(stateBaseCandidates(input, options).status, "incomplete");
      input.jurisdictionInputs.marylandLocality = "allegany";
      assert.equal(calculateStateBase(input, options).status, "complete");
    } else {
      gap(s, "annualQualifyingPension");
      assert.deepEqual(
        (["ineligible", "railroad"] as const).map(kind => {
          a.mdPension = kind;
          const tax = result(s).income.stateTaxes[0];
          return [-tax.netIncomeTax, tax.localSupplement?.amount];
        }),
        g.county,
      );
    }
  });
}
test("MD reader follows spouse before Worksheet 13D", () => {
  const s = household("US-MD", {
    wages: [90000, 5500],
    status: "married-filing-jointly",
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(s.filingUnit.adults[1], { legallyBlind: true, mdReaderExpenses: 5000 });
  for (let i = 0; i < 2; i++) {
    assert.equal(result(s).income.stateReturn.bases[0].returnLines.twoIncomeSubtraction, 500);
    s.filingUnit.adults.reverse();
  }
});
