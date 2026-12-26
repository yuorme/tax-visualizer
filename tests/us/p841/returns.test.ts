import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household as makeHousehold, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

// Existing worksheets specify a taxable rental, no homeowners exemption and no disability claim.
function household(...args: Parameters<typeof makeHousehold>) {
  const s = makeHousehold(...args);
  if (s.home === "US-CA") s.filingUnit.caRenterEligible = true;
  if (s.home === "US-OR") for (const a of s.filingUnit.adults) a.orSevereDisability = false;
  return s;
}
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
const ca = golden["US-CA"],
  or = golden["US-OR"];
const joint = "married-filing-jointly";
const local = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
const entitlement = (s: UsScenario, id: string) => result(s).line(`credit:${id}:entitlement`);
for (const code of ["US-CA", "US-OR"] as const) {
  const g = golden[code];
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax, values[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : code === "US-CA" ? 1930 : 1800);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = household(code, { wages: [50000], adultAge: 64, overrides: local });
    const a = s.filingUnit.adults[0];
    const boxes = () => (code === "US-CA" ? entitlement(s, "ca-exemption-credits") : base(s).deduction);
    const expected = code === "US-CA" ? [158, 316, 474] : or.boxes;
    assert.equal(boxes(), expected[0]);
    Object.assign(a, { legallyBlind: true, orSevereDisability: true, caSeniorHead: false });
    assert.equal(boxes(), expected[1]);
    assert.equal(result(s).bar.tax.netYearlyTax?.toFixed(2), g.blind.toFixed(2));
    a.januaryFirstBirthday = true;
    assert.equal(boxes(), expected[2]);
    a.age = 65;
    a.januaryFirstBirthday = false;
    assert.equal(boxes(), expected[2]);
    a.legallyBlind = false;
    assert.equal(boxes(), expected[1]);
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      status: joint,
      wages: [90000, 0],
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { ...local, annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], {
      age: 64,
      januaryFirstBirthday: true,
      legallyBlind: true,
      orSevereDisability: true,
      caSeniorHead: false,
    });
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.equal(r.income.elections.federal, "itemized-income-tax");
      assert.equal(r.income.elections.state, "itemized");
      assert.deepEqual(
        [
          r.income.federal.netIncomeTax,
          r.income.stateTaxes[0].netIncomeTax,
          Number(r.bar.tax.netYearlyTax?.toFixed(2)),
        ],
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
    const bill = { home: code, year: 2026 as const, annualPropertyBill: 750, propertyReliefAlreadyIncluded: false };
    s.homeOverrides = bill;
    gap(s, /annualPropertyBill/);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = false;
    for (const value of [0, 15]) {
      bill.annualPropertyBill = value;
      assert.equal(result(s).tax("property"), value);
    }
    delete s.homeOverrides;
    delete s.seniorResidence;
    s.tenure = "renter";
    if (code === "US-CA") {
      gap(parseScenario(s), /caSeniorHead/);
      s.filingUnit.adults[0].caSeniorHead = false;
    }
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds`, () => {
    const s = single(code, 80000, 70);
    const a = s.filingUnit.adults[0];
    a.caSeniorHead = false;
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, 80100);
    a.annualQualifyingPension = 20000;
    gap(s, /annualQualifyingPension/);
    const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
    const field = fields.find(f => f.id === `${code.slice(3).toLowerCase()}Pension-1`);
    assert.ok(field?.set);
    field.set("ordinary");
    assert.equal(base(parseScenario(s)).adjustedGrossIncome, 100000);
    field.set("railroad");
    assert.equal(base(s).adjustedGrossIncome, 80000);
    fields.find(f => f.id === "annualQualifyingPension-1")?.set?.("");
    assert.equal(a.caPension ?? a.orPension, undefined);
  });
}

test("CA exemption phaseout", () => {
  const s = household("US-CA", { wages: [521561, 0], status: joint, adultAge: 65 });
  for (const a of s.filingUnit.adults) a.legallyBlind = true;
  for (const [i, wage] of [521561, 521562, 524062, 600000].entries()) {
    s.filingUnit.adults[0].grossAnnualWages = wage;
    assert.equal(entitlement(s, "ca-exemption-credits"), ca.phaseout[i]);
  }
  const a = s.filingUnit.adults[0];
  a.grossAnnualWages = 521561;
  a.socialSecurityBenefits = { gross: 1000, taxable: 850, nontaxable: 150 };
  assert.equal(entitlement(s, "ca-exemption-credits"), 912);
});

test("CA prior head credit", () => {
  const s = single("US-CA", 49925, 64);
  const a = s.filingUnit.adults[0];
  const credit = () => entitlement(s, "ca-senior-head-household-credit-v1");
  a.caSeniorHead = true;
  assert.equal(credit(), 0);
  a.januaryFirstBirthday = true;
  for (const [i, wage] of [49925, 102006, 102007].entries()) {
    a.grossAnnualWages = wage;
    assert.equal(credit(), ca.prior[i]);
  }
  a.grossAnnualWages = 102006;
  a.socialSecurityBenefits = { gross: 1000, taxable: 850, nontaxable: 150 };
  assert.equal(credit(), 1922);
  a.caSeniorHead = false;
  assert.equal(credit(), 0);
  const couple = household("US-CA", { wages: [90000, 0], status: joint });
  Object.assign(couple.filingUnit.adults[1], { age: 65, caSeniorHead: true });
  for (let i = 0; i < 2; i++) {
    assert.equal(entitlement(couple, "ca-senior-head-household-credit-v1"), 1564);
    couple.filingUnit.adults.reverse();
  }
  assert.equal(result(single("US-CA", 16000)).credit("ca-senior-head-household-credit-v1"), 0);
});

test("CA pension classes and federal limits", () => {
  const s = single("US-CA", 95000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 30000, caPension: "military", caSeniorHead: false });
  assert.equal(base(s).subtractions, ca.pension[0]);
  a.grossAnnualWages++;
  assert.equal(base(s).subtractions, ca.pension[1]);
  a.caPension = "railroad";
  a.railroadEquivalentBenefits = { gross: 1000, taxable: 850, nontaxable: 150 };
  assert.equal(base(s).subtractions, 30850);
  const couple = household("US-CA", { wages: [190000, 0], status: joint, adultAge: 65 });
  const [one, two] = couple.filingUnit.adults;
  for (const adult of [one, two]) Object.assign(adult, { annualQualifyingPension: 30000, caPension: "military" });
  assert.equal(base(couple).subtractions, 20000);
  two.caPension = "survivor";
  assert.equal(base(couple).subtractions, ca.pension[2]);
  one.grossAnnualWages++;
  assert.equal(base(couple).subtractions, 0);
});

test("CA renter boundaries", () => {
  for (const [i, wage] of [55830, 111660].entries()) {
    const s = household("US-CA", {
      wages: i ? [wage, 0] : [wage],
      status: i ? joint : "single",
      adultAge: 65,
      entries: { qualifyingRentMonths: 6, monthlyQualifyingRent: 800 },
    });
    for (const adult of s.filingUnit.adults) adult.caSeniorHead = false;
    const rent = () => result(s).credit("ca-renter-credit");
    assert.equal(rent(), ca.rent[i]);
    s.filingUnit.adults[0].grossAnnualWages++;
    assert.equal(rent(), 0);
    s.filingUnit.adults[0].grossAnnualWages--;
    s.household.qualifyingRentMonths = 5;
    assert.equal(rent(), 0);
    s.household.qualifyingRentMonths = 6;
    s.household.monthlyQualifyingRent = 0;
    assert.equal(rent(), 0);
  }
});

test("OR standard and disability", () => {
  const s = household("US-OR", { wages: [100000, 0], status: joint, adultAge: 65, overrides: local });
  const [a, b] = s.filingUnit.adults;
  for (const adult of [a, b]) {
    adult.legallyBlind = true;
    delete adult.orSevereDisability;
  }
  assert.equal(result(s).credit("or-severe-disability-credit-v1"), 0);
  a.orSevereDisability = true;
  b.orSevereDisability = false;
  assert.equal(base(s).deduction, or.boxes[3]);
  const credit = () => result(s).credit("or-severe-disability-credit-v1");
  assert.equal(credit(), 263);
  b.orSevereDisability = true;
  assert.equal(credit(), 526);
  a.grossAnnualWages++;
  assert.equal(credit(), 0);
  s.tenure = "owner";
  s.homeOverrides = { ...local, home: s.home, year: 2026, annualPropertyBill: 0, propertyReliefAlreadyIncluded: true };
  s.household.annualCharitableGifts = 500;
  s.household.annualMortgageInterest = 9820;
  assert.equal(base(s).subtractions, 500);
  s.household.annualMortgageInterest = 9821;
  assert.equal(base(s).deduction, 9821);
  assert.equal(base(s).subtractions, 0);
  assert.equal(result(s).income.elections.federal, "standard");
});

test("OR service and railroad", () => {
  const s = household("US-OR", { wages: [50000, 0], status: joint, adultAge: 67 });
  const [a, b] = s.filingUnit.adults;
  a.orPension = "federal";
  a.annualQualifyingPension = 65000;
  gap(s, /orPriorService/);
  for (const [i, [p, prior, total]] of [
    [65000, 173, 423],
    [25000, 1917, 3510],
    [65000, 0, 60],
    [65000, 60, 60],
  ].entries()) {
    Object.assign(a, { annualQualifyingPension: p, orPriorService: prior, orTotalService: total });
    assert.equal(base(s).subtractions, or.service[i]);
  }
  Object.assign(b, {
    orPension: "railroad",
    annualQualifyingPension: 10000,
    railroadEquivalentBenefits: { gross: 1000, taxable: 850, nontaxable: 150 },
  });
  Object.assign(a, {
    annualQualifyingPension: 500,
    orPriorService: 1,
    orTotalService: 16,
    socialSecurityBenefits: { gross: 2000, taxable: 1700, nontaxable: 300 },
  });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(s).subtractions, 12582);
    s.filingUnit.adults.reverse();
  }
});

test("OR partial service at the retirement credit limit", () => {
  const s = single("US-OR", 10000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 7000, orPension: "federal", orTotalService: 14 });
  s.filingUnit.orRetirementHouseholdIncome = 17000;
  for (const [i, prior] of [0, 3, 14].entries()) {
    a.orPriorService = prior;
    assert.equal(result(s).income.stateTaxes[0].netIncomeTax, or.partial[i]);
  }
  delete a.orPriorService;
  gap(s, /orPriorService/);
  delete a.orTotalService;
  delete a.orPension;
  gap(s, /annualQualifyingPension/);
});

test("OR younger spouse alone exceeds both endpoint liabilities", () => {
  const s = household("US-OR", { wages: [17300, 0], status: joint, adultAge: 65 });
  const [older, younger] = s.filingUnit.adults;
  older.annualQualifyingPension = 9600;
  younger.annualQualifyingPension = 3100;
  younger.age = 61;
  s.filingUnit.orRetirementHouseholdIncome = 30000;
  for (let i = 0; i < 2; i++) {
    gap(s, /annualQualifyingPension/);
    for (const kind of ["ordinary", "railroad"] as const) {
      older.orPension = younger.orPension = kind;
      assert.equal(result(s).income.stateTaxes[0].netIncomeTax, 0);
    }
    older.orPension = "railroad";
    younger.orPension = "ordinary";
    assert.equal(result(s).income.stateTaxes[0].netIncomeTax, or.younger);
    delete older.orPension;
    delete younger.orPension;
    s.filingUnit.adults.reverse();
  }
});

test("OR retirement credit", () => {
  const s = single("US-OR", 0, 61);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 15000, orPension: "ordinary", januaryFirstBirthday: true });
  const credit = () => entitlement(s, "or-retirement-income-credit-v1");
  assert.equal(credit(), 0);
  a.age = 62;
  gap(s, /orRetirementHouseholdIncome/);
  for (const [i, income] of [15000, 15001, 22450, 22500].entries()) {
    s.filingUnit.orRetirementHouseholdIncome = income;
    assert.equal(credit(), or.retirement[i]);
  }
  s.filingUnit.orRetirementHouseholdIncome = 15000;
  assert.equal(result(s).credit("or-retirement-income-credit-v1"), 476);
  const couple = household("US-OR", { wages: [0, 0], status: joint, adultAge: 61 });
  const [one, two] = couple.filingUnit.adults;
  Object.assign(one, {
    annualQualifyingPension: 8000,
    orPension: "ordinary",
    socialSecurityBenefits: { gross: 2000, taxable: 0, nontaxable: 2000 },
  });
  Object.assign(two, {
    age: 62,
    annualQualifyingPension: 12000,
    orPension: "federal",
    orPriorService: 1,
    orTotalService: 4,
    railroadEquivalentBenefits: { gross: 1000, taxable: 0, nontaxable: 1000 },
  });
  for (let i = 0; i < 2; i++) {
    for (const [income, value] of [
      [30000, 810],
      [35000, 630],
      [42000, 0],
    ]) {
      couple.filingUnit.orRetirementHouseholdIncome = income;
      assert.equal(entitlement(couple, "or-retirement-income-credit-v1"), value);
    }
    couple.filingUnit.adults.reverse();
  }
  delete couple.filingUnit.orRetirementHouseholdIncome;
  one.socialSecurityBenefits = { gross: 14000, taxable: 0, nontaxable: 14000 };
  assert.equal(entitlement(couple, "or-retirement-income-credit-v1"), 0);
  couple.filingUnit.orRetirementHouseholdIncome = 30000;
  one.socialSecurityBenefits.nontaxable = 10000;
  assert.equal(entitlement(couple, "or-retirement-income-credit-v1"), 360);
  one.socialSecurityBenefits.taxable = 100;
  delete one.socialSecurityBenefits.nontaxable;
  gap(couple, /orNetBenefits/);
});

test("OR medical bands and allocation", () => {
  const s = single("US-OR", 24999, 65);
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  a.healthPremiumTreatment = "after-tax";
  a.annualHealthPremium = 2000;
  const medical = () => base(s).returnLines.specialMedical;
  assert.equal(medical(), 0);
  a.age = 66;
  for (const [i, wage] of [24999, 25000, 50000, 100001].entries()) {
    a.grossAnnualWages = wage;
    assert.equal(medical(), or.medical[i]);
  }
  a.grossAnnualWages = 100000;
  assert.equal(medical(), 1000);
  const couple = household("US-OR", {
    wages: [45000, 0],
    status: joint,
    adultAge: 66,
    tenure: "owner",
    entries: { annualMortgageInterest: 15000, annualUnreimbursedMedical: 10000 },
    overrides: { ...local, annualPropertyBill: 0, propertyReliefAlreadyIncluded: true },
  });
  gap(couple, /orMedical/);
  const [one, two] = couple.filingUnit.adults;
  one.orMedical = 2000;
  two.orMedical = 8000;
  assert.equal(base(couple).returnLines.specialMedical, 2475);
  two.age = 65;
  assert.equal(base(couple).returnLines.specialMedical, 675);
  one.orMedical = 1995;
  assert.equal(base(couple).returnLines.specialMedical, 675);
  for (const [i, wage] of [49999, 50000, 100000, 200001].entries()) {
    one.grossAnnualWages = wage;
    one.orMedical = 10000;
    two.orMedical = 0;
    assert.equal(base(couple).returnLines.specialMedical, or.medical[i]);
  }
});

test("Missing facts combine before applying materiality", () => {
  const s = household("US-OR", {
    wages: [60000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 15, propertyReliefAlreadyIncluded: false },
  });
  const a = s.filingUnit.adults[0];
  assert.equal(result(s).tax("property"), 15);
  a.annualQualifyingPension = 100;
  gap(s, /annualPropertyBill|annualQualifyingPension/);
});

test("CA and OR editor round trip", () => {
  const s = single("US-CA", 70000, 67);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 30000;
  const view = viewSchema.parse({ destination: "US-OR" });
  const set = (topic: "Household" | "Retirement", id: string, v: string) => {
    const field = fieldsFor(topic, s, view).find(f => f.id === id);
    assert.ok(field?.set, id);
    field.set(v);
  };
  set("Household", "caSeniorHead-1", "true");
  set("Household", "orMedical-1", "200");
  set("Household", "orSevereDisability-1", "false");
  set("Retirement", "orPension-1", "federal");
  set("Retirement", "orPriorService-1", "173");
  set("Retirement", "orTotalService-1", "423");
  set("Retirement", "orRetirementHouseholdIncome", "30000");
  assert.deepEqual(parseScenario(s), s);
  set("Retirement", "orPension-1", "ordinary");
  assert.equal(a.orPriorService, undefined);
  assert.equal(a.orTotalService, undefined);
});

test("OR care overlap also checks standard filers using code 351", () => {
  const s = household("US-OR", {
    status: "head-of-household",
    wages: [21640],
    adultAge: 66,
    dependents: [child(5)],
    entries: { annualUnreimbursedMedical: 1000 },
  });
  s.filingUnit.adults[0].orMedical = 1000;
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 1000 }],
    excludedDependentCareBenefits: 0,
  };
  assert.equal(result(s).credit("or-working-family-dependent-care"), 730);
  s.filingUnit.dependentCare.orCareAlsoClaimedAsMedical = false;
  assert.equal(base(s).returnLines.specialMedical, 1000);
  assert.equal(base(s).deduction, 5885);
});
