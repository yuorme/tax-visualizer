import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import { calculate, entry, input } from "../p6c-w/helpers.ts";
import golden from "./golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
});

function renter(home: "US-NM" | "US-HI" | "US-WA") {
  const s = scenario(home === "US-WA" ? [10000, 10000] : [20000]);
  s.home = home;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 };
  for (const adult of s.filingUnit.adults) {
    if (home === "US-HI") Object.assign(adult, { hiDisability: false, hiPresenceMonths: 12 });
    adult.traditional401kAnnual = 0;
    adult.roth401kAnnual = 0;
  }
  s.filingUnit.dependents = [
    home === "US-WA"
      ? child("child")
      : child("student", { age: 23, fullTimeStudent: true, childTaxCreditQualifyingChild: false }),
  ];
  if (home === "US-HI") s.filingUnit.dependents[0].hiPresenceMonths = 12;
  if (home === "US-NM") s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  return s;
}

function result(s: UsScenario, credits: string[]) {
  const column = year.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(column, s.home);
  const [bar] = calculateHousehold(s, { ...year, jurisdictions: [column] }).results;
  const lines = complete(bar.incomeTax).stateTaxes[0].returnLines;
  assert.equal(bar.tax.eligibleForRanking, true);
  assert.ok(bar.tax.netYearlyTax !== null);
  return {
    credits: Object.fromEntries(credits.map(id => [id, lines[`credit:${id}:applied`]])),
    yearlyTax: Number(bar.tax.netYearlyTax.toFixed(2)),
  };
}

for (const code of ["NM", "HI"] as const) {
  test(`${code} single renter with a self-supporting 23-year-old student`, () => {
    const expected = golden[code];
    assert.deepEqual(result(renter(`US-${code}`), Object.keys(expected.credits)), expected);
  });
}

// The student may instead qualify as a dependent. An ITIN does not bar the state child or exemption amounts.
for (const code of ["NM", "HI"] as const) {
  test(`${code} renter supports a dependent student with an ITIN`, () => {
    const s = renter(`US-${code}`);
    Object.assign(s.filingUnit.dependents[0], { otherDependentCreditEligible: true, eligibleSsn: false });
    const expected =
      code === "NM"
        ? { "nm-child-income-credit": 656, "nm-low-income-comprehensive-rebate": 124 }
        : { "hi-refundable-food-excise": 340, "hi-low-income-renter-credit": 100 };
    assert.deepEqual(result(s, Object.keys(expected)).credits, expected);
  });
}

test("NM counts a qualifying relative for the rebate alone", () => {
  const s = renter("US-NM");
  s.filingUnit.dependents = [
    child("relative", {
      age: 60,
      relationship: "other",
      childTaxCreditQualifyingChild: false,
      eitcQualifyingChild: false,
      otherDependentCreditEligible: true,
    }),
  ];
  const expected = { "nm-child-income-credit": 0, "nm-low-income-comprehensive-rebate": 124 };
  assert.deepEqual(result(s, Object.keys(expected)).credits, expected);
});

test("NM counts a child claimed by the noncustodial parent for the child credit and rebate", () => {
  const s = renter("US-NM");
  s.filingUnit.dependents = [child("child", { monthsInHome: 4, eitcQualifyingChild: false })];
  s.filingUnit.nmPitRc = { qualifyingCare: {}, additionalHouseholdIncome: 0 };
  const expected = { "nm-child-income-credit": 656, "nm-low-income-comprehensive-rebate": 124 };
  assert.deepEqual(result(s, Object.keys(expected)).credits, expected);
});

test("NM custodial parent releases the dependent claim and keeps the EITC child", () => {
  const s = renter("US-NM");
  s.filingUnit.dependents = [child("child", { monthsInHome: 8, childTaxCreditQualifyingChild: false })];
  s.filingUnit.nmPitRc = { qualifyingCare: {}, additionalHouseholdIncome: 0 };
  const expected = {
    "nm-child-income-credit": 0,
    "nm-low-income-comprehensive-rebate": 94,
    "nm-working-families-credit": 1107,
  };
  assert.deepEqual(result(s, Object.keys(expected)).credits, expected);
});

for (const [claimed, age, months, food, rent] of [
  [false, 0, 1, 170, 50],
  [true, 0, 1, 340, 50],
  [true, 8, 9, 170, 50],
  [true, 8, 10, 340, 100],
] as const) {
  test(`HI age ${age}, ${months} months, dependent claim ${claimed}`, () => {
    const s = renter("US-HI");
    s.filingUnit.dependents = [
      child("child", {
        age,
        monthsInHome: months,
        hiPresenceMonths: months,
        hiGestationPresence: age === 0,
        childTaxCreditQualifyingChild: claimed,
      }),
    ];
    const expected = { "hi-refundable-food-excise": food, "hi-low-income-renter-credit": rent };
    assert.deepEqual(result(s, Object.keys(expected)).credits, expected);
  });
}

for (const g of golden.WA) {
  test(`WA joint renter with $${g.purchases} of purchases at ${g.rate === null ? "the default rate" : `${g.rate}%`}`, () => {
    const s = renter("US-WA");
    s.household.annualTaxableSpending = g.purchases;
    if (g.rate !== null) s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: g.rate };
    const id = "wa-working-families-credit";
    assert.deepEqual(result(s, [id]), { credits: { [id]: g.credit }, yearlyTax: g.yearlyTax });
  });
}

test("WA reports missing payment evidence unless the other sales tax input establishes zero", () => {
  const id = "wa-working-families-credit";
  const value = input({
    id: "payment",
    jurisdiction: "US-WA",
    programs: [id],
    income: 10000,
    federalEitc: 664,
    tax: 0,
    expected: {},
    net: 0,
  });
  const missing = { status: "missing", reason: "Unknown sales tax input" } as const;
  for (const missingInput of ["purchases", "rate"]) {
    for (const known of [0, 1]) {
      value.quantities.annualTaxableSpending =
        missingInput === "purchases" ? { ...missing, unit: "USD/year" } : entry(known, "USD/year");
      value.jurisdictionInputs.combinedSalesPercent =
        missingInput === "rate" ? { ...missing, unit: "percent" } : entry(known, "percent");
      const result = calculate(value);
      if (known === 0) assert.equal(complete(result).refundableCredits[0].amount, 0);
      else {
        assert.equal(result.status, "incomplete");
        assert.ok(result.gaps.some(g => g.path === "wa-working-families-credit.salesTaxPaid"));
      }
    }
  }
});
