import assert from "node:assert/strict";
import test from "node:test";
import { validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-batch4.json" with { type: "json" };
import { moved, near, registerHouseholdTests, year } from "./production.ts";

registerHouseholdTests(4, "US-AK", golden.AK);

test("West batch 4 Alaska deducts each worker's eligible unemployment withholding at the wage cap", () => {
  const scenario = moved("tx-renting-family", "US-AK");
  const [first, second] = scenario.filingUnit.adults;
  scenario.filingUnit.dependents = [];
  scenario.tenure = "owner";
  Object.assign(first, {
    grossAnnualWages: 56200,
    annualHealthPremium: 1000,
    healthPremiumTreatment: "after-tax",
    traditional401kAnnual: 0,
    roth401kAnnual: 1001,
  });
  second.grossAnnualWages = 54201;
  scenario.household = { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 35000, homeValue: 400000 };
  scenario.homeOverrides = { home: "US-AK", year: 2026, annualPropertyBill: 0 };

  const bar = calculateHousehold(scenario, year).results.find(result => result.jurisdiction === "US-AK");
  assert.ok(bar && bar.incomeTax.status === "complete");
  const winner = bar.incomeTax.value;
  assert.equal(winner.elections.federal, "itemized-income-tax");
  // The after-tax employer-plan premium and Roth deferral reduce AK UI wages only.
  near(bar.tax.lines.find(line => line.id === "ak-unemployment-employee")?.amount, 541.995, "employee UI");
  near(winner.estimatedStateLocalIncomeTaxPaid.value, 541.995, "Schedule A line 5a");
  near(winner.federal.taxableIncome, 74859.005, "federal taxable income");
  assert.equal(winner.federal.netIncomeTax, 8489);
  assert.equal(bar.tax.eligibleForRanking, true);
  near(bar.tax.netYearlyTax, 17476.6715, "yearly tax");
});

for (const { wages, override, spending, sales, election, taxable, federalTax, yearly } of [
  {
    wages: 49999,
    override: undefined,
    spending: 11365.859326496,
    sales: 206.858639742,
    election: "standard",
    taxable: 33899,
    federalTax: 3817,
    yearly: 8098.777139742,
  },
  {
    wages: 50000,
    override: undefined,
    spending: 14436.064954751,
    sales: 262.736382176,
    election: "itemized-sales-tax",
    taxable: 33847.263617824,
    federalTax: 3811,
    yearly: 8148.736382176,
  },
  {
    wages: 50000,
    override: 0,
    spending: 14436.064954751,
    sales: 0,
    election: "itemized-income-tax",
    taxable: 33860,
    federalTax: 3817,
    yearly: 7892,
  },
]) {
  test(`West batch 4 Alaska BLS spending and local sales election at $${wages}, ${override ?? "default"} sales rate`, () => {
    const scenario = moved("ny-owner", "US-AK");
    Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: wages, annualHealthPremium: 0 });
    scenario.household = { annualMiles: 0, annualMortgageInterest: 15890, homeValue: 400000 };
    scenario.homeOverrides = { home: "US-AK", year: 2026, annualPropertyBill: 0, combinedSalesPercent: override };

    const { quantities, results } = calculateHousehold(scenario, year);
    const bar = results.find(result => result.jurisdiction === "US-AK");
    assert.ok(bar && bar.incomeTax.status === "complete");
    const spendingInput = quantities.annualTaxableSpending;
    assert.ok(spendingInput.status === "available" && spendingInput.origin === "Default");
    near(spendingInput.value, spending, "BLS spending");
    near(bar.tax.lines.find(line => line.id === "sales")?.amount, sales, "local sales tax");
    assert.equal(bar.incomeTax.value.elections.federal, election);
    near(bar.incomeTax.value.federal.taxableIncome, taxable, "federal taxable income");
    assert.equal(bar.incomeTax.value.federal.netIncomeTax, federalTax);
    assert.equal(bar.tax.eligibleForRanking, true);
    near(bar.tax.netYearlyTax, yearly, "yearly tax");
  });
}

const omissions: Record<string, (column: JurisdictionData) => void> = {
  "income-election": column => {
    assert.equal(column.incomeTax.schedule.status, "available");
    delete column.incomeTax.schedule.programs[0].params.amount;
  },
  "ak-unemployment-employee": column => {
    assert.equal(column.employeePayroll.status, "available");
    const program = column.employeePayroll.programs.find(p => p.id === "ak-unemployment-employee");
    assert.ok(program);
    delete program.params["wage-base-cap"];
  },
  sales: column => {
    column.sales.combinedRate = { status: "missing", unit: "percent", reason: "Combined sales rate unavailable" };
  },
};

for (const [path, omit] of Object.entries(omissions)) {
  test(`West batch 4 Alaska reports a coverage gap on ${path} with missing production data`, () => {
    const scenario = moved("ny-owner", "US-AK");
    const data = structuredClone(year);
    const column = data.jurisdictions.find(jurisdiction => jurisdiction.jurisdiction === "US-AK");
    assert.ok(column);
    omit(column);

    const bar = calculateHousehold(scenario, validateYear(data)).results.find(
      result => result.jurisdiction === "US-AK",
    );
    assert.ok(bar && bar.tax.status === "incomplete");
    assert.ok(
      bar.tax.gaps.some(gap => gap.path === path),
      JSON.stringify(bar.tax.gaps),
    );
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.tax.eligibleForRanking, false);
  });
}
