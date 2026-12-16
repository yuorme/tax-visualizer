import assert from "node:assert/strict";
import test from "node:test";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household } from "../p414-midwest/production.ts";
import { actual, filed, known, missing, saved } from "../p841/support.ts";
import g from "./round2.json" with { type: "json" };

function couple(wage = 0) {
  const s = household("US-HI", {
    wages: [wage, wage],
    status: "married-filing-jointly",
    adultAge: 65,
    entries: { monthlyQualifyingRent: wage ? 0 : 1000 },
  });
  for (const a of s.filingUnit.adults) Object.assign(a, { hiDisability: false, hiPresenceMonths: 12 });
  return s;
}

for (const path of ["household", "saved", "filed"]) {
  test(`HI joint senior present eight months, ${path}`, () => {
    const s = couple();
    s.filingUnit.adults[1].hiPresenceMonths = 8;
    if (path === "filed") {
      const tax = filed(s, couple());
      if (tax.status !== "complete") assert.fail(JSON.stringify(tax.gaps));
      assert.equal(tax.value.netIncomeTax, g.oneSenior);
      return;
    }
    const r = actual(path === "saved" ? saved(s) : s);
    assert.equal(r.bar.tax.netYearlyTax, g.oneSenior);
    assert.equal(r.credit("hi-refundable-food-excise"), 220);
    assert.equal(r.credit("hi-low-income-renter-credit"), 100);
  });

  test(`HI jointly claimable seniors recovering withholding, ${path}`, () => {
    const s = couple(3000);
    for (const a of s.filingUnit.adults) {
      a.claimableAsDependent = true;
      delete a.hiPresenceMonths;
      delete a.hiDisability;
    }
    if (path === "filed") {
      // Hold zero federal tax and $6,000 AGI fixed even if household resolution is blocked.
      const tax = filed(s, couple(3000));
      if (tax.status !== "complete") assert.fail(JSON.stringify(tax.gaps));
      assert.equal(tax.value.netIncomeTax, 0);
      return;
    }
    const r = actual(path === "saved" ? saved(s) : s);
    assert.equal(r.bar.tax.netYearlyTax, g.claimable);
    assert.equal(r.income.federal.netIncomeTax, 0);
    assert.equal(r.income.stateTaxes[0].netIncomeTax, 0);
    assert.equal(r.income.stateReturn.bases[0].deduction, 6000);
    assert.equal(r.income.stateReturn.bases[0].exemptions, 0);
  });
}

test("HI tests each spouse before adding the age box or counting dependents", () => {
  const s = couple();
  const [a, b] = s.filingUnit.adults;
  known(s, g.both);
  a.hiPresenceMonths = 9;
  b.hiPresenceMonths = 10;
  known(s, g.oneSenior);
  b.age = 64;
  known(s, g.oneYounger);
  b.januaryFirstBirthday = true;
  known(s, g.oneSenior);
  b.hiPresenceMonths = 0;
  known(s, 0);
  s.filingUnit.dependents = [child(35, { relationship: "sibling", hiPresenceMonths: 12 })];
  delete s.household.monthlyQualifyingRent;
  known(s, g.dependentOnly);
  const ref = saved(s);
  delete s.filingUnit.dependents[0].hiPresenceMonths;
  missing(s, ref, "hiPresenceMonths");
});

test("HI temporary absence does not reduce resident EITC or Schedule X Part II", () => {
  const s = couple(10000);
  s.household.monthlyQualifyingRent = 1000;
  s.filingUnit.dependents = [child(5, { hiPresenceMonths: 12 })];
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 3000, incapableOfSelfCare: false }],
  };
  for (const a of s.filingUnit.adults) a.age = 40;
  for (const months of [12, 8]) {
    s.filingUnit.adults[1].hiPresenceMonths = months;
    const r = known(s);
    assert.equal(r.credit("hi-earned-income-credit"), 1771);
    assert.equal(r.credit("hi-dependent-care-credit"), 750);
    assert.equal(r.credit("hi-refundable-food-excise"), months === 12 ? 510 : 340);
    assert.equal(r.credit("hi-low-income-renter-credit"), months === 12 ? 150 : 100);
  }
});

test("HI jointly claimable adults use the zero-tax election even if itemizing would owe tax", () => {
  const s = couple(3000);
  s.filingUnit.dependentCare = { persons: [] };
  delete s.household.monthlyQualifyingRent;
  for (const a of s.filingUnit.adults) {
    a.age = 40;
    a.claimableAsDependent = true;
  }
  known(s, g.claimable);
  const ref = saved(s);
  s.filingUnit.adults[1].claimableAsDependent = false;
  missing(s, ref, "claimableAsDependent");
  const tax = filed(ref, couple(60000));
  assert.ok(tax.status === "incomplete" && tax.gaps.some(g => g.path === "claimableAsDependent"));
});

test("HI missing adult presence matters independently for N-311 and Schedule X", () => {
  const s = couple();
  const a = s.filingUnit.adults[0];
  const check = () => {
    const ref = saved(s);
    delete a.hiPresenceMonths;
    missing(s, ref, "hiAdultPresenceMonths");
    a.hiPresenceMonths = 12;
  };
  check();
  s.household.monthlyQualifyingRent = 0;
  check();
  a.annualQualifyingPension = a.hiExemptPension = 60000;
  s.household.monthlyQualifyingRent = 1000;
  check();
  s.household.monthlyQualifyingRent = 0;
  delete a.hiPresenceMonths;
  known(s);
});

test("HI launch presence defaults yield to entered months, including in saved drafts", () => {
  const s = couple();
  s.seniorResidence = "launch-2026";
  for (const a of s.filingUnit.adults) delete a.hiPresenceMonths;
  known(s, g.both);
  s.filingUnit.adults[1].hiPresenceMonths = 8;
  known(s, g.oneSenior);
});

test("HI adult and dependent presence are distinct at home and destination", () => {
  for (const home of ["US-HI", "US-AZ"] as const) {
    const s = couple();
    s.home = home;
    delete s.homeOverrides;
    s.filingUnit.dependents = [child(5, { hiPresenceMonths: 10 })];
    const view = viewSchema.parse({ destination: "US-HI" });
    const field = fieldsFor("Household", s, view).find(f => f.id === "hiAdultPresenceMonths-1");
    assert.ok(field?.set);
    field.set("8");
    const unit = saved(s).filingUnit;
    assert.deepEqual(
      unit.adults.map(a => a.hiPresenceMonths),
      [8, 12],
    );
    assert.equal(unit.dependents[0].hiPresenceMonths, 10);
    field.set("");
    assert.equal(saved(s).filingUnit.adults[0].hiPresenceMonths, undefined);
  }
});
