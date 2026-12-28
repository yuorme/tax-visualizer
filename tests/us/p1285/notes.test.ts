import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { assumedAnswer } from "../../../src/us/ui/topics/cards.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const year = productionYear(2026);
const income = "householdIncomeLine13";
const city = "supplementalCityResident";
const mo = "Missouri property credit income adjustments";
const mt = "Montana Schedule 2EC refund history";
type State = UsScenario["home"];

function household(home: State, age: number, wages: number, bill?: number) {
  const s = defaultUsScenario();
  s.home = home;
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages: wages, annualHealthPremium: 0 });
  if (bill === undefined) {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 1137;
  } else if (home === "US-FL") s.paComparisonPropertyBill = bill;
  else s.homeOverrides = { year: s.year, home, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true };
  return s;
}
function read(s: UsScenario, state: State = s.home) {
  const saved = usScenarioHash(s);
  const destination = state === s.home ? undefined : state;
  const result = wageComparison({ scenario: s, destination }, year, []);
  assert.equal(usScenarioHash(s), saved);
  const r = destination ? result.destination : result.home;
  assert.equal(r.status, "available");
  assert.equal(r.tax.status, "complete");
  const find = (key: string) => {
    const matches = r.assumedAnswers.filter(a => (a.control || a.label) === key);
    assert.ok(matches.length <= 1, key);
    return matches[0];
  };
  return { find, total: r.tax.netYearlyTax.toFixed(2) };
}

for (const home of ["US-PA", "US-FL"] as const) {
  const here = home === "US-PA";
  test(`PA from ${home} · line 13 entry and removal after a widow or disability claim`, () => {
    const s = household(home, 60, 0, 3000);
    s.filingUnit.adults[0].annualQualifyingPension = 52000;
    for (const disabled of [false, true]) {
      s.pa1000 = {
        widowedDuringYear: !disabled,
        permanentlyDisabledUnableToWork: disabled,
        supplementalCityResident: false,
        qualifyingPropertyTaxPaid: 3000,
      };
      const claim = s.pa1000;
      const pa = () => read(s, "US-PA");
      const full = here ? "7996.89" : "8202.69";
      assert.equal(pa().total, full);
      assert.ok(pa().find(income));
      claim.householdIncomeLine13 = 50081;
      assert.equal(pa().total, full);
      assert.ok(!pa().find(income));
      claim.householdIncomeLine13 = 50080;
      assert.equal(pa().total, here ? "7616.89" : "7822.69");
      delete claim.householdIncomeLine13;
      assert.ok(pa().find(income));
    }
  });
  test(`PA from ${home} · the whole bill can hide the city supplement`, () => {
    for (const age of [18, 40, 50, 60]) {
      const s = household(home, age, 0, 5000);
      s.pa1000 = {
        householdIncomeLine13: 30000,
        widowedDuringYear: age >= 50,
        permanentlyDisabledUnableToWork: age < 50,
      };
      const pa = () => read(s, "US-PA");
      assert.equal(pa().find(city)?.effective, "No");
      s.pa1000.qualifyingPropertyTaxPaid = 3000;
      assert.equal(pa().total, here ? "5263.31" : "5410.99");
      s.pa1000.supplementalCityResident = true;
      assert.equal(pa().total, here ? "5073.31" : "5220.99");
      delete s.pa1000.qualifyingPropertyTaxPaid;
      assert.ok(!pa().find(city));
      delete s.pa1000.supplementalCityResident;
      assert.ok(pa().find(city));
    }
  });
  test(`PA from ${home} · a blank disability or widow answer can qualify`, () => {
    for (const age of [40, 50]) {
      const s = household(home, age, 0, 3000);
      const key = age === 40 ? "permanentlyDisabledUnableToWork" : "widowedDuringYear";
      s.pa1000 = {
        householdIncomeLine13: 30000,
        qualifyingPropertyTaxPaid: 3000,
        widowedDuringYear: false,
        permanentlyDisabledUnableToWork: false,
      };
      const pa = () => read(s, "US-PA");
      assert.ok(!pa().find(city));
      delete s.pa1000[key];
      assert.ok(pa().find(city));
      s.pa1000[key] = true;
      s.pa1000.supplementalCityResident = false;
      assert.equal(pa().total, here ? "3263.31" : "3410.99");
      s.pa1000.supplementalCityResident = true;
      assert.equal(pa().total, here ? "3073.31" : "3220.99");
    }
  });
}

test("PA · either spouse, both amounts blank, a one-cent supplement and explicit zeros", () => {
  const s = household("US-PA", 40, 0, 5000);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults.push({ ...u.adults[0], id: "adult-2", age: 45 });
  for (let i = 0; i < 2; i++) {
    s.pa1000 = { widowedDuringYear: false };
    assert.ok(read(s).find(city));
    assert.ok(read(s).find(income));
    s.pa1000.householdIncomeLine13 = 33390;
    s.pa1000.qualifyingPropertyTaxPaid = 380.01;
    assert.ok(read(s).find(city));
    s.pa1000.qualifyingPropertyTaxPaid = 380;
    assert.ok(!read(s).find(city));
    s.pa1000.qualifyingPropertyTaxPaid = 0;
    delete s.pa1000.householdIncomeLine13;
    assert.ok(!read(s).find(income));
    u.adults.reverse();
  }
});
test("PA · city cap, line 14 zero, legacy entries and renter eligibility", () => {
  const s = household("US-PA", 71, 52000, 3000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.pa1000 = { householdIncomeLine13: 33391, qualifyingPropertyTaxPaid: 3000 };
  const claim = s.homeOverrides.pa1000;
  assert.equal(read(s).total, "13100.09");
  assert.ok(!read(s).find(city));
  claim.householdIncomeLine13 = 33390;
  assert.ok(read(s).find(city));
  claim.qualifyingPropertyTaxPaid = 0;
  assert.ok(!read(s).find(city));
  const renter = household("US-PA", 50, 52000);
  renter.pa1000 = { permanentlyDisabledUnableToWork: false };
  assert.ok(read(renter).find(income));
  assert.ok(!read(renter).find(city));
  renter.pa1000.landlordPaidTaxOrPilt = false;
  assert.ok(!read(renter).find(income));
});

function award(s: UsScenario) {
  const state = s.home;
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === state) };
  const [r] = calculateHousehold(s, data, { typicalSeniorHomes: [state] }).results;
  assert.equal(r.incomeTax.status, "complete");
  const id = state === "US-MO" ? "mo-property-relief-deferred" : "mt-elderly-homeowner-renter-credit";
  return r.incomeTax.value.stateTaxes.reduce((sum, t) => sum + t.returnLines[`credit:${id}:applied`], 0);
}
for (const [state, key, wages, expected] of [
  ["US-MO", mo, 32000, 901],
  ["US-MT", mt, 20000, 1150],
] as const) {
  test(`${state} · personal bill without example, no editor control`, () => {
    const s = household(state, 71, wages, 4000);
    s.household.homeValue = 25000;
    assert.equal(award(s), expected);
    const result = read(s);
    const note = result.find(key) ?? (state === "US-MT" && result.find("Montana refundable credit receipts"));
    assert.ok(note);
    assert.equal(assumedAnswer(note, state, false, state).where, "nowhere");
    assert.ok(s.homeOverrides);
    s.homeOverrides.annualPropertyBill = 0;
    assert.ok(!read(s).find(key));
  });
  test(`${state} · first dollar of credit, six months, either column`, () => {
    const s = household(state, 71, 28000);
    s.household.qualifyingRentMonths = 6;
    s.filingUnit.adults[0].traditional401kAnnual = 0;
    const first = state === "US-MO" ? 418 : 857;
    for (const rent of [0, 200, first - 1, first]) {
      s.household.monthlyQualifyingRent = rent;
      assert.equal(award(s), rent === first ? (state === "US-MO" ? 25 : 1) : 0);
      for (const home of [state, "US-FL"] as const)
        assert.equal(!!read({ ...s, home }, state).find(key), rent === first);
    }
    s.household.monthlyQualifyingRent = 1137;
    if (state === "US-MT") {
      s.household.qualifyingRentMonths = 5;
      assert.equal(award(s), 0);
      assert.ok(!read(s).find(mt));
      s.household.qualifyingRentMonths = 6;
      assert.equal(award(s), 253);
    }
  });
}
test("MO · eligibility from a saved home or a blank and a launch survivor claim", () => {
  const s = household("US-MO", 60, 0);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 0, nontaxable: 12000 };
  assert.ok(read(s).find(mo));
  assert.ok(read({ ...s, home: "US-FL" }, "US-MO").find(mo));
  s.homeOverrides = { year: s.year, home: s.home, moPtcEligible: false };
  assert.ok(!read(s).find(mo));
  s.homeOverrides.moPtcEligible = true;
  assert.equal(read(s).total, "-232.79");
  assert.equal(award(s), 1055);
  delete s.homeOverrides;
  s.seniorResidence = "launch-2026";
  assert.equal(read(s).total, "822.21");
  assert.ok(read(s).find(mo));
  assert.ok(read({ ...s, home: "US-FL" }, "US-MO").find(mo));
});

test("PA · full return changes by the entire trial rebate with either deduction election", () => {
  for (const [wages, paid] of [
    [0, 380.01],
    [52000, 3000],
    [240000, 4500],
    [52000, 4500.01],
  ]) {
    const s = household("US-PA", 40, wages, 5000);
    if (wages > 100000) s.household.annualUnreimbursedMedical = 70000;
    s.pa1000 = { permanentlyDisabledUnableToWork: true, householdIncomeLine13: 30000, qualifyingPropertyTaxPaid: paid };
    const extra = paid === 380.01 ? 1 : paid === 4500.01 ? 0 : 19000;
    assert.equal(!!read(s).find(city), extra > 0);
    const totals = [false, true].map(supplementalCityResident => {
      const entered = { ...s, pa1000: { ...s.pa1000, supplementalCityResident } };
      const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
      const [r] = calculateHousehold(entered, data, { typicalSeniorHomes: [s.home] }).results;
      assert.equal(r.tax.status, "complete");
      assert.equal(r.incomeTax.status, "complete");
      if (wages > 100000) assert.notEqual(r.incomeTax.value.elections.federal, "standard");
      else assert.equal(r.incomeTax.value.elections.federal, "standard");
      const rebate = r.incomeTax.value.stateTaxes[0].returnLines["credit:pa-property-tax-rent-rebate:applied"];
      assert.equal(rebate, 380 + (paid > 4500 ? 190 : supplementalCityResident ? extra / 100 : 0));
      return r.tax.netYearlyTax;
    });
    assert.equal(Math.round((totals[0] - totals[1]) * 100), extra);
  }
});

test("PA · the claimant in a mixed-age joint claim can be either spouse", () => {
  const s = household("US-PA", 49, 0, 3000);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults.push({ ...u.adults[0], id: "adult-2", age: 50 });
  s.pa1000 = { permanentlyDisabledUnableToWork: false, qualifyingPropertyTaxPaid: 3000 };
  for (const olderFirst of [false, true]) {
    if (olderFirst) u.adults.reverse();
    assert.ok(read(s).find(income));
    assert.ok(read(s).find(city));
    s.pa1000.claimantAge = 49;
    assert.ok(!read(s).find(income));
    assert.ok(!read(s).find(city));
    delete s.pa1000.claimantAge;
  }
});

test("MO and MT · filed $50,000 additional receipts remove both owner awards", () => {
  const credits = createStateCreditCalculator({ federalData: year.federal });
  for (const [home, wages, id, expected] of [
    ["US-MO", 32000, "mo-property-relief-deferred", 901],
    ["US-MT", 20000, "mt-elderly-homeowner-renter-credit", 1150],
  ] as const) {
    const s = household(home, 71, wages, 4000);
    s.household.homeValue = 25000;
    const data = year.jurisdictions.find(j => j.jurisdiction === home);
    assert.ok(data);
    const {
      quantities,
      results: [r],
    } = calculateHousehold(s, { ...year, jurisdictions: [data] }, { typicalSeniorHomes: [home] });
    assert.equal(quantities.workers.status, "complete");
    assert.equal(r.incomeTax.status, "complete");
    const { elections, federal, stateReturn } = r.incomeTax.value;
    const input = {
      data,
      quantities,
      workers: quantities.workers.value,
      filingUnit: s.filingUnit,
      elections,
      base: stateReturn.bases[0],
      jurisdictionInputs: r.inputs,
      federal: { pass: "final" as const, lines: federal },
    };
    const schedule = calculateStateSchedule(input);
    assert.equal(schedule.status, "complete");
    for (const extra of [0, 50000]) {
      const receipt = home === "US-MO" ? { moPtcHouseholdIncome: wages + extra } : { mtRefundsReceived: extra };
      const tax = credits({
        ...input,
        schedule: schedule.value,
        jurisdictionInputs: { ...input.jurisdictionInputs, ...receipt },
      });
      assert.equal(tax.status, "complete");
      assert.equal(tax.value.returnLines[`credit:${id}:applied`], extra ? 0 : expected);
    }
  }
});

test("MO and MT · pension, payroll and deferral limits in the reviews", () => {
  for (const [state, last, expected] of [
    ["US-MO", 38200, 287],
    ["US-MT", 44999, 43],
  ] as const) {
    const s = household(state, 71, 0);
    const a = s.filingUnit.adults[0];
    for (const delta of [0, 1]) {
      a.annualQualifyingPension = last + delta;
      assert.equal(award(s), delta ? 0 : expected);
      delete a.annualQualifyingPension;
      a.grossAnnualWages = last + 32500 + delta;
      a.traditional401kAnnual = 32500;
      assert.equal(award(s), delta ? 0 : expected);
      delete a.traditional401kAnnual;
      a.grossAnnualWages = 0;
    }
  }
  const moHome = household("US-MO", 71, 41200);
  Object.assign(moHome.filingUnit.adults[0], {
    annualHealthPremium: 3000,
    healthPremiumTreatment: "after-tax",
    traditional401kAnnual: 0,
  });
  assert.equal(award(moHome), 287);
  assert.ok(read(moHome).find(mo));
  const joint = household("US-MT", 62, 30000);
  const unit = joint.filingUnit;
  unit.filingStatus = "married-filing-jointly";
  unit.adults.push({ ...unit.adults[0], id: "adult-2", age: 61, grossAnnualWages: 20000 });
  unit.adults[0].traditional401kAnnual = 0;
  const single = household("US-MT", 62, 52000);
  single.filingUnit.adults[0].roth401kAnnual = 30000;
  for (const [s, amount] of [
    [joint, 5001],
    [single, 7001],
  ] as const) {
    const worker = s.filingUnit.adults.at(-1);
    assert.ok(worker);
    worker.traditional401kAnnual = amount - 1;
    assert.equal(award(s), 0);
    worker.traditional401kAnnual = amount;
    assert.equal(award(s), 43);
    assert.ok(read(s).find(mt) ?? read(s).find("Montana refundable credit receipts"));
  }
});
