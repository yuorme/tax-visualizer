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
const disability = "permanentlyDisabledUnableToWork";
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
    const matches = r.assumedAnswers.filter(
      a => (a.control || a.label) === key || (key === mt && a.label === "Montana refundable credit receipts"),
    );
    assert.ok(matches.length <= 1, key);
    return matches[0];
  };
  return { find, total: r.tax.netYearlyTax.toFixed(2) };
}

for (const home of ["US-PA", "US-FL"] as const) {
  const here = home === "US-PA";
  test(`PA from ${home} · a small estimated bill leaves both the bill and line 14 open`, () => {
    const s = household(home, 40, 0, 1000);
    delete s.homeOverrides;
    delete s.paComparisonPropertyBill;
    s.household.homeValue = 25000;
    const claim = { permanentlyDisabledUnableToWork: true, widowedDuringYear: false, householdIncomeLine13: 30000 };
    s.pa1000 = claim;
    assert.equal(read(s, "US-PA").find(city)?.effective, "No");
    for (const payment of [0, 1000]) {
      const paid = { ...s, pa1000: { ...claim, qualifyingPropertyTaxPaid: payment } };
      const bill = household(home, 40, 0, payment);
      bill.household = s.household;
      bill.pa1000 = claim;
      for (const variant of [paid, bill]) {
        assert.equal(!!read(variant, "US-PA").find(city), payment > 0);
        if (!payment) continue;
        const total = (supplementalCityResident: boolean) =>
          read({ ...variant, pa1000: { ...variant.pa1000, supplementalCityResident } }, "US-PA").total;
        assert.equal(Math.round((Number(total(false)) - Number(total(true))) * 100), 19000);
        if (variant === bill) {
          assert.equal(total(false), here ? "1263.31" : "1410.99");
          assert.equal(total(true), here ? "1073.31" : "1220.99");
        }
      }
    }
  });
  test(`PA from ${home} · disability can matter after entering line 13`, () => {
    const s = household(home, 40, 52000, 3000);
    s.pa1000 = { widowedDuringYear: false, supplementalCityResident: false };
    const pa = () => read(s, "US-PA");
    const note = pa().find(disability);
    assert.ok(note);
    assert.equal(note.effective, "No");
    assert.equal(assumedAnswer(note, "US-PA", false, home).where, undefined);
    assert.equal(pa().total, here ? "14446.09" : "14651.89");
    s.pa1000.householdIncomeLine13 = 50081;
    assert.ok(pa().find(disability));
    s.pa1000.qualifyingPropertyTaxPaid = 3000;
    assert.ok(pa().find(disability));
    s.pa1000.householdIncomeLine13 = 30000;
    s.pa1000.permanentlyDisabledUnableToWork = false;
    assert.ok(!pa().find(disability));
    assert.equal(pa().total, here ? "14446.09" : "14651.89");
    s.pa1000.permanentlyDisabledUnableToWork = true;
    assert.ok(!pa().find(disability));
    assert.equal(pa().total, here ? "14066.09" : "14271.89");
  });
  test(`PA from ${home} · line 13 describes the lower rebate for unresolved $15 claims`, () => {
    for (const owner of [true, false]) {
      const s = household(home, 40, 20000, owner ? 3000 : undefined);
      s.pa1000 = {
        permanentlyDisabledUnableToWork: true,
        widowedDuringYear: false,
        supplementalCityResident: false,
        ...(owner ? { qualifyingPropertyTaxPaid: 15 } : { qualifyingRentPaid: 75, landlordPaidTaxOrPilt: true }),
      };
      const blank = read(s, "US-PA");
      const note = blank.find(income);
      assert.ok(note);
      assert.match(assumedAnswer(note, "US-PA", false, home).value, /lower rebate.*\$0/i);
      assert.equal(Math.round(Number(blank.total) * 100), (here ? 667048 : 684141) - (owner ? 0 : 300000));
      s.pa1000.householdIncomeLine13 = 20000;
      assert.equal(Number(blank.total) - Number(read(s, "US-PA").total), 15);
    }
  });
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

test("PA · either spouse, both amounts blank and explicit zeros", () => {
  const s = household("US-PA", 40, 0, 5000);
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults.push({ ...u.adults[0], id: "adult-2", age: 45 });
  for (let i = 0; i < 2; i++) {
    s.pa1000 = { widowedDuringYear: false };
    assert.ok(read(s).find(city));
    assert.ok(read(s).find(income));
    s.pa1000.householdIncomeLine13 = 33390;
    s.pa1000.permanentlyDisabledUnableToWork = true;
    s.pa1000.claimantAge = u.adults[0].age;
    s.pa1000.qualifyingPropertyTaxPaid = 0;
    delete s.pa1000.householdIncomeLine13;
    assert.ok(!read(s).find(income));
    u.adults.reverse();
  }
});
test("PA · legacy line 13 leaves city open, line 14 zero and landlord No close claims", () => {
  const s = household("US-PA", 71, 52000, 3000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.pa1000 = { householdIncomeLine13: 33391, qualifyingPropertyTaxPaid: 3000 };
  const claim = s.homeOverrides.pa1000;
  assert.equal(read(s).total, "13100.09");
  assert.ok(read(s).find(city));
  const away = household("US-FL", 71, 52000, 3000);
  away.pa1000 = claim;
  assert.ok(read(away, "US-PA").find(city));
  claim.householdIncomeLine13 = 33390;
  assert.ok(read(away, "US-PA").find(city));
  assert.ok(read(s).find(city));
  claim.qualifyingPropertyTaxPaid = 0;
  assert.ok(!read(s).find(city));
  assert.ok(!read(away, "US-PA").find(city));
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
    const note = result.find(key);
    assert.ok(note);
    assert.equal(assumedAnswer(note, state, false, state).where, "nowhere");
    const away = { ...s, home: "US-FL" as const, homeOverrides: undefined };
    assert.ok(read(away, state).find(key));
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
      for (const home of [state, "US-FL"] as const) assert.equal(!!read({ ...s, home }, state).find(key), rent > 0);
    }
    s.household.monthlyQualifyingRent = 1137;
    if (state === "US-MT") {
      s.household.qualifyingRentMonths = 5;
      assert.equal(award(s), 0);
      for (const home of [state, "US-FL"] as const) assert.ok(read({ ...s, home }, state).find(mt));
      s.household.qualifyingRentMonths = 6;
      assert.equal(award(s), 253);
      for (const home of [state, "US-FL"] as const) assert.ok(read({ ...s, home }, state).find(mt));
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
    assert.equal(read(s).find(city)?.effective, "No");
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

test("PA · disability can remove Schedule B proration until an adjusted payment is entered", () => {
  const s = household("US-PA", 54, 52000, 3000);
  s.filingUnit.filingStatus = "married-filing-jointly";
  s.filingUnit.adults.push({ ...s.filingUnit.adults[0], id: "adult-2", age: 52, grossAnnualWages: 0 });
  s.pa1000 = { widowedDuringYear: true, widowedDays: 36, supplementalCityResident: false };
  assert.ok(read(s).find(disability));
  s.pa1000.qualifyingPropertyTaxPaid = 3000;
  assert.ok(read(s).find(disability));
  s.pa1000.claimantAge = 54;
  s.pa1000.householdIncomeLine13 = 30000;
  assert.ok(read(s).find(disability));
  delete s.pa1000.qualifyingPropertyTaxPaid;
  // 36/365 rounds to 10%. The $300 prorated payment caps the $380 rebate.
  s.pa1000.permanentlyDisabledUnableToWork = false;
  const prorated = read(s).total;
  s.pa1000.permanentlyDisabledUnableToWork = true;
  assert.equal(Number(prorated) - Number(read(s).total), 80);
});

test("MO · a low estimate leaves the owner bill open but an entered zero settles it", () => {
  const s = household("US-MO", 40, 38000, 0);
  const a = s.filingUnit.adults[0];
  a.traditional401kAnnual = 0;
  s.household.homeValue = 25000;
  assert.ok(!read(s).find(mo));
  delete s.homeOverrides;
  assert.ok(read(s).find(mo));
  s.homeOverrides = { year: s.year, home: s.home, moPtcEligible: false };
  assert.ok(!read(s).find(mo));
});

test("MO and MT · filed receipts reduce owner awards, including the $1 Montana credit", () => {
  const credits = createStateCreditCalculator({ federalData: year.federal });
  for (const [home, wages, amounts] of [
    ["US-MO", 32000, { 0: 901, 50000: 0 }],
    ["US-MT", 20000, { 0: 1150, 50000: 0 }],
    ["US-MT", 40000, { 0: 6, 349: 1, 400: 0, 45000: 0 }],
  ] as const) {
    const id = home === "US-MO" ? "mo-property-relief-deferred" : "mt-elderly-homeowner-renter-credit";
    const small = wages === 40000;
    const s = household(home, small ? 62 : 71, wages, small ? 1390 : 4000);
    if (small) {
      s.household.annualMortgageInterest = 13569;
      s.filingUnit.adults[0].traditional401kAnnual = 0;
    } else s.household.homeValue = 25000;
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
    for (const [amount, expected] of Object.entries(amounts)) {
      const extra = Number(amount);
      const receipt = home === "US-MO" ? { moPtcHouseholdIncome: wages + extra } : { mtRefundsReceived: extra };
      const tax = credits({
        ...input,
        schedule: schedule.value,
        jurisdictionInputs: { ...input.jurisdictionInputs, ...receipt },
      });
      assert.equal(tax.status, "complete");
      assert.equal(tax.value.returnLines[`credit:${id}:applied`], expected);
    }
  }
});

test("MO and MT · pension, payroll and deferral limits in the reviews", () => {
  for (const [state, last, expected] of [
    ["US-MO", 38200, 287],
    ["US-MT", 44999, 43],
  ] as const) {
    const s = household(state, 71, 0);
    s.household.qualifyingRentMonths = 12;
    const a = s.filingUnit.adults[0];
    for (const delta of [0, 1]) {
      a.annualQualifyingPension = last + delta;
      assert.equal(award(s), delta ? 0 : expected);
      for (const home of [state, "US-FL"] as const)
        assert.ok(read({ ...s, home }, state).find(state === "US-MO" ? mo : mt));
      delete a.annualQualifyingPension;
      a.grossAnnualWages = last + 32500 + delta;
      for (const home of [state, "US-FL"] as const)
        assert.equal(!!read({ ...s, home }, state).find(state === "US-MO" ? mo : mt), state === "US-MO" || !delta);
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
  assert.ok(read({ ...moHome, home: "US-FL" }, "US-MO").find(mo));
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
    for (const home of ["US-MT", "US-FL"] as const) assert.ok(read({ ...s, home }, "US-MT").find(mt));
    worker.traditional401kAnnual = amount - 1;
    for (const home of ["US-MT", "US-FL"] as const) assert.ok(!read({ ...s, home }, "US-MT").find(mt));
    assert.equal(award(s), 0);
    worker.traditional401kAnnual = amount;
    assert.equal(award(s), 43);
    for (const home of ["US-MT", "US-FL"] as const) assert.ok(read({ ...s, home }, "US-MT").find(mt));
  }
});

for (const [state, key, wages, expected] of [
  ["US-MO", mo, 43201, 287],
  ["US-MT", mt, 50000, 43],
] as const) {
  for (const home of [state, "US-FL"] as const)
    test(`${state} from ${home} · deferral, premium and housing blanks can combine`, () => {
      const s = household(home, 71, wages);
      s.household.qualifyingRentMonths = 12;
      const a = s.filingUnit.adults[0];
      const visible = () => !!read(s, state).find(key);
      assert.ok(visible());
      a.traditional401kAnnual = 5001;
      assert.equal(award({ ...s, home: state }), expected);
      assert.ok(visible());
      a.traditional401kAnnual = 0;
      assert.equal(visible(), state === "US-MO");
      delete a.annualHealthPremium;
      assert.ok(visible());
      delete s.household.monthlyQualifyingRent;
      assert.ok(visible());
      a.annualHealthPremium = 0;
      // $43,201 is under the highest MO ceiling. $50,000 exceeds Montana's.
      assert.equal(visible(), state === "US-MO");
      s.household.monthlyQualifyingRent = 1137;
      assert.equal(visible(), state === "US-MO");
      delete s.household.monthlyQualifyingRent;
      if (state === "US-MT") {
        a.grossAnnualWages = 44999;
        s.household.qualifyingRentMonths = 6;
        assert.ok(visible());
        s.household.monthlyQualifyingRent = 2200;
        assert.equal(award({ ...s, home: state }), 36);
        s.household.monthlyQualifyingRent = 0;
        assert.ok(!visible());
      }
    });
}

for (const home of ["US-MO", "US-FL"] as const) {
  test(`MO from ${home} · after-tax premiums can reach the final $287 credit inside the range`, () => {
    for (const premium of [1672, 5001]) {
      const s = household(home, 71, 38200 + premium);
      s.household.qualifyingRentMonths = 12;
      const a = s.filingUnit.adults[0];
      a.traditional401kAnnual = 0;
      a.healthPremiumTreatment = "after-tax";
      delete a.annualHealthPremium;
      const blank = read(s, "US-MO");
      assert.ok(blank.find(mo));
      a.annualHealthPremium = premium;
      const entered = read(s, "US-MO");
      assert.ok(entered.find(mo));
      assert.equal(award({ ...s, home: "US-MO" }), 287);
      if (premium === 1672) {
        assert.equal(blank.total, home === "US-MO" ? "6313.55" : "6279.51");
        assert.equal(entered.total, blank.total);
      } else {
        assert.equal(blank.total, home === "US-MO" ? "7494.27" : "7462.82");
        assert.equal(entered.total, home === "US-MO" ? "7051.27" : "7019.82");
      }
      a.annualHealthPremium--;
      assert.ok(read(s, "US-MO").find(mo));
      delete a.annualHealthPremium;
      assert.ok(read(s, "US-MO").find(mo));
    }
  });
}

for (const home of ["US-PA", "US-FL"] as const) {
  test(`PA from ${home} · two months expose Schedule B proration hidden at twelve`, () => {
    const s = household(home, 54, 52000);
    s.filingUnit.filingStatus = "married-filing-jointly";
    s.filingUnit.adults.push({ ...s.filingUnit.adults[0], id: "adult-2", age: 52, grossAnnualWages: 0 });
    const claim = {
      widowedDuringYear: true,
      widowedDays: 180,
      householdIncomeLine13: 30000,
      landlordPaidTaxOrPilt: true,
    };
    s.pa1000 = claim;
    const pa = () => read(s, "US-PA");
    assert.ok(pa().find(disability));
    for (const months of [12, 2]) {
      s.household.qualifyingRentMonths = months;
      s.pa1000 = claim;
      assert.ok(pa().find(disability));
      s.pa1000 = { ...claim, permanentlyDisabledUnableToWork: false };
      const no = pa().total;
      s.pa1000.permanentlyDisabledUnableToWork = true;
      const yes = pa().total;
      if (months === 12) assert.equal(no, yes);
      else {
        // 180/365 rounds to 49%. 20% of $2,274 × 49% is $222.85 instead of $380.
        assert.equal(no, home === "US-PA" ? "9500.19" : "9846.28");
        assert.equal(yes, home === "US-PA" ? "9343.04" : "9689.13");
      }
      s.pa1000 = { ...claim, claimantAge: 54, qualifyingRentPaid: 1137 * months };
      assert.ok(pa().find(disability));
    }
  });

  test(`PA from ${home} · ordinary age qualification settles disability even with rent blank`, () => {
    const s = household(home, 71, 30000);
    delete s.household.monthlyQualifyingRent;
    s.pa1000 = { widowedDuringYear: true, householdIncomeLine13: 30000, landlordPaidTaxOrPilt: true };
    for (const age of [71, 65, 64]) {
      s.filingUnit.adults[0].age = age;
      assert.equal(!!read(s, "US-PA").find(disability), age < 65);
    }
  });
}

for (const [state, key, last] of [
  ["US-MO", mo, 53800],
  ["US-MT", mt, 44999],
] as const) {
  test(`${state} · only pay above the highest limit settles receipts with rent blank`, () => {
    const s = household(state, 71, last);
    delete s.household.monthlyQualifyingRent;
    const a = s.filingUnit.adults[0];
    a.traditional401kAnnual = 0;
    assert.ok(read(s).find(key));
    a.grossAnnualWages++;
    assert.ok(!read(s).find(key));
    a.annualHealthPremium = 1;
    assert.ok(read(s).find(key));
    a.healthPremiumTreatment = "after-tax";
    assert.equal(!!read(s).find(key), state === "US-MO");
  });

  test(`${state} · a zero rent, month count or bill is binding with payroll blank`, () => {
    const s = household(state, 71, 28000);
    for (const amount of [0, 1]) {
      s.household = { monthlyQualifyingRent: amount };
      assert.equal(!!read(s).find(key), !!amount);
      s.household = { qualifyingRentMonths: amount };
      assert.equal(!!read(s).find(key), !!amount);
      const owner = household(state, 71, 28000, amount);
      owner.household.homeValue = 25000;
      assert.equal(!!read(owner).find(key), !!amount);
    }
  });
}

test("MO age 65 overrides a No to other routes, MT starts at 62", () => {
  const s = household("US-MO", 64, 28000);
  s.homeOverrides = { year: s.year, home: s.home, moPtcEligible: false };
  assert.ok(!read(s).find(mo));
  s.homeOverrides.moPtcEligible = true;
  assert.ok(read(s).find(mo));
  s.homeOverrides.moPtcEligible = false;
  s.filingUnit.adults[0].age = 65;
  assert.ok(read(s).find(mo));
  for (const age of [61, 62]) {
    s.filingUnit.adults[0].age = age;
    assert.equal(!!read(s, "US-MT").find(mt), age === 62);
  }
});

test("MO · eligibility alone still open at 64, even when the entered rent would give zero", () => {
  const s = household("US-MO", 64, 28000);
  s.filingUnit.adults[0].traditional401kAnnual = 0;
  s.household = { monthlyQualifyingRent: 1, qualifyingRentMonths: 12 };
  assert.ok(read(s).find(mo));
  s.homeOverrides = { year: s.year, home: s.home, moPtcEligible: true };
  assert.ok(read(s).find(mo));
  s.household.monthlyQualifyingRent = 1137;
  assert.ok(read(s).find(mo));
});

test("PA · age and No close only the routes they rule out", () => {
  const s = household("US-PA", 40, 52000, 3000);
  for (const age of [17, 18, 49, 50, 64, 65]) {
    s.filingUnit.adults[0].age = age;
    s.pa1000 = { claimantAge: age, widowedDuringYear: false };
    assert.equal(!!read(s).find(city), age >= 18);
    s.pa1000 = { claimantAge: age, permanentlyDisabledUnableToWork: false };
    assert.equal(!!read(s).find(city), age >= 50);
    s.pa1000.widowedDuringYear = false;
    assert.equal(!!read(s).find(city), age >= 65);
  }
});

test("PA · the payment for this tenure and the landlord answer control the claim", () => {
  for (const amount of [0, 1]) {
    for (const owner of [false, true]) {
      const s = household("US-PA", 40, 52000, owner ? amount : undefined);
      if (!owner) s.household.monthlyQualifyingRent = amount;
      assert.equal(!!read(s).find(city), owner && !!amount);
      assert.equal(!!read(s).find(income), !!amount);
      s.pa1000 = owner ? { qualifyingPropertyTaxPaid: amount } : { qualifyingRentPaid: amount };
      assert.equal(!!read(s).find(disability), !!amount);
      // An adjusted amount controls even when the original cost says the opposite.
      if (owner) {
        assert.ok(s.homeOverrides);
        s.homeOverrides.annualPropertyBill = 1 - amount;
      } else s.household.monthlyQualifyingRent = 1 - amount;
      assert.equal(!!read(s).find(income), !!amount);
      if (owner) continue;
      s.pa1000.landlordPaidTaxOrPilt = false;
      assert.ok(!read(s).find(income));
      s.pa1000.landlordPaidTaxOrPilt = true;
      assert.equal(!!read(s).find(income), !!amount);
    }
  }
});

for (const home of ["US-PA", "US-FL"] as const) {
  test(`PA from ${home} · either spouse at 65 settles disability`, () => {
    const s = household(home, 50, 0);
    for (const age of [64, 65]) {
      s.pa1000 = { claimantAge: 50, coResidentSpouseAge: age };
      assert.equal(!!read(s, "US-PA").find(disability), age < 65);
    }
    const u = s.filingUnit;
    u.filingStatus = "married-filing-jointly";
    const spouse = { ...u.adults[0], id: "adult-2" };
    u.adults.push(spouse);
    s.pa1000 = { claimantAge: 50, widowedDuringYear: false };
    for (const age of [64, 65]) {
      spouse.age = age;
      for (let i = 0; i < 2; i++) {
        u.adults.reverse();
        assert.equal(!!read(s, "US-PA").find(disability), age < 65);
      }
    }
  });
}

for (const home of ["US-MO", "US-FL"] as const) {
  test(`MO from ${home} · receipts stay visible through spending and sales rate edits`, () => {
    // Only the home column accepts a Missouri bill and sales rate.
    const s = household("US-MO", 65, 47201, 4000);
    s.home = home;
    if (home === "US-FL") delete s.homeOverrides;
    s.household.annualMortgageInterest = 15350;
    Object.assign(s.filingUnit.adults[0], {
      annualHealthPremium: 5001,
      healthPremiumTreatment: "after-tax",
      traditional401kAnnual: 0,
    });
    const check = () => {
      const result = read(s, "US-MO");
      assert.ok(result.find(mo));
      return result.total;
    };
    const blank = check();
    if (home === "US-MO") assert.equal(blank, "11615.37");
    s.household.annualTaxableSpending = 6000;
    const spending = check();
    if (home === "US-MO") assert.equal(spending, "11222.90");
    delete s.household.annualTaxableSpending;
    assert.equal(check(), blank);
    s.homeOverrides = { year: s.year, home, ...s.homeOverrides, combinedSalesPercent: 5 };
    const rate = check();
    if (home === "US-MO") assert.equal(rate, "11250.78");
    else assert.equal(rate, blank); // A Florida rate does not set the Missouri rate.
    delete s.homeOverrides.combinedSalesPercent;
    assert.equal(check(), blank);
  });
}

for (const home of ["US-MT", "US-FL"] as const) {
  test(`MT from ${home} · equal endpoint totals leave the receipt note in place`, () => {
    const s = household("US-MT", 62, 40000, 1390);
    s.home = home;
    if (home === "US-FL") delete s.homeOverrides;
    s.household.annualMortgageInterest = 13569;
    const a = s.filingUnit.adults[0];
    a.traditional401kAnnual = 0;
    const entered = read(s, "US-MT");
    assert.ok(entered.find(mt));
    if (home === "US-MT") {
      assert.equal(entered.total, "8466.08");
      assert.equal(award(s), 6);
    }
    delete a.traditional401kAnnual;
    const blank = read(s, "US-MT");
    assert.ok(blank.find(mt));
    assert.equal(blank.total, entered.total);
    a.traditional401kAnnual = 0;
    assert.ok(read(s, "US-MT").find(mt));
  });
}
