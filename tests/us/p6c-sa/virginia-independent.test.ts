import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type GoldenCase, inputFor } from "../p6a-sa/helpers.ts";
import { data } from "./helpers.ts";
import cases from "./virginia-independent.json" with { type: "json" };

function returns(facts: Pick<GoldenCase, "wages" | "adultSsn" | "premiums" | "traditional">) {
  const input = inputFor({ jurisdiction: "US-VA", ...facts });
  const va = data.jurisdictions.find(j => j.jurisdiction === "US-VA");
  assert.ok(va);
  input.data = { ...va, incomeTax: { ...va.incomeTax, base: input.data.incomeTax.base } };
  const bases = complete(calculateStateBase(input, { filing: "independent-returns" }));
  const selectedUnits = bases.map(base => ({ base, schedule: complete(calculateStateSchedule({ ...input, base })) }));
  return { input, selectedUnits };
}

for (const c of cases) {
  test(`Virginia credit election: ${c.id}`, () => {
    const { input, selectedUnits } = returns(c);
    assert.equal(input.federal.pass, "final");
    assert.equal(input.federal.lines.earnedIncomeCredit, c.federalEitc);
    if (c.jointScore !== undefined) {
      const [base] = complete(calculateStateBase(input));
      const schedule = complete(calculateStateSchedule({ ...input, base }));
      const joint = complete(createStateCreditCalculator()({ ...input, base, schedule }));
      assert.equal(joint.netIncomeTax + input.federal.lines.netIncomeTax, c.jointScore);
    }
    const credits = createStateCreditCalculator({ selectedUnits });
    for (const [i, unit] of selectedUnits.entries()) {
      const tax = complete(credits({ ...input, ...unit }));
      assert.equal(tax.taxBeforeCredits, c.schedule[i]);
      assert.equal(tax.returnLines["credit:va-low-income-credit-election:nonrefundable:applied"], c.cli[i]);
      assert.equal(tax.returnLines["credit:va-low-income-credit-election:refundable:applied"], c.refund[i]);
      assert.equal(tax.netIncomeTax, c.net[i]);
    }
  });
}

test("Virginia requires the sibling liability only when the household credit choice needs it", () => {
  const unbound = createStateCreditCalculator();
  for (const secondSsn of [false, true]) {
    const { input, selectedUnits } = returns({ wages: [0, 21640], adultSsn: [true, secondSsn] });
    assert.equal(complete(unbound({ ...input, ...selectedUnits[0] })).netIncomeTax, 0);
    assert.equal(complete(unbound({ ...input, ...selectedUnits[1] })).netIncomeTax, 168);
  }
  const eligible = returns({ wages: [2000, 19640] });
  const unknown = unbound({ ...eligible.input, ...eligible.selectedUnits[0] });
  assert.equal(unknown.status, "incomplete");
  assert.equal(unknown.gaps[0].path, "selectedUnits");
});
