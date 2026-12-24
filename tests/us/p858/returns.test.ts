import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const cents = (amount: number | null) => Number(amount?.toFixed(2));
function gap(s: UsScenario, path: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), path);
}
const ny = golden["US-NY"],
  pa = golden["US-PA"];
const noRent = { monthlyQualifyingRent: 0 };
const joint = "married-filing-jointly";
const view = viewSchema.parse({});
const retirement = (s: UsScenario, id: string) => fieldsFor("Retirement", s, view).find(f => f.id === id);
function filed(s: UsScenario, income: number) {
  const fixture = input(
    {
      id: "retirement",
      jurisdiction: s.home,
      income,
      wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
      status: s.filingUnit.filingStatus,
      expected: {},
      tax: 0,
      net: 0,
      tenure: s.tenure,
      homeValue: s.household.homeValue,
      ownerTax: s.homeOverrides?.annualPropertyBill,
    },
    year,
  );
  assert.equal(fixture.federal.pass, "final");
  return {
    ...fixture,
    federal: fixture.federal,
    filingUnit: s.filingUnit,
    elections: { ...fixture.elections, state: s.home === "US-PA" ? ("no-deduction" as const) : ("standard" as const) },
    pass: "final" as const,
    federalTaxSubtraction: 0,
  };
}
for (const code of ["US-NY", "US-PA"] as const) {
  const g = golden[code];
  const key = code === "US-NY" ? "nyPension" : "paPension";
  for (const [name, expected] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const s = profileScenario(profile, tenure, code);
        for (let n = 0; n < s.filingUnit.adults.length; n++) {
          const r = result(s);
          assert.equal(
            r.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
            expected[0],
          );
          assert.equal(cents(r.bar.tax.netYearlyTax), expected[tenure === "owner" ? 1 : 2]);
          assert.equal(r.tax("property"), tenure === "owner" ? g.bill : 0);
          assert.equal(r.income.elections.federal, "standard");
          s.filingUnit.adults.reverse();
        }
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = household(code, { wages: [50000], adultAge: 64, entries: noRent });
    const a = s.filingUnit.adults[0];
    const taxable = code === "US-NY" ? 42000 : 50000;
    assert.equal(base(s).taxableIncome, taxable);
    a.legallyBlind = true;
    assert.equal(cents(result(s).bar.tax.netYearlyTax), g.blind);
    a.januaryFirstBirthday = true;
    assert.equal(base(s).taxableIncome, taxable);
    a.januaryFirstBirthday = false;
    a.age = 65;
    for (const blind of [true, false]) {
      a.legallyBlind = blind;
      assert.equal(base(s).taxableIncome, taxable);
    }
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      status: joint,
      wages: [90000, 0],
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    const b = s.filingUnit.adults[1];
    Object.assign(b, { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let n = 0; n < 2; n++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, code === "US-NY" ? "itemized" : "no-deduction");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, cents(r.bar.tax.netYearlyTax)],
        g.itemized,
      );
      b.age = 65;
      assert.equal(base(s).taxableIncome, code === "US-NY" ? 48000 : 90000);
      b.age = 64;
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    for (const i of [0, 1]) {
      const s = household(code, { status: joint, wages: [80000, 0], adultAge: 68 });
      s.filingUnit.adults[i].claimableAsDependent = true;
      gap(s, /dependent/i);
    }
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { wages: [80000], adultAge: 70, tenure: "owner" });
    gap(parseScenario(s), /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).tax("property"), g.bill);
    const moved = { ...s, home: "US-TX" as const, homeOverrides: undefined };
    const away = calculateHousehold(moved, {
      ...year,
      jurisdictions: [...data(s).jurisdictions, ...data(moved).jurisdictions],
    }).results[0];
    assert.equal(away.tax.lines.find(l => l.id === "property")?.amount, g.bill);
    s.household.homeValue = 120000;
    gap(s, /annualPropertyBill/);
    const bill: NonNullable<UsScenario["homeOverrides"]> = { home: code, year: 2026, annualPropertyBill: 600 };
    s.homeOverrides = bill;
    assert.equal(result(s).tax("property"), 600);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 600);
    bill.propertyReliefAlreadyIncluded = false;
    gap(s, /annualPropertyBill/);
    for (const amount of [0, 15, 16]) {
      bill.annualPropertyBill = amount;
      if (amount === 16) gap(s, /annualPropertyBill/);
      else assert.equal(result(s).tax("property"), amount);
    }
    delete s.seniorResidence;
    delete s.homeOverrides;
    Object.assign(s.filingUnit.adults[0], { age: 40, legallyBlind: true });
    gap(s, /annualPropertyBill/);
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds`, () => {
    const s = household(code, { wages: [80000], adultAge: 68 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a.annualQualifyingPension = 45000;
    gap(parseScenario(s), new RegExp(key));
    s.seniorResidence = "launch-2026";
    assert.equal(base(s).adjustedGrossIncome, code === "US-NY" ? 105000 : 80000);
    a[key] = "railroad";
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a[key] = "unclassified";
    gap(s, new RegExp(key));
    delete s.seniorResidence;
    delete a[key];
    a.annualQualifyingPension = 100;
    s.tenure = "owner";
    s.homeOverrides = { home: code, year: 2026, annualPropertyBill: 15, propertyReliefAlreadyIncluded: false };
    gap(s, /annualPropertyBill/);
  });
  test(`${code} filed retirement`, () => {
    const s = household(code, { wages: [80000], adultAge: 70 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 1;
    assert.equal(covered(calculateStateBase(filed(s, 80001)))[0].adjustedGrossIncome, 80000);
    a.annualQualifyingPension = 30000;
    assert.equal(calculateStateBase(filed(s, 110000)).status, "incomplete");
    assert.equal(stateBaseCandidates(filed(s, 110000)).status, "incomplete");
    a[key] = "military";
    assert.equal(covered(calculateStateBase(filed(s, 110000)))[0].adjustedGrossIncome, 80000);
  });
  test(`${code} retirement editor`, () => {
    const s = household(code, { wages: [80000], adultAge: 59 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 25000;
    const field = retirement(s, `${key}-1`);
    assert.ok(field?.set);
    field.set("ordinary");
    if (code === "US-NY") {
      const amount = retirement(s, "nyAfterBirthday-1");
      assert.ok(amount?.set);
      amount.set("9100");
      gap(s, /nyDisabilityPay/);
      retirement(s, "disabilityLine1h-1")?.set?.("0");
      assert.equal(base(parseScenario(s)).subtractions, 9100);
      assert.throws(() => amount.set?.("25001"));
    }
    assert.equal(parseScenario(s).filingUnit.adults[0][key], "ordinary");
    retirement(s, "annualQualifyingPension-1")?.set?.("50000");
    field.set("military");
    assert.equal(a[key], undefined);
    assert.equal(a.nyAfterBirthday, undefined);
    retirement(s, `${key}-1`)?.set?.("military");
    retirement(s, "annualQualifyingPension-1")?.set?.("");
    assert.equal(a[key], undefined);
  });
}
test("NY pension and annuity limits", () => {
  const s = household("US-NY", { wages: [60000, 0], status: joint, adultAge: 58 });
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { annualQualifyingPension: 30000, nyPension: "ordinary" });
  gap(s, /nyDisabilityPay/);
  a.disabilityLine1h = 0;
  assert.equal(base(s).subtractions, ny.pensions[0]);
  for (const age of [59, 60]) {
    a.age = age;
    gap(s, /nyAfterBirthday/);
    a.annualQualifyingPension = 1;
    assert.equal(base(s).subtractions, 0);
    a.annualQualifyingPension = 30000;
    a.nyAfterBirthday = 9200;
    assert.equal(base(s).subtractions, ny.pensions[1]);
    a.nyAfterBirthday = 0;
    assert.equal(base(s).subtractions, 0);
    delete a.nyAfterBirthday;
  }
  a.januaryFirstBirthday = true;
  assert.equal(base(s).subtractions, ny.pensions[2]);
  Object.assign(b, { age: 62, nyPension: "ordinary", annualQualifyingPension: 15000 });
  gap(s, /nyDisabilityPay/);
  b.disabilityLine1h = 0;
  for (let i = 0; i < 2; i++) {
    assert.equal(base(s).subtractions, ny.pensions[3]);
    Object.assign(a, { socialSecurityBenefits: { gross: 30000, taxable: 5000, nontaxable: 25000 } });
    Object.assign(b, { railroadEquivalentBenefits: { gross: 10000, taxable: 1500, nontaxable: 8500 } });
    assert.equal(base(s).subtractions, ny.pensions[4]);
    a.nyPension = "exempt";
    assert.equal(base(s).subtractions, ny.pensions[5]);
    a.nyPension = "ineligible";
    assert.equal(base(s).subtractions, 21500);
    a.nyPension = "ordinary";
    delete a.socialSecurityBenefits;
    delete b.railroadEquivalentBenefits;
    s.filingUnit.adults.reverse();
  }
});
const property = (s: UsScenario) => result(s).credit("ny-real-property-credit");
test("NY IT-214 eligibility and tiers", () => {
  const s = household("US-NY", {
    wages: [3000],
    adultAge: 64,
    entries: { monthlyQualifyingRent: 450, qualifyingRentMonths: 12 },
  });
  Object.assign(s.filingUnit, { nyTaxableRental: true, nyResidenceMonths: 12, nyRealPropertyValue: 0 });
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  assert.equal(property(s), 75);
  a.januaryFirstBirthday = true;
  for (const [i, [limit, value]] of ny.it214.entries()) {
    a.grossAnnualWages = limit;
    assert.equal(property(s), value);
    a.grossAnnualWages++;
    assert.equal(property(s), ny.it214[i + 1]?.[1] ?? 0);
  }
  a.grossAnnualWages = 3000;
  s.household.monthlyQualifyingRent = 451;
  assert.equal(property(s), 0);
  s.household.monthlyQualifyingRent = 450;
  s.household.qualifyingRentMonths = 5;
  assert.equal(property(s), 0);
  s.household.qualifyingRentMonths = 6;
  assert.equal(property(s), 375);
  a.januaryFirstBirthday = false;
  s.filingUnit.dependents = [child(64, { relationship: "other", eligibleSsn: false, januaryFirstBirthday: true })];
  assert.equal(property(s), 375);
  s.filingUnit.dependents[0].otherDependentCreditEligible = false;
  assert.equal(property(s), 75);
  const j = household("US-NY", { wages: [3000, 0], status: joint, entries: { monthlyQualifyingRent: 400 } });
  Object.assign(j.filingUnit, { nyTaxableRental: true, nyResidenceMonths: 12, nyRealPropertyValue: 0 });
  Object.assign(j.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true });
  for (let i = 0; i < 2; i++) {
    assert.equal(property(j), 375);
    j.filingUnit.adults.reverse();
  }
  const o = household("US-NY", {
    wages: [6100],
    adultAge: 65,
    tenure: "owner",
    entries: { homeValue: 85000 },
    overrides: { annualPropertyBill: 275 },
  });
  Object.assign(o.filingUnit, { nyResidenceMonths: 12, nyRealPropertyValue: 85000 });
  assert.equal(property(o), 0);
  assert.ok(o.homeOverrides);
  o.homeOverrides.annualPropertyBill = 276;
  assert.equal(property(o), 300);
  o.household.homeValue = 85001;
  assert.equal(property(o), 0);
});
test("NY household and itemization", () => {
  const s = household("US-NY", { wages: [18000], adultAge: 70, entries: { monthlyQualifyingRent: 400 } });
  const a = s.filingUnit.adults[0];
  Object.assign(a, { nyPension: "ordinary", annualQualifyingPension: 10000 });
  assert.equal(property(s), 0);
  for (const status of ["single", joint] as const) {
    const x = household("US-NY", { wages: status === joint ? [22000, 0] : [18000], status, adultAge: 70 });
    const p = x.filingUnit.adults[0];
    Object.assign(p, { nyPension: "ordinary", annualQualifyingPension: 10000 });
    for (const over of [0, 1]) {
      assert.equal(result(x).credit("ny-household"), ny.household[(status === joint ? 2 : 0) + over]);
      p.annualQualifyingPension = 10001;
    }
  }
  const o = household("US-NY", {
    wages: [14000],
    adultAge: 70,
    tenure: "owner",
    entries: { homeValue: 85000, annualMortgageInterest: 9000 },
    overrides: { annualPropertyBill: 1000 },
  });
  Object.assign(o.filingUnit, { nyResidenceMonths: 12, nyRealPropertyValue: 85000 });
  assert.equal(result(o).income.elections.federal, "standard");
  assert.equal(base(o).returnLines.realEstateTaxDeduction, ny.propertyDeduction);
  const high = household("US-NY", {
    wages: [470000],
    adultAge: 70,
    tenure: "owner",
    entries: { annualMortgageInterest: 50000 },
    overrides: { annualPropertyBill: 1000 },
  });
  Object.assign(high.filingUnit.adults[0], { annualQualifyingPension: 20000, nyPension: "ordinary" });
  const lines = base(high).returnLines;
  assert.equal(lines.itemizedLine46, Math.round(lines.itemizedLine45 / 4));
  // Federal AGI crosses each worksheet boundary while state AGI stays at $125,000.
  for (const pension of [375000, 425000]) {
    Object.assign(high.filingUnit.adults[0], {
      grossAnnualWages: 125000,
      annualQualifyingPension: pension,
      nyPension: "exempt",
    });
    const itemized = base(high).returnLines;
    assert.equal(itemized.itemizedLine46, Math.round(Math.round(itemized.itemizedLine45 / 4) / 2));
  }
  Object.assign(high.filingUnit.adults[0], { grossAnnualWages: 500000, annualQualifyingPension: 50000 });
  const mid = base(high).returnLines;
  const quarter = Math.round(mid.itemizedLine45 / 4);
  assert.equal(mid.itemizedLine46, quarter + Math.round(quarter / 2));
});
const rebate = (s: UsScenario) => result(s).credit("pa-property-tax-rent-rebate");
type Claim = NonNullable<NonNullable<UsScenario["homeOverrides"]>["pa1000"]>;
const applicant = (claim: Claim, owner = false, age = 65) =>
  household("US-PA", {
    adultAge: age,
    wages: [8000],
    tenure: owner ? "owner" : "renter",
    overrides: { pa1000: claim, ...(owner && { annualPropertyBill: 6000 }) },
  });
test("PA retirement and split", () => {
  const s = household("US-PA", { wages: [6500, 0], status: joint, adultAge: 70, entries: noRent });
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, {
    annualQualifyingPension: 21000,
    paPension: "ordinary",
    socialSecurityBenefits: { gross: 20000, taxable: 5000, nontaxable: 15000 },
  });
  Object.assign(b, {
    annualQualifyingPension: 30000,
    paPension: "railroad",
    railroadEquivalentBenefits: { gross: 10000, taxable: 1000, nontaxable: 9000 },
  });
  for (let n = 0; n < 2; n++) {
    assert.equal(result(s).credit("pa-tax-forgiveness"), 200);
    b.paPension = "taxable";
    b.paLocalTaxablePension = 30000;
    assert.equal(result(s).credit("pa-tax-forgiveness"), 0);
    assert.equal(
      result(s).income.stateTaxes.reduce((t, v) => t + v.netIncomeTax, 0),
      1121,
    );
    delete b.paLocalTaxablePension;
    b.paPension = "railroad";
    s.filingUnit.adults.reverse();
  }
  b.paPension = "taxable";
  b.paLocalTaxablePension = 30000;
  const candidates = [...covered(stateBaseCandidates(filed(s, 63500)))];
  assert.equal(candidates[0].bases[0].taxableIncome, 36500);
  assert.deepEqual(
    candidates[1].bases.map(b => b.taxableIncome),
    pa.split,
  );
});
test("PA eligibility and line 13", () => {
  const claim = { householdIncomeLine13: 8000, qualifyingRentPaid: 5000, landlordPaidTaxOrPilt: true };
  const s = applicant({ ...claim, widowedDuringYear: false, permanentlyDisabledUnableToWork: false }, false, 64);
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  assert.equal(rebate(s), 0);
  a.age = 65;
  assert.equal(rebate(s), 1000);
  for (const [key, age] of [
    ["widowedDuringYear", 50],
    ["permanentlyDisabledUnableToWork", 18],
  ] as const) {
    for (const delta of [-1, 0])
      assert.equal(
        rebate(
          applicant(
            { ...claim, permanentlyDisabledUnableToWork: false, widowedDuringYear: false, [key]: true },
            false,
            age + delta,
          ),
        ),
        delta ? 0 : 1000,
      );
  }
  const j = household("US-PA", { wages: [8000, 0], status: joint, overrides: { pa1000: claim } });
  j.filingUnit.adults[1].age = 65;
  assert.equal(rebate(j), 1000);
  j.filingUnit.adults.reverse();
  assert.equal(rebate(j), 1000);
  const old = household("US-PA", { wages: [12000], adultAge: 65 });
  gap(parseScenario(old), /householdIncomeLine13/);
  old.filingUnit.adults[0].age = 55;
  gap(old, /widowedDuringYear/);
  old.filingUnit.adults[0].legallyBlind = true;
  gap(old, /permanentlyDisabledUnableToWork/);
  old.filingUnit.adults[0].grossAnnualWages = 50081;
  assert.equal(rebate(old), 0);
  const launch = household("US-PA", { wages: [0], adultAge: 70 });
  launch.seniorResidence = "launch-2026";
  Object.assign(launch.filingUnit.adults[0], {
    annualQualifyingPension: 10000,
    railroadEquivalentBenefits: { gross: 20000, taxable: 0, nontaxable: 13400 },
  });
  assert.equal(rebate(launch), 770);
  launch.household.monthlyQualifyingRent = 600;
  gap(launch, /householdIncomeLine13/);
});
test("PA rebate tiers", () => {
  for (const [i, [limit, amount]] of pa.rebate.entries()) {
    for (const delta of [0, 0.01]) {
      assert.equal(
        rebate(
          applicant({ householdIncomeLine13: limit + delta, qualifyingRentPaid: 6000, landlordPaidTaxOrPilt: true }),
        ),
        delta ? (pa.rebate[i + 1]?.[1] ?? 0) : amount,
      );
    }
  }
});
test("PA rebate payments and supplement", () => {
  const rent = (payment?: number, landlord?: boolean) =>
    applicant({ householdIncomeLine13: 8000, qualifyingRentPaid: payment, landlordPaidTaxOrPilt: landlord });
  assert.equal(rebate(rent(100.03, true)), pa.payments[0]);
  assert.equal(rebate(rent(0)), 0);
  assert.equal(rebate(rent(5000, false)), 0);
  gap(rent(5000), /landlordPaidTaxOrPilt/);
  gap(rent(undefined, true), /qualifyingRentPaid/);
  const owner = (income: number, tax: number, city?: boolean) =>
    applicant({ householdIncomeLine13: income, qualifyingPropertyTaxPaid: tax, supplementalCityResident: city }, true);
  assert.equal(rebate(owner(33390, 5008.5, false)), pa.payments[1]);
  assert.equal(rebate(owner(33390, 5008.51)), pa.payments[2]);
  assert.equal(rebate(owner(33390, 500, true)), pa.payments[3]);
  assert.equal(rebate(owner(33390.01, 500, true)), 380);
  assert.equal(rebate(owner(8000, 6000)), pa.payments[4]);
  assert.equal(rebate(owner(8000, 100)), 100);
  gap(owner(33390, 5008.5), /supplementalCityResident/);
});
test("PA claim editor", () => {
  const s = household("US-PA", { wages: [8000], adultAge: 65 });
  const set = (id: string, value: string) => {
    const f = fieldsFor("Home", s, view).find(f => f.id === id);
    assert.ok(f?.set, id);
    f.set(value);
  };
  set("householdIncomeLine13", "8900.01");
  set("qualifyingRentPaid", "5000");
  set("landlordPaidTaxOrPilt", "true");
  assert.equal(rebate(parseScenario(s)), 770);
  set("tenure", "owner");
  assert.equal(s.homeOverrides?.pa1000?.qualifyingRentPaid, undefined);
  set("annualPropertyBill", "800");
  set("supplementalCityResident", "true");
  assert.equal(rebate(parseScenario(s)), 800);
});
