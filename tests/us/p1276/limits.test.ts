import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { propertyReceiptsMoot } from "../../../src/us/engine/household/answer-limits.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const year = productionYear(2026);
type State = UsScenario["home"];
function household(home: State, wages: number, rent?: number, age = 71, pension = 0) {
  const s = defaultUsScenario();
  s.home = home;
  s.seniorResidence = "launch-2026";
  if (rent !== undefined) {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = rent;
  }
  Object.assign(s.filingUnit.adults[0], {
    age,
    grossAnnualWages: wages,
    annualHealthPremium: 0,
    annualQualifyingPension: pension,
  });
  return s;
}
function read(scenario: UsScenario, destination?: State, data = year) {
  const estimate = wageComparison({ scenario, destination }, data, []);
  const r = destination ? estimate.destination : estimate.home;
  assert.equal(r.status, "available");
  assert.equal(r.tax.status, "complete");
  const keys = r.assumedAnswers.map(a => a.control || a.label);
  return { keys, total: r.tax.netYearlyTax.toFixed(2) };
}
const labels = {
  "US-MO": "Missouri property credit income adjustments",
  "US-MT": "Montana Schedule 2EC refund history",
};
function couple(s: UsScenario, secondPay: number, age: number) {
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults.push({ ...u.adults[0], id: "adult-2", age, grossAnnualWages: secondPay });
}

// Independent worksheet goldens in p1276.md. These are gross wages with
// both payroll deductions entered as zero. The next dollar ends each award.
for (const [state, owner, joint, last, credit] of [
  ["US-MO", false, false, 38200, 287],
  ["US-MO", true, false, 42200, 693],
  ["US-MO", false, true, 43800, 237],
  ["US-MO", true, true, 53800, 574],
  ["US-MT", false, false, 44999, 43],
  ["US-MT", true, true, 44999, 38],
] as const)
  test(`${state} · ${owner ? "owner" : "renter"} · ${joint ? "joint" : "single"} last award`, () => {
    const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === state) };
    const id = state === "US-MO" ? "mo-property-relief-deferred" : "mt-elderly-homeowner-renter-credit";
    for (const pay of [last, last + 1]) {
      const s = household(state, pay - (joint ? 15000 : 0), owner ? undefined : 1137);
      if (owner)
        s.homeOverrides = { year: s.year, home: state, annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true };
      s.filingUnit.adults[0].traditional401kAnnual = 0;
      if (joint) couple(s, 15000, 65);
      const [r] = calculateHousehold(s, data, { typicalSeniorHomes: [state] }).results;
      assert.equal(r.tax.status, "complete");
      assert.equal(r.incomeTax.status, "complete");
      const applied = r.incomeTax.value.stateTaxes.reduce((sum, t) => sum + t.returnLines[`credit:${id}:applied`], 0);
      assert.equal(applied, pay === last ? credit : 0);
      assert.equal(!!r.assumedAnswers?.some(a => a.label === labels[state]), pay === last);
    }
  });

for (const [state, last, ceiling] of [
  ["US-MO", 38200, "single-other-income-ceiling"],
  ["US-MT", 44999, "gross-household-income-limit-exclusive"],
] as const) {
  const label = labels[state];
  for (const away of [false, true])
    test(`${state} · ${away ? "comparison" : "home"} · unknown premiums and retirement deferrals`, () => {
      const s = household(away ? "US-FL" : state, 145000, 1137);
      const a = s.filingUnit.adults[0];
      const visible = () => read(s, away ? state : undefined).keys.includes(label);
      assert.equal(visible(), false);
      delete a.annualHealthPremium;
      assert.equal(visible(), true);
      a.annualHealthPremium = 117000;
      assert.equal(visible(), true);
      // $24,500 plus the larger $11,250 catch-up, even for an older worker.
      a.annualHealthPremium = 3000;
      a.grossAnnualWages = last + 3000 + 35750;
      assert.equal(visible(), true);
      a.grossAnnualWages++;
      assert.equal(visible(), false);
      // A smaller explicit deferral also shifts the boundary dollar for dollar.
      a.traditional401kAnnual = 1000;
      a.grossAnnualWages = last + 4000;
      assert.equal(visible(), true);
      a.grossAnnualWages++;
      assert.equal(visible(), false);
      delete a.traditional401kAnnual;
      assert.equal(visible(), true);
    });

  test(`${state} · a zero award on a typical bill cannot settle receipts`, () => {
    const s = household(state, 28000, undefined, 70);
    s.household.homeValue = 25000;
    delete s.seniorResidence;
    const notes = () => read(s).keys.filter(k => k === label || k === "Montana refundable credit receipts");
    assert.deepEqual(notes(), [label]);
    s.homeOverrides = { year: s.year, home: state, annualPropertyBill: 2000 };
    assert.equal(notes().length, 1);
    delete s.homeOverrides;
    assert.deepEqual(notes(), [label]);
  });

  test(`${state} · missing limit cannot prove ineligibility`, () => {
    const data = productionYear(2026);
    const column = data.jurisdictions.find(j => j.jurisdiction === state);
    assert.ok(column && column.housingCredits.status === "available");
    const rule = column.housingCredits.programs.find(p => ceiling in p.params);
    assert.ok(rule);
    delete rule.params[ceiling];
    assert.equal(propertyReceiptsMoot(household(state, 145000, 1137), column, data.federal), false);
  });
}

test("MT Schedule 2EC counts either spouse at 62 on December 31", () => {
  const s = household("US-MT", 18000, 1137, 61);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  couple(s, 10000, 61);
  assert.ok(!read(s).keys.includes(labels["US-MT"]));
  delete s.seniorResidence;
  s.filingUnit.adults[1].age = 62;
  s.tenure = "owner";
  s.household = { homeValue: 25000 };
  assert.ok(read(s).keys.includes(labels["US-MT"]));
});

test("MO-PTS eligibility before 65 survives replacing the example with a personal bill", () => {
  const s = household("US-MO", 28000, undefined, 61);
  delete s.seniorResidence;
  s.homeOverrides = { year: s.year, home: s.home, moPtcEligible: true, annualPropertyBill: 2000 };
  assert.ok(read(s).keys.includes(labels["US-MO"]));
});

test("Both wage earners can lower MO-PTS income, regardless of pension class and benefit split", () => {
  const s = household("US-MO", 23000, 1137, 70, 12000);
  couple(s, 22000, 66);
  const [first, second] = s.filingUnit.adults;
  first.unfiledSocialSecurity = { gross: 12000, nontaxable: 4000 };
  first.traditional401kAnnual = 700;
  second.traditional401kAnnual = 500;
  for (const order of [
    [first, second],
    [second, first],
  ]) {
    s.filingUnit.adults = order;
    second.annualHealthPremium = 0;
    first.grossAnnualWages = 23000;
    assert.ok(read(s).keys.includes(labels["US-MO"]));
    first.grossAnnualWages++;
    assert.ok(!read(s).keys.includes(labels["US-MO"]));
    delete second.annualHealthPremium;
    assert.ok(read(s).keys.includes(labels["US-MO"]));
    // A blank premium is still unknown when the other wage alone exceeds the limit.
    first.grossAnnualWages = 45000;
    assert.ok(read(s).keys.includes(labels["US-MO"]));
  }
});

test("MA Schedule CB · either spouse can qualify, even when water is still blank", () => {
  const s = household("US-MA", 60000);
  s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: 5000 };
  const u = s.filingUnit;
  const first = read(s);
  assert.ok(first.keys.includes("maEligiblePropertyTax"));
  u.maWaterSewer = 3000;
  const water = read(s);
  assert.ok(water.keys.includes("maEligiblePropertyTax"));
  // $5,000 + $1,500 − 10% × ($60,000 − $700).
  assert.equal(Number(first.total) - Number(water.total), 570);
  u.maEligiblePropertyTax = 0;
  assert.equal(read(s).total, first.total);
  delete u.maWaterSewer;
  delete u.maEligiblePropertyTax;
  u.adults[0].age = 65;
  couple(s, 0, 64);
  assert.ok(read(s).keys.includes("maEligiblePropertyTax"));
});

test("AZ shared ceiling and CA joint ceiling keep their last rental answers", () => {
  const az = household("US-AZ", 5500, 1200);
  az.filingUnit.azSharedHome = true;
  assert.ok(read(az).keys.includes("azForm201"));
  const ca = household("US-CA", 55830);
  couple(ca, 55830, 62);
  assert.ok(read(ca).keys.includes("monthlyQualifyingRent"));
});

test("MI additional premiums can restore the homestead credit at the last step", () => {
  const s = household("US-MI", 74000);
  const key = "miHomesteadTaxableValueExcludingFarmland";
  assert.ok(read(s).keys.includes(key));
  for (const premiums of [899, 900, 6000]) {
    s.filingUnit.miAdditionalPremiums = premiums;
    assert.ok(read(s).keys.includes(key));
  }
});

test("MN disability wages can qualify both spouses and reduce renter income alongside a dependent", () => {
  const s = household("US-MN", 20000, 1200, 50);
  couple(s, 20000, 45);
  const [first, second] = s.filingUnit.adults;
  first.mnDisabilityIncome = 18000;
  const one = read(s);
  assert.ok(one.keys.includes("mnDisabilityIncome-2"));
  second.mnDisabilityIncome = 10000;
  assert.equal((Number(one.total) - Number(read(s).total)).toFixed(2), "54.00");
  delete second.mnDisabilityIncome;
  delete first.mnDisabilityIncome;
  // $92,049 − $7,420 − $5,300 = $79,329, the final M1RENT dollar.
  first.grossAnnualWages = 72049;
  s.filingUnit.dependents.push({
    id: "child",
    age: 8,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
  });
  assert.ok(read(s).keys.includes("mnDisabilityIncome-1"));
});

test("PA-1000 · a personal bill leaves city eligibility open before and after entering line 13", () => {
  const s = household("US-PA", 52000);
  s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: 3000 };
  assert.ok(read(s).keys.includes("supplementalCityResident"));
  s.pa1000 = { householdIncomeLine13: 30000 };
  const income = read(s);
  assert.ok(income.keys.includes("supplementalCityResident"));
  assert.ok(!income.keys.includes("householdIncomeLine13"));
  s.pa1000.supplementalCityResident = true;
  const city = read(s);
  assert.ok(!city.keys.includes("supplementalCityResident"));
  assert.equal(Number(income.total) - Number(city.total), 190);
});

test("PA-1000 line 13 alone restores the final rent band and accepts zero", () => {
  const s = household("US-PA", 145000, 1137);
  const first = read(s);
  assert.ok(first.keys.includes("householdIncomeLine13"));
  s.pa1000 = { householdIncomeLine13: 50080 };
  const last = read(s);
  assert.ok(last.keys.includes("qualifyingRentPaid"));
  assert.equal((Number(first.total) - Number(last.total)).toFixed(2), "380.00");
  s.pa1000 = { householdIncomeLine13: 0, landlordPaidTaxOrPilt: true, qualifyingRentPaid: 13644 };
  const after = read(s);
  assert.ok(!after.keys.includes("householdIncomeLine13"));
  assert.equal((Number(first.total) - Number(after.total)).toFixed(2), "1000.00");
});

test("ME · an absent senior base cannot suppress the rent or veteran disclosure", () => {
  const data = productionYear(2026);
  const housing = data.jurisdictions.find(j => j.jurisdiction === "US-ME")?.housingCredits;
  assert.ok(housing?.status === "available");
  const rule = housing.programs.find(p => p.id === "me-property-fairness");
  assert.ok(rule);
  delete rule.params["benefit-base-age65"];
  const { keys } = read(household("US-ME", 104000, 3000, 40), undefined, data);
  assert.ok(keys.includes("monthlyQualifyingRent"));
  assert.ok(keys.includes("meDisabledVeteran"));
});
