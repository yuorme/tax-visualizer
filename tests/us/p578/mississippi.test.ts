import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { complete, data, inputFor } from "../p6a-sc/helpers.ts";
import { child, complete as completeHousehold, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };
import nephewGolden from "./nephew.json" with { type: "json" };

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

test("Mississippi resolves to Single with a separately housed parent even if another child has a possible released claim (#731)", () => {
  for (const support of [false, undefined]) {
    const bases = complete(calculateStateBase(federalHead(0, true, support), options));
    assert.equal(bases.length, 1);
    const [{ filingStatus, deduction, exemptions, taxableIncome }] = bases;
    assert.deepEqual(
      { filingStatus, deduction, exemptions, taxableIncome },
      {
        filingStatus: "single",
        deduction: 2300,
        exemptions: 7500,
        taxableIncome: 40200,
      },
    );
  }
});

test("Mississippi rules out a released claim for a self-supporting full-time student", () => {
  const scenario = household("US-MS", {
    status: "head-of-household",
    wages: [50000],
    dependents: [
      child(70, { relationship: "other", monthsInHome: 0 }),
      child(20, {
        fullTimeStudent: true,
        monthsInHome: 7,
        eitcQualifyingChild: true,
        otherDependentCreditEligible: false,
        providedOverHalfOwnSupport: true,
      }),
    ],
  });
  const [base] = completeHousehold(scenario).income.stateReturn.bases;
  assert.equal(base.filingStatus, "single");
  assert.equal(base.taxableIncome, 40200);
});

test("Mississippi resolves to Single with a separately housed parent and a 7-month unclaimed ITIN child (#731)", () => {
  const scenario = household("US-MS", {
    status: "head-of-household",
    wages: [50000],
    dependents: [
      child(70, { relationship: "other", monthsInHome: 0 }),
      child(17, {
        eligibleSsn: false,
        monthsInHome: 7,
        otherDependentCreditEligible: false,
        providedOverHalfOwnSupport: false,
      }),
    ],
  });
  const ms = completeHousehold(scenario);
  const [base] = ms.income.stateReturn.bases;
  assert.equal(base.filingStatus, "single");
  assert.equal(base.deduction, 2300);
  assert.equal(base.exemptions, 7500);
  assert.equal(base.taxableIncome, 40200);
  assert.equal(ms.tax("state-income"), 1208);
});

test("Mississippi joint filers can claim a resident dependent and a separately housed parent", () => {
  const scenario = household("US-MS", {
    status: "married-filing-jointly",
    wages: [50000, 0],
    dependents: [child(35, { relationship: "sibling" }), child(70, { relationship: "other", monthsInHome: 0 })],
  });
  const [base] = completeHousehold(scenario).income.stateReturn.bases;
  assert.equal(base.filingStatus, "married-filing-jointly");
  assert.equal(base.taxableIncome, 30400);
});

test("Mississippi shared-home upkeep follows federal head status when the older other person is unclaimed", () => {
  const scenario = household("US-MS", {
    status: "head-of-household",
    wages: [50000],
    dependents: [
      child(35, { relationship: "sibling" }),
      child(70, { relationship: "other", monthsInHome: 0, otherDependentCreditEligible: false }),
    ],
  });
  const [base] = completeHousehold(scenario).income.stateReturn.bases;
  assert.equal(base.filingStatus, "head-of-household");
  assert.equal(base.taxableIncome, 37100);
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

// The missing upkeep input is tracked at https://github.com/yuorme/tax-visualizer/issues/648.
test("Mississippi needs shared-home upkeep for the separately housed parent case (#648)", () => {
  for (const months of [0, 11]) {
    const gaps = incomplete(siblingHousehold(months, 12), year);
    assert.deepEqual(
      gaps.map(gap => gap.path),
      ["filingUnit.headOfFamilyMaintenance"],
    );
  }
});

for (const [description, nephew] of [
  ["a 17-year-old EITC qualifying nephew", child(17)],
  ["a younger adult nephew", child(30)],
  ["an older EITC qualifying nephew", child(45, { permanentlyDisabled: true, eitcQualifyingChild: true })],
] as const) {
  test(`Mississippi gives Head of Family for a full-year dependent sibling and ${description}`, () => {
    const ms = completeHousehold(
      household("US-MS", {
        wages: [50000],
        status: "head-of-household",
        dependents: [child(35, { relationship: "sibling" }), { ...nephew, relationship: "other", monthsInHome: 7 }],
      }),
    );
    const [{ filingStatus, deduction, exemptions, taxableIncome }] = ms.income.stateReturn.bases;
    assert.deepEqual(
      { filingStatus, deduction, exemptions, taxableIncome, stateTax: ms.tax("state-income") },
      nephewGolden,
    );
  });
}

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
