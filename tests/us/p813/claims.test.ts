import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateFederalSubtraction } from "../../../src/us/engine/state/federal-deduction/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import goldens from "./returns.json" with { type: "json" };

const credits = createStateCreditCalculator({ federalData: year.federal });
function column(home: UsScenario["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(c => c.jurisdiction === home) };
}
function filedReturn(s: UsScenario) {
  const data = column(s.home);
  const { bar, income } = complete(s, data);
  const { quantities } = calculateHousehold(s, data);
  assert.ok(quantities.workers.status === "complete");
  const filed = {
    data: data.jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    base: income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filed);
  assert.ok(schedule.status === "complete");
  return { ...filed, schedule: schedule.value };
}

test("Iowa applies the age-at-year-end alternate exclusion on filed line 5 before credits", () => {
  for (const status of ["married-filing-jointly", "head-of-household"] as const) {
    const joint = status === "married-filing-jointly";
    const parent = child(85, { relationship: "other", otherDependentCreditEligible: true });
    const s = household("US-IA", { status, wages: joint ? [36500, 0] : [36500], dependents: joint ? [] : [parent] });
    s.seniorResidence = "launch-2026";
    const elder = s.filingUnit.adults[joint ? 1 : 0];
    elder.age = 65;
    const filed = filedReturn(s);
    // The filed return itemizes $20,000 and claims the $6,000 federal enhanced deduction.
    const base = { ...filed.base, election: "itemized" as const, deduction: 26000, taxableIncome: 10500 };
    const elections = { federal: "itemized-income-tax" as const, state: base.election };
    const input = { ...filed, elections, base };
    const schedule = calculateStateSchedule(input);
    assert.ok(schedule.status === "complete");
    assert.equal(schedule.value.returnLines["ia-schedule"], 399);
    assert.equal(schedule.value.returnLines["ia-alternate"], 194);
    assert.equal(schedule.value.taxBeforeCredits, goldens.boundaries.IA.alternate.line5);
    const result = credits({ ...input, schedule: schedule.value });
    assert.ok(result.status === "complete");
    assert.equal(result.value.returnLines["credit:ia-senior-credit:applied"], 20);
    assert.equal(result.value.returnLines.incomeTaxAfterCredits, joint ? goldens.boundaries.IA.alternate.jointTax : 54);

    // January 1 qualifies for the personal credit, but the alternate worksheet tests December 31.
    Object.assign(elder, { age: 64, januaryFirstBirthday: true });
    const younger = calculateStateSchedule(input);
    assert.ok(younger.status === "complete");
    assert.equal(younger.value.taxBeforeCredits, 399);
  }
});

test("Missouri selects its federal deduction percentage after MO-A retirement modifications", () => {
  const s = household("US-MO", { wages: [90000], adultAge: 67 });
  s.seniorResidence = "launch-2026";
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 20000;
  const filed = filedReturn(s);
  const expected = goldens.boundaries.MO.military;
  const publicOnly = calculateFederalSubtraction({
    ...filed,
    federal: filed.federal.lines,
    jurisdictionInputs: { ...filed.jurisdictionInputs, moPensions: { [adult.id]: { public: 20000 } } },
  });
  // Public pensions appear in Part 3, after the line 6 lookup. The $110,000 band gives 5%.
  assert.deepEqual(publicOnly, { status: "complete", value: 703 });
  for (const type of [
    { public: 0, military: 20000 },
    { public: 0, railroad: 20000 },
  ]) {
    const input = { ...filed, jurisdictionInputs: { ...filed.jurisdictionInputs, moPensions: { [adult.id]: type } } };
    const sub = calculateFederalSubtraction({ ...input, federal: filed.federal.lines });
    assert.ok(sub.status === "complete");
    assert.equal(sub.value, expected.federalDeduction);
    const bases = calculateStateBase({ ...input, federalTaxSubtraction: sub.value }, { federalData: year.federal });
    assert.ok(bases.status === "complete");
    const base = bases.value[0];
    assert.equal(base.adjustedGrossIncome, 90000);
    assert.equal(base.taxableIncome, expected.taxable);
    const schedule = calculateStateSchedule({ ...input, base });
    assert.ok(schedule.status === "complete");
    assert.equal(schedule.value.taxBeforeCredits, expected.state);
  }
  // The household input also supports separately reported Railroad Retirement Board equivalent benefits.
  const rr = household("US-MO", { wages: [93000], adultAge: 67 });
  rr.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  const result = complete(rr, column(rr.home));
  assert.equal(result.income.stateReturn.bases[0].federalTaxSubtraction, 2110);
  assert.equal(result.tax("state-income"), 3238);
});

test("Iowa reimburses both filed rent years after a move to ownership", () => {
  const scenario = household("US-IA", {
    wages: [35000],
    adultAge: 67,
    tenure: "owner",
    overrides: { annualPropertyBill: 1838 },
  });
  scenario.seniorResidence = "launch-2026";
  const filed = filedReturn(scenario);
  const claims = [
    {
      ageAtBaseYearEnd: 64,
      totallyDisabledAtBaseYearEnd: true,
      baseYear: 2024,
      householdIncome: 12000,
      qualifyingRent: 5000,
    },
    { ageAtBaseYearEnd: 65, baseYear: 2025, householdIncome: 17115, qualifyingRent: 4000 },
  ];
  for (const [age, iaRentReceipts, award] of [
    [67, claims, 1460],
    [43, claims, 1460],
    [67, [], 0],
    [67, [{ ageAtBaseYearEnd: 65, baseYear: 2025, householdIncome: 17114.99, qualifyingRent: 4000 }], 644],
  ] as const) {
    const filingUnit = structuredClone(filed.filingUnit);
    filingUnit.adults[0].age = age;
    const result = credits({
      ...filed,
      filingUnit,
      jurisdictionInputs: { ...filed.jurisdictionInputs, iaRentReceipts },
    });
    assert.ok(result.status === "complete");
    assert.equal(result.value.returnLines["credit:ia-ordinary-housing-credit:applied"], award);
    assert.equal(
      result.value.returnLines.incomeTaxAfterCredits,
      filed.schedule.taxBeforeCredits - result.value.nonrefundableCredits.reduce((sum, c) => sum + c.amount, 0),
    );
  }
});

test("Missouri PTC applies income and expense midpoints and respects filed survivor eligibility", () => {
  const scenario = household("US-MO", {
    wages: [14000],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: 1550 },
  });
  const filed = filedReturn(scenario);
  for (const [age, income, qualifies, award] of [
    [65, 14300, false, 1550],
    [65, 14301, false, 1529],
    [65, 42201, false, 0],
    [60, 14300, true, 1550],
    [60, 14300, false, 0],
    [45, 14300, true, 1550],
  ] as const) {
    const filingUnit = structuredClone(filed.filingUnit);
    Object.assign(filingUnit.adults[0], { age, legallyBlind: age === 45 });
    const r = credits({
      ...filed,
      filingUnit,
      jurisdictionInputs: { ...filed.jurisdictionInputs, moPtcEligible: qualifies, moPtcHouseholdIncome: income },
    });
    assert.ok(r.status === "complete");
    assert.equal(r.value.returnLines["credit:mo-property-relief-deferred:applied"], award);
  }
  const renter = household("US-MO", {
    wages: [14000],
    adultAge: 65,
    entries: { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 },
  });
  assert.equal(complete(renter, column("US-MO")).credit("mo-property-relief-deferred"), 1055);
});

test("Missouri MO-A caps each pension and phases private pensions from modified income", () => {
  const scenario = household("US-MO", { wages: [30000], adultAge: 67 });
  scenario.seniorResidence = "launch-2026";
  const adult = scenario.filingUnit.adults[0];
  adult.annualQualifyingPension = 60000;
  adult.socialSecurityBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  const filed = filedReturn(scenario);
  for (const [publicPension, expected] of [
    [60000, 48967],
    [10000, 17000],
    [0, 17000],
  ]) {
    const result = calculateStateBase(
      {
        ...filed,
        jurisdictionInputs: { ...filed.jurisdictionInputs, moPensions: { [adult.id]: { public: publicPension } } },
      },
      { federalData: year.federal },
    );
    assert.ok(result.status === "complete");
    assert.equal(result.value[0].exemptions, expected);
  }
  for (const [wages, expected] of [
    [15000, 6000],
    [16000, 5000],
    [21000, 0],
  ]) {
    const s = household("US-MO", { wages: [wages], adultAge: 67 });
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].annualQualifyingPension = 10000;
    assert.equal(complete(s, column(s.home)).income.stateReturn.bases[0].exemptions, expected);
  }
});

test("Illinois extends its childless EITC past federal retirement age", () => {
  const s = household("US-IL", { wages: [10000], adultAge: 67 });
  const r = complete(s, column(s.home));
  assert.equal(r.income.federal.earnedIncomeCredit, 0);
  // $10,000 is on the 2026 childless plateau ($664). Illinois pays 20%.
  assert.equal(r.credit("il-eitc"), 133);
});

test("Missouri prices a fully refundable gross owner bill and a pension already covered by the deduction", () => {
  const s = household("US-MO", {
    wages: [0],
    adultAge: 67,
    tenure: "owner",
    overrides: { annualPropertyBill: 1000, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 13000;
  const r = complete(s, column(s.home));
  assert.equal(r.tax("property"), 1000);
  assert.equal(r.credit("mo-property-relief-deferred"), 1000);
  assert.equal(r.bar.tax.netYearlyTax, 0);
});

function gap(s: UsScenario, path: string) {
  const bar = calculateHousehold(s, column(s.home)).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.ok(bar.incomeTax.status === "incomplete" && bar.incomeTax.gaps.some(g => g.path === path));
}

function filedCredit(s: UsScenario, id: string) {
  const r = credits(filedReturn(s));
  assert.ok(r.status === "complete");
  return r.value.returnLines[`credit:${id}:applied`];
}

const rent = { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 };
const noLocal = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };

test("Missouri disability and Iowa base-year disability reach both household and filed credits", () => {
  for (const age of [43, 58]) {
    const s = household("US-MO", { wages: [0], adultAge: age, entries: rent });
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 0, nontaxable: 12000 };
    gap(s, "moPtcEligible");
    assert.ok(s.homeOverrides);
    for (const eligible of [false, true]) {
      s.homeOverrides.moPtcEligible = eligible;
      const expected = goldens.boundaries.MO.disabledRenter;
      const r = complete(s, column(s.home));
      assert.equal(r.bar.tax.netYearlyTax, eligible ? expected.total : 0);
      assert.equal(filedCredit(s, "mo-property-relief-deferred"), eligible ? expected.award : 0);
      const filed = filedReturn(s);
      const unknown = credits({
        ...filed,
        jurisdictionInputs: { ...filed.jurisdictionInputs, moPtcEligible: undefined },
      });
      assert.ok(unknown.status === "incomplete" && unknown.gaps.some(g => g.path === "moPtcEligible"));
    }
  }
  for (const age of [43, 64]) {
    const s = household("US-IA", { wages: [age === 64 ? 15000 : 18000], adultAge: age, entries: rent });
    gap(s, "iaRentReceipts");
    const claim = {
      baseYear: 2025,
      householdIncome: age === 64 ? 12000 : 13000,
      qualifyingRent: age === 64 ? 6000 : 12000,
      ageAtBaseYearEnd: age - 1,
    };
    assert.ok(s.homeOverrides);
    s.homeOverrides.iaRentReceipts = [claim];
    gap(s, "iaRentReceipts");
    s.homeOverrides.iaRentReceipts = [];
    const before = complete(s, column(s.home)).bar.tax.netYearlyTax;
    assert.ok(before !== null);
    s.homeOverrides.iaRentReceipts = [{ ...claim, totallyDisabledAtBaseYearEnd: true }];
    const r = complete(s, column(s.home));
    const expected = goldens.boundaries.IA.disabledRenter;
    assert.equal(r.bar.tax.netYearlyTax, before - expected.award);
    if (age === 64) assert.equal(r.bar.tax.netYearlyTax, expected.total);
    assert.equal(filedCredit(s, "ia-ordinary-housing-credit"), expected.award);
    const filed = filedReturn(s);
    const unknown = credits({ ...filed, jurisdictionInputs: { ...filed.jurisdictionInputs, iaRentReceipts: [claim] } });
    assert.ok(unknown.status === "incomplete" && unknown.gaps.some(g => g.path === "iaRentReceipts"));
  }
});

test("Missouri carries net Social Security through MO-PTS, MO-A and both spouse allocations", () => {
  const s = household("US-MO", { wages: [0], adultAge: 67, entries: rent });
  const expected = goldens.boundaries.MO.repaidBenefits;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 0, nontaxable: expected.income };
  assert.equal(complete(s, column(s.home)).bar.tax.netYearlyTax, expected.total);
  assert.equal(filedCredit(s, "mo-property-relief-deferred"), expected.award);
  const filed = filedReturn(s);
  const noSplit = structuredClone(filed.filingUnit);
  const statement = noSplit.adults[0].socialSecurityBenefits;
  assert.ok(statement);
  delete statement.nontaxable;
  const missing = credits({ ...filed, filingUnit: noSplit });
  assert.ok(missing.status === "incomplete" && missing.gaps.some(g => g.path === "moPtcHouseholdIncome"));
  statement.gross = 12000;
  const bounded = credits({ ...filed, filingUnit: noSplit });
  assert.ok(bounded.status === "complete");
  assert.equal(bounded.value.returnLines["credit:mo-property-relief-deferred:applied"], expected.award);

  const j = household("US-MO", {
    status: "married-filing-jointly",
    wages: [0, 70000],
    adultAge: 67,
    overrides: noLocal,
  });
  const [a, b] = j.filingUnit.adults;
  a.annualQualifyingPension = 10000;
  a.socialSecurityBenefits = { gross: 24000, taxable: 3400, nontaxable: 600 };
  b.socialSecurityBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  assert.ok(j.homeOverrides);
  j.homeOverrides.moPensions = { [a.id]: { public: 10000 } };
  const joint = goldens.boundaries.MO.jointRepayments;
  for (const reversed of [false, true]) {
    if (reversed) j.filingUnit.adults.reverse();
    const result = complete(j, column(j.home));
    assert.equal(result.tax("state-income"), joint.state);
    assert.equal(result.bar.tax.netYearlyTax, joint.total);
    const f = filedReturn(j);
    const bases = calculateStateBase(
      { ...f, federalTaxSubtraction: result.income.stateReturn.bases[0].returnLines.combinedFederalTaxSubtraction },
      { federalData: year.federal },
    );
    assert.ok(bases.status === "complete");
    const pension = bases.value.find(base => base.adultIds.includes(a.id));
    assert.ok(pension);
    assert.equal(pension.returnLines.spouseAgiShare, joint.share / 100);
    assert.equal(pension.returnLines.pensionAndSocialSecurityExemption, 20400 + joint.publicExemption);
    assert.equal(
      bases.value.reduce((sum, base) => {
        const schedule = calculateStateSchedule({ ...f, base });
        assert.ok(schedule.status === "complete");
        return sum + schedule.value.taxBeforeCredits;
      }, 0),
      joint.state,
    );
  }
});

test("Missouri prices immaterial pension classifications and preserves a material gap", () => {
  const expected = goldens.boundaries.MO.smallPension;
  for (const wage of [20000, 60000]) {
    const s = household("US-MO", {
      wages: [wage],
      adultAge: 67,
      entries: rent,
      overrides: wage === 60000 ? noLocal : {},
    });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    const common = complete(s, column(s.home));
    assert.ok(s.homeOverrides);
    if (wage === 20000) assert.equal(common.bar.tax.netYearlyTax?.toFixed(2), expected.lowTotal.toFixed(2));
    else assert.equal(common.tax("state-income"), expected.ordinary);
    const unclassified = filedReturn(s);
    const fixed = calculateStateBase(
      { ...unclassified, federalTaxSubtraction: common.income.stateReturn.bases[0].federalTaxSubtraction },
      { federalData: year.federal },
    );
    assert.ok(fixed.status === "complete");
    assert.equal(fixed.value[0].taxableIncome, common.income.stateReturn.bases[0].taxableIncome);
    for (const type of [{ public: 0 }, { public: 100 }, { public: 0, military: 100 }, { public: 0, railroad: 100 }]) {
      s.homeOverrides.moPensions = { [a.id]: type };
      const r = complete(s, column(s.home));
      const f = filedReturn(s);
      const base = calculateStateBase(
        { ...f, federalTaxSubtraction: r.income.stateReturn.bases[0].federalTaxSubtraction },
        { federalData: year.federal },
      );
      assert.ok(base.status === "complete");
      const schedule = calculateStateSchedule({ ...f, base: base.value[0] });
      assert.ok(schedule.status === "complete");
      const tax = credits({ ...f, base: base.value[0], schedule: schedule.value });
      assert.ok(tax.status === "complete");
      assert.equal(tax.value.netIncomeTax, r.tax("state-income"));
      if (wage === 20000) assert.equal(r.bar.tax.netYearlyTax, common.bar.tax.netYearlyTax);
      else
        assert.equal(
          r.tax("state-income"),
          Object.values(type).some(Boolean) ? expected.fullyExempt : expected.ordinary,
        );
    }
    delete s.homeOverrides.moPensions;
    a.annualQualifyingPension = 20000;
    gap(s, "moPensions");
  }
});

test("Missouri private-pension phaseout excludes taxable Social Security on both returns", () => {
  const s = household("US-MO", { wages: [9000], adultAge: 67, overrides: noLocal });
  s.seniorResidence = "launch-2026";
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 16000,
    socialSecurityBenefits: { gross: 26000, taxable: 7900, nontaxable: 18100 },
  });
  const expected = goldens.boundaries.MO.privatePhaseout;
  const r = complete(s, column(s.home));
  assert.equal(r.tax("state-income"), expected.state);
  const f = filedReturn(s);
  const base = calculateStateBase(
    { ...f, federalTaxSubtraction: r.income.stateReturn.bases[0].federalTaxSubtraction },
    { federalData: year.federal },
  );
  assert.ok(base.status === "complete");
  assert.equal(base.value[0].exemptions, expected.exemption);
});

test("Missouri blind owner below county freeze age owes the ordinary bill", () => {
  const s = household("US-MO", {
    wages: [90000],
    adultAge: 45,
    tenure: "owner",
    entries: { homeValue: 250000 },
    overrides: noLocal,
  });
  s.filingUnit.adults[0].legallyBlind = true;
  const r = complete(s, column(s.home));
  const bill = r.tax("property");
  assert.ok(s.homeOverrides && bill !== undefined && bill > 0);
  assert.equal(bill.toFixed(2), goldens.boundaries.MO.countyBills.blindOwner.toFixed(2));
  assert.equal(filedCredit(s, "mo-property-relief-deferred"), 0);
  s.homeOverrides.annualPropertyBill = r.tax("property");
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(complete(s, column(s.home)).bar.tax.netYearlyTax, r.bar.tax.netYearlyTax);
});

test("Missouri combines pension and disability uncertainty against one $15 limit", () => {
  const s = household("US-MO", {
    wages: [29550],
    adultAge: 43,
    entries: { ...rent, monthlyQualifyingRent: 251 },
    overrides: noLocal,
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 100;
  assert.ok(s.homeOverrides);
  s.homeOverrides.moPensions = { [a.id]: { public: 0 } };
  const f = filedReturn(s);
  const ordinary = complete(s, column(s.home));
  const allowed = credits({ ...f, jurisdictionInputs: { ...f.jurisdictionInputs, moPtcEligible: true } });
  assert.ok(allowed.status === "complete");
  assert.equal(allowed.value.returnLines["credit:mo-property-relief-deferred:applied"], 15);
  delete s.homeOverrides.moPensions;
  gap(s, "moPensions");
  const both = calculateStateBase(
    {
      ...f,
      jurisdictionInputs: { ...f.jurisdictionInputs, moPensions: undefined },
      federalTaxSubtraction: ordinary.income.stateReturn.bases[0].federalTaxSubtraction,
    },
    { federalData: year.federal },
  );
  assert.ok(both.status === "incomplete" && both.gaps.some(g => g.path === "moPensions"));
});
