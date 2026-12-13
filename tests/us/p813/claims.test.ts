import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, household, year } from "../p414-midwest/production.ts";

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
