import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household } from "../p414-midwest/production.ts";
import { assumed, data, filed, known, missing, saved } from "../p841/support.ts";
import g from "./review.json" with { type: "json" };

function person(wages: number, age = 65) {
  const s = household("US-HI", { wages: [wages], adultAge: age, entries: { monthlyQualifyingRent: 0 } });
  Object.assign(s.filingUnit.adults[0], { hiDisability: false, hiPresenceMonths: 12 });
  return s;
}

function owner(wages: number, bill: number, interest = 0, age = 65) {
  const s = person(wages, age);
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true };
  s.household.annualMortgageInterest = interest;
  return s;
}

test("HI Worksheet A-2 uses federal AGI even with an exempt pension", () => {
  const s = person(60000);
  const a = s.filingUnit.adults[0];
  s.household.annualUnreimbursedMedical = 14500;
  for (const share of [39999, 40000, 40001]) {
    a.annualQualifyingPension = a.hiExemptPension = share;
    const r = known(s);
    const b = r.income.stateReturn.bases[0];
    assert.equal(b.adjustedGrossIncome, 60000);
    assert.equal(b.deduction, share < 40000 ? 12519 : 10000);
    if (share === 40000) assert.equal(r.bar.tax.netYearlyTax, g.cutoff);
  }
});

test("HI N-172 blank without federal blindness must price both choices", () => {
  for (const age of [55, 65]) {
    const s = person(60000, age);
    const ref = saved(s);
    delete s.filingUnit.adults[0].hiDisability;
    assumed(s, ref, "hiDisability");
    if (age === 65) {
      known(ref, g.certification[0]);
      ref.filingUnit.adults[0].hiDisability = true;
      known(ref, g.certification[1]);
    }
  }
});

for (const [age, wage, net] of [
  [45, 0, g.deafZero],
  [55, 20000, g.deafWorking],
  [65, 0, g.noRent],
]) {
  test(`HI age ${age} needs net Schedule X rent before the floor`, () => {
    const s = person(wage, age);
    s.filingUnit.adults[0].hiDisability = age < 65;
    s.household.qualifyingRentMonths = 1;
    const ref = saved(s);
    known(ref, net);
    delete s.household.monthlyQualifyingRent;
    missing(s, ref, "monthlyQualifyingRent");
    if (age === 65) {
      s.home = "US-WV";
      delete s.homeOverrides;
      const dest = () => calculateHousehold(saved(s), data(ref)).results[0];
      const r = dest();
      assert.ok(r.incomeTax.status === "incomplete" && r.incomeTax.gaps.some(g => g.path === "monthlyQualifyingRent"));
      s.household.monthlyQualifyingRent = 1001;
      assert.equal(dest().tax.netYearlyTax, g.oneMonth);
      delete s.household.monthlyQualifyingRent;
      s.home = "US-HI";
    }
    s.household.qualifyingRentMonths = 0;
    known(s, net);
  });
}

test("HI Schedule X accepts qualifying rent paid before a purchase", () => {
  const s = owner(20000, 1500);
  known(s, g.owner[0]);
  const ref = saved(s);
  delete s.household.monthlyQualifyingRent;
  missing(s, ref, "monthlyQualifyingRent");
  s.household.monthlyQualifyingRent = 1000;
  s.household.qualifyingRentMonths = 3;
  known(s, g.owner[1]);
});

test("HI dependent presence counts months in Hawaii at either address", () => {
  const s = person(20000);
  s.household.monthlyQualifyingRent = 1000;
  s.filingUnit.dependents = [child(35, { relationship: "sibling", monthsInHome: 9 })];
  const ref = structuredClone(s);
  ref.filingUnit.dependents[0].hiPresenceMonths = 9;
  missing(s, ref, "hiPresenceMonths");
  known(ref, g.sister[0]);
  for (const m of [10, 12]) {
    s.filingUnit.dependents[0].hiPresenceMonths = m;
    const result = known(s, g.sister[1]);
    assert.equal(result.credit("hi-low-income-renter-credit"), 150);
    assert.equal(result.credit("hi-refundable-food-excise"), 340);
  }
  s.household.monthlyQualifyingRent = 0;
  delete s.filingUnit.dependents[0].hiPresenceMonths;
  missing(s, ref, "hiPresenceMonths");
  s.filingUnit.adults[0].grossAnnualWages = 40000;
  known(s);
});

test("HI filed itemizer with an unknown share prices standard at the taxable endpoint", () => {
  const s = person(100000);
  s.household.annualUnreimbursedMedical = 15501;
  s.filingUnit.adults[0].annualQualifyingPension = 20;
  const ref = saved(s);
  for (const share of [0, 20]) {
    ref.filingUnit.adults[0].hiExemptPension = share;
    known(ref, g.switch);
    const result = filed(saved(s), ref, "itemized");
    assert.ok(result.status === "complete", JSON.stringify(result));
    assert.equal(result.value.netIncomeTax, 5710);
  }
  known(s, g.switch);
});

test("HI filed pension gap survives a change of election", () => {
  const s = owner(99500, 0, 7000);
  s.filingUnit.adults[0].annualQualifyingPension = 1000;
  const ref = saved(s);
  for (const share of [0, 1000]) {
    ref.filingUnit.adults[0].hiExemptPension = share;
    known(ref, share ? g.pension[1] : g.pension[0]);
    missing(s, ref, "annualQualifyingPension");
  }
  const edge = person(100000);
  edge.household.annualUnreimbursedMedical = 15501;
  edge.filingUnit.adults[0].annualQualifyingPension = 1000;
  const exempt = saved(edge);
  exempt.filingUnit.adults[0].hiExemptPension = 1000;
  missing(edge, exempt, "annualQualifyingPension");
  const result = filed(saved(edge), exempt, "itemized");
  assert.ok(
    result.status === "incomplete" &&
      result.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#696")),
  );
});

test("HI pension pricing splits federal table steps inside the endpoint range", () => {
  const s = owner(65000, 0, 22018);
  s.filingUnit.adults[0].annualQualifyingPension = 300;
  const ref = saved(s);
  for (const [i, share] of [0, 50, 300].entries()) {
    ref.filingUnit.adults[0].hiExemptPension = share;
    known(ref, g.interior[i]);
  }
  for (const input of [s, saved(s)]) {
    const r = calculateHousehold(input, data(input)).results[0].incomeTax;
    assert.ok(r.status === "incomplete" && r.gaps.some(g => g.path === "annualQualifyingPension"));
  }
  // With federal lines fixed there is no offset from the federal table step.
  const result = filed(saved(s), ref);
  assert.ok(result.status === "incomplete" && result.gaps.some(g => g.path === "annualQualifyingPension"));
});

for (const [i, wages] of [0, 3000].entries())
  test(`HI claimable senior with ${wages} wages`, () => {
    const s = person(wages);
    s.filingUnit.adults[0].claimableAsDependent = true;
    delete s.filingUnit.adults[0].hiDisability;
    delete s.household.monthlyQualifyingRent;
    const r = known(s, g.claimable[i]);
    const b = r.income.stateReturn.bases[0];
    assert.equal(b.deduction, Math.max(500, wages));
    assert.equal(b.exemptions, 0);
    assert.equal(r.income.stateTaxes[0].netIncomeTax, 0);
    assert.equal(r.income.federal.netIncomeTax, 0);
  });

test("HI personal owner estimates need a net bill even before county age relief", () => {
  const ref = owner(25000, 900, 0, 55);
  ref.household.homeValue = 760000;
  known(ref, g.honolulu);
  const s = saved(ref);
  delete s.homeOverrides;
  missing(s, ref, "annualPropertyBill");
});

test("HI owner and dependent facts survive editor reload at home and destination", () => {
  for (const home of ["US-HI", "US-AZ"] as const) {
    const s = owner(20000, 1500);
    s.home = home;
    delete s.homeOverrides;
    s.filingUnit.dependents = [child(35, { relationship: "sibling", monthsInHome: 9 })];
    const view = viewSchema.parse({ destination: "US-HI" });
    for (const [topic, id, value] of [
      ["Home", "monthlyQualifyingRent", "1000"],
      ["Home", "qualifyingRentMonths", "3"],
      ["Household", "hiPresenceMonths-1", "12"],
    ] as const) {
      const f = fieldsFor(topic, s, view).find(f => f.id === id);
      assert.ok(f?.set, id);
      f.set(value);
    }
    const restored = saved(s);
    assert.equal(restored.household.monthlyQualifyingRent, 1000);
    assert.equal(restored.household.qualifyingRentMonths, 3);
    assert.equal(restored.filingUnit.dependents[0].hiPresenceMonths, 12);
  }
});

test("HI N-311 newborn presence includes only qualifying gestation in Hawaii", () => {
  const s = person(0);
  s.filingUnit.dependents = [child(0, { monthsInHome: 1, hiPresenceMonths: 1 })];
  const ref = saved(s);
  ref.filingUnit.dependents[0].hiGestationPresence = true;
  missing(s, ref, "hiGestationPresence");
  assert.equal(known(ref).credit("hi-refundable-food-excise"), 440);
  ref.filingUnit.dependents[0].hiGestationPresence = false;
  assert.equal(known(ref).credit("hi-refundable-food-excise"), 220);
});

test("HI combined small defaults must stay within one household tolerance", () => {
  const s = person(60000);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 100;
  const ordinary = known(s).bar.tax.netYearlyTax;
  a.hiExemptPension = 100;
  const exempt = known(s).bar.tax.netYearlyTax;
  assert.equal(Number(ordinary) - Number(exempt), 8);
  const b = person(10900);
  const blind = b.filingUnit.adults[0];
  blind.legallyBlind = true;
  delete blind.hiDisability;
  const unknown = known(b).bar.tax.netYearlyTax;
  blind.hiDisability = true;
  const certified = known(b).bar.tax.netYearlyTax;
  assert.equal(Number(unknown) - Number(certified), 9);
  const combined = owner(60000, 12);
  combined.filingUnit.adults[0].annualQualifyingPension = 100;
  const ref = saved(combined);
  assert.ok(combined.homeOverrides);
  combined.homeOverrides.propertyReliefAlreadyIncluded = false;
  missing(combined, ref, "annualPropertyBill");
});
