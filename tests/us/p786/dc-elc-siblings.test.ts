// #786: asymmetric two-child DC Schedule ELC employer-benefit aggregation.
// With $2,450 and $100 in declared payments ($1,225 cap per child), pooled expenses ($2,550) already exceed the
// pooled cap ($2,450), while per-child awards total $1,325 ($1,225 + $100). A $15 employer benefit still completes
// at $1,325, whereas $16 exceeds the $15 materiality bound under the per-child reading and must gap.
import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { input as filedLines } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";

const dcYear = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
const credit = (s: UsScenario) => complete(s, dcYear).credit("dc-keeping-child-care-affordable-credit");
const gaps = (s: UsScenario) => incomplete(s, dcYear).map(gap => gap.path);
const facts = { birthMonth: 10, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
const paid = (amountPaid: number, serviceMonth = 8) => ({ amountPaid, serviceMonth, qualifiedDcFacility: true });

function twoChildScenario(
  firstAmount: number,
  secondAmount: number,
  excludedDependentCareBenefits: number,
): UsScenario {
  const dependents = [child(3), child(2)];
  const input = household("US-DC", {
    status: "head-of-household",
    wages: [60000],
    dependents,
    entries: { monthlyQualifyingRent: 0 },
  });
  for (const dependent of input.filingUnit.dependents) dependent.dcChildCare = facts;
  input.filingUnit.dependentCare = {
    excludedDependentCareBenefits,
    persons: [
      { personId: dependents[0].id, ageAtCare: dependents[0].age, netExpenses: [paid(firstAmount)] },
      { personId: dependents[1].id, ageAtCare: dependents[1].age, netExpenses: [paid(secondAmount)] },
    ],
  };
  return input;
}

test("DC Schedule ELC two-child $2,450/$100 payments complete at $1,325 for $15 benefit and gap at $16", () => {
  const stage = filedLines(
    {
      id: "elc-siblings-786",
      jurisdiction: "US-DC",
      programs: ["dc-keeping-child-care-affordable-credit-v1"],
      income: 60000,
      tax: 2500,
      expected: {},
      net: 0,
    },
    dcYear,
  );

  for (const [first, second] of [
    [2450, 100],
    [100, 2450],
  ]) {
    const completeScenario = twoChildScenario(first, second, 15);
    assert.equal(credit(completeScenario), 1325, `order [${first}, ${second}] at $15`);
    stage.filingUnit = completeScenario.filingUnit;
    const completeFiled = calculateStateCredits(stage);
    assert.equal(completeFiled.status, "complete", `filed order [${first}, ${second}] at $15`);
    assert.equal(
      completeFiled.value.returnLines["credit:dc-keeping-child-care-affordable-credit:applied"],
      1325,
      `filed award order [${first}, ${second}] at $15`,
    );

    const gapScenario = twoChildScenario(first, second, 16);
    assert.ok(gaps(gapScenario).includes("dcChildCare.employerBenefits"), `order [${first}, ${second}] at $16`);
    stage.filingUnit = gapScenario.filingUnit;
    const gapFiled = calculateStateCredits(stage);
    assert.equal(gapFiled.status, "incomplete", `filed order [${first}, ${second}] at $16`);
  }
});
