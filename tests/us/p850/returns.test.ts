import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household } from "../p414-midwest/production.ts";
import { actual, assumed, data, filed, known, missing, saved } from "../p841/support.ts";
import g from "./returns.json" with { type: "json" };

const home = "US-HI";
const joint = "married-filing-jointly";
const profiles = loadProfiles(2026).profiles;
// Unless under test, confirm full-year presence, no N-172 claim and no earlier rental on an owner return.
function resident(options: Parameters<typeof household>[1]) {
  const s = household(home, options);
  for (const a of s.filingUnit.adults) Object.assign(a, { hiDisability: false, hiPresenceMonths: 12 });
  if (s.tenure === "owner") s.household.monthlyQualifyingRent = 0;
  return s;
}
const single = (wage: number, age = 65) =>
  resident({
    wages: [wage],
    adultAge: age,
    entries: { monthlyQualifyingRent: 1000 },
  });
const base = (s: UsScenario) => actual(s).income.stateReturn.bases[0];
const rent = (s: UsScenario) => actual(s).credit("hi-low-income-renter-credit");
function gap(s: UsScenario, path: string) {
  const r = calculateHousehold(saved(s), data(s)).results[0];
  assert.equal(r.tax.eligibleForRanking, false);
  assert.ok(
    r.incomeTax.status === "incomplete" && r.incomeTax.gaps.some(x => x.path === path),
    JSON.stringify(r.incomeTax).slice(0, 300),
  );
}

for (const [name, values] of Object.entries(g.launch)) {
  const profile = profiles.find(p => p.id === name);
  assert.ok(profile);
  for (const tenure of ["owner", "renter"] as const)
    test(`US-HI ${name} ${tenure} signed return`, () => {
      const r = actual(profileScenario(profile, tenure, home));
      assert.equal(r.income.stateTaxes[0].netIncomeTax, values[tenure][0]);
      assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
      assert.equal(r.tax("property"), tenure === "renter" ? 0 : g.owner);
      assert.equal(r.income.elections.state, "standard");
    });
}

test("HI N-11 exemptions and certification", () => {
  const s = single(60000, 64);
  const a = s.filingUnit.adults[0];
  assert.equal(base(s).exemptions, g.ordinary[0]);
  a.januaryFirstBirthday = true;
  assert.equal(base(s).exemptions, g.ordinary[1]);
  Object.assign(a, { age: 65, januaryFirstBirthday: false });
  assert.equal(known(s).income.stateTaxes[0].netIncomeTax, g.wageTax[0]);
  Object.assign(a, { legallyBlind: true, hiDisability: true });
  assert.equal(base(s).exemptions, g.certified[0]);
  assert.equal(known(s).income.stateTaxes[0].netIncomeTax, g.wageTax[1]);
  a.age = 64;
  assert.equal(base(s).exemptions, g.certified[0]);
  a.legallyBlind = false;
  assert.equal(base(s).exemptions, g.certified[0]);
  const couple = resident({ status: joint, wages: [70000, 0], adultAge: 64 });
  const [x, y] = couple.filingUnit.adults;
  x.age = 65;
  assert.equal(base(couple).exemptions, g.ordinary[2]);
  y.januaryFirstBirthday = true;
  assert.equal(base(couple).exemptions, g.ordinary[3]);
  couple.filingUnit.dependents = [child(8)];
  Object.assign(x, { legallyBlind: true, hiDisability: true });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(couple).exemptions, g.certified[2]);
    y.januaryFirstBirthday = false;
    assert.equal(base(couple).exemptions, g.certified[1]);
    y.hiDisability = true;
    assert.equal(base(couple).exemptions, g.certified[3]);
    y.hiDisability = false;
    y.januaryFirstBirthday = true;
    couple.filingUnit.adults.reverse();
  }
  const family = resident({
    status: "head-of-household",
    adultAge: 65,
    wages: [90000],
    dependents: [1, 2, 3, 4, 5].map(a => child(a)),
  });
  family.filingUnit.adults[0].hiDisability = true;
  assert.equal(base(family).exemptions, g.largeFamily);
});

test("HI saved certification and claimable filers", () => {
  const s = single(60000);
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  delete a.hiDisability;
  const ref = saved(s);
  ref.filingUnit.adults[0].hiDisability = false;
  assumed(s, ref, "hiDisability");
  assert.equal(base(ref).exemptions, g.ordinary[1]);
  a.grossAnnualWages = 0;
  assert.equal(known(s).income.stateReturn.bases[0].taxableIncome, 0);
  for (const i of [0, 1]) {
    const jointReturn = resident({ status: joint, wages: [0, 0], adultAge: 65 });
    jointReturn.filingUnit.adults[i].claimableAsDependent = true;
    gap(jointReturn, "claimableAsDependent");
  }
});

test("HI retirement receipts and missing shares", () => {
  const s = single(60000);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 20000;
  const ref = saved(s);
  ref.filingUnit.adults[0].hiExemptPension = 0;
  missing(s, ref, "annualQualifyingPension");
  for (const [i, share] of [0, 7000, 20000].entries()) {
    a.hiExemptPension = share;
    assert.equal(known(s).income.stateReturn.bases[0].adjustedGrossIncome, g.mixed[i]);
  }
  a.hiExemptPension = 20001;
  assert.throws(() => parseScenario(s));
  a.annualQualifyingPension = 20000;
  a.hiExemptPension = 6999.5;
  assert.equal(base(s).adjustedGrossIncome, g.mixed[1]);
  delete a.hiExemptPension;
  a.annualQualifyingPension = 1;
  assert.equal(known(s).income.stateReturn.bases[0].adjustedGrossIncome, 60001);
  a.grossAnnualWages = 29999;
  gap(s, "annualQualifyingPension");
  const c = resident({ status: joint, wages: [60000, 0], adultAge: 65 });
  const [x, y] = c.filingUnit.adults;
  Object.assign(x, {
    annualQualifyingPension: 20000,
    hiExemptPension: 7000,
    socialSecurityBenefits: { gross: 10000, taxable: 8500, nontaxable: 1500 },
  });
  Object.assign(y, {
    annualQualifyingPension: 3000,
    hiExemptPension: 3000,
    railroadEquivalentBenefits: { gross: 20000, taxable: 17000, nontaxable: 3000 },
  });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(c).adjustedGrossIncome, g.mixed[1]);
    c.filingUnit.adults.reverse();
  }
  const low = single(0);
  low.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 0, nontaxable: 12000 };
  assert.equal(base(low).subtractions, 0);
});

test("HI Schedule X and N-311 boundaries", () => {
  const s = single(29999, 64);
  const a = s.filingUnit.adults[0];
  s.household.qualifyingRentMonths = 1;
  for (const [i, paid] of [999, 1000, 1001].entries()) {
    s.household.monthlyQualifyingRent = paid;
    assert.equal(rent(s), g.rent[Number(i === 2)]);
  }
  Object.assign(a, { legallyBlind: true, hiDisability: true });
  assert.equal(rent(s), g.rent[1]);
  a.januaryFirstBirthday = true;
  assert.equal(rent(s), g.rent[2]);
  a.grossAnnualWages = 30000;
  assert.equal(rent(s), g.rent[0]);
  delete s.household.monthlyQualifyingRent;
  assert.equal(rent(s), 0);
  a.grossAnnualWages = 29999;
  gap(s, "monthlyQualifyingRent");
  s.household.qualifyingRentMonths = 0;
  assert.equal(rent(s), 0);
  const c = resident({
    status: joint,
    wages: [20000, 0],
    adultAge: 64,
    entries: { monthlyQualifyingRent: 900 },
  });
  const [x, y] = c.filingUnit.adults;
  x.januaryFirstBirthday = true;
  for (let i = 0; i < 2; i++) {
    assert.equal(rent(c), g.rent[3]);
    c.filingUnit.adults.reverse();
  }
  y.age = 65;
  assert.equal(rent(c), g.rent[4]);
  c.filingUnit.dependents = [
    child(2, { monthsInHome: 9, hiPresenceMonths: 9 }),
    child(3, {
      monthsInHome: 10,
      hiPresenceMonths: 10,
      eligibleSsn: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
      eitcQualifyingChild: false,
    }),
    child(0, { monthsInHome: 1, hiPresenceMonths: 1, hiGestationPresence: true }),
  ];
  assert.equal(rent(c), g.rent[5]);
  assert.equal(actual(c).credit("hi-refundable-food-excise"), 4 * 170);
  c.filingUnit.dependents = [];
  for (const [i, agi] of [49999, 50000, 60000].entries()) {
    x.annualQualifyingPension = agi - 20000;
    x.hiExemptPension = agi - 20000;
    assert.equal(rent(c), g.rent[4]);
    assert.equal(actual(c).credit("hi-refundable-food-excise"), g.food[i]);
  }
});

test("HI Honolulu parcel and owner overrides", () => {
  const example = resident({
    wages: [60000],
    adultAge: 59,
    tenure: "owner",
    overrides: { annualPropertyBill: 6000, propertyReliefAlreadyIncluded: false },
  });
  gap(example, "annualPropertyBill");
  example.seniorResidence = "launch-2026";
  assert.equal(known(example).tax("property"), 6000);
  example.filingUnit.adults[0].hiDisability = true;
  gap(example, "annualPropertyBill");
  example.filingUnit.adults[0].hiDisability = false;
  example.filingUnit.adults[0].age = 60;
  gap(example, "annualPropertyBill");
  const younger = resident({ wages: [60000], adultAge: 59, tenure: "owner" });
  gap(younger, "annualPropertyBill");
  younger.seniorResidence = "launch-2026";
  assert.ok(actual(younger).tax("property"));
  younger.filingUnit.adults[0].hiDisability = true;
  gap(younger, "annualPropertyBill");
  younger.filingUnit.adults[0].hiDisability = false;
  younger.filingUnit.adults[0].age = 60;
  gap(younger, "annualPropertyBill");
  const s = resident({ wages: [60000], adultAge: 70, tenure: "owner" });
  gap(s, "annualPropertyBill");
  s.seniorResidence = "launch-2026";
  assert.equal(actual(s).tax("property"), g.owner);
  s.household.homeValue = 760000;
  gap(s, "annualPropertyBill");
  delete s.household.homeValue;
  Object.assign(s.filingUnit.adults[0], { legallyBlind: true, hiDisability: true });
  gap(s, "annualPropertyBill");
  s.homeOverrides = { home, year: 2026, annualPropertyBill: 2100, propertyReliefAlreadyIncluded: false };
  const bill = s.homeOverrides;
  gap(s, "annualPropertyBill");
  bill.annualPropertyBill = 0;
  assert.equal(known(s).tax("property"), 0);
  bill.annualPropertyBill = 15;
  assert.equal(known(s).tax("property"), 15);
  bill.annualPropertyBill = 16;
  gap(s, "annualPropertyBill");
  bill.annualPropertyBill = 3000;
  bill.propertyReliefAlreadyIncluded = true;
  assert.equal(known(s).tax("property"), 3000);
  s.filingUnit.adults[0].grossAnnualWages = 10000;
  assert.equal(rent(s), 0);
  const other = household("US-AZ", {
    wages: [60000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 500 },
  });
  const r = calculateHousehold(other, data(s)).results[0];
  assert.equal(r.tax.eligibleForRanking, false);
});

test("HI itemized elections in both orders", () => {
  const s = resident({
    status: joint,
    wages: [80000, 0],
    adultAge: 64,
    tenure: "owner",
    entries: { annualMortgageInterest: 40000, annualUnreimbursedMedical: 10000, annualCharitableGifts: 4000 },
    overrides: { annualPropertyBill: 2100, propertyReliefAlreadyIncluded: true },
  });
  const [x, y] = s.filingUnit.adults;
  Object.assign(y, {
    januaryFirstBirthday: true,
    hiDisability: true,
    legallyBlind: true,
    annualQualifyingPension: 20000,
    hiExemptPension: 20000,
  });
  for (let i = 0; i < 2; i++) {
    const r = known(s);
    const b = r.income.stateReturn.bases[0];
    assert.equal(r.income.elections.state, "itemized");
    assert.equal(r.income.elections.federal, "itemized-income-tax");
    assert.equal(b.exemptions, g.certified[1]);
    assert.equal(b.returnLines.medicalDeduction, g.itemized[0]);
    assert.equal(b.returnLines.charityDeduction, g.itemized[1]);
    assert.equal(b.deduction, 40000 + g.owner + 4000 + 3600 + r.income.estimatedStateLocalIncomeTaxPaid.value);
    s.filingUnit.adults.reverse();
  }
  x.grossAnnualWages = 80020;
  assert.equal(base(s).returnLines.medicalDeduction, 3998);
  x.grossAnnualWages = 200000;
  assert.equal(base(s).returnLines.itemizedReduction, g.itemized[2]);
  assert.equal(base(s).returnLines.itemizedBeforeLimitation, 40000 + 2100 + 3000);
  x.grossAnnualWages = 199999;
  assert.equal(base(s).returnLines.itemizedBeforeLimitation, 45100);
  x.grossAnnualWages = 180000;
  assert.equal(base(s).returnLines.itemizedBeforeLimitation, 45200);
  x.grossAnnualWages = 179999;
  assert.ok((base(s).returnLines.itemizedBeforeLimitation ?? 0) > 45100);
  const small = single(60000);
  small.household.annualUnreimbursedMedical = 14500;
  assert.equal(actual(small).income.elections.federal, "standard");
  assert.equal(actual(small).income.elections.state, "itemized");
  const ref = saved(small);
  small.household.annualUnreimbursedMedical = 4500;
  assert.equal(filed(small, ref).status, "incomplete");
  assert.equal(actual(small).income.elections.state, "standard");
});

test("HI claim editor", () => {
  for (const state of [home, "US-AZ"] as const) {
    const s = household(state, { wages: [60000], adultAge: 65 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 20000;
    const view = viewSchema.parse({ destination: "US-HI" });
    const set = (id: string, v: string) => {
      const f = fieldsFor(id.startsWith("hiDisability") ? "Household" : "Retirement", s, view).find(f => f.id === id);
      assert.ok(f?.set);
      f.set(v);
    };
    set("hiDisability-1", "true");
    set("hiExemptPension-1", "0");
    assert.equal(saved(s).filingUnit.adults[0].hiExemptPension, 0);
    set("hiExemptPension-1", "7000");
    assert.throws(() => set("annualQualifyingPension-1", "1000"));
    assert.throws(() => set("hiExemptPension-1", "20001"));
    assert.deepEqual(saved(s), s);
    set("annualQualifyingPension-1", "");
    assert.equal(a.hiExemptPension, undefined);
    set("hiDisability-1", "");
    assert.equal(a.hiDisability, undefined);
  }
});
