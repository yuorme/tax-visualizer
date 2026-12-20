import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import type { ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-batch3.json" with { type: "json" };
import { moved, near, registerHouseholdTests, year } from "./production.ts";

for (const code of ["CO", "HI", "NM", "WA"] as const) {
  registerHouseholdTests(3, `US-${code}`, golden[code]);
}

function washingtonItemizer() {
  const scenario = moved("ny-owner", "US-WA");
  Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: 100000, annualHealthPremium: 0 });
  Object.assign(scenario.household, {
    annualMortgageInterest: 20000,
    annualTaxableSpending: 0,
    annualMiles: 0,
  });
  scenario.homeOverrides = { home: "US-WA", year: 2026, annualPropertyBill: 0 };
  return scenario;
}

test("West batch 3 Washington Schedule A deducts paid leave and only the supplemental pension portion", () => {
  const scenario = washingtonItemizer();
  const bar = calculateHousehold(scenario, year).results.find(result => result.jurisdiction === scenario.home);
  assert.ok(bar && bar.incomeTax.status === "complete");
  const winner = bar.incomeTax.value;
  assert.equal(winner.elections.federal, "itemized-income-tax");
  near(winner.estimatedStateLocalIncomeTaxPaid.value, 1006.007, "Schedule A line 5a");
  near(winner.federal.taxableIncome, 78993.993, "federal taxable income");
  assert.equal(winner.federal.netIncomeTax, 12087);
  near(
    bar.tax.lines.find(line => line.id === "wa-workers-compensation-employee")?.amount,
    209.456,
    "full workers' compensation",
  );
  assert.equal(bar.tax.eligibleForRanking, true);
  near(bar.tax.netYearlyTax, 21333.615, "yearly tax");
});

function lowIncomeRenter(home: "US-CO" | "US-HI" | "US-NM" | "US-WA") {
  const scenario = moved("tx-renting-family", home);
  if (home === "US-CO") scenario.seniorResidence = "launch-2026"; // No qualifying disability benefits.
  if (home === "US-NM") scenario.filingUnit.nmPitRc = { qualifyingCare: {} };
  for (const adult of scenario.filingUnit.adults) {
    Object.assign(adult, { grossAnnualWages: 10000, annualHealthPremium: 0, traditional401kAnnual: 0 });
  }
  return scenario;
}

function stateReturnLines(scenario: UsScenario) {
  const bar = calculateHousehold(scenario, year).results.find(result => result.jurisdiction === scenario.home);
  assert.ok(bar && bar.incomeTax.status === "complete");
  assert.equal(bar.tax.eligibleForRanking, true);
  return bar.incomeTax.value.stateTaxes[0].returnLines;
}

for (const [age, credit] of [
  [18, 0],
  [19, 166],
] as const) {
  test(`West batch 3 Colorado childless renter at age ${age} receives ${credit} EITC`, () => {
    const scenario = lowIncomeRenter("US-CO");
    scenario.filingUnit.filingStatus = "single";
    scenario.filingUnit.adults.pop();
    scenario.filingUnit.adults[0].age = age;
    scenario.filingUnit.dependents = [];
    const lines = stateReturnLines(scenario);
    assert.equal(lines["credit:co-earned-income-credit:applied"], credit);
  });
}

for (const [age, months, food, rent] of [
  [8, 9, 340, 100],
  [8, 10, 510, 150],
  [0, 1, 510, 100],
] as const) {
  test(`West batch 3 Hawaii food and renter credits at age ${age} with ${months}-month presence`, () => {
    const scenario = lowIncomeRenter("US-HI");
    Object.assign(scenario.filingUnit.dependents[0], {
      age,
      monthsInHome: months,
      hiPresenceMonths: months,
      hiGestationPresence: age === 0,
    });
    const lines = stateReturnLines(scenario);
    assert.equal(lines["credit:hi-refundable-food-excise:applied"], food);
    assert.equal(lines["credit:hi-low-income-renter-credit:applied"], rent);
  });
}

test("West batch 3 New Mexico uses the six-or-more rebate column for seven people", () => {
  const scenario = lowIncomeRenter("US-NM");
  scenario.filingUnit.nmPitRc = { ...scenario.filingUnit.nmPitRc, additionalHouseholdIncome: 0 };
  for (const adult of scenario.filingUnit.adults) adult.grossAnnualWages = 1000;
  const [child] = scenario.filingUnit.dependents;
  scenario.filingUnit.dependents = Array.from({ length: 5 }, (_, i) => ({ ...child, id: `child-${i + 1}` }));
  const lines = stateReturnLines(scenario);
  assert.equal(lines["credit:nm-low-income-comprehensive-rebate:applied"], 834);
});

for (const [children, credit] of [
  [1, 675],
  [4, 1365],
] as const) {
  test(`West batch 3 Washington projects ${credit} Working Families credit for a ${children}-child household`, () => {
    const scenario = lowIncomeRenter("US-WA");
    scenario.household.annualTaxableSpending = 1000;
    const [child] = scenario.filingUnit.dependents;
    scenario.filingUnit.dependents = Array.from({ length: children }, (_, i) => ({ ...child, id: `child-${i + 1}` }));
    const lines = stateReturnLines(scenario);
    assert.equal(lines["credit:wa-working-families-credit:applied"], credit);
  });
}

function hawaiiHeadOfHousehold() {
  const scenario = moved("tx-renting-family", "US-HI");
  scenario.filingUnit.filingStatus = "head-of-household";
  scenario.filingUnit.adults.pop();
  return scenario;
}

for (const [scenarioFor, programId, field, gapPath] of [
  [() => moved("ny-owner", "US-CO"), "co-earned-income-credit", "ordinary-childless-minimum-age"],
  [() => moved("ny-owner", "US-HI"), "hi-schedule-single", "table-below", "US-HI.incomeTax.schedule"],
  [hawaiiHeadOfHousehold, "hi-schedule-head-of-household", "table-below", "US-HI.incomeTax.schedule"],
  [
    () => moved("tx-renting-family", "US-HI"),
    "hi-schedule-married-filing-jointly",
    "table-below",
    "US-HI.incomeTax.schedule",
  ],
  [() => moved("ny-owner", "US-HI"), "hi-published-tax-table", "table-below", "US-HI.incomeTax.schedule"],
  [() => lowIncomeRenter("US-HI"), "hi-refundable-food-excise", "income-band-count"],
  [() => lowIncomeRenter("US-HI"), "hi-refundable-food-excise", "presence-months-over"],
  [() => lowIncomeRenter("US-HI"), "hi-refundable-food-excise", "birth-year-age"],
  [() => lowIncomeRenter("US-HI"), "hi-low-income-renter-credit", "presence-months-over"],
  [() => lowIncomeRenter("US-HI"), "hi-low-income-renter-credit", "extra-exemption-age-from"],
  [() => lowIncomeRenter("US-NM"), "nm-low-income-comprehensive-rebate", "exemption-count-cap"],
  [
    () => moved("ny-owner", "US-NM"),
    "nm-county-low-income-property-rebate",
    "refundable",
    "nm-county-low-income-property-rebate",
  ],
  [() => lowIncomeRenter("US-WA"), "wa-working-families-credit", "qualifying-child-count-cap"],
  [() => moved("ny-owner", "US-WA"), "wa-senior-property-exemption", "refundable", "wa-senior-property-exemption"],
  [washingtonItemizer, "wa-workers-compensation-employee", "supplemental-pension-hourly-rate"],
] as const) {
  test(`West batch 3 ${programId} reports a coverage gap without ${field}`, () => {
    const scenario = scenarioFor();
    const data = structuredClone(year);
    const column = data.jurisdictions.find(j => j.jurisdiction === scenario.home);
    assert.ok(column);
    const sets: ProgramSet[] = [
      column.incomeTax.schedule,
      column.incomeTax.credits,
      column.housingCredits,
      column.employeePayroll,
    ];
    const program = sets.flatMap(set => (set.status === "available" ? set.programs : [])).find(p => p.id === programId);
    assert.ok(program && Object.hasOwn(program.params, field));
    delete program.params[field];

    const bar = calculateHousehold(scenario, validateYear(data)).results.find(r => r.jurisdiction === scenario.home);
    assert.ok(bar && bar.incomeTax.status === "incomplete");
    assert.ok(
      bar.incomeTax.gaps.some(gap => gap.path === (gapPath ?? field)),
      JSON.stringify(bar.incomeTax.gaps),
    );
    assert.equal(bar.tax.status, "incomplete");
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.tax.eligibleForRanking, false);
  });
}
