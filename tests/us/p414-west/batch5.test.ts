import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-batch5.json" with { type: "json" };
import { moved, near, registerHouseholdTests, year } from "./production.ts";

const home = "US-OR";
registerHouseholdTests(5, home, golden.OR);

function rentingFamily(wages: number) {
  const scenario = moved("tx-renting-family", home);
  const [first, second] = scenario.filingUnit.adults;
  Object.assign(first, { grossAnnualWages: wages, annualHealthPremium: 0, traditional401kAnnual: 0 });
  second.grossAnnualWages = 0;
  scenario.filingUnit.dependents[0].age = 2;
  scenario.household.annualTaxableSpending = 0;
  scenario.homeOverrides = { home, year: 2026, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
  return scenario;
}

function oregonBar(scenario: UsScenario, data = year) {
  const bar = calculateHousehold(scenario, data).results.find(result => result.jurisdiction === home);
  assert.ok(bar);
  return bar;
}

function completeOregon(scenario: UsScenario) {
  const bar = oregonBar(scenario);
  if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
  assert.equal(bar.tax.eligibleForRanking, true);
  const income = bar.incomeTax.value;
  assert.equal(income.stateReturn.bases.length, 1);
  assert.equal(income.stateTaxes.length, 1);
  return {
    bar,
    income,
    base: income.stateReturn.bases[0],
    credit: (id: string) => income.stateTaxes[0].returnLines[`credit:${id}:applied`],
    tax: (id: string) => bar.tax.lines.find(line => line.id === id)?.amount,
  };
}

for (const { wages, kids, eic, stateIncome, yearly } of golden.creditBoundaries) {
  test(`West batch 5 Oregon Kids Credit worksheet at $${wages} of income`, () => {
    const or = completeOregon(rentingFamily(wages));
    assert.equal(or.base.adjustedGrossIncome - or.base.federalTaxSubtraction, wages);
    assert.equal(or.credit("or-kids-credit"), kids);
    assert.equal(or.credit("or-earned-income-credit"), eic);
    assert.equal(or.tax("state-income"), stateIncome);
    near(or.bar.tax.netYearlyTax, yearly, "yearly tax");
  });
}

for (const expected of golden.charityElection) {
  test(`West batch 5 Oregon code 363 election at $${expected.interest} of interest`, () => {
    const scenario = rentingFamily(29275);
    scenario.tenure = "owner";
    scenario.household.annualMortgageInterest = expected.interest;
    scenario.household.annualCharitableGifts = 2000;
    assert.ok(scenario.homeOverrides);
    scenario.homeOverrides.annualPropertyBill = 0;

    const or = completeOregon(scenario);
    assert.deepEqual(or.income.elections, { federal: "standard", state: expected.election });
    assert.equal(or.base.subtractions, expected.subtractions);
    assert.equal(or.base.taxableIncome, expected.stateTaxable);
    assert.equal(or.credit("or-kids-credit"), expected.kids);
    near(or.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test("West batch 5 Portland home local taxes flow to OR-A and federal Schedule A", () => {
  const expected = golden.portland;
  const wages = 200895;
  const scenario = moved("ny-owner", home);
  Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: wages, annualHealthPremium: 0 });
  scenario.household = { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 35000, homeValue: 400000 };
  scenario.homeOverrides = {
    home,
    year: 2026,
    annualPropertyBill: 5000,
    countyEffectivePercentOfGross: (100 * 845) / wages,
    cityEffectivePercentOfGross: (100 * 50) / wages,
  };

  const or = completeOregon(scenario);
  assert.deepEqual(or.income.elections, { federal: "itemized-income-tax", state: "itemized" });
  near(or.tax("county-income"), expected.countyTax, "Metro SHS and Multnomah PFA");
  near(or.tax("city-income"), expected.cityTax, "Portland Arts Tax");
  assert.equal(or.base.deduction, expected.deduction);
  assert.equal(or.base.taxableIncome, expected.stateTaxable);
  assert.equal(or.base.federalTaxSubtraction, 0);
  assert.equal(or.tax("state-income"), expected.stateIncome);
  near(or.tax("or-paid-family-medical-leave"), expected.paidLeave, "Paid Leave at the wage cap");
  near(or.tax("or-statewide-transit"), expected.transit, "uncapped transit tax");
  near(or.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "Schedule A line 5a");
  near(or.income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
  near(or.income.federal.netIncomeTax, expected.federalIncome, "federal net income tax");
  near(or.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

test("West batch 5 Oregon uses ordinary EIC after the youngest dependent turns three", () => {
  const scenario = rentingFamily(20000);
  scenario.filingUnit.dependents[0].age = 3;
  const or = completeOregon(scenario);
  assert.equal(or.credit("or-earned-income-credit"), golden.ageThree.eic);
  assert.equal(or.credit("or-kids-credit"), golden.ageThree.kids);
  near(or.bar.tax.netYearlyTax, golden.ageThree.yearly, "yearly tax");
});

test("West batch 5 Oregon allows EIC and Kids Credit for an eligible ITIN newborn", () => {
  const scenario = rentingFamily(20000);
  Object.assign(scenario.filingUnit.dependents[0], {
    age: 0,
    monthsInHome: 1,
    eligibleSsn: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
  });
  const or = completeOregon(scenario);
  assert.equal(or.credit("or-earned-income-credit"), golden.itinNewborn.eic);
  assert.equal(or.credit("or-kids-credit"), golden.itinNewborn.kids);
  near(or.bar.tax.netYearlyTax, golden.itinNewborn.yearly, "yearly tax");
});

test("West batch 5 Oregon applies ordinary EIC and retains the Kids Credit after custodial release", () => {
  const scenario = rentingFamily(20000);
  scenario.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
  const or = completeOregon(scenario);
  assert.equal(or.income.federal.additionalChildTaxCredit, 0);
  assert.equal(or.credit("or-personal-exemption-credit"), golden.custodialRelease.exemption);
  assert.equal(or.credit("or-earned-income-credit"), golden.custodialRelease.eic);
  assert.equal(or.credit("or-kids-credit"), golden.custodialRelease.kids);
  near(or.bar.tax.netYearlyTax, golden.custodialRelease.yearly, "yearly tax");
});

const omissions: [string, (column: JurisdictionData) => void, string][] = [
  [
    "young-dependent-age-under",
    column => {
      assert.equal(column.incomeTax.credits.status, "available");
      const program = column.incomeTax.credits.programs.find(p => p.id === "or-earned-income-credit");
      assert.ok(program && Object.hasOwn(program.params, "young-dependent-age-under"));
      delete program.params["young-dependent-age-under"];
    },
    "income-election",
  ],
  [
    "or-statewide-transit rate",
    column => {
      assert.equal(column.employeePayroll.status, "available");
      const program = column.employeePayroll.programs.find(p => p.id === "or-statewide-transit");
      assert.ok(program);
      delete program.params.rate;
    },
    "or-statewide-transit",
  ],
  [
    "combined sales default",
    column => {
      column.sales.combinedRate = { status: "missing", unit: "percent", reason: "Combined sales rate unavailable" };
    },
    "sales",
  ],
];

for (const [field, omit, gapPath] of omissions) {
  test(`West batch 5 Oregon reports a coverage gap without ${field}`, () => {
    const data = structuredClone(year);
    const column = data.jurisdictions.find(jurisdiction => jurisdiction.jurisdiction === home);
    assert.ok(column);
    omit(column);

    const scenario = rentingFamily(20000);
    scenario.household.annualTaxableSpending = 1000;
    const bar = oregonBar(scenario, validateYear(data));
    assert.equal(bar.tax.status, "incomplete");
    assert.ok(
      bar.tax.gaps.some(gap => gap.path === gapPath),
      JSON.stringify(bar.tax.gaps),
    );
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.tax.eligibleForRanking, false);
  });
}
