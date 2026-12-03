import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { data as baseData, complete, inputFor } from "../p6a-ne/helpers.ts";
import { data as creditData } from "../p6c-ne/helpers.ts";
import { calculator, data as scheduleData } from "./helpers.ts";

test("PA rounds line 12 once per joint or separate return", () => {
  const input = inputFor({ jurisdiction: "US-PA", wages: [6500, 6531] });
  const data = scheduleData.jurisdictions.find(j => j.jurisdiction === "US-PA");
  assert.ok(data);
  for (const [filing, liabilities] of [
    ["federal-unit", [400]],
    ["separate-on-one-return", [200, 201]],
  ] as const) {
    const bases = complete(calculateStateBase(input, { filing }));
    const taxes = bases.map((base): number => complete(calculator({ ...input, base, data })).taxBeforeCredits);
    assert.deepEqual(taxes, liabilities, filing);
  }
});

for (const [jurisdiction, program, wages, taxable, liability, award, balance] of [
  ["US-MA", "ma-low-income", 9006, 3917, 196, 95, 101],
  ["US-PA", "pa-tax-forgiveness", 6531, 6531, 201, 181, 20],
] as const) {
  test(`${jurisdiction} carries whole-dollar liability through base, schedule and ${program}`, () => {
    const input = inputFor({ jurisdiction, wages: [wages] });
    const [base] = complete(calculateStateBase(input, { federalData: baseData.federal }));
    assert.equal(base.taxableIncome, taxable);
    const data = scheduleData.jurisdictions.find(j => j.jurisdiction === jurisdiction);
    assert.ok(data);
    const schedule = complete(calculator({ ...input, base, data }));
    assert.equal(schedule.taxBeforeCredits, liability);

    // Isolate the credit on this worksheet from unrelated refundable credits on the same return.
    const state = creditData.jurisdictions.find(j => j.jurisdiction === jurisdiction);
    assert.ok(state);
    const credits = state.incomeTax.credits;
    assert.equal(credits.status, "available");
    const selected = credits.programs.filter(p => p.program === program);
    assert.equal(selected.length, 1);
    const result = complete(
      calculateStateCredits({
        ...input,
        base,
        schedule,
        data: {
          ...state,
          incomeTax: { ...state.incomeTax, credits: { ...credits, programs: selected } },
          housingCredits: {
            status: "inapplicable",
            reason: "Income credit worksheet only",
            evidence: selected[0].evidence,
          },
        },
      }),
    );
    assert.equal(result.nonrefundableCredits.find(c => c.programId === program)?.amount, award);
    assert.equal(result.netIncomeTax, balance);
  });
}
