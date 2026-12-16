import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { schoolRelief } from "../../../src/us/engine/household/senior-property.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as value } from "../p6a-sa/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const delaware = year.jurisdictions.find(j => j.jurisdiction === "US-DE");
assert.ok(delaware);
const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const opts = { federalData: year.federal };
function gap(s: UsScenario, expected: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), expected);
}
function wages(home: "US-DE" | "US-MD", amounts: number[], age = 65) {
  return household(home, {
    wages: amounts,
    status: amounts.length === 2 ? "married-filing-jointly" : "single",
    adultAge: age,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
  });
}
const de = golden["US-DE"],
  md = golden["US-MD"];
for (const code of ["US-DE", "US-MD"] as const) {
  const g = golden[code];
  const key = code === "US-DE" ? "dePension" : "mdPension";
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax, values[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.tax("property"), tenure === "owner" ? g.bill : 0);
        if (values[tenure][1] < 0) assert.equal(profile.netRefundPossible, true);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = wages(code, [50000], 64);
    const a = s.filingUnit.adults[0];
    const amounts = [];
    for (const [age, blind, jan] of [
      [64, false, false],
      [64, true, false],
      [64, true, true],
      [65, false, false],
      [65, true, false],
    ] as const) {
      Object.assign(a, { age, legallyBlind: blind, januaryFirstBirthday: jan });
      amounts.push(base(s).taxableIncome);
      if (code === "US-MD") assert.equal(result(s).credit("md-senior-credit"), age === 65 ? 1000 : 0);
    }
    assert.deepEqual(amounts, g.taxable);
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, "itemized");
      assert.equal(base(s).taxableIncome, g.jointItemized);
      if (code === "US-MD") assert.equal(r.credit("md-senior-credit"), 1000);
      s.filingUnit.adults.reverse();
    }
    s.household.annualMortgageInterest = 0;
    assert.equal(base(s).election, "standard");
  });
  test(`${code} claim and pension bounds`, () => {
    for (const i of [0, 1]) {
      const s = wages(code, [80000, 0]);
      s.filingUnit.adults[i].claimableAsDependent = true;
      gap(s, /claimableAsDependent|dependent/i);
    }
    const s = wages(code, [80000]);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a.annualQualifyingPension = 10000;
    gap(parseScenario(s), /annualQualifyingPension/);
    s.seniorResidence = "launch-2026";
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a[key] = "ineligible";
    assert.equal(base(s).adjustedGrossIncome, 90000);
    a[key] = "unclassified";
    gap(s, /annualQualifyingPension/);
    const input = inputFor({ jurisdiction: code, wages: [80000] });
    input.data = data(s).jurisdictions[0];
    Object.assign(input.filingUnit.adults[0], a, { id: "adult-0" });
    assert.equal(calculateStateBase(input, opts).status, "incomplete");
    assert.equal(stateBaseCandidates(input, opts).status, "incomplete");
    input.filingUnit.adults[0].annualQualifyingPension = 100;
    assert.equal(calculateStateBase(input, opts).status, "complete");
  });
  test(`${code} owner overrides`, () => {
    const s = wages(code, [80000], 70);
    s.tenure = "owner";
    gap(parseScenario(s), /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).tax("property"), g.bill);
    s.household.homeValue = 100000;
    gap(s, /annualPropertyBill/);
    delete s.household.homeValue;
    s.filingUnit.adults[0].legallyBlind = true;
    gap(s, /annualPropertyBill/);
    const o: NonNullable<UsScenario["homeOverrides"]> = {
      home: code,
      year: 2026,
      annualPropertyBill: 500,
      propertyReliefAlreadyIncluded: false,
    };
    s.homeOverrides = o;
    gap(s, /annualPropertyBill/);
    o.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 500);
    delete o.propertyReliefAlreadyIncluded;
    assert.equal(result(s).tax("property"), 500);
    o.propertyReliefAlreadyIncluded = false;
    for (const bill of [0, 15, 16]) {
      o.annualPropertyBill = bill;
      if (bill > 15) gap(s, /annualPropertyBill/);
      else assert.equal(result(s).tax("property"), bill);
    }
    delete s.seniorResidence;
    o.annualPropertyBill = 15;
    s.filingUnit.adults[0].annualQualifyingPension = 100;
    gap(s, /annualPropertyBill/);
    delete s.filingUnit.adults[0].annualQualifyingPension;
    delete s.homeOverrides;
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} benefits and railroad`, () => {
    const s = wages(code, [70000]);
    const a = s.filingUnit.adults[0];
    Object.assign(a, { annualQualifyingPension: 20000, [key]: "railroad" });
    for (const taxable of [0, 5000, 8500]) {
      a.railroadEquivalentBenefits = { gross: 10000, taxable, nontaxable: 10000 - taxable };
      assert.equal(base(s).subtractions, 20000 + taxable);
      assert.equal(base(s).adjustedGrossIncome, 70000);
    }
  });
  test(`${code} retirement editor`, () => {
    const s = wages(code, [80000]);
    const a = s.filingUnit.adults[0];
    s.seniorResidence = "launch-2026";
    a.annualQualifyingPension = 40000;
    const fields = () => fieldsFor("Retirement", s, viewSchema.parse({ destination: code }));
    const set = (id: string, v: string) => {
      const f = fields().find(f => f.id === id);
      assert.ok(f?.set, id);
      f.set(v);
    };
    set(code === "US-DE" ? "deDisabled-1" : "mdPensionDisability", "false");
    set(`${key}-1`, "military");
    assert.equal(parseScenario(s).filingUnit.adults[0][key], "military");
    s.home = "US-TX";
    delete s.homeOverrides;
    set(`${key}-1`, "ordinary");
    assert.equal(a[key], "ordinary");
    set("annualQualifyingPension-1", "20000");
    assert.equal(a[key], "unclassified");
    set("annualQualifyingPension-1", "");
    assert.equal(a[key], undefined);
    a[key] = "ordinary";
    assert.equal(parseScenario(s).filingUnit.adults[0][key], undefined);
  });
}

test("DE pension tiers", () => {
  const s = wages("US-DE", [50000], 59);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 20000;
  a.deDisabled = false;
  const exclusions = [];
  for (const [age, kind] of [
    [59, "ordinary"],
    [59, "military"],
    [59, "ineligible"],
    [60, "ordinary"],
    [65, "ordinary"],
    [65, "railroad"],
  ] as const) {
    a.age = age;
    a.dePension = kind;
    exclusions.push(base(s).subtractions);
    assert.equal(result(s).credit("de-personal-credit"), age < 60 ? 110 : 220);
  }
  assert.deepEqual(exclusions, de.pensions);
  a.dePension = "ordinary";
  a.annualQualifyingPension = 12000;
  assert.equal(base(s).subtractions, 12000);
});
test("DE low income worksheet", () => {
  const amounts = [];
  for (const [joint, wage, agi, age, disabled] of [
    [false, 2499, 10000, 60, false],
    [false, 2500, 10000, 60, false],
    [false, 2499, 10001, 60, false],
    [true, 4999, 20000, 60, false],
    [true, 5000, 20000, 60, false],
    [true, 4999, 20001, 60, false],
    [true, 4999, 20000, 59, false],
    [true, 4999, 20000, 59, true],
  ] as const) {
    const input = inputFor({ jurisdiction: "US-DE", wages: joint ? [wage, 0] : [wage] });
    input.data = delaware;
    assert.equal(input.federal.pass, "final");
    input.federal.lines.adjustedGrossIncome = agi;
    for (const a of input.filingUnit.adults) a.age = 60;
    Object.assign(input.filingUnit.adults[joint ? 1 : 0], {
      age,
      deDisabled: disabled,
      annualQualifyingPension: agi - wage,
      dePension: "ineligible",
    });
    amounts.push(value(calculateStateBase(input, opts))[0].returnLines.lowIncomeExclusion);
  }
  assert.deepEqual(amounts, de.low);
});

test("DE separate columns", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [30000, 70000], dependents: 1, mortgage: 20000 });
  input.data = delaware;
  Object.assign(input.filingUnit.adults[0], { age: 65, legallyBlind: true });
  const separate = { ...opts, filing: "separate-on-one-return" as const };
  const groups = [...value(stateBaseCandidates(input, opts))];
  assert.equal(groups.length, 3);
  assert.deepEqual(
    groups[1].bases.map(b => [b.adjustedGrossIncome, b.deduction, b.taxableIncome]),
    de.separate,
  );
  assert.deepEqual(
    groups.slice(1).map(c => c.bases[0].returnLines.dependentCount),
    [1, 0],
  );
  assert.equal(calculateStateBase(input, { ...separate, deductionAllocation: [3250, 8250] }).status, "incomplete");
  assert.equal(calculateStateBase(input, { ...separate, deductionAllocation: [8250, 3250] }).status, "complete");
  input.elections.state = "itemized";
  assert.deepEqual(
    value(calculateStateBase(input, separate)).map(b => b.deduction),
    [6000, 14000],
  );
  assert.deepEqual(
    value(calculateStateBase(input, { ...separate, deductionAllocation: [5000, 15000] })).map(b => b.deduction),
    [5000, 15000],
  );
  Object.assign(input.filingUnit.adults[1], { annualQualifyingPension: 20000, dePension: "ordinary", age: 65 });
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 120000;
  assert.deepEqual(
    value(calculateStateBase(input, separate)).map(b => b.adjustedGrossIncome),
    [30000, 77500],
  );
  const zero = inputFor({ jurisdiction: "US-DE", wages: [0, 0], mortgage: 20000, stateElection: "itemized" });
  zero.data = input.data;
  assert.deepEqual(
    value(calculateStateBase(zero, separate)).map(b => b.deduction),
    [10000, 10000],
  );
});
test("DE school relief", () => {
  const set = delaware.housingCredits;
  assert.equal(set.status, "available");
  const program = set.programs[0];
  assert.deepEqual(
    [schoolRelief(program, 800, false), ...[800, 1000, 1200].map(x => schoolRelief(program, x, true))],
    de.school,
  );
  const s = household("US-DE", { wages: [50000], adultAge: 65, tenure: "owner" });
  s.seniorResidence = "launch-2026";
  gap(s, /annualPropertyBill/);
  s.filingUnit.adults[0].age = 66;
  assert.equal(result(s).tax("property"), 1500);
});

test("MD pension worksheet", () => {
  const s = wages("US-MD", [80000], 64);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 80000, mdPension: "ordinary", januaryFirstBirthday: true });
  gap(s, /mdPensionDisability/);
  const values = [];
  for (const [age, kind, disabled] of [
    [64, "ordinary", false],
    [64, "ordinary", true],
    [54, "military", false],
    [55, "military", false],
    [65, "ordinary", false],
    [65, "military", false],
    [55, "ranger", false],
    [55, "public-safety", false],
    [65, "public-safety", false],
    [65, "ineligible", false],
  ] as const) {
    a.age = age;
    a.mdPension = kind;
    s.filingUnit.mdPensionDisability = disabled;
    values.push(base(s).subtractions);
  }
  assert.deepEqual(values, md.pensions);
  a.mdPension = "ordinary";
  assert.deepEqual(
    [0, 24000, 40599, 40600, 40601].map(gross => {
      a.socialSecurityBenefits = { gross, taxable: 0, nontaxable: gross };
      return base(s).subtractions;
    }),
    md.offset,
  );
  const joint = wages("US-MD", [0, 60000], 54);
  joint.filingUnit.mdPensionDisability = true;
  Object.assign(joint.filingUnit.adults[0], {
    annualQualifyingPension: 45000,
    mdPension: "ordinary",
    railroadEquivalentBenefits: { gross: 10000, taxable: 5000, nontaxable: 5000 },
  });
  joint.filingUnit.adults[1].socialSecurityBenefits = { gross: 30000, taxable: 15000, nontaxable: 15000 };
  for (let i = 0; i < 2; i++) {
    assert.equal(base(joint).returnLines.pensionExclusion, 30600);
    assert.equal(base(joint).subtractions, 51800);
    joint.filingUnit.adults.reverse();
  }
});
test("MD senior limits", () => {
  const awards = [];
  for (const [status, agi, second] of [
    ["single", 100000, 0],
    ["single", 100001, 0],
    ["head-of-household", 150000, 0],
    ["head-of-household", 150001, 0],
    ["married-filing-jointly", 150000, 64],
    ["married-filing-jointly", 150000, 65],
    ["married-filing-jointly", 150001, 65],
  ] as const) {
    const s = household("US-MD", {
      status,
      wages: second ? [agi, 0] : [agi],
      adultAge: 65,
      dependents: status === "head-of-household" ? [child(18)] : [],
      entries: { monthlyQualifyingRent: 0 },
    });
    if (second) s.filingUnit.adults[1].age = second;
    awards.push(result(s).credit("md-senior-credit"));
  }
  assert.deepEqual(awards, md.senior);
  const s = wages("US-MD", [200000, 1000]);
  for (const a of s.filingUnit.adults) a.legallyBlind = true;
  assert.equal(base(s).exemptions, 4000);
  const low = wages("US-MD", [20000]);
  assert.equal(result(low).credit("md-senior-credit"), 538);
  assert.equal(result(low).income.stateTaxes[0].netIncomeTax, 0);
});
test("MD filing and local tax", () => {
  const s = wages("US-MD", [18149], 64);
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  s.homeOverrides = { home: s.home, year: 2026, marylandLocality: "allegany" };
  assert.equal(result(s).tax("county-income"), 0);
  a.grossAnnualWages = 18150;
  assert.equal(result(s).tax("county-income"), 337);
  s.homeOverrides.marylandLocality = "baltimore-city";
  a.age = 65;
  assert.equal(result(s).tax("city-income"), 338);
  assert.equal(result(s).income.stateTaxes[0].netIncomeTax, 0);
  const joint = wages("US-MD", [70000, 0]);
  Object.assign(joint.filingUnit.adults[1], { mdPension: "ordinary", annualQualifyingPension: 41000 });
  assert.equal(base(joint).returnLines.twoIncomeSubtraction, 400);
  joint.filingUnit.adults[1].annualQualifyingPension = 43000;
  assert.equal(base(joint).returnLines.twoIncomeSubtraction, 1200);
  // The state cap absorbs this entire pension difference. Allegany still collects $32.
  const filed = inputFor({ jurisdiction: "US-MD", wages: [20000] });
  filed.data = data(s).jurisdictions[0];
  Object.assign(filed.filingUnit.adults[0], { age: 65, annualQualifyingPension: 1000 });
  assert.equal(filed.federal.pass, "final");
  filed.federal.lines.adjustedGrossIncome = 21000;
  assert.equal(calculateStateBase(filed, opts).status, "complete");
  filed.jurisdictionInputs.marylandLocality = "allegany";
  assert.equal(calculateStateBase(filed, opts).status, "incomplete");
  const input = inputFor({ jurisdiction: "US-MD", wages: [50000], stateElection: "itemized" });
  input.data = data(s).jurisdictions[0];
  input.filingUnit.adults[0].age = 65;
  assert.equal(calculateStateBase(input, opts).status, "incomplete");
});
test("MD housing claims", () => {
  const small = wages("US-MD", [80000]);
  small.household.monthlyQualifyingRent = 8;
  assert.equal(result(small).credit("md-renters-credit"), 0);
  small.filingUnit.adults[0].annualQualifyingPension = 100;
  gap(small, /annualQualifyingPension/);
  const s = wages("US-MD", [40000]);
  s.household.monthlyQualifyingRent = 1000;
  gap(parseScenario(s), /mdRtcIncome/);
  const u = s.filingUnit;
  Object.assign(u.adults[0], { age: 52, legallyBlind: true });
  s.housingSubsidyStatus = "subsidized";
  gap(s, /mdRtcIncome/);
  Object.assign(u.adults[0], { age: 65, legallyBlind: false });
  s.housingSubsidyStatus = "unsubsidized";
  u.mdRtcEligible = false;
  assert.equal(result(s).credit("md-renters-credit"), 0);
  u.mdRtcEligible = true;
  gap(s, /mdRtcIncome/);
  assert.deepEqual(
    [0, 20909, 38890, 38891].map(income => {
      u.mdRtcIncome = income;
      return result(s).credit("md-renters-credit");
    }),
    md.renter,
  );
  u.mdRtcIncome = 0;
  s.household.monthlyQualifyingRent = 555;
  s.household.qualifyingRentMonths = 5;
  assert.equal(result(s).credit("md-renters-credit"), 0);
  s.household.qualifyingRentMonths = 6;
  s.housingSubsidyStatus = "subsidized";
  assert.equal(result(s).credit("md-renters-credit"), 500);
  delete u.mdRtcEligible;
  delete u.mdRtcIncome;
  s.seniorResidence = "launch-2026";
  u.adults[0].grossAnnualWages = 0;
  u.adults[0].age = 61;
  gap(s, /housingSubsidyStatus/);
  u.adults[0].age = 60;
  assert.equal(result(s).credit("md-renters-credit"), 0);
});
