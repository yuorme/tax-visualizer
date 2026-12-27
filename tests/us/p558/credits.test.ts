import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import { calculate, input } from "../p6c-w/helpers.ts";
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

type Dependents = UsScenario["filingUnit"]["dependents"];

function renter(
  home: "US-AZ" | "US-ID",
  wages: number[],
  dependents: Dependents,
  status?: UsScenario["filingUnit"]["filingStatus"],
) {
  const s = scenario(wages, status);
  s.home = home;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 };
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

function oregonCredits(dependents: Dependents, federalEitc: number) {
  const creditInput = input({
    id: "or-renter",
    jurisdiction: "US-OR",
    income: 20000,
    federalEitc,
    tenure: "renter",
    annualRent: 18000,
    tax: 1000,
    expected: {},
    net: 0,
  });
  creditInput.filingUnit.dependents = dependents;
  return complete(calculate(creditInput)).returnLines;
}

for (const g of golden.students) {
  test(`ID food credit for a single renter, supported student ${g.supported}`, () => {
    const { lines, yearly } = renter("US-ID", [20000], [student(g.supported)]);
    assert.equal(lines["credit:id-food-credit:applied"], g.idFood);
    assert.equal(yearly, g.idYearly);
  });

  test(`AZ Form 140 for a single renter, supported student ${g.supported}`, () => {
    const { lines, yearly } = renter("US-AZ", [20000], [student(g.supported)]);
    assert.equal(lines["credit:az-dependent-credit:applied"], g.azDependent);
    assert.equal(lines["credit:az-family-income-credit:entitlement"], 0);
    assert.equal(lines["credit:az-increased-excise-credit:applied"], 0);
    assert.equal(yearly, g.azYearly);
  });

  test(`OR exemption and earned income credits for a single renter, supported student ${g.supported}`, () => {
    const lines = oregonCredits([student(g.supported)], 4427);
    assert.equal(lines["credit:or-personal-exemption-credit:applied"], g.orExemption);
    assert.equal(lines["credit:or-earned-income-credit:applied"], 620);
    assert.equal(lines["credit:or-kids-credit:applied"], 0);
  });
}

test("a supported relative with an ITIN can qualify without being an EITC child", () => {
  const relative = child("sibling", {
    age: 35,
    relationship: "sibling",
    eligibleSsn: false,
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
  });
  const { lines } = renter("US-AZ", [10000], [relative]);
  assert.equal(lines["credit:az-dependent-credit:entitlement"], 25);
  assert.equal(lines["credit:az-family-income-credit:entitlement"], 80);
  assert.equal(lines["credit:az-increased-excise-credit:applied"], 50);
  assert.equal(renter("US-ID", [20000], [relative]).lines["credit:id-food-credit:applied"], 310);
  assert.equal(oregonCredits([relative], 0)["credit:or-personal-exemption-credit:applied"], 526);
});

test("AZ head of household uses the one- or two-dependent income limit at $20,135", () => {
  for (const [supported, family] of [
    [false, 0],
    [true, 120],
  ] as const) {
    const { lines } = renter("US-AZ", [20135], [child("younger"), student(supported)], "head-of-household");
    assert.equal(lines["credit:az-family-income-credit:entitlement"], family);
  }
});

for (const g of golden.azJoint) {
  test(`AZ joint income $${g.wages}, one younger child and supported student ${g.supported}`, () => {
    const older = { ...student(g.supported), eligibleSsn: false };
    const { lines } = renter("US-AZ", [g.wages, 0], [child("younger"), older]);
    assert.equal(lines["credit:az-dependent-credit:entitlement"], g.dependent);
    assert.equal(lines["credit:az-family-income-credit:entitlement"], g.family);
    assert.equal(lines["credit:az-dependent-credit:applied"], 0);
    assert.equal(lines["credit:az-family-income-credit:applied"], 0);
    assert.equal(lines["credit:az-increased-excise-credit:applied"], g.excise);
  });
}
