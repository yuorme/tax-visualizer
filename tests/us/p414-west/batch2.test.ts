import assert from "node:assert/strict";
import test from "node:test";
import { validateYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-batch2.json" with { type: "json" };
import { moved, near, registerHouseholdTests, year } from "./production.ts";

for (const code of ["MT", "WY"] as const) {
  registerHouseholdTests(2, `US-${code}`, golden[code]);
}

function montanaOwner() {
  const scenario = moved("ny-owner", "US-MT");
  Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: 14000, annualHealthPremium: 0 });
  Object.assign(scenario.household, { homeValue: 618000, annualMortgageInterest: 0, annualMiles: 0 });
  scenario.homeOverrides = {
    home: "US-MT",
    year: 2026,
    annualPropertyBill: 3004,
    propertyReliefAlreadyIncluded: false,
  };
  return scenario;
}

function montanaRenter(months: number) {
  const scenario = moved("tx-renting-family", "US-MT");
  scenario.seniorResidence = "launch-2026"; // No refundable credit receipts during the claim year.
  const { filingUnit, household } = scenario;
  filingUnit.filingStatus = "single";
  filingUnit.adults.pop();
  filingUnit.dependents = [];
  Object.assign(filingUnit.adults[0], {
    age: 62,
    grossAnnualWages: 20000,
    annualHealthPremium: 0,
    traditional401kAnnual: 0,
  });
  household.monthlyQualifyingRent = 1000;
  household.qualifyingRentMonths = months;
  return scenario;
}

test("West batch 2 Montana PTAP uses separately rounded eligible and excess taxable values", () => {
  const bar = calculateHousehold(montanaOwner(), year).results.find(r => r.jurisdiction === "US-MT");
  assert.ok(bar && bar.incomeTax.status === "complete");
  assert.equal(bar.tax.eligibleForRanking, true);
  const lines = bar.incomeTax.value.stateTaxes[0].returnLines;
  // 5,006 taxable before relief and 627 + 1,800 afterward. The entered bill implies the millage.
  near(lines["credit:mt-property-tax-assistance:applied"], (3004 * (5006 - 2427)) / 5006, "PTAP reduction");
});

for (const [months, credit] of [
  [5, 0],
  [6, 641],
] as const) {
  test(`West batch 2 Montana Schedule 2EC with ${months} qualifying rent months`, () => {
    const bar = calculateHousehold(montanaRenter(months), year).results.find(r => r.jurisdiction === "US-MT");
    assert.ok(bar && bar.incomeTax.status === "complete");
    assert.equal(bar.tax.eligibleForRanking, true);
    const lines = bar.incomeTax.value.stateTaxes[0].returnLines;
    // At six months, 15% of $6,000 rent is $900. Subtract 3.5% of $7,400 net income, or $259.
    assert.equal(lines["credit:mt-elderly-homeowner-renter-credit:applied"], credit);
  });
}

for (const [scenarioFor, programId, field, gapPath] of [
  [montanaOwner, "mt-property-tax-assistance", "refundable", "mt-property-tax-assistance"],
  [
    montanaOwner,
    "mt-property-tax-assistance",
    "effective-rate-rounding-increment",
    "effective-rate-rounding-increment",
  ],
  [montanaOwner, "mt-property-tax-assistance", "taxable-value-tiers", "taxable-value-tiers"],
  [() => montanaRenter(6), "mt-elderly-homeowner-renter-credit", "minimum-housing-months", "minimum-housing-months"],
  [() => moved("ny-owner", "US-WY"), "wy-property-tax-refund", "refundable", "wy-property-tax-refund"],
] as const) {
  test(`West batch 2 ${programId} reports a coverage gap without ${field}`, () => {
    const scenario = scenarioFor();
    const data = structuredClone(year);
    const column = data.jurisdictions.find(j => j.jurisdiction === scenario.home);
    assert.ok(column?.housingCredits.status === "available");
    const program = column.housingCredits.programs.find(p => p.id === programId);
    assert.ok(program && Object.hasOwn(program.params, field));
    delete program.params[field];

    const bar = calculateHousehold(scenario, validateYear(data)).results.find(r => r.jurisdiction === scenario.home);
    assert.ok(bar && bar.incomeTax.status === "incomplete");
    assert.ok(
      bar.incomeTax.gaps.some(gap => gap.path === gapPath),
      JSON.stringify(bar.incomeTax.gaps),
    );
    assert.equal(bar.tax.status, "incomplete");
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
  });
}
