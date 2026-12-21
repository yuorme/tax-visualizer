import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const okYear = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK") };
function family(wages: number, premium = 0) {
  const scenario = household("US-OK", {
    status: "head-of-household",
    wages: [wages],
    dependents: [child(8), child(10)],
  });
  scenario.filingUnit.adults[0].annualHealthPremium = premium;
  return scenario;
}

function receiptGap(scenario: ReturnType<typeof family>) {
  assert.ok(incomplete(scenario, okYear).some(gap => gap.path === "okEitcReceived"));
}

for (const { name, wages, earnedIncome, agi, credit } of golden.election) {
  test(`511-EIC election, ${name}`, () => {
    const scenario = family(wages);
    scenario.filingUnit.okPriorYearEic = { earnedIncome, agi };
    receiptGap(scenario);
    // The prior worksheets assumed receipts equal to the two awards. Keep that history explicit.
    scenario.filingUnit.okEitcReceived = {
      federal: wages === 50000 ? 1812 : wages === 19000 ? 7316 : 0,
      oklahoma: credit,
    };
    assert.equal(complete(scenario, okYear).credit("ok-eitc"), credit);
  });
}

test("511-EIC uses the joint column for prior filing-unit totals", () => {
  const { wages, earnedIncome, agi, credit } = golden.jointElection;
  const scenario = household("US-OK", { status: "married-filing-jointly", wages, dependents: [child(8), child(10)] });
  scenario.filingUnit.okPriorYearEic = { earnedIncome, agi };
  assert.equal(complete(scenario, okYear).credit("ok-eitc"), credit);
});

for (const { name, received, relief, state, yearly } of golden.receipts) {
  test(`538-S receipts, ${name}`, () => {
    const scenario = family(47630, 231);
    if (Object.keys(received).length) scenario.filingUnit.okEitcReceived = received;
    if (received.federal === undefined || received.oklahoma === undefined) {
      receiptGap(scenario);
      scenario.filingUnit.okEitcReceived = { federal: 2370, oklahoma: 1, ...received };
    }
    const ok = complete(scenario, okYear);
    assert.equal(ok.income.federal.earnedIncomeCredit, 2370);
    assert.equal(ok.credit("ok-eitc"), 1);
    assert.equal(ok.credit("ok-sales-relief"), relief);
    assert.equal(ok.tax("state-income"), state);
    near(ok.bar.tax.netYearlyTax, yearly, "yearly tax");
  });
}

test("538-S requires the payment history even when the Oklahoma award is elected", () => {
  const { gross, premium, earnedIncome, agi, credit, relief } = golden.electedAwardAsReceipt;
  const scenario = family(gross, premium);
  scenario.filingUnit.okPriorYearEic = { earnedIncome, agi };
  receiptGap(scenario);
  scenario.filingUnit.okEitcReceived = { federal: 2370, oklahoma: 289 };
  const ok = complete(scenario, okYear);
  assert.equal(ok.credit("ok-eitc"), credit);
  assert.equal(ok.credit("ok-sales-relief"), relief);
});

test("511-EIC requests a missing prior line only when it could improve the award", () => {
  const scenario = family(50000);
  for (const [field, entry] of [
    ["earnedIncome", { agi: 20000 }],
    ["agi", { earnedIncome: 20000 }],
    ["earnedIncome", {}],
  ] as const) {
    scenario.filingUnit.okPriorYearEic = entry;
    const gaps = incomplete(scenario, okYear);
    assert.ok(gaps.some(gap => gap.path === `okPriorYearEic.${field}` && gap.reason.includes("/issues/738")));
  }
  for (const entry of [{ earnedIncome: 0 }, { agi: 47440 }]) {
    scenario.filingUnit.okPriorYearEic = entry;
    delete scenario.filingUnit.okEitcReceived;
    receiptGap(scenario);
    scenario.filingUnit.okEitcReceived = { federal: 1812, oklahoma: 0 };
    assert.equal(complete(scenario, okYear).credit("ok-eitc"), 0);
  }
  scenario.filingUnit.adults[0].grossAnnualWages = 19000;
  scenario.filingUnit.okPriorYearEic = {};
  delete scenario.filingUnit.okEitcReceived;
  receiptGap(scenario);
  scenario.filingUnit.okEitcReceived = { federal: 7316, oklahoma: 296 };
  assert.equal(complete(scenario, okYear).credit("ok-eitc"), 296);
});

test("the Oklahoma inputs preserve the federal itemized return and every other loaded jurisdiction", () => {
  const scenario = family(47630, 231);
  scenario.tenure = "owner";
  scenario.household.annualMortgageInterest = 26000;
  receiptGap(scenario);
  scenario.filingUnit.okEitcReceived = { federal: 2370, oklahoma: 1 };
  const baseline = calculateHousehold(scenario, year);
  scenario.filingUnit.okPriorYearEic = { earnedIncome: 20000, agi: 20000 };
  scenario.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  const entered = calculateHousehold(scenario, year);
  const others = (result: typeof baseline) => result.results.filter(j => j.jurisdiction !== "US-OK");
  assert.deepEqual(others(entered), others(baseline));
  const ok = (result: typeof baseline) => {
    const bar = result.results.find(j => j.jurisdiction === "US-OK");
    assert.ok(bar?.incomeTax.status === "complete");
    return bar.incomeTax.value;
  };
  const before = ok(baseline);
  const after = ok(entered);
  assert.equal(before.elections.federal, "itemized-income-tax");
  assert.deepEqual(after.federal, before.federal);
  assert.equal(after.estimatedStateLocalIncomeTaxPaid.value, before.estimatedStateLocalIncomeTaxPaid.value);
  assert.notEqual(after.stateTaxes[0].netIncomeTax, before.stateTaxes[0].netIncomeTax);
});
