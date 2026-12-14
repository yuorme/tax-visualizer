import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
function gap(s: UsScenario, expected: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), expected);
}
function single(home: UsScenario["home"], wage: number, age = 65) {
  return household(home, { wages: [wage], adultAge: age });
}
const az = golden["US-AZ"],
  id = golden["US-ID"],
  nm = golden["US-NM"];
for (const code of ["US-AZ", "US-ID", "US-NM"] as const) {
  const g = golden[code];
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax, values[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : code === "US-ID" ? 500 : 1600);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = single(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    assert.equal(base(s).taxableIncome, 33900);
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax, g.blind);
    assert.equal(base(s).deduction, code === "US-AZ" ? 16100 : 18150);
    a.januaryFirstBirthday = true;
    const both = base(s);
    assert.equal(both.exemptions, code === "US-AZ" ? 3600 : 0);
    assert.equal(both.deduction, code === "US-AZ" ? 16100 : code === "US-ID" ? 26200 : 20200);
    a.age = 65;
    a.januaryFirstBirthday = false;
    assert.equal(base(s).taxableIncome, both.taxableIncome);
    a.legallyBlind = false;
    assert.equal(base(s).taxableIncome, code === "US-AZ" ? 25800 : code === "US-ID" ? 25850 : 31850);
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, "itemized");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, r.bar.tax.netYearlyTax],
        g.itemized,
      );
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    const s = single(code, 50000);
    s.filingUnit.adults[0].claimableAsDependent = true;
    gap(s, /claimableAsDependent|dependent/i);
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { wages: [60000], adultAge: 70, tenure: "owner" });
    gap(s, /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    s.household.homeValue = 100000;
    gap(s, /annualPropertyBill/);
    const bill: NonNullable<UsScenario["homeOverrides"]> = {
      home: code,
      year: 2026,
      annualPropertyBill: 750,
      propertyReliefAlreadyIncluded: false,
    };
    s.homeOverrides = bill;
    gap(s, /annualPropertyBill/);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = false;
    bill.annualPropertyBill = 0;
    assert.equal(result(s).tax("property"), 0);
    bill.annualPropertyBill = 15;
    assert.equal(result(s).tax("property"), 15);
    delete s.seniorResidence;
    delete s.homeOverrides;
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds`, () => {
    const s = single(code, 80000, 70);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, code === "US-AZ" ? 74406 : 80100);
    a.annualQualifyingPension = 20000;
    gap(s, /annualQualifyingPension/);
    const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
    const field = fields.find(f => f.id === `${code.slice(3).toLowerCase()}Pension-1`);
    assert.ok(field?.set);
    field.set("ordinary");
    const ordinary = base(parseScenario(s)).subtractions;
    field.set("railroad");
    assert.equal(base(s).subtractions - ordinary, 20000);
    fields.find(f => f.id === "annualQualifyingPension-1")?.set?.("");
    assert.equal(a.annualQualifyingPension, undefined);
    assert.equal(a.azPension ?? a.idPension ?? a.nmPension, undefined);
  });
}

test("AZ retirement and family limits", () => {
  const s = household("US-AZ", { wages: [20000, 0], status: "married-filing-jointly", adultAge: 65 });
  for (const a of s.filingUnit.adults)
    Object.assign(a, { annualQualifyingPension: 5000, azPension: "public", legallyBlind: true });
  const [a, b] = s.filingUnit.adults;
  a.socialSecurityBenefits = { gross: 40000, taxable: 5000, nontaxable: 35000 };
  b.railroadEquivalentBenefits = { gross: 10000, taxable: 1500, nontaxable: 8500 };
  assert.equal(base(s).subtractions, 12000 + 6500 + az.public);
  assert.equal(base(s).exemptions, 7200);
  b.azPension = "military";
  assert.equal(base(s).subtractions, 12000 + 6500 + 7500);
  const singleTax = single("US-AZ", 16000);
  assert.equal(result(singleTax).line("credit:az-family-income-credit:entitlement"), 40);
  assert.equal(result(singleTax).credit("az-family-income-credit"), 0);
  singleTax.filingUnit.adults[0].grossAnnualWages++;
  assert.equal(result(singleTax).line("credit:az-family-income-credit:entitlement"), 0);
  for (const wage of [12500, 12501]) {
    singleTax.filingUnit.adults[0].grossAnnualWages = wage;
    assert.equal(result(singleTax).credit("az-increased-excise-credit"), wage === 12500 ? 25 : 0);
  }
});

test("AZ property credit bands and eligibility", () => {
  const s = single("US-AZ", 0, 64);
  const unit = s.filingUnit;
  const a = unit.adults[0];
  a.januaryFirstBirthday = true;
  a.socialSecurityBenefits = { gross: 20000, taxable: 0, nontaxable: 20000 };
  gap(s, /azPtcHouseholdIncome/);
  unit.azPtcHouseholdIncome = 0;
  gap(s, /azForm201/);
  unit.azForm201 = 600;
  const credit = () => result(s).credit("az-property-refund");
  unit.azPtcHouseholdIncome = 4000;
  gap(s, /azSharedHome/);
  unit.azSharedHome = true;
  assert.ok(credit() > 0);
  s.household.qualifyingRentMonths = 11;
  assert.equal(credit(), 0);
  s.household.qualifyingRentMonths = 12;
  unit.azSharedHome = false;
  for (const [i, value] of [1750, 1751, 3750, 3751].entries()) {
    unit.azPtcHouseholdIncome = value;
    assert.equal(credit(), az.ptc[i]);
  }
  delete unit.azPtcHouseholdIncome;
  s.seniorResidence = "launch-2026";
  assert.equal(credit(), 502);
  delete s.seniorResidence;
  a.januaryFirstBirthday = false;
  a.legallyBlind = true;
  unit.azPtcHouseholdIncome = 0;
  gap(s, /azTitleXvi/);
  unit.azTitleXvi = false;
  assert.equal(credit(), 0);
  unit.azTitleXvi = true;
  unit.azForm201 = 100;
  assert.equal(credit(), 100);
  const owner = household("US-AZ", {
    status: "married-filing-jointly",
    wages: [0, 0],
    tenure: "owner",
    overrides: { annualPropertyBill: 300 },
  });
  owner.filingUnit.adults[1].age = 65;
  for (const [income, expected] of [
    [2500, 300],
    [5500, 56],
    [5501, 0],
  ]) {
    owner.filingUnit.azPtcHouseholdIncome = income;
    assert.equal(result(owner).credit("az-property-refund"), expected);
  }
});

test("ID deduction elections and food", () => {
  for (const [age, wages, blind, charge] of [
    [64, 16100, true, 10],
    [65, 18149, false, 0],
    [65, 18150, false, 10],
    [65, 0, false, 0],
  ] as const) {
    const s = single("US-ID", wages, age);
    s.filingUnit.adults[0].legallyBlind = blind;
    const r = result(s);
    assert.equal(r.line("id-permanent-building-fund"), charge);
    assert.equal(r.credit("id-food-credit"), id.food);
  }
  const s = single("US-ID", 120000);
  s.household.annualCharitableGifts = 17000;
  const r = result(s);
  assert.match(r.income.elections.federal, /^itemized/);
  assert.equal(r.income.elections.state, "standard");
  assert.equal(base(s).deduction, 18150 + 3300);
});

test("ID retirement recipients and cap", () => {
  const s = single("US-ID", 40000, 61);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = id.public;
  a.idPension = "public-disabled";
  assert.equal(base(s).subtractions, 0);
  a.age = 62;
  assert.equal(base(s).subtractions, id.public);
  a.idPension = "public";
  a.age = 64;
  a.januaryFirstBirthday = true;
  assert.equal(base(s).subtractions, 0);
  a.age = 65;
  a.annualQualifyingPension = 60000;
  assert.equal(base(s).subtractions, id.caps[0]);
  a.age = 45;
  a.idPension = "military-qualified";
  assert.equal(base(s).subtractions, id.caps[0]);
  a.idPension = "military";
  assert.equal(base(s).subtractions, 0);
  a.age = 62;
  assert.equal(base(s).subtractions, id.caps[0]);
  const joint = household("US-ID", { wages: [40000, 0], status: "married-filing-jointly", adultAge: 65 });
  const [first, second] = joint.filingUnit.adults;
  for (const person of joint.filingUnit.adults)
    Object.assign(person, { annualQualifyingPension: 40000, idPension: "public" });
  first.socialSecurityBenefits = { gross: 24000, taxable: 15000, nontaxable: 5000 };
  second.railroadEquivalentBenefits = { gross: 5000, taxable: 4000, nontaxable: 1000 };
  assert.equal(base(joint).subtractions, id.caps[1] - 25000 + 19000);
  second.age = 60;
  assert.equal(base(joint).subtractions, 59000);
  delete first.socialSecurityBenefits.nontaxable;
  assert.equal(base(joint).subtractions, 59000);
  first.annualQualifyingPension = 60000;
  gap(joint, /Box 5/);
});

test("NM PIT-ADJ bands and benefits", () => {
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    const joint = status === "married-filing-jointly";
    const alone = status === "single";
    for (const [i, wage] of (alone ? [18000, 18001, 28500, 28501] : [30000, 30001, 51000, 51001]).entries()) {
      const s = household("US-NM", {
        status,
        wages: joint ? [wage, 0] : [wage],
        adultAge: 65,
        dependents: !alone && !joint ? [child(8)] : [],
      });
      s.filingUnit.nmPitRc = { additionalHouseholdIncome: 40000 };
      s.filingUnit.adults[0].legallyBlind = true;
      const b = base(s);
      assert.equal(b.exemptions - b.returnLines.lowMiddleExemption, (joint ? 2 : 1) * nm.exemptions[i]);
    }
    const limit = alone ? 100000 : 150000;
    for (const over of [0, 1]) {
      const wage = limit - 12000 + over;
      const s = household("US-NM", {
        status,
        wages: joint ? [wage, 0] : [wage],
        adultAge: 65,
        dependents: !alone && !joint ? [child(8)] : [],
      });
      const a = s.filingUnit.adults.at(-1);
      assert.ok(a);
      a.socialSecurityBenefits = { gross: 12000, taxable: 10000, nontaxable: 2000 };
      a.railroadEquivalentBenefits = { gross: 3000, taxable: 2000, nontaxable: 1000 };
      assert.equal(base(s).subtractions, over ? 2000 : 12000);
    }
  }
  const s = single("US-NM", 20000, 64);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 30000 };
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(base(s).exemptions, 2500);
  s.filingUnit.adults[0].legallyBlind = true;
  assert.equal(base(s).exemptions, 8500);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 40000, nmPension: "military" });
  assert.equal(base(s).subtractions, 30000);
});

test("NM centenarian income and allocation", () => {
  const solo = single("US-NM", 120000, 100);
  assert.equal(base(solo).taxableIncome, 0);
  solo.household.annualUnreimbursedMedical = 28000;
  assert.equal(result(solo).credit("nm-senior-medical-credit"), nm.medical[1]);
  const s = household("US-NM", { status: "married-filing-jointly", wages: [85000, 5000], adultAge: 99 });
  s.filingUnit.adults[1].age = 100;
  gap(s, /nmCommunityIncome/);
  s.filingUnit.adults[0].age = 100;
  assert.equal(base(s).taxableIncome, 0);
});

test("NM medical exemption and credit", () => {
  const s = household("US-NM", {
    status: "married-filing-jointly",
    wages: [80000, 0],
    entries: { annualUnreimbursedMedical: 26999 },
  });
  const [worker, spouse] = s.filingUnit.adults;
  worker.annualHealthPremium = 1000;
  worker.healthPremiumTreatment = "after-tax";
  spouse.age = 65;
  const credit = () => result(s).credit("nm-senior-medical-credit");
  assert.equal(credit(), 0);
  s.household.annualUnreimbursedMedical = 27000;
  assert.equal(credit(), nm.medical[1]);
  assert.equal(base(s).exemptions, nm.medical[0]);
  worker.healthPremiumTreatment = "section125";
  assert.equal(credit(), 0);
  s.household.annualUnreimbursedMedical = 50000;
  s.filingUnit.adults.reverse();
  assert.equal(base(s).election, "itemized");
  assert.equal(credit(), nm.medical[1]);
  spouse.age = 64;
  spouse.januaryFirstBirthday = true;
  assert.equal(credit(), 0);
});

test("NM PIT-RC counts and receipts", () => {
  const s = single("US-NM", 0, 40);
  s.household.monthlyQualifyingRent = 800;
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  gap(s, /additionalHouseholdIncome/);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  const credit = () => result(s).credit("nm-low-income-comprehensive-rebate");
  assert.equal(credit(), nm.comprehensive[0]);
  a.legallyBlind = false;
  a.age = 65;
  assert.equal(credit(), nm.comprehensive[1]);
  a.legallyBlind = true;
  assert.equal(credit(), nm.comprehensive[2]);
  const couple = household("US-NM", {
    status: "married-filing-jointly",
    wages: [0, 0],
    adultAge: 65,
    entries: { monthlyQualifyingRent: 800 },
  });
  couple.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  for (const spouse of couple.filingUnit.adults) spouse.legallyBlind = true;
  assert.equal(result(couple).credit("nm-low-income-comprehensive-rebate"), nm.comprehensive[3]);
  a.socialSecurityBenefits = { gross: 30000, taxable: 0, nontaxable: 30000 };
  a.railroadEquivalentBenefits = { gross: 6000, taxable: 0, nontaxable: 6000 };
  assert.ok(credit() > 0);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 1;
  assert.equal(credit(), 0);
});

test("NM rebate bands and tenure", () => {
  const s = single("US-NM", 0);
  const unit = s.filingUnit;
  const credit = () => result(s).credit("nm-senior-property-rebate");
  unit.nmPitRc = { additionalHouseholdIncome: 0 };
  gap(s, /monthlyQualifyingRent/);
  s.household.monthlyQualifyingRent = 1000;
  assert.equal(credit(), nm.property[0]);
  s.household.monthlyQualifyingRent = 1025;
  s.household.qualifyingRentMonths = 1;
  gap(s, /monthlyQualifyingRent/);
  unit.nmPitRcRent = 2000;
  assert.equal(credit(), 100);
  delete unit.nmPitRcRent;
  s.housingSubsidyStatus = "unsubsidized";
  for (const [income, expected] of [
    [1000, 42],
    [1001, 37],
    [8000, 7],
    [8001, 2],
    [9001, 0],
  ]) {
    unit.nmPitRc.additionalHouseholdIncome = income;
    assert.equal(credit(), expected);
  }
  const owner = household("US-NM", {
    wages: [0],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: 360 },
  });
  const u = owner.filingUnit;
  u.nmPitRc = { additionalHouseholdIncome: 16000 };
  gap(owner, /nmRebateCounty/);
  u.nmRebateCounty = false;
  assert.equal(result(owner).credit("nm-senior-property-rebate"), nm.property[1]);
  u.nmPitRc.additionalHouseholdIncome = 16001;
  assert.equal(result(owner).credit("nm-senior-property-rebate"), 0);
  u.nmRebateCounty = true;
  owner.homeOverrides = { year: 2026, home: "US-NM", annualPropertyBill: 1000 };
  u.nmPitRc.additionalHouseholdIncome = 8000;
  assert.equal(result(owner).credit("nm-county-low-income-property-rebate"), nm.property[2]);
  assert.equal(result(owner).credit("nm-senior-property-rebate"), 250);
  u.nmPitRc.additionalHouseholdIncome = 24001;
  assert.equal(result(owner).credit("nm-county-low-income-property-rebate"), 0);
});
