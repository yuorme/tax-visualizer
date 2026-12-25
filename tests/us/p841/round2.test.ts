import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../../../src/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { loadFx } from "../../../src/us/engine/pair/load.ts";
import { pairEstimate } from "../../../src/us/ui/pair/estimate.ts";
import { pairProfile } from "../../../src/us/ui/pair/scenario.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, year } from "../p414-midwest/production.ts";
import golden from "./round2.json" with { type: "json" };
import { actual, data, filed, known, missing, saved, scenario } from "./support.ts";

function owner(home: "US-CA" | "US-OR", wages: number, bill: number, age = 70) {
  const s = scenario(home, wages, age);
  s.tenure = "owner";
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true });
  return s;
}
const { OR, CA } = golden;
const canada = loadYear(2026);
const fx = loadFx(2026);

for (const path of ["household", "saved", "filed"] as const) {
  const restore = (s: ReturnType<typeof scenario>) => (path === "household" ? s : saved(s));
  function matches(s: ReturnType<typeof scenario>, ref: typeof s, total: number) {
    const input = restore(s);
    if (path === "filed") {
      const result = filed(input, ref);
      if (result.status === "incomplete") assert.fail(JSON.stringify(result.gaps));
      assert.equal(result.value.netIncomeTax, actual(ref).income.stateTaxes[0].netIncomeTax);
    } else assert.equal(actual(input).bar.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
  }
  function blocked(s: ReturnType<typeof scenario>, ref: typeof s, reason: string) {
    const input = restore(s);
    const result = path === "filed" ? filed(input, ref) : calculateHousehold(input, data(input)).results[0].incomeTax;
    assert.ok(result.status === "incomplete" && result.gaps.some(g => g.path === reason), reason);
  }

  test(`OR 307 and 351 straddle the federal table together, ${path}`, () => {
    const s = owner("US-OR", 94902, 0);
    s.household.annualMortgageInterest = 25000;
    s.household.annualUnreimbursedMedical = 155;
    s.filingUnit.dependents = [child(19)];
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 120, orPension: "federal" });
    const ref = structuredClone(s);
    const a = ref.filingUnit.adults[0];
    Object.assign(a, { orPriorService: 0, orTotalService: 1, orMedical: 0 });
    assert.equal(actual(ref).bar.tax.netYearlyTax?.toFixed(2), OR.ordinary.toFixed(2));
    a.orPriorService = 1;
    a.orMedical = 55;
    assert.equal(actual(ref).bar.tax.netYearlyTax?.toFixed(2), OR.interior.toFixed(2));
    blocked(s, ref, "orPriorService");
    const medical = structuredClone(s);
    medical.filingUnit.adults[0].orPriorService = 0;
    medical.household.annualUnreimbursedMedical = 275;
    blocked(medical, ref, "orMedical");
    const service = structuredClone(s);
    Object.assign(service.filingUnit.adults[0], {
      grossAnnualWages: 94747,
      annualQualifyingPension: 275,
      orMedical: 0,
    });
    const serviceRef = structuredClone(service);
    Object.assign(serviceRef.filingUnit.adults[0], { orPriorService: 7, orTotalService: 11 });
    blocked(service, serviceRef, "orPriorService");
    delete s.filingUnit.adults[0].orPension;
    blocked(s, ref, "annualQualifyingPension");
  });
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const)
    test(`OR 811 uses the filed ${kind} lower bound, ${path}`, () => {
      const s = scenario("US-OR", 7000);
      s.filingUnit.orRetirementHouseholdIncome = 20000;
      Object.assign(s.filingUnit.adults[0], {
        annualQualifyingPension: 13000,
        orPension: "ordinary",
        [kind]: { gross: 16000, taxable: 1500 },
      });
      const ref = structuredClone(s);
      ref.filingUnit.adults[0][kind] = { gross: 16000, taxable: 1500, nontaxable: 14498 };
      matches(s, ref, OR.benefits);
    });
  test(`OR-A ordinary child care and medical expenses, ${path}`, () => {
    const s = scenario("US-OR", 35000);
    s.filingUnit.filingStatus = "head-of-household";
    s.filingUnit.dependents = [child(5)];
    s.household.annualUnreimbursedMedical = 12000;
    s.filingUnit.adults[0].orMedical = 1400;
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 1000 }] };
    const ref = structuredClone(s);
    assert.ok(ref.filingUnit.dependentCare);
    ref.filingUnit.dependentCare.orCareAlsoClaimedAsMedical = false;
    matches(s, ref, OR.care);
    s.filingUnit.dependentCare.persons[0].incapableOfSelfCare = true;
    blocked(s, ref, "or-working-family-dependent-care");
  });
  test(`OR gross bill crosses the mandatory deduction switch, ${path}`, () => {
    const s = owner("US-OR", 80000, 10);
    s.household.annualMortgageInterest = 4105;
    const ref = structuredClone(s);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    matches(s, ref, OR.bill);
    for (let bill = 0; bill <= 10; bill++) {
      assert.ok(ref.homeOverrides);
      ref.homeOverrides.annualPropertyBill = bill;
      assert.equal(actual(ref).income.stateTaxes[0].netIncomeTax, OR.state);
    }
  });
  test(`CA qualifying pad rent coexists with owner tax, ${path}`, () => {
    const s = owner("US-CA", 50000, 2000, 65);
    Object.assign(s.household, { monthlyQualifyingRent: 1000, qualifyingRentMonths: 6 });
    const renter = scenario("US-CA", 50000, 65);
    matches(s, renter, CA.pad);
    for (const months of [5, 6]) {
      s.household.qualifyingRentMonths = months;
      s.filingUnit.caRenterEligible = months === 5;
      renter.filingUnit.caRenterEligible = false;
      matches(s, renter, CA.noPad);
    }
    delete s.filingUnit.caRenterEligible;
    if (path === "filed") blocked(s, renter, "caRenterEligible");
    else matches(s, renter, CA.pad);
  });
  test(`CA one-spouse does not establish a single claim, ${path}`, () => {
    const s = scenario("US-CA", 50000, 65);
    s.household.monthlyQualifyingRent = 1000;
    s.filingUnit.caRenterEligible = "one-spouse";
    const ref = structuredClone(s);
    ref.filingUnit.caRenterEligible = false;
    // The saved-link parser discards a one-spouse answer on a single return.
    if (path === "filed") blocked(s, ref, "caRenterEligible");
    else {
      assert.equal(saved(s).filingUnit.caRenterEligible, undefined);
      matches(s, ref, CA.pad - 2000);
      assert.equal(actual(restore(s)).bar.assumedAnswers?.[0].control, "caRenterEligible");
    }
    matches(ref, ref, CA.single);
  });
  for (const eligible of [true, false])
    test(`CA–Canada carries renter ${eligible}, ${path}`, () => {
      const s = scenario("US-CA", 50000, 40);
      delete s.homeOverrides;
      s.household.monthlyQualifyingRent = 1000;
      s.filingUnit.caRenterEligible = eligible;
      const total = eligible ? CA.pairYes : CA.pairNo;
      matches(s, s, total);
      const profile = pairProfile(restore(s), { province: "ON", displayCurrency: "USD", birthMonths: new Map() });
      assert.equal(profile.status, "ready");
      if (profile.status !== "ready") return;
      const answer = pairEstimate({ pair: profile.scenario, canada, childCredits: [] }, year, fx);
      assert.equal(answer.status, "ready");
      if (answer.status !== "ready") return;
      assert.equal(answer.matched.status, "complete");
      assert.equal(answer.us.nativeTotal, total);
      s.tenure = "owner";
      s.homeOverrides = { home: "US-CA", year: 2026, annualPropertyBill: 2000 };
      s.household.qualifyingRentMonths = 6;
      const pad = pairProfile(restore(s), { province: "ON", displayCurrency: "USD", birthMonths: new Map() });
      assert.equal(pad.status, "ready");
      if (pad.status !== "ready") return;
      const paired = pairEstimate({ pair: pad.scenario, canada, childCredits: [] }, year, fx);
      assert.equal(paired.status, "ready");
      if (paired.status !== "ready") return;
      assert.equal(paired.us.nativeTotal, total + 2000);
      assert.equal(paired.matched.status, "complete");
    });
}
test("CA personal homeowner exemption below the transfer age", () => {
  const s = owner("US-CA", 60000, 8000, 35);
  const net = structuredClone(s);
  assert.ok(s.homeOverrides && net.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  net.homeOverrides.annualPropertyBill = 7930;
  missing(s, net, "annualPropertyBill");
  const gross = structuredClone(net);
  assert.ok(gross.homeOverrides);
  gross.homeOverrides.annualPropertyBill = 8000;
  assert.equal(Number(known(gross).bar.tax.netYearlyTax) - Number(known(net).bar.tax.netYearlyTax), 64);
});
test("CA pad rent and equivalent payments are visible for home and destination", () => {
  for (const home of ["US-CA", "US-OR"] as const) {
    const s = owner(home, 50000, 2000, 65);
    const view = viewSchema.parse({ destination: "US-CA" });
    const field = fieldsFor("Household", s, view).find(f => f.id === "caRenterEligible");
    assert.match(field?.hint ?? "", /substantially equivalent/);
    for (const id of ["monthlyQualifyingRent", "qualifyingRentMonths"])
      assert.ok(fieldsFor("Home", s, view).find(f => f.id === id)?.set);
  }
});
