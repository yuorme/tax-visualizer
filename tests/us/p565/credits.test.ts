import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import { input } from "../p6c-w/helpers.ts";
import golden from "./golden.json" with { type: "json" };

let utahYear: ReturnType<typeof productionYear>;
let credits: ReturnType<typeof createStateCreditCalculator>;

test.beforeEach(() => {
  const year = productionYear(2026);
  const utah = year.jurisdictions.find(j => j.jurisdiction === "US-UT");
  assert.ok(utah);
  utahYear = { ...year, jurisdictions: [utah] };
  credits = createStateCreditCalculator({ federalData: year.federal });
});

const noPriorClaim = { priorIncome: 0, priorQualifyingRent: 0, survivingSpouse: false };

for (const g of golden.jointStandard) {
  test(`UT joint wages ${g.wages}, claimed infant ${g.claimed}`, () => {
    const s = scenario([g.wages, 0]);
    s.home = "US-UT";
    s.seniorResidence = "launch-2026"; // These working-age parents filed no survivor claim.
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 };
    for (const worker of s.filingUnit.adults) {
      worker.traditional401kAnnual = 0;
      worker.roth401kAnnual = 0;
    }
    s.filingUnit.dependents = [child("infant", { age: 0, monthsInHome: 1, childTaxCreditQualifyingChild: g.claimed })];
    const [bar] = calculateHousehold(s, utahYear).results;
    assert.equal(bar.tax.eligibleForRanking, true);
    const [state] = complete(bar.incomeTax).stateTaxes;
    assert.equal(state.taxBeforeCredits, g.tax);
    assert.equal(state.returnLines["credit:ut-taxpayer-credit:applied"], g.taxpayer);
    assert.equal(state.returnLines["credit:ut-earned-income-credit:applied"], g.eitc);
    assert.equal(state.returnLines["credit:ut-child-credit:applied"], 0);
    assert.equal(state.returnLines["credit:ut-at-home-parent:entitlement"], g.home);
    assert.equal(state.returnLines["credit:ut-at-home-parent:applied"], 0);
    assert.equal(state.netIncomeTax, 0);
    assert.equal(bar.tax.netYearlyTax, g.yearly);
  });
}

for (const g of golden.jointItemized) {
  test(`UT joint itemized deduction ${g.deduction}, infant claim ${g.claim}`, () => {
    const itin = g.claim === "odc-itin";
    const returnInput = input({
      id: "ut-joint-itemized",
      jurisdiction: "US-UT",
      status: "married-filing-jointly",
      income: 50000,
      wages: [3000, 47000],
      childAges: [0],
      childMonths: [1],
      childCtc: [g.claim === "ctc"],
      childOdc: [itin],
      childEligibleSsns: [!itin],
      childEitc: [!itin],
      federalEitc: itin ? 0 : 1412,
      federalElection: "itemized-sales-tax",
      federalDeduction: g.deduction,
      tax: 2225,
      expected: {},
      net: g.net,
    });
    returnInput.jurisdictionInputs.utRenterClaim = noPriorClaim;
    const state = complete(credits({ ...returnInput, data: utahYear.jurisdictions[0] }));
    assert.equal(state.returnLines["credit:ut-taxpayer-credit:applied"], g.taxpayer);
    assert.equal(state.returnLines["credit:ut-earned-income-credit:applied"], g.eitc);
    assert.equal(state.returnLines["credit:ut-child-credit:applied"], g.child);
    assert.equal(state.returnLines["credit:ut-at-home-parent:entitlement"], g.home);
    assert.equal(state.returnLines["credit:ut-at-home-parent:applied"], g.applied);
    assert.equal(state.netIncomeTax, g.net);
  });
}

test("UT awards $100 for each claimed infant in the care of a qualifying parent", () => {
  const returnInput = input({
    id: "ut-mixed-children",
    jurisdiction: "US-UT",
    status: "married-filing-jointly",
    income: 50000,
    wages: [47000, 3000],
    childAges: [0, 0, 0, 2, 0, 1],
    dependentRelationships: ["stepchild", "foster-child", "sibling", "child", "child", "child"],
    childCtc: [true, false, true, true, false, true],
    childOdc: [false, true, false, false, false, false],
    childEligibleSsns: [true, false, true, true, true, true],
    childMonths: [1, 1, 1, 12, 1, 12],
    tax: 2225,
    expected: {},
    net: 0,
  });
  returnInput.jurisdictionInputs.utRenterClaim = noPriorClaim;
  const state = complete(credits({ ...returnInput, data: utahYear.jurisdictions[0] }));
  assert.equal(state.returnLines["credit:ut-at-home-parent:entitlement"], 200);
});
