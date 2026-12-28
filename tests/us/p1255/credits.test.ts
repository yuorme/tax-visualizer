import assert from "node:assert/strict";
import test from "node:test";
import { wageEdit } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { creditAssumption, manualCredit } from "../../../src/us/ui/wages/credits.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const other = "otherDependentCreditEligible";
const child = "childTaxCreditQualifyingChild";
const earned = "eitcQualifyingChild";

type Dependent = ReturnType<typeof household>["filingUnit"]["dependents"][number];

function family(facts: Partial<Dependent>) {
  const unit = household([47000], [40], [16]).filingUnit;
  Object.assign(unit.dependents[0], { monthsInHome: 6, [child]: false, [earned]: false }, facts);
  return unit;
}

test("a manual assumption gives the credit target and explanation only while the claim is assumed", () => {
  const unit = family({ age: 70, relationship: "other", monthsInHome: 0 });
  const note = creditAssumption(unit, 0);
  assert.equal(note?.credit, other);
  assert.match(note.tip, /separate home.*short stay.*disability.*Unanswered credits count as No/);
  assert.equal(creditAssumption(unit, 0, false), undefined);
});

const cases: [string, Partial<Dependent>, string | undefined][] = [
  ["six months, age 16", {}, child],
  ["seven months is automatic", { monthsInHome: 7 }, undefined],
  ["newborn is automatic even at zero months", { age: 0, monthsInHome: 0 }, undefined],
  ["older child at zero months", { age: 1, monthsInHome: 0 }, child],
  ["no eligible SSN", { eligibleSsn: false }, other],
  ["age 17", { age: 17 }, other],
  ["child provides most support", { providedOverHalfOwnSupport: true }, earned],
  ["relative with no income entry", { relationship: "other" }, other],
  ["relative provides most support", { relationship: "other", providedOverHalfOwnSupport: true }, undefined],
  ["relative below the limit", { relationship: "other", grossIncome: 5299 }, other],
  ["relative at the limit", { relationship: "other", grossIncome: 5300 }, undefined],
  ["child at the same income", { grossIncome: 5300 }, child],
  ["age 18 qualifies", { age: 18, grossIncome: 5300 }, other],
  ["age 19 without study", { age: 19, grossIncome: 5300 }, undefined],
  ["student under 24", { age: 23, fullTimeStudent: true, grossIncome: 5300 }, other],
  ["student at 24", { age: 24, fullTimeStudent: true, grossIncome: 5300 }, undefined],
  ["older sibling", { age: 45, relationship: "sibling", grossIncome: 5300 }, undefined],
  ["disabled sibling", { age: 45, relationship: "sibling", permanentlyDisabled: true, grossIncome: 5300 }, other],
  [
    "disability does not change kinship",
    { relationship: "other", permanentlyDisabled: true, grossIncome: 5300 },
    undefined,
  ],
  ["disability prevents automatic credits", { monthsInHome: 7, permanentlyDisabled: true }, child],
  ["child credit already on", { [child]: true }, undefined],
  ["other credit already on", { [other]: true }, undefined],
  ["earned income credit already on", { [earned]: true }, undefined],
];

for (const [name, facts, expected] of cases)
  test(`manual credit · ${name}`, () => {
    assert.equal(manualCredit(family(facts), 0), expected);
  });

test("Mississippi head supporting a parent elsewhere can claim the credit without changing residence", () => {
  const s = household([47000], [40], [70]);
  s.home = "US-MS";
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const facts = { "relationship-1": "other", "months-1": 0, "dependent-income-1": 0 };
  const data = productionYear(2026);
  // #1255. Payroll $3,595.50, federal $2,391, MS $1,148. Claiming the
  // parent saves $500 federal and 4% of the $1,500 state exemption.
  for (const [claim, total] of [
    [undefined, 7134.5],
    [true, 6574.5],
  ] as const) {
    const scenario = wageEdit(s, claim ? { ...facts, "otherDependentCreditEligible-1": true } : facts);
    const before = structuredClone(scenario);
    assert.equal(manualCredit(scenario.filingUnit, 0), claim ? undefined : other);
    const { home } = wageComparison({ scenario }, data, ["US-DC"]);
    assert.equal(home.status, "available");
    assert.equal(home.tax.netYearlyTax, total);
    assert.deepEqual(scenario, before);
  }
});
