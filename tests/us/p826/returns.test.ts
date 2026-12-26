import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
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
    if (code === "US-AZ") s.filingUnit.azSharedHome = false;
    if (code === "US-ID") s.filingUnit.adults[0].idFoodMonths = 12;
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
    if (code === "US-AZ") s.filingUnit.azPtcHouseholdIncome = 90000;
    if (code === "US-ID") for (const adult of s.filingUnit.adults) adult.idFoodMonths = 12;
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
    if (code === "US-NM") s.nmCoveredQuarters = { "adult-0": 4 };
    if (code === "US-ID") s.filingUnit.adults[0].idFoodMonths = 12;
    if (code === "US-AZ") s.filingUnit.azSharedHome = false;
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
    if (code === "US-AZ") s.filingUnit.azSharedHome = false;
    const a = s.filingUnit.adults[0];
    if (code === "US-ID") a.idFoodMonths = 12;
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
  s.filingUnit.azPtcHouseholdIncome = 30000;
  const [a, b] = s.filingUnit.adults;
  a.socialSecurityBenefits = { gross: 40000, taxable: 5000, nontaxable: 35000 };
  b.railroadEquivalentBenefits = { gross: 10000, taxable: 1500, nontaxable: 8500 };
  assert.equal(base(s).subtractions, 12000 + 6500 + az.public);
  assert.equal(base(s).exemptions, 7200);
  b.azPension = "military";
  assert.equal(base(s).subtractions, 12000 + 6500 + 7500);
  const singleTax = single("US-AZ", 16000);
  singleTax.filingUnit.azSharedHome = false;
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
    s.filingUnit.adults[0].idFoodMonths = 12;
    s.filingUnit.adults[0].legallyBlind = blind;
    const r = result(s);
    assert.equal(r.line("id-permanent-building-fund"), charge);
    assert.equal(r.credit("id-food-credit"), id.food);
  }
  const s = single("US-ID", 120000);
  s.filingUnit.adults[0].idFoodMonths = 12;
  s.household.annualCharitableGifts = 17000;
  const r = result(s);
  assert.match(r.income.elections.federal, /^itemized/);
  assert.equal(r.income.elections.state, "standard");
  assert.equal(base(s).deduction, 18150 + 3300);
});

test("ID retirement recipients and cap", () => {
  const s = single("US-ID", 40000, 61);
  const a = s.filingUnit.adults[0];
  a.idFoodMonths = 12;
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
    Object.assign(person, { annualQualifyingPension: 40000, idPension: "public", idFoodMonths: 12 });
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
  solo.filingUnit.nmMedical = 28000;
  assert.equal(result(solo).credit("nm-senior-medical-credit"), nm.medical[1]);
  const s = household("US-NM", { status: "married-filing-jointly", wages: [85000, 5000], adultAge: 99 });
  s.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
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
  s.filingUnit.nmMedical = 26999;
  const credit = () => result(s).credit("nm-senior-medical-credit");
  assert.equal(credit(), 0);
  s.household.annualUnreimbursedMedical = 27000;
  s.filingUnit.nmMedical = 27000;
  assert.equal(credit(), nm.medical[1]);
  assert.equal(base(s).exemptions, nm.medical[0]);
  worker.healthPremiumTreatment = "section125";
  assert.equal(credit(), 0);
  s.household.annualUnreimbursedMedical = 50000;
  s.filingUnit.nmMedical = 50000;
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
  s.filingUnit.nmPitRc = { pensionBasis: 0 };
  gap(s, /additionalHouseholdIncome/);
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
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
  couple.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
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
  unit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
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
  u.nmPitRc = { additionalHouseholdIncome: 16000, pensionBasis: 0 };
  assert.equal(result(owner).credit("nm-county-low-income-property-rebate"), 198 * (1073006 / 2125498));
  u.nmRebateCounty = false;
  assert.equal(result(owner).credit("nm-senior-property-rebate"), nm.property[1]);
  assert.equal(result(owner).credit("nm-county-low-income-property-rebate"), nm.outsideCounty);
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

// Re-enter through filed federal lines, independent of the household's preliminary and final election search.
function filed(s: UsScenario, change?: (unit: UsScenario["filingUnit"]) => void) {
  const { income, bar } = result(s);
  const { quantities } = calculateHousehold(s, data(s));
  assert.ok(quantities.workers.status === "complete");
  const filingUnit = structuredClone(s.filingUnit);
  change?.(filingUnit);
  const input = {
    data: data(s).jurisdictions[0],
    filingUnit,
    quantities,
    workers: quantities.workers.value,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    federalTaxSubtraction: 0,
  };
  const bases = calculateStateBase(input, {
    federalData: year.federal,
    itemizedIncomeOrSalesTax: income.estimatedStateLocalIncomeTaxPaid.value,
  });
  if (bases.status === "incomplete") return bases;
  const base = bases.value[0];
  const schedule = calculateStateSchedule({ ...input, base });
  assert.ok(schedule.status === "complete");
  return createStateCreditCalculator({ federalData: year.federal })({ ...input, base, schedule: schedule.value });
}
function annual(s: UsScenario, expected: number) {
  const r = result(s);
  assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), expected.toFixed(2));
  const again = filed(s);
  assert.ok(again.status === "complete", JSON.stringify(again.status === "incomplete" && again.gaps));
  assert.equal(again.value.netIncomeTax, r.income.stateTaxes[0].netIncomeTax);
  return r;
}
function missing(s: UsScenario, remove: (unit: UsScenario["filingUnit"]) => void, expected: RegExp) {
  const direct = filed(s, remove);
  const saved = structuredClone(s);
  remove(saved.filingUnit);
  gap(saved, expected);
  assert.equal(direct.status, "incomplete");
  assert.match(JSON.stringify(direct.gaps), expected);
}
test("AZ saved line 10 allows capital losses", () => {
  const s = single("US-AZ", 4000, 70);
  Object.assign(s.filingUnit, { azSharedHome: false, azPtcHouseholdIncome: 3500, azForm201: 600 });
  assert.equal(annual(s, az.loss).credit("az-property-refund"), 100);
  missing(s, u => delete u.azPtcHouseholdIncome, /azPtcHouseholdIncome/);
  s.filingUnit.adults[0].grossAnnualWages = 5250;
  delete s.filingUnit.azPtcHouseholdIncome;
  gap(s, /azPtcHouseholdIncome/);
  s.filingUnit.adults[0].grossAnnualWages++;
  assert.equal(result(s).credit("az-property-refund"), 0);
});
test("AZ SSI before age 65 without blindness", () => {
  const s = single("US-AZ", 0, 60);
  Object.assign(s.filingUnit, { azPtcHouseholdIncome: 0, azForm201: 600 });
  gap(s, /azTitleXvi/);
  const fields = fieldsFor("Home", s, viewSchema.parse({}));
  for (const id of ["azTitleXvi", "azSharedHome", "azForm201", "azPtcHouseholdIncome"])
    assert.ok(fields.find(f => f.id === id)?.set, id);
  fields.find(f => f.id === "azTitleXvi")?.set?.("true");
  annual(s, az.ssi);
  missing(s, u => delete u.azTitleXvi, /azTitleXvi/);
  s.filingUnit.azTitleXvi = false;
  annual(s, az.zero);
  delete s.filingUnit.azTitleXvi;
  s.filingUnit.azPtcHouseholdIncome = 5501;
  annual(s, az.zero);
});
test("AZ zero Form 201 and zero owner payment bypass unresolved claim facts", () => {
  const renter = single("US-AZ", 0, 70);
  renter.filingUnit.azForm201 = 0;
  const owner = household("US-AZ", { adultAge: 70, wages: [0], tenure: "owner", overrides: { annualPropertyBill: 0 } });
  for (const s of [renter, owner]) {
    assert.equal(annual(s, az.zero).credit("az-property-refund"), 0);
    // A zero payment establishes the result before looking up any unresolved income band.
    const copy = structuredClone(data(s));
    const credits = copy.jurisdictions[0].housingCredits;
    assert.ok(credits.status === "available");
    const claim = credits.programs.find(p => p.id === "az-property-refund");
    assert.ok(claim);
    delete claim.params.awards;
    assert.equal(complete(s, copy).credit("az-property-refund"), 0);
  }
});
test("AZ home sharing compares applied line 15 awards", () => {
  const s = single("US-AZ", 0);
  for (const [i, [income, paid]] of [
    [1751, 100],
    [3500, 1],
  ].entries()) {
    Object.assign(s.filingUnit, { azPtcHouseholdIncome: income, azForm201: paid });
    assert.equal(annual(s, az.capped[i]).credit("az-property-refund"), paid);
  }
  s.filingUnit.azForm201 = 600;
  gap(s, /azSharedHome/);
  s.filingUnit.azSharedHome = false;
  missing(s, u => delete u.azSharedHome, /azSharedHome/);
});
for (const code of ["US-AZ", "US-NM"] as const)
  test(`${code} manufactured home adds qualifying lot rent once`, () => {
    const s = household(code, { adultAge: 70, wages: [0], tenure: "owner", overrides: { annualPropertyBill: 100 } });
    const arizona = code === "US-AZ";
    const key = arizona ? "azLotForm201" : "nmLotRent";
    if (arizona) s.filingUnit.azPtcHouseholdIncome = 0;
    else {
      s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 0 };
      s.filingUnit.nmRebateCounty = false;
    }
    const f = fieldsFor("Home", s, viewSchema.parse({})).find(x => x.id === key);
    assert.ok(f?.set);
    f.set(arizona ? "300" : "4000");
    const credit = arizona ? "az-property-refund" : "nm-senior-property-rebate";
    assert.equal(annual(s, arizona ? az.lot : nm.lot).credit(credit), arizona ? 400 : 250);
    f.set("1000");
    assert.equal(result(s).credit(credit), arizona ? 502 : 140);
    f.set("");
    assert.equal(result(s).credit(credit), arizona ? 100 : 80);
  });
function idJoint(wage: number) {
  const s = household("US-ID", { wages: [wage, 0], status: "married-filing-jointly", adultAge: 70 });
  for (const a of s.filingUnit.adults) a.idFoodMonths = 12;
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 80000, idPension: "public" });
  return s;
}
test("ID 39R lines 7 and 8b use separate railroad amounts", () => {
  for (const [i, [wage, taxable]] of [
    [85000, 10000],
    [80000, 5000],
  ].entries()) {
    const s = idJoint(wage);
    const b = s.filingUnit.adults[1];
    Object.assign(b, {
      annualQualifyingPension: taxable,
      idPension: "railroad",
      idRailroadNet: 20000,
      idRailroadDisabilityWages: 0,
    });
    const [subtraction, total] = id.railroad[i];
    assert.equal(annual(s, total).income.stateReturn.bases[0].subtractions, subtraction);
    missing(s, u => delete u.adults[1].idRailroadNet, /idRailroadNet/);
    b.railroadEquivalentBenefits = { gross: 10000, taxable: 4000, nontaxable: 1000 };
    assert.equal(base(s).subtractions, subtraction - 1000);
    s.filingUnit.adults.reverse();
    assert.equal(base(s).subtractions, subtraction - 1000);
    b.annualQualifyingPension = 0;
    assert.equal(base(s).subtractions, 74736 - 20000 - 5000 + 4000);
    b.annualQualifyingPension = taxable;
    delete b.idRailroadNet;
    s.filingUnit.adults[1].idPension = "ordinary";
    assert.equal(base(s).subtractions, taxable + 4000);
  }
});
test("ID Box 5 and missing annuity compare the priced bounds", () => {
  const s = idJoint(80000);
  const [a, b] = s.filingUnit.adults;
  b.socialSecurityBenefits = { gross: 11, taxable: 9 };
  annual(s, id.box5);
  for (const nontaxable of [1, 2]) {
    b.socialSecurityBenefits.nontaxable = nontaxable;
    annual(s, id.box5);
  }
  b.socialSecurityBenefits = { gross: 20000, taxable: 9000, nontaxable: 1000 };
  gap(s, /statutory limit on combined Box 5/);
  // A filed $9,000 needs at least $10,588.24 net before rounding. Omission still spans the 39R limit.
  b.socialSecurityBenefits.nontaxable = 1588.24;
  missing(
    s,
    u => {
      if (u.adults[1].socialSecurityBenefits) delete u.adults[1].socialSecurityBenefits.nontaxable;
    },
    /Box 5/,
  );
  delete b.socialSecurityBenefits;
  Object.assign(b, { annualQualifyingPension: 5000, idPension: "railroad" });
  a.annualQualifyingPension = 100;
  assert.ok(result(s).bar.tax.eligibleForRanking);
  a.annualQualifyingPension = 80000;
  b.socialSecurityBenefits = { gross: 80000, taxable: 60000, nontaxable: 20000 };
  assert.equal(base(s).subtractions, 65000);
});
test("ID food worksheet excludes SNAP months for filers and nonfilers", () => {
  const s = single("US-ID", 0, 70);
  gap(s, /idFoodMonths/);
  for (const [i, months] of [0, 6, 12].entries()) {
    s.filingUnit.adults[0].idFoodMonths = months;
    annual(s, id.snap[i]);
  }
  missing(s, u => delete u.adults[0].idFoodMonths, /idFoodMonths/);
  s.filingUnit.adults[0].grossAnnualWages = 60000;
  s.filingUnit.adults[0].idFoodMonths = 0;
  assert.equal(result(s).credit("id-food-credit"), 0);
  const joint = idJoint(80000);
  missing(joint, u => delete u.adults[1].idFoodMonths, /idFoodMonths/);
  joint.filingUnit.adults[1].idFoodMonths = 0;
  joint.filingUnit.dependents = [child(8)];
  gap(joint, /idFoodMonths/);
  joint.filingUnit.dependents[0].idFoodMonths = 6;
  assert.equal(result(joint).credit("id-food-credit"), 233);
  joint.seniorResidence = "launch-2026";
  delete joint.filingUnit.dependents[0].idFoodMonths;
  assert.equal(result(joint).credit("id-food-credit"), 310);
});
test("NM guide dog stays on Schedule A only", () => {
  const s = single("US-NM", 120000, 70);
  s.filingUnit.adults[0].legallyBlind = true;
  s.household.annualUnreimbursedMedical = 28000;
  gap(s, /nmMedical/);
  s.filingUnit.nmMedical = 27000;
  const r = annual(s, nm.guideDog[2]);
  assert.equal(r.income.stateReturn.bases[0].returnLines.seniorMedicalExemption ?? 0, nm.guideDog[0]);
  assert.equal(r.credit("nm-senior-medical-credit"), nm.guideDog[1]);
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, 4405);
  assert.equal(r.income.federal.deduction, 23405);
  missing(s, u => delete u.nmMedical, /nmMedical/);
  s.filingUnit.nmMedical = 28000;
  annual(s, 25854);
  s.filingUnit.adults[0].age = 100;
  missing(s, u => delete u.nmMedical, /nmMedical/);
  delete s.filingUnit.nmMedical;
  s.household.annualUnreimbursedMedical = 0;
  s.filingUnit.adults[0].annualHealthPremium = 28000;
  s.filingUnit.adults[0].healthPremiumTreatment = "after-tax";
  assert.equal(result(s).credit("nm-senior-medical-credit"), 2800);
});
test("NM PIT-RC gross pension receipts reach all rebate lines", () => {
  const s = single("US-NM", 0);
  s.household.monthlyQualifyingRent = 1000;
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 14000, nmPension: "ordinary" });
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 3000 };
  const r = annual(s, nm.basis[2]);
  assert.equal(r.credit("nm-low-income-comprehensive-rebate"), nm.basis[0]);
  assert.equal(r.credit("nm-senior-property-rebate"), nm.basis[1]);
  missing(
    s,
    u => {
      if (u.nmPitRc) delete u.nmPitRc.pensionBasis;
    },
    /pensionBasis/,
  );
  s.filingUnit.nmPitRc.pensionBasis = 0;
  annual(s, -510);
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: 360 };
  s.filingUnit.nmRebateCounty = true;
  s.filingUnit.nmPitRc.pensionBasis = 10001;
  assert.equal(result(s).credit("nm-county-low-income-property-rebate"), 0);
  delete s.filingUnit.nmPitRc.pensionBasis;
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 22001;
  assert.equal(result(s).credit("nm-low-income-comprehensive-rebate"), 0);
});
test("NM allocation bounds retain known centenarian totals", () => {
  const both = household("US-NM", { wages: [85000, 5000], status: "married-filing-jointly", adultAge: 100 });
  both.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
  missing(
    both,
    u => {
      u.adults[0].age = 99;
    },
    /nmCommunityIncome/,
  );
  for (const [i, [wage, age, other]] of [
    [1000, 99, 0],
    [5000, 66, 40000],
  ].entries()) {
    const s = household("US-NM", {
      wages: [wage, 0],
      status: "married-filing-jointly",
      adultAge: age,
      entries: { monthlyQualifyingRent: 1000 },
    });
    s.filingUnit.adults[0].age = 100;
    s.filingUnit.nmPitRc = { additionalHouseholdIncome: other, pensionBasis: 0 };
    annual(s, nm.allocation[i]);
    s.filingUnit.adults.reverse();
    annual(s, nm.allocation[i]);
  }
});

test("AZ unknown roommates can contribute Worksheet D losses", () => {
  const s = single("US-AZ", 7300, 70);
  Object.assign(s.filingUnit, { azSharedHome: true, azForm201: 600, azPtcHouseholdIncome: 4300 });
  const omit = (u: UsScenario["filingUnit"]) => {
    delete u.azSharedHome;
    delete u.azPtcHouseholdIncome;
  };
  assert.equal(annual(s, az.roommate[1]).credit("az-property-refund"), az.roommate[0]);
  missing(s, omit, /azPtcHouseholdIncome/);
  missing(s, u => delete u.azPtcHouseholdIncome, /azPtcHouseholdIncome/);
  missing(s, u => delete u.azSharedHome, /azSharedHome/);
  const saved = structuredClone(s);
  omit(saved.filingUnit);
  delete saved.filingUnit.azForm201;
  gap(saved, /azPtcHouseholdIncome/);
  saved.household.qualifyingRentMonths = 11;
  annual(saved, 533.45);
  saved.household.qualifyingRentMonths = 12;
  saved.seniorResidence = "launch-2026";
  annual(saved, 533.45);
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: 600 };
  missing(s, omit, /azPtcHouseholdIncome/);
  s.filingUnit.adults[0].age = 60;
  s.filingUnit.azTitleXvi = true;
  missing(s, omit, /azPtcHouseholdIncome/);
});
test("AZ SSI help discloses the small award assumption", () => {
  const s = single("US-AZ", 0, 60);
  Object.assign(s.filingUnit, { azPtcHouseholdIncome: 0, azForm201: 15 });
  annual(s, az.zero);
  s.filingUnit.azTitleXvi = true;
  annual(s, az.smallSsi);
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "azTitleXvi");
  assert.match(field?.hint ?? "", /unknown.*no SSI.*\$15/i);
});
test("ID 39R prior-year repayment can put net below taxable", () => {
  const s = idJoint(80000);
  const [a, b] = s.filingUnit.adults;
  a.socialSecurityBenefits = { gross: 44000, taxable: 37400, nontaxable: 6600 };
  Object.assign(b, {
    annualQualifyingPension: 36000,
    idPension: "railroad",
    idRailroadNet: 26000,
    idRailroadDisabilityWages: 0,
  });
  for (const index of [1, 0]) {
    assert.equal(annual(s, id.repayment[1]).income.stateReturn.bases[0].subtractions, id.repayment[0]);
    missing(s, u => delete u.adults[index].idRailroadNet, /idRailroadNet/);
    s.filingUnit.adults.reverse();
  }
  b.idRailroadNet = 36000;
  annual(s, 44312.76);
});
test("ID 39R disability on line 1h offsets the cap once", () => {
  const s = idJoint(80000);
  const [a, b] = s.filingUnit.adults;
  Object.assign(b, {
    age: 55,
    annualQualifyingPension: 10000,
    idPension: "railroad",
    idRailroadNet: 0,
    idRailroadDisabilityWages: 10000,
  });
  for (const index of [1, 0]) {
    const r = annual(s, id.disability[1]);
    assert.equal(r.income.federal.adjustedGrossIncome, 170000);
    assert.equal(r.income.stateReturn.bases[0].subtractions, id.disability[0]);
    missing(s, u => delete u.adults[index].idRailroadDisabilityWages, /idRailroadDisabilityWages/);
    s.filingUnit.adults.reverse();
  }
  b.idRailroadDisabilityWages = 0;
  annual(s, 26088);
  b.idRailroadDisabilityWages = 4000;
  b.idRailroadNet = 9000;
  assert.equal(base(s).subtractions, 71736);
  a.annualQualifyingPension = 30000;
  delete b.idRailroadDisabilityWages;
  assert.equal(base(s).subtractions, 40000);
  a.idPension = "ordinary";
  assert.equal(base(s).subtractions, 10000);
  // Even with a binding cap, $100 of uncertain disability changes tax by only $5 or $6.
  a.idPension = "public";
  a.annualQualifyingPension = 80000;
  b.annualQualifyingPension = 100;
  assert.ok(result(s).bar.tax.eligibleForRanking);
  b.annualQualifyingPension = 0;
  assert.equal(base(s).subtractions, 65736);
  delete b.idRailroadNet;
  gap(s, /idRailroadNet/);
});
test("ID disability entry belongs to the taxable railroad pension", () => {
  const s = idJoint(80000);
  const b = s.filingUnit.adults[1];
  Object.assign(b, { annualQualifyingPension: 10000, idPension: "railroad" });
  const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
  const wages = fields.find(f => f.id === "idRailroadDisabilityWages-2");
  assert.ok(wages?.set);
  assert.throws(() => wages.set?.("10001"), /taxable railroad pension/);
  wages.set("4000");
  assert.throws(() => fields.find(f => f.id === "annualQualifyingPension-2")?.set?.("3999"), /disability/);
  assert.equal(parseScenario(s).filingUnit.adults[1].idRailroadDisabilityWages, 4000);
  b.idRailroadDisabilityWages = 10001;
  assert.throws(() => parseScenario(s), /taxable railroad pension/);
  wages.set("4000");
  fields.find(f => f.id === "annualQualifyingPension-2")?.set?.("");
  assert.equal(b.idRailroadDisabilityWages, undefined);
});
test("ID food worksheet rounds line 6 once for six part-year claims", () => {
  const s = household("US-ID", {
    wages: [0, 0],
    adultAge: 70,
    status: "married-filing-jointly",
    dependents: [5, 6, 7, 8].map(age => child(age)),
  });
  for (const p of [...s.filingUnit.adults, ...s.filingUnit.dependents]) p.idFoodMonths = 6;
  assert.equal(annual(s, id.partialFamily).credit("id-food-credit"), 465);
});
test("NM centenarian bounds retain independent PIT-ADJ exemptions", () => {
  const s = household("US-NM", { wages: [33000, 0], adultAge: 99, status: "married-filing-jointly" });
  const [a, b] = s.filingUnit.adults;
  a.age = 100;
  b.socialSecurityBenefits = { gross: 40000, taxable: 13650, nontaxable: 26350 };
  for (let i = 0; i < 2; i++) {
    assert.equal(annual(s, nm.centenarianBenefits).income.stateReturn.bases[0].taxableIncome, 0);
    s.filingUnit.adults.reverse();
  }
  delete b.socialSecurityBenefits;
  Object.assign(b, { annualQualifyingPension: 12000, nmPension: "military" });
  annual(s, nm.centenarianBenefits);
  b.nmPension = "railroad";
  annual(s, nm.centenarianBenefits);
  b.nmPension = "ordinary";
  gap(s, /nmCommunityIncome/);
  delete b.annualQualifyingPension;
  delete b.nmPension;
  a.grossAnnualWages = 40500;
  s.household.annualUnreimbursedMedical = 28000;
  s.filingUnit.nmMedical = 28000;
  annual(s, nm.centenarianCare);
  s.filingUnit.nmMedical = 27000;
  gap(s, /nmCommunityIncome/);
});
test("NM full long-term care premiums can cross line 18 below the federal cap", () => {
  const s = single("US-NM", 120000, 70);
  s.household.annualUnreimbursedMedical = 27000;
  s.filingUnit.nmMedical = 29000;
  const r = annual(s, nm.longTermCare[3]);
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, nm.longTermCare[0]);
  assert.equal(r.income.federal.netIncomeTax, nm.longTermCare[1]);
  assert.equal(r.income.stateTaxes[0].netIncomeTax, nm.longTermCare[2]);
  missing(s, u => delete u.nmMedical, /nmMedical/);
  s.filingUnit.nmMedical = 27000;
  annual(s, 29078);
  s.filingUnit.adults[0].age = 100;
  missing(s, u => delete u.nmMedical, /nmMedical/);
  s.filingUnit.adults[0].age = 64;
  delete s.filingUnit.nmMedical;
  assert.equal(result(s).credit("nm-senior-medical-credit"), 0);
});
test("NM PIT-RC line 5 includes wholly nontaxable pension receipts", () => {
  const s = single("US-NM", 0, 70);
  s.household.monthlyQualifyingRent = 1000;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, pensionBasis: 17000 };
  const omit = (u: UsScenario["filingUnit"]) => {
    if (u.nmPitRc) delete u.nmPitRc.pensionBasis;
  };
  for (const taxable of [undefined, 0]) {
    s.filingUnit.adults[0].annualQualifyingPension = taxable;
    assert.equal(annual(s, nm.untaxed).credit("nm-senior-property-rebate"), 0);
    missing(s, omit, /pensionBasis/);
  }
  s.filingUnit.nmPitRc.pensionBasis = 0;
  annual(s, -634);
  s.tenure = "owner";
  s.homeOverrides = { year: 2026, home: s.home, annualPropertyBill: 360 };
  s.filingUnit.nmRebateCounty = true;
  missing(s, omit, /pensionBasis/);
  s.filingUnit.adults[0].age = 45;
  s.filingUnit.adults[0].legallyBlind = true;
  missing(s, omit, /pensionBasis/);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 36000;
  missing(s, omit, /pensionBasis/);
  omit(s.filingUnit);
  s.filingUnit.nmPitRc.additionalHouseholdIncome = 36001;
  assert.equal(result(s).credit("nm-low-income-comprehensive-rebate"), 0);
});
