import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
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
