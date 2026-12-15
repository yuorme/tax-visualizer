import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { inputFor } from "../p6a-ne/helpers.ts";
import { calculate, complete as completeCredit, input as creditInput } from "../p6c-ne/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const credit = (s: UsScenario, id: string) => result(s).credit(id);
function gap(s: UsScenario, reason: RegExp) {
  const bar = calculateHousehold(parseScenario(s), data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), reason);
}
function single(home: UsScenario["home"], wage: number, age = 65) {
  return household(home, { wages: [wage], adultAge: age, entries: { monthlyQualifyingRent: 0 } });
}
function owner(home: UsScenario["home"], wage: number, bill: number) {
  return household(home, {
    wages: [wage],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true },
  });
}
const me = golden["US-ME"],
  ma = golden["US-MA"],
  vt = golden["US-VT"];
for (const code of ["US-ME", "US-MA", "US-VT"] as const) {
  const g = golden[code];
  for (const [name, values] of Object.entries(g.launch)) {
    const p = profiles.find(p => p.id === name);
    assert.ok(p);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(p, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax.toFixed(2), values[tenure][0].toFixed(2));
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(
          r.tax("property"),
          tenure === "renter" ? 0 : code === "US-ME" ? 3000 : code === "US-MA" ? 5000 : 4000,
        );
      });
  }
  test(`${code} age and blindness`, () => {
    const s = single(code, 50000, 64),
      a = s.filingUnit.adults[0];
    const taxable = () => base(s).taxableIncome;
    const values = [taxable()];
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax, g.blind);
    values.push(taxable());
    a.januaryFirstBirthday = true;
    values.push(taxable());
    a.age = 65;
    a.januaryFirstBirthday = false;
    values.push(taxable());
    a.legallyBlind = false;
    values.push(taxable());
    assert.deepEqual(values, g.boxes);
  });
  test(`${code} joint itemizers`, () => {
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
      assert.equal(r.income.elections.federal, "itemized-income-tax");
      assert.equal(
        r.income.elections.state,
        code === "US-ME" ? "itemized" : code === "US-MA" ? "no-deduction" : "standard",
      );
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, r.bar.tax.netYearlyTax],
        g.itemized,
      );
      s.filingUnit.adults.reverse();
    }
    for (const a of s.filingUnit.adults) Object.assign(a, { age: 65, legallyBlind: true });
    s.filingUnit.maWaterSewer = 0;
    s.household.annualMortgageInterest = 0;
    const b = base(s);
    assert.equal(
      code === "US-MA" ? b.exemptions : b.deduction,
      code === "US-ME" ? 38000 : code === "US-MA" ? 14600 : 20900,
    );
  });
  test(`${code} claimable filer`, () => {
    const s = single(code, 50000);
    s.filingUnit.adults[0].claimableAsDependent = true;
    gap(s, /claimableAsDependent|dependent/i);
  });
  test(`${code} saved pensions`, () => {
    const s = single(code, 60000),
      a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 1;
    assert.ok(result(parseScenario(s)));
    a.annualQualifyingPension = 20000;
    gap(s, /pension/i);
    const key = code === "US-ME" ? "mePension" : code === "US-MA" ? "maPension" : "vtPension";
    a[key] = "ordinary";
    assert.equal(base(parseScenario(s)).adjustedGrossIncome, code === "US-ME" ? 60000 : 80000);
    a[key] = "military";
    assert.equal(base(parseScenario(s)).adjustedGrossIncome, 60000);
    const compared = calculateHousehold({ ...s, home: "US-IN", homeOverrides: undefined }, data(s)).results[0];
    assert.equal(compared.tax.netYearlyTax, result(s).bar.tax.netYearlyTax);
  });
  test(`${code} owner overrides`, () => {
    const s = household(code, { wages: [120000], adultAge: 70, tenure: "owner" });
    gap(s, /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    s.household.homeValue = 100000;
    gap(s, /annualPropertyBill/);
    const bill = { year: 2026 as const, home: code, annualPropertyBill: 750, propertyReliefAlreadyIncluded: false };
    s.homeOverrides = bill;
    gap(s, /annualPropertyBill/);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = false;
    for (const amount of [0, 15]) {
      bill.annualPropertyBill = amount;
      assert.equal(result(s).tax("property"), amount);
    }
  });
}
test("ME pension worksheet", () => {
  const s = single("US-ME", 0),
    a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 60000;
  a.mePension = "ordinary";
  const values = [base(s).subtractions];
  a.socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
  values.push(base(s).subtractions - 20400);
  a.mePension = "military";
  values.push(base(s).subtractions - 20400);
  a.mePension = "ineligible";
  values.push(base(s).subtractions - 20400);
  assert.deepEqual(values, me.pension);
  a.mePension = "railroad";
  assert.equal(base(s).subtractions, 80400);
  const joint = household("US-ME", { wages: [0, 0], status: "married-filing-jointly", adultAge: 67 });
  Object.assign(joint.filingUnit.adults[0], {
    annualQualifyingPension: 50000,
    mePension: "ordinary",
    railroadEquivalentBenefits: { gross: 50000, taxable: 42500, nontaxable: 7500 },
  });
  Object.assign(joint.filingUnit.adults[1], { annualQualifyingPension: 50000, mePension: "ordinary" });
  assert.equal(base(joint).subtractions, 42500 + 49824);
  joint.filingUnit.adults.reverse();
  assert.equal(base(joint).subtractions, 42500 + 49824);
});
test("ME pension phaseout", () => {
  for (const [status, start] of [
    ["single", 127950],
    ["head-of-household", 191900],
    ["married-filing-jointly", 255900],
  ] as const) {
    const values = [0, 50000, 100000].map(step => {
      const wage = start + step - 20000;
      const s = household("US-ME", {
        wages: status === "married-filing-jointly" ? [wage, 0] : [wage],
        status,
        adultAge: 70,
        dependents: status === "head-of-household" ? [child(8)] : [],
      });
      Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 20000, mePension: "ordinary" });
      return base(s).subtractions;
    });
    assert.deepEqual(values, me.phaseout);
  }
  const s = single("US-ME", 132945);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 5005, mePension: "ordinary" });
  assert.equal(base(s).subtractions, 4504);
});
test("ME deduction limits", () => {
  for (const federalElection of ["standard", "itemized-income-tax"] as const) {
    const i = inputFor({
      jurisdiction: "US-ME",
      wages: [70000],
      stateElection: "itemized",
      federalElection,
      mortgage: 17000,
    });
    i.filingUnit.adults[0].age = 65;
    const r = calculateStateBase({ ...i, data: data(single("US-ME", 0)).jurisdictions[0] });
    assert.equal(r.status, "incomplete");
    assert.match(JSON.stringify(r), federalElection === "standard" ? /requires federal/ : /below the standard/);
  }
  assert.equal(base(single("US-ME", 102250)).deduction, 17750);
  assert.equal(base(single("US-ME", 139750)).deduction, 8875);
  assert.equal(base(single("US-ME", 177250)).deduction, 0);
});
const ptfc = (s: UsScenario) => credit(s, "me-property-fairness");
test("ME fairness income and caps", () => {
  const s = owner("US-ME", 10000, 5000),
    a = s.filingUnit.adults[0];
  a.age = 64;
  a.januaryFirstBirthday = true;
  gap(s, /meDisabledVeteran/);
  s.filingUnit.meDisabledVeteran = false;
  const values = [ptfc(s)];
  a.age = 65;
  values.push(ptfc(s));
  a.grossAnnualWages = 30000;
  a.socialSecurityBenefits = { gross: 30000, taxable: 10000, nontaxable: 20000 };
  values.push(ptfc(s));
  assert.equal(credit(s, "me-sales-fairness-single"), 0);
  a.grossAnnualWages = 75000;
  values.push(ptfc(s));
  assert.deepEqual(values, me.fairness);
  const joint = household("US-ME", {
    wages: [50000, 0],
    status: "married-filing-jointly",
    tenure: "owner",
    overrides: { annualPropertyBill: 5000 },
  });
  joint.filingUnit.adults[1].age = 65;
  joint.filingUnit.meDisabledVeteran = false;
  assert.equal(ptfc(joint), 2000);
  joint.filingUnit.adults.reverse();
  assert.equal(ptfc(joint), 2000);
});
test("ME rent and veteran", () => {
  const s = single("US-ME", 0);
  s.household.monthlyQualifyingRent = 1000;
  s.filingUnit.meDisabledVeteran = true;
  const values = [ptfc(s)];
  s.filingUnit.adults[0].grossAnnualWages = 32500;
  values.push(ptfc(s));
  assert.deepEqual(values, me.veteran);
  s.household.monthlyQualifyingRent = 0;
  assert.equal(ptfc(s), 0);
});
const cb = (s: UsScenario) => credit(s, "ma-senior-circuit-breaker");
test("MA pension and exemptions", () => {
  const s = single("US-MA", 30000),
    a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 20000,
    maPension: "ordinary",
    socialSecurityBenefits: { gross: 24000, taxable: 20400, nontaxable: 3600 },
  });
  const values = [base(s).adjustedGrossIncome];
  a.maPension = "exempt";
  values.push(base(s).adjustedGrossIncome);
  assert.deepEqual(values, ma.pension);
  for (const k of ["railroad", "military"] as const) {
    a.maPension = k;
    assert.equal(base(s).adjustedGrossIncome, 30000);
  }
  s.filingUnit.maTaxableRental = true;
  s.household.monthlyQualifyingRent = 3000;
  gap(s, /maAdditionalIncome/);
  s.filingUnit.maAdditionalIncome = 0;
  assert.equal(cb(s), 1670);
  a.legallyBlind = true;
  assert.equal(cb(s), 1890);
  a.grossAnnualWages = 8000;
  s.household.monthlyQualifyingRent = 0;
  assert.equal(result(s).income.stateTaxes[0].netIncomeTax, 0);
});
test("MA CB eligibility and income", () => {
  for (const [status, limit] of [
    ["single", 77000],
    ["head-of-household", 96000],
    ["married-filing-jointly", 115000],
  ] as const) {
    const head = status === "head-of-household";
    const wages = limit + 700 + (head ? 1000 : 0);
    const s = household("US-MA", {
      status,
      wages: status === "married-filing-jointly" ? [wages, 0] : [wages],
      dependents: head ? [child(8)] : [],
      entries: { monthlyQualifyingRent: 6000 },
    });
    s.filingUnit.maTaxableRental = true;
    const a = s.filingUnit.adults.at(-1);
    assert.ok(a);
    a.age = 64;
    a.januaryFirstBirthday = true;
    assert.equal(cb(s), 0);
    a.age = 65;
    s.filingUnit.maAdditionalIncome = 0;
    const values = [cb(s)];
    s.filingUnit.maAdditionalIncome = 1;
    values.push(cb(s));
    assert.deepEqual(values, ma.limits);
    s.filingUnit.adults.reverse();
    s.filingUnit.maAdditionalIncome = 0;
    assert.equal(cb(s), 2890);
  }
});
test("MA CB owners and renters", () => {
  const s = owner("US-MA", 40000, 4500);
  gap(s, /maWaterSewer/);
  s.filingUnit.maWaterSewer = 1001;
  gap(s, /maAssessedValue/);
  s.filingUnit.maAssessedValue = 1371000;
  s.filingUnit.maAdditionalIncome = 0;
  const values = [cb(s)];
  s.filingUnit.maAssessedValue++;
  values.push(cb(s));
  assert.deepEqual(values, ma.water);
  const r = single("US-MA", 40000);
  r.household.monthlyQualifyingRent = 2000;
  gap(r, /maTaxableRental/);
  r.filingUnit.maTaxableRental = true;
  r.filingUnit.maAdditionalIncome = 0;
  const rents = [cb(r)];
  r.housingSubsidyStatus = "subsidized";
  rents.push(cb(r));
  r.housingSubsidyStatus = "unsubsidized";
  r.filingUnit.maTaxableRental = false;
  rents.push(cb(r));
  assert.deepEqual(rents, ma.rent);
  r.household.monthlyQualifyingRent = 0;
  delete r.filingUnit.maTaxableRental;
  assert.equal(cb(r), 0);
});
test("VT retirement election", () => {
  for (const [status, start] of [
    ["single", 55000],
    ["head-of-household", 55000],
    ["married-filing-jointly", 70000],
  ] as const) {
    for (const type of ["csrs", "other", "ordinary"] as const) {
      const values = [0, 4950, 5000, 10000].map(delta => {
        const wage = start + delta - 22000;
        const s = household("US-VT", {
          status,
          wages: status === "married-filing-jointly" ? [wage, 0] : [wage],
          adultAge: 67,
          dependents: status === "head-of-household" ? [child(8)] : [],
        });
        s.housingSubsidyStatus = "unsubsidized";
        Object.assign(s.filingUnit.adults[0], {
          annualQualifyingPension: 12000,
          vtPension: type,
          socialSecurityBenefits: { gross: 20000, taxable: 10000, nontaxable: 10000 },
        });
        return base(s).subtractions;
      });
      assert.deepEqual(values, vt.retirement);
    }
  }
  const s = single("US-VT", 25000);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 15000,
    vtPension: "csrs",
    socialSecurityBenefits: { gross: 20000, taxable: 4000, nontaxable: 16000 },
  });
  assert.equal(base(s).subtractions, 10000);
});
test("VT military and railroad", () => {
  const values = [0, 24750, 25000, 50000].map(delta => {
    const s = single("US-VT", 105000 + delta);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 20000, vtPension: "military" });
    return base(s).subtractions;
  });
  assert.deepEqual(values, vt.military);
  const s = single("US-VT", 20000),
    a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 20000,
    vtPension: "military",
    socialSecurityBenefits: { gross: 25000, taxable: 10000, nontaxable: 15000 },
  });
  const stack = [base(s).subtractions];
  a.vtPension = "railroad";
  a.grossAnnualWages = 100000;
  stack.push(base(s).subtractions);
  assert.deepEqual(stack, vt.stack);
  a.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(base(s).subtractions, 28500);
});
test("VT medical floor and Schedule R", () => {
  const s = single("US-VT", 50000);
  s.household.annualUnreimbursedMedical = 31700;
  assert.match(result(s).income.elections.federal, /itemized/);
  assert.deepEqual([base(s).deduction, credit(s, "vt-elderly-disabled")], vt.medical);
  assert.equal(base(s).returnLines.medicalDeduction, 13400);
});
test("VT owner and renter credits", () => {
  const p = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(p);
  const o = profileScenario(p, "owner", "US-VT");
  const id = "vt-owner-property-credit";
  const r = result(o);
  assert.equal(r.credit(id), 0);
  assert.equal(r.line(`credit:${id}:propertyBillFiscalYear`), 2028);
  assert.equal(r.line(`credit:${id}:entitlement`), vt.deferred);
  delete o.seniorResidence;
  o.filingUnit.adults[0].vtPension = "ordinary";
  o.filingUnit.adults[0].vtVeteran = false;
  o.homeOverrides = {
    home: "US-VT",
    year: 2026,
    annualPropertyBill: 4000,
    vtHomestead: { householdIncomeLineZ: 109101 },
  };
  assert.equal(result(o).line(`credit:${id}:propertyBillFiscalYear`), undefined);
  o.homeOverrides.vtHomestead = { householdIncomeLineZ: 44000 };
  const missing = result(o).income.stateTaxes[0].refundableCredits.find(c => c.programId === id);
  assert.equal(missing?.deferredPropertyBill?.entitlement.status, "incomplete");
  const s = profileScenario(p, "renter", "US-VT");
  const rent = () => Number(credit(s, "vt-renter-credit").toFixed(2));
  const values = [rent()];
  s.household.qualifyingRentMonths = 5;
  values.push(rent());
  s.household.qualifyingRentMonths = 12;
  s.housingSubsidyStatus = "subsidized";
  s.household.monthlyQualifyingRent = 1000;
  values.push(rent());
  assert.deepEqual(values, vt.renter);
  s.housingSubsidyStatus = "unsubsidized";
  s.household.monthlyQualifyingRent = 0;
  assert.equal(rent(), 0);
  s.household.monthlyQualifyingRent = 1000;
  delete s.filingUnit.adults[0].socialSecurityBenefits?.nontaxable;
  gap(s, /nontaxable/);
  s.housingSubsidyStatus = "subsidized";
  assert.equal(rent(), 1500);
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 20000 });
  gap(s, /nontaxable/);
});

test("ME childless seniors and ITIN", () => {
  const s = single("US-ME", 10000);
  for (const age of [64, 65, 80]) {
    Object.assign(s.filingUnit.adults[0], { age, januaryFirstBirthday: age === 64 });
    for (const eligibleSsn of [false, true]) {
      s.filingUnit.adults[0].eligibleSsn = eligibleSsn;
      assert.equal(credit(s, "me-earned-income"), me.eitc);
    }
  }
});
test("VT Schedule R liability and MA separate exclusion", () => {
  for (const tax of [18, 100]) {
    const input = creditInput({
      id: "elderly",
      // P6c has no Vermont fixture. Supply the production VT programs below for the synthetic return.
      jurisdiction: "US-MA",
      income: 12000,
      adultAge: 70,
      tax,
      net: 0,
      expected: {},
    });
    assert.ok(input.federal.pass === "final");
    input.filingUnit.adults[0].vtVeteran = false;
    input.federal.lines.additionalLines = { elderlyCredit: 150 };
    const r = completeCredit(calculate({ ...input, data: data(single("US-VT", 0)).jurisdictions[0] }));
    assert.equal(
      r.nonrefundableCredits.find(c => c.programId === "vt-elderly-disabled")?.amount,
      Math.min(tax, vt.elderly),
    );
  }
  const input = creditInput({
    id: "separate",
    jurisdiction: "US-MA",
    income: 20000,
    adultAge: 70,
    tenure: "renter",
    annualRent: 20000,
    stateStatus: "married-filing-separately",
    tax: 500,
    net: 500,
    expected: {},
  });
  const r = completeCredit(calculate({ ...input, data: data(single("US-MA", 0)).jurisdictions[0] }));
  assert.equal(r.refundableCredits.find(c => c.programId === "ma-senior-circuit-breaker")?.amount ?? 0, 0);
});

test("ME retired renter with Maryland home quantities", () => {
  const p = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(p);
  const s = profileScenario(p, "renter", "US-MD", "US-ME");
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-MD" || j.jurisdiction === "US-ME");
  const row = calculateHousehold(s, { ...year, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
  assert.equal(row?.tax.netYearlyTax?.toFixed(2), me.maryland.toFixed(2));
});

const filed = (s: UsScenario, income: number, stateAgi = income, unbound = false) => {
  const i = creditInput({
    id: "filed",
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    status: s.filingUnit.filingStatus,
    jurisdiction: "US-MA",
    income,
    stateAgi,
    adultAge: 70,
    tenure: s.tenure,
    ownerTax: s.homeOverrides?.annualPropertyBill,
    annualRent: (s.household.monthlyQualifyingRent ?? 0) * 12,
    subsidy: s.housingSubsidyStatus ?? "unknown",
    tax: 0,
    net: 0,
    expected: {},
  });
  i.data = data(s).jurisdictions[0];
  i.filingUnit = { ...s.filingUnit, adults: s.filingUnit.adults.map((a, n) => ({ ...a, id: i.workers[n].workerId })) };
  return unbound ? calculateStateCredits(i) : createStateCreditCalculator({ federalData: year.federal })(i);
};
function filedAward(s: UsScenario, income: number, id: string, stateAgi = income) {
  return (
    completeCredit(filed(parseScenario(s), income, stateAgi)).refundableCredits.find(c => c.programId === id)?.amount ??
    0
  );
}
const savedTotal = (s: UsScenario) => result(parseScenario(JSON.parse(JSON.stringify(s)))).bar.tax.netYearlyTax;
const filedBase = (s: UsScenario, unbound = false) => {
  const i = inputFor({
    jurisdiction: s.home,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    tenure: s.tenure,
  });
  assert.ok(i.federal.pass === "final");
  i.federal.lines.adjustedGrossIncome += s.filingUnit.adults.reduce(
    (sum, a) => sum + (a.annualQualifyingPension ?? 0) + (a.socialSecurityBenefits?.taxable ?? 0),
    0,
  );
  i.filingUnit.adults = s.filingUnit.adults.map((a, n) => ({ ...a, id: i.workers[n].workerId }));
  return calculateStateBase({ ...i, data: data(s).jurisdictions[0] }, unbound ? {} : { federalData: year.federal });
};
for (const [code, wage, pension] of [
  ["US-ME", 90000, 200],
  ["US-MA", 60000, 280],
  ["US-VT", 130000, 180],
] as const) {
  test(`${code} filed base prices a dollar of unclassified pension`, () => {
    const s = single(code, 60000, 70);
    s.filingUnit.adults[0].annualQualifyingPension = 1;
    assert.equal(completeCredit(filedBase(s))[0].adjustedGrossIncome, code === "US-ME" ? 60000 : 60001);
    s.filingUnit.adults[0].annualQualifyingPension = 20000;
    assert.equal(filedBase(s).status, "incomplete");
  });
  test(`${code} gross bill and pension combined`, () => {
    const s = owner(code, wage, 15);
    if (code === "US-MA") s.filingUnit.maWaterSewer = 0;
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    s.filingUnit.adults[0].annualQualifyingPension = pension;
    gap(s, /pension|annualPropertyBill/i);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    assert.ok(savedTotal(s));
  });
}
test("ME deferred bill and cash ledger", () => {
  const s = owner("US-ME", 40000, 0);
  Object.assign(s.filingUnit, { meDeferredTax: 3000, meDisabledVeteran: false });
  assert.equal(savedTotal(s), 4500);
  assert.equal(filedAward(s, 40000, "me-property-fairness"), 1400);
  assert.equal(result(s).tax("property"), 0);
});
test("ME omitted VA below age 65", () => {
  const s = single("US-ME", 40000, 64);
  s.household.monthlyQualifyingRent = 2100;
  gap(s, /meDisabledVeteran/);
  assert.match(JSON.stringify(filed(s, 40000)), /meDisabledVeteran/);
  s.filingUnit.meDisabledVeteran = false;
  assert.equal(savedTotal(s), 5985);
  s.filingUnit.meDisabledVeteran = true;
  assert.equal(savedTotal(s), 4985);
});
test("ME repayments affect both fairness credits", () => {
  const s = owner("US-ME", 10000, 3000);
  s.filingUnit.meDisabledVeteran = false;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 0, nontaxable: 14000 };
  for (const [id, award] of [
    ["me-property-fairness", 2000],
    ["me-sales-fairness-single", 155],
  ] as const) {
    assert.equal(credit(parseScenario(s), id), award);
    assert.equal(filedAward(s, 10000, id), award);
  }
});
test("ME Schedule 1S uses net benefits and caps phaseout above end", () => {
  const s = single("US-ME", 0);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 50000,
    mePension: "ordinary",
    socialSecurityBenefits: { gross: 24000, taxable: 0, nontaxable: 14000 },
  });
  assert.equal(base(parseScenario(s)).subtractions, 35824);
  assert.equal(completeCredit(filedBase(s))[0].subtractions, 35824);
  a.grossAnnualWages = 200000;
  assert.equal(base(s).subtractions, 0);
});
test("MA Schedule CB eligible share keeps full annual bill", () => {
  const s = owner("US-MA", 50000, 7000);
  Object.assign(s.filingUnit, {
    maEligiblePropertyTax: 3850,
    maAssessedValue: 500000,
    maAdditionalIncome: 0,
    maWaterSewer: 0,
  });
  assert.equal(savedTotal(s), 16057);
  assert.equal(filedAward(s, 50000, "ma-senior-circuit-breaker"), 0);
});
test("MA reciprocal AGI and Schedule Y", () => {
  for (const joint of [false, true]) {
    const s = joint
      ? household("US-MA", {
          wages: [16000, 0],
          status: "married-filing-jointly",
          adultAge: 65,
          entries: { monthlyQualifyingRent: 0 },
        })
      : single("US-MA", 8000);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: joint ? 15000 : 10000, maPension: "reciprocal" });
    assert.equal(result(parseScenario(s)).income.stateTaxes[0].netIncomeTax, joint ? 229 : 114);
    assert.equal(completeCredit(filedBase(s))[0].adjustedGrossIncome, joint ? 31000 : 18000);
  }
});
test("MA standalone CB reconstructs age blindness dependents and exempt pension", () => {
  const s = owner("US-MA", 40000, 4500);
  const a = s.filingUnit.adults[0];
  Object.assign(s.filingUnit, { maAssessedValue: 500000, maAdditionalIncome: 0, maWaterSewer: 0 });
  a.legallyBlind = true;
  const award = () => filedAward(s, 40000, "ma-senior-circuit-breaker");
  assert.equal(award(), 790);
  s.filingUnit.dependents.push(child(8));
  assert.equal(award(), 890);
  Object.assign(a, { annualQualifyingPension: 10000, maPension: "exempt" });
  assert.equal(award(), 0);
});
test("MA CB repayment and water tolerance", () => {
  const s = owner("US-MA", 40000, 7000);
  Object.assign(s.filingUnit, { maAssessedValue: 500000, maAdditionalIncome: 0, maWaterSewer: 0 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 0, nontaxable: 14000 };
  assert.equal(cb(parseScenario(s)), 1670);
  assert.equal(filedAward(s, 40000, "ma-senior-circuit-breaker"), 1670);
  delete s.filingUnit.maWaterSewer;
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 8205;
  assert.equal(cb(s), 2875);
  s.homeOverrides.annualPropertyBill = 8204;
  gap(s, /maWaterSewer/);
});
test("MA pension and other CB income jointly material", () => {
  const s = single("US-MA", 50000, 70);
  s.filingUnit.adults[0].annualQualifyingPension = 280;
  s.filingUnit.maTaxableRental = true;
  s.household.monthlyQualifyingRent = 1657;
  gap(s, /maAdditionalIncome|maPension/);
});
test("VT subsidy unknown and both saved answers", () => {
  const s = single("US-VT", 20000, 70);
  s.filingUnit.adults[0].vtVeteran = false;
  s.household.monthlyQualifyingRent = 500;
  gap(s, /housingSubsidyStatus/);
  s.housingSubsidyStatus = "unknown";
  gap(s, /housingSubsidyStatus/);
  assert.match(JSON.stringify(filed(s, 20000)), /housingSubsidyStatus/);
  s.housingSubsidyStatus = "subsidized";
  assert.equal(savedTotal(s), 985);
  s.housingSubsidyStatus = "unsubsidized";
  assert.equal(savedTotal(s)?.toFixed(2), "-136.14");
});
for (const [wage, gross, taxable, total] of [
  [35000, 10000, 8500, "5012.55"],
  [25000, 24000, 20400, "4355.34"],
] as const)
  test(`VT filed SSA lower bound ${gross}`, () => {
    const s = single("US-VT", wage, 70);
    s.housingSubsidyStatus = "unsubsidized";
    s.household.monthlyQualifyingRent = 1200;
    s.filingUnit.adults[0].socialSecurityBenefits = { gross, taxable };
    assert.equal(savedTotal(s)?.toFixed(2), total);
    assert.equal(filedAward(s, wage + taxable, "vt-renter-credit"), credit(s, "vt-renter-credit"));
  });
test("VT veteran service record and phaseout steps", () => {
  const s = single("US-VT", 0);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 20000, vtPension: "military" });
  gap(s, /vtVeteran/);
  Object.assign(s.filingUnit, { vtVeteran: true });
  assert.equal(savedTotal(s), -250);
  for (const [income, award] of [
    [25000, 250],
    [25099, 250],
    [25100, 245],
    [29999, 5],
    [30000, 0],
  ]) {
    a.annualQualifyingPension = income;
    assert.equal(credit(s, "vt-veteran"), award);
    assert.equal(filedAward(s, income, "vt-veteran"), award);
  }
});
test("VT separate public alternatives and high pension owner", () => {
  const s = household("US-VT", {
    wages: [50000, 0],
    status: "married-filing-jointly",
    adultAge: 70,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 6000, vtPension: "csrs" });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 6000, vtPension: "other" });
  assert.equal(base(s).subtractions, 6000);
  assert.equal(savedTotal(s), 6236);
  const o = owner("US-VT", 0, 4000);
  Object.assign(o.filingUnit.adults[0], { annualQualifyingPension: 150000, vtPension: "ordinary" });
  assert.equal(result(o).line("credit:vt-owner-property-credit:propertyBillFiscalYear"), undefined);
});

test("MA CB filed income cliff and reciprocal pension counted once", () => {
  const s = owner("US-MA", 77500, 10000);
  Object.assign(s.filingUnit, { maWaterSewer: 0, maAssessedValue: 500000, maAdditionalIncome: 0 });
  assert.equal(filedAward(s, 77500, "ma-senior-circuit-breaker"), 2320);
  Object.assign(s.filingUnit.adults[0], {
    grossAnnualWages: 67500,
    annualQualifyingPension: 10000,
    maPension: "reciprocal",
  });
  assert.equal(cb(parseScenario(s)), 2320);
  assert.equal(filedAward(s, 77500, "ma-senior-circuit-breaker"), 2320);
});
test("ME and MA missing net benefits matter only if the award can change", () => {
  for (const home of ["US-ME", "US-MA"] as const) {
    const s = owner(home, 30000, 4000);
    Object.assign(s.filingUnit, {
      maWaterSewer: 0,
      maAssessedValue: 500000,
      maAdditionalIncome: 0,
      meDisabledVeteran: false,
    });
    const a = s.filingUnit.adults[0];
    a.socialSecurityBenefits = { gross: 24000, taxable: 5000 };
    gap(s, /nontaxable/);
    assert.match(JSON.stringify(filed(s, 35000, 30000)), /nontaxable/);
    a.socialSecurityBenefits.taxable = 20400;
    const common = savedTotal(s);
    a.socialSecurityBenefits.nontaxable = 3600;
    assert.equal(savedTotal(s), common);
  }
});
test("ME railroad equivalents enter the same repayment and pension worksheets", () => {
  const s = single("US-ME", 0);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 50000,
    mePension: "ordinary",
    railroadEquivalentBenefits: { gross: 24000, taxable: 0, nontaxable: 14000 },
  });
  assert.equal(base(parseScenario(s)).subtractions, 35824);
});
test("VT unknown subsidy is immaterial for equal claims and veteran near the limit", () => {
  const s = single("US-VT", 20000);
  s.filingUnit.adults[0].vtVeteran = false;
  s.household.monthlyQualifyingRent = 1247;
  assert.equal(savedTotal(s)?.toFixed(2), "-136.14");
  const veteran = single("US-VT", 0);
  Object.assign(veteran.filingUnit.adults[0], { vtPension: "military", annualQualifyingPension: 29700 });
  assert.equal(savedTotal(veteran), 558);
  veteran.filingUnit.adults[0].annualQualifyingPension = 29699;
  gap(veteran, /vtVeteran/);
});

function joint(home: UsScenario["home"], wage: number, bill?: number) {
  return household(home, {
    wages: [wage, 0],
    status: "married-filing-jointly",
    adultAge: 70,
    ...(bill === undefined
      ? { entries: { monthlyQualifyingRent: 0 } }
      : { tenure: "owner", overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true } }),
  });
}
function checkAward(s: UsScenario, income: number, program: string, amount: number, stateAgi = income) {
  assert.equal(credit(s, program).toFixed(2), amount.toFixed(2));
  for (const unbound of [true, false]) {
    const lines = completeCredit(filed(parseScenario(s), income, stateAgi, unbound));
    assert.equal(
      (lines.refundableCredits.find(c => c.programId === program)?.amount ?? 0).toFixed(2),
      amount.toFixed(2),
    );
  }
}
test("VT pays each qualifying veteran and preserves legacy one-person claims", () => {
  const s = joint("US-VT", 0);
  for (const a of s.filingUnit.adults)
    Object.assign(a, { vtPension: "military", annualQualifyingPension: 12500, vtVeteran: true });
  assert.equal(savedTotal(s), -500);
  checkAward(s, 25000, "vt-veteran", 500, 0);
  s.filingUnit.adults[0].vtVeteran = false;
  assert.equal(savedTotal(s), -250);
  s.filingUnit.adults.reverse();
  checkAward(s, 25000, "vt-veteran", 250, 0);
  for (const a of s.filingUnit.adults) delete a.vtVeteran;
  s.filingUnit.vtVeteran = true;
  gap(s, /vtVeteran/);
  s.filingUnit.vtVeteran = false;
  assert.equal(savedTotal(s), 0);
});
test("VT missing veteran records combine at phaseout and apply without a pension", () => {
  const s = joint("US-VT", 0);
  for (const a of s.filingUnit.adults) Object.assign(a, { vtPension: "military", annualQualifyingPension: 14900 });
  gap(s, /vtVeteran/);
  assert.match(JSON.stringify(filed(s, 29800)), /vtVeteran/);
  s.filingUnit.adults[1].vtVeteran = false;
  assert.equal(savedTotal(s), 0);
  const wage = single("US-VT", 20000, 70);
  gap(wage, /vtVeteran/);
  assert.match(JSON.stringify(filed(wage, 20000)), /vtVeteran/);
  wage.filingUnit.adults[0].vtVeteran = true;
  assert.equal(savedTotal(wage), 1485);
  checkAward(wage, 20000, "vt-veteran", 250);
});
test("ME spouses share one repayment allowance across Schedule 1S", () => {
  const s = joint("US-ME", 90000);
  for (const a of s.filingUnit.adults)
    Object.assign(a, {
      mePension: "ordinary",
      annualQualifyingPension: 25000,
      socialSecurityBenefits: { gross: 30000, taxable: 25435 },
    });
  assert.equal(savedTotal(s)?.toFixed(2), "32574.37");
  assert.equal(base(s).subtractions, 90518);
  for (const unbound of [true, false]) assert.equal(completeCredit(filedBase(s, unbound))[0].subtractions, 90518);
  for (const split of [0, 76, 153]) {
    for (const [i, a] of s.filingUnit.adults.entries()) {
      assert.ok(a.socialSecurityBenefits);
      a.socialSecurityBenefits.nontaxable = 4565 - (i ? 153 - split : split);
    }
    assert.equal(savedTotal(s)?.toFixed(2), "32563.37");
    assert.equal(completeCredit(filedBase(s))[0].subtractions, 90671);
  }
});
for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const)
  test(`MA spouse repayment on zero-gross ${kind}`, () => {
    const s = joint("US-MA", 50000, 7000);
    Object.assign(s.filingUnit, { maWaterSewer: 0, maAdditionalIncome: 0, maAssessedValue: 500000 });
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17000, nontaxable: 7000 };
    const second = s.filingUnit.adults[1];
    second[kind] = { gross: 0, taxable: 0 };
    gap(s, /nontaxable/);
    for (const unbound of [true, false]) assert.match(JSON.stringify(filed(s, 67000, 50000, unbound)), /nontaxable/);
    second[kind] = { gross: 0, taxable: 0, nontaxable: -4000 };
    assert.equal(savedTotal(s), 14758);
    checkAward(s, 67000, "ma-senior-circuit-breaker", 140, 50000);
    second[kind] = { gross: 0, taxable: 0, nontaxable: 0 };
    assert.equal(savedTotal(s), 14898);
  });
test("MA filed classification compares liability after NTS and Limited Income Credit", () => {
  const s = single("US-MA", 0, 70);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 6000;
  assert.equal(savedTotal(s), 0);
  assert.equal(completeCredit(filedBase(s))[0].adjustedGrossIncome, 6000);
  for (const kind of ["ordinary", "exempt", "reciprocal"] as const) {
    a.maPension = kind;
    assert.equal(savedTotal(s), 0);
    assert.equal(filedBase(s).status, "complete");
  }
  delete a.maPension;
  a.annualQualifyingPension = 8150;
  assert.equal(savedTotal(s), 15);
  assert.equal(filedBase(s).status, "complete");
  a.annualQualifyingPension = 8160;
  gap(s, /maPension/);
  assert.equal(filedBase(s).status, "incomplete");
});
test("VT default filed renter uses the same section 86 cap as the bound calculator", () => {
  const s = single("US-VT", 35000, 70);
  s.household.monthlyQualifyingRent = 1200;
  s.housingSubsidyStatus = "unsubsidized";
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500 };
  assert.equal(savedTotal(s)?.toFixed(2), "5012.55");
  checkAward(s, 43500, "vt-renter-credit", 465.45);
});
test("MA production Form 1 counts a senior dependent with reciprocal pension", () => {
  const s = single("US-MA", 50000, 70);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 10000, maPension: "reciprocal" });
  s.filingUnit.dependents.push(child(67, { relationship: "other" }));
  checkAward(parseScenario(s), 60000, "ma-child-family", 440);
  assert.equal(savedTotal(s), 9267);
  s.filingUnit.maForm1 = { paidOverHalfHomeUpkeep: false };
  checkAward(parseScenario(s), 60000, "ma-child-family", 0);
  assert.equal(savedTotal(s), 9707);
});
test("MA CB uses the qualifying assessment and eligible tax independently of the cash bill", () => {
  const s = owner("US-MA", 50000, 14000);
  Object.assign(s.filingUnit, {
    maAssessedValue: 1500000,
    maEligiblePropertyTax: 8500,
    maAdditionalIncome: 0,
    maWaterSewer: 0,
  });
  assert.equal(savedTotal(s), 23057);
  s.filingUnit.maAssessedValue = 900000;
  assert.equal(savedTotal(s), 20167);
  checkAward(s, 50000, "ma-senior-circuit-breaker", 2890);
});

test("ME filed Schedule 1S uses one federal line 6b even without bound federal data", () => {
  const s = joint("US-ME", 90000);
  for (const a of s.filingUnit.adults)
    Object.assign(a, {
      mePension: "ordinary",
      annualQualifyingPension: 25000,
      socialSecurityBenefits: { gross: 30000, taxable: 25435 },
    });
  assert.equal(completeCredit(filedBase(s, true))[0].subtractions, 90518);
});
test("MA filed Schedule CB accounts for a negative second Box 5", () => {
  const s = joint("US-MA", 50000, 7000);
  Object.assign(s.filingUnit, { maWaterSewer: 0, maAdditionalIncome: 0, maAssessedValue: 500000 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17000, nontaxable: 7000 };
  s.filingUnit.adults[1].socialSecurityBenefits = { gross: 0, taxable: 0 };
  assert.match(JSON.stringify(filed(s, 67000, 50000, true)), /nontaxable/);
});
test("VT default filed credit requires personal service confirmation without military pension", () => {
  const s = single("US-VT", 20000, 70);
  assert.match(JSON.stringify(filed(s, 20000, 20000, true)), /vtVeteran/);
});
test("MA no wage or payroll deductions need no bound payroll table for NTS", () => {
  const s = single("US-MA", 0, 70);
  s.filingUnit.adults[0].annualQualifyingPension = 6000;
  assert.equal(completeCredit(filedBase(s, true))[0].adjustedGrossIncome, 6000);
});
for (const code of ["US-ME", "US-VT"] as const)
  test(`${code} zero-gross spouse offsets combined net benefits`, () => {
    const s = joint(code, 30000, code === "US-ME" ? 3000 : undefined);
    s.filingUnit.meDisabledVeteran = false;
    if (code === "US-VT") {
      s.housingSubsidyStatus = "unsubsidized";
      s.household.monthlyQualifyingRent = 1200;
    }
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17000, nontaxable: 7000 };
    s.filingUnit.adults[1].socialSecurityBenefits = { gross: 0, taxable: 0 };
    gap(s, /nontaxable/);
    assert.match(JSON.stringify(filed(s, 47000, 30000)), /nontaxable/);
    s.filingUnit.adults[1].socialSecurityBenefits.nontaxable = -4000;
    const lower = savedTotal(s);
    s.filingUnit.adults[1].socialSecurityBenefits.nontaxable = 0;
    const upper = savedTotal(s);
    assert.ok(upper !== undefined && lower !== undefined && upper !== null && lower !== null && upper - lower > 15);
  });
test("VT zero-wage filed owner excludes an over-limit pension without a payroll worksheet", () => {
  const s = owner("US-VT", 0, 4000);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 150000, vtPension: "ordinary" });
  for (const unbound of [true, false]) {
    const credits = completeCredit(filed(s, 150000, 150000, unbound));
    assert.equal(credits.returnLines["credit:vt-owner-property-credit:propertyBillFiscalYear"], undefined);
  }
});
test("VT spouse repayment can cross the future owner income limit", () => {
  const s = joint("US-VT", 94000, 4000);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17000, nontaxable: 7000 };
  const second = s.filingUnit.adults[1];
  second.socialSecurityBenefits = { gross: 0, taxable: 0 };
  const key = "credit:vt-owner-property-credit:propertyBillFiscalYear";
  for (const [repayment, year] of [
    [undefined, 2028],
    [0, undefined],
    [-4000, 2028],
  ] as const) {
    second.socialSecurityBenefits.nontaxable = repayment;
    assert.equal(result(parseScenario(s)).line(key), year);
    assert.equal(completeCredit(filed(s, 111000, 94000)).returnLines[key], year);
  }
});
