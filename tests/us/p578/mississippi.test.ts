import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { complete, data, inputFor } from "../p6a-sc/helpers.ts";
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
