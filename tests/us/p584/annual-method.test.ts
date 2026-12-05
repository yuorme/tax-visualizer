import assert from "node:assert/strict";
import test from "node:test";
import { complete, household } from "../p414-south-central/production.ts";
import golden from "./annual-golden.json" with { type: "json" };

// Single standard filers. The batch-3 verification note derives the amounts from Act 2 and the DFA annual table.
for (const { taxable, schedule } of golden) {
  test(`Arkansas annual return at $${taxable} taxable`, () => {
    const ar = complete(household("US-AR", { wages: [taxable + 2470] }));
    assert.equal(ar.line("arLine28"), taxable);
    assert.equal(ar.line("ar-schedule"), schedule);
    assert.equal(ar.tax("state-income"), schedule - 29);
  });
}
