import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
});

function student(supported: boolean) {
  return child("student", {
    age: 23,
    fullTimeStudent: true,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: supported,
  });
}

function renter(
  home: "US-CA" | "US-NY",
  wages: number[],
  dependents: UsScenario["filingUnit"]["dependents"],
  rentMonths = 12,
  status?: UsScenario["filingUnit"]["filingStatus"],
) {
  const s = scenario(wages, status);
  s.home = home;
  if (home === "US-CA") s.filingUnit.caRenterEligible = true;
  s.tenure = "renter";
  s.household = {
    annualMiles: 0,
    annualTaxableSpending: 0,
    monthlyQualifyingRent: 1500,
    qualifyingRentMonths: rentMonths,
  };
  s.filingUnit.dependents = dependents;
  for (const adult of s.filingUnit.adults) {
    adult.traditional401kAnnual = 0;
    adult.roth401kAnnual = 0;
  }
  const column = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(column, home);
  const [bar] = calculateHousehold(s, { ...year, jurisdictions: [column] }).results;
  assert.equal(bar.tax.eligibleForRanking, true);
  return { lines: complete(bar.incomeTax).stateTaxes[0].returnLines, yearly: bar.tax.netYearlyTax };
}

for (const g of golden.caSingle) {
  test(`CA single, supported student ${g.supported}, ${g.rentMonths} months of qualifying rent`, () => {
    const { lines, yearly } = renter("US-CA", [20000], [student(g.supported)], g.rentMonths);
    assert.equal(lines["credit:ca-exemption-credits:entitlement"], g.exemption);
    assert.equal(lines["credit:ca-exemption-credits:applied"], g.applied);
    assert.equal(lines["credit:ca-renter-credit:applied"], g.renterApplied);
    assert.equal(lines["credit:ca-earned-income-credit:applied"], 423);
    assert.equal(yearly, g.yearly);
  });
}

for (const g of golden.nyJoint) {
  test(`NY joint at $20,000, supported student ${g.supported}`, () => {
    const { lines } = renter("US-NY", [10000, 10000], [student(g.supported)]);
    assert.equal(lines["credit:ny-household:entitlement"], g.household);
    assert.equal(lines["credit:ny-household:applied"], g.household);
    assert.equal(lines["credit:ny-earned-income:applied"], g.earnedIncome);
  });
}

test("CA and NY count the claimed newborn and ITIN relative alongside the self-supporting student", () => {
  const dependents = [
    student(false),
    child("newborn", { age: 0, monthsInHome: 1 }),
    child("relative", {
      age: 35,
      relationship: "sibling",
      eligibleSsn: false,
      eitcQualifyingChild: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    }),
  ];
  const ca = renter("US-CA", [20000], dependents);
  assert.equal(ca.lines["credit:ca-exemption-credits:entitlement"], 1140);
  assert.equal(ca.lines["credit:ca-exemption-credits:applied"], 167);
  const ny = renter("US-NY", [20001], dependents, 12, "head-of-household");
  assert.equal(ny.lines["credit:ny-household:entitlement"], 80);
  assert.equal(ny.lines["credit:ny-household:applied"], 80);
});
