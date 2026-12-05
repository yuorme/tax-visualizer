import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { complete, data, inputFor } from "../p6a-sc/helpers.ts";
import { child, complete as completeHousehold, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

function federalHead(parentMonthsInHome: number, ...childSupport: (boolean | undefined)[]) {
  return inputFor({
    jurisdiction: "US-MS",
    wages: [50000],
    status: "head-of-household",
    dependentFacts: [
      {
        relationship: "other", // Dependent parent whose home the filer maintains.
        age: 70,
        monthsInHome: parentMonthsInHome,
        eitcQualifyingChild: false,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: true,
      },
      ...childSupport.map(providedOverHalfOwnSupport => ({
        monthsInHome: 7,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: false,
        providedOverHalfOwnSupport,
      })),
    ],
  });
}

const options = { federalData: data.federal };

for (const { parentMonthsInHome, ...expected } of golden) {
  test(`Mississippi resolves a federal head with a self-supporting child to ${expected.filingStatus}`, () => {
    const input = federalHead(parentMonthsInHome, true);
    const bases = complete(calculateStateBase(input, options));
    assert.deepEqual([...complete(stateBaseCandidates(input, options))], [{ filing: "federal-unit", bases }]);
    assert.equal(bases.length, 1);
    const [{ filingStatus, deduction, exemptions, taxableIncome }] = bases;
    assert.deepEqual({ filingStatus, deduction, exemptions, taxableIncome }, expected);
  });
}

test("Mississippi still needs marital status if another child could have a released claim", () => {
  for (const support of [false, undefined]) {
    const result = calculateStateBase(federalHead(0, true, support), options);
    assert.equal(result.status, "incomplete");
    assert.deepEqual(
      result.gaps.map(gap => gap.path),
      ["filingUnit.mississippiMaritalStatus"],
    );
  }
});

function siblingHousehold(parentMonths: number, siblingMonths: number) {
  return household("US-MS", {
    status: "head-of-household",
    wages: [50000],
    dependents: [
      child(70, { relationship: "other", monthsInHome: parentMonths }),
      child(35, { relationship: "sibling", monthsInHome: siblingMonths }),
      child(17, { monthsInHome: 7, providedOverHalfOwnSupport: true, otherDependentCreditEligible: false }),
    ],
  });
}

test("Mississippi needs shared-home upkeep when a federal head can qualify through a separately housed parent", () => {
  for (const months of [0, 11]) {
    const gaps = incomplete(siblingHousehold(months, 12), year);
    assert.deepEqual(
      gaps.map(gap => gap.path),
      ["filingUnit.headOfFamilyMaintenance"],
    );
  }
});

test("Mississippi resolves both filing statuses when residence settles shared-home eligibility", () => {
  for (const [parentMonths, siblingMonths, status, taxable, tax] of [
    [12, 0, "head-of-household", 35600, 1024],
    [0, 11, "single", 38700, 1148],
  ] as const) {
    const ms = completeHousehold(siblingHousehold(parentMonths, siblingMonths));
    const [base] = ms.income.stateReturn.bases;
    assert.equal(base.filingStatus, status);
    assert.equal(base.taxableIncome, taxable);
    assert.equal(ms.tax("state-income"), tax);
  }
});
