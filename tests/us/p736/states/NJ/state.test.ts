import test from "node:test";
import { context, preview } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, outcome, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { guardedCases, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("NJ");

test("NJ preserves six raw disagreements and checks each 2026 payment before combining relief", () => {
  const ctx = context();
  const { tables, runs } = preview("NJ", ctx);
  const evidence = readEvidence("NJ");
  assert.equal(evidence.findings.length, 12);
  assert.equal(runs.filter(r => outcome(r) === "mismatch").length, 6);
  let owners = 0;
  for (const sample of guardedCases(new Set(["NJ"]), ctx.launch, ctx.data)) {
    const { profile, tenure, seniorResidence } = sample.input;
    const id = `NJ/${profile}/${tenure}`;
    const row = tables.hand.get(id);
    assert.ok(row);
    const score = (changes: Record<string, string>) =>
      scoreCase(sample, { ...tables, hand: new Map(tables.hand).set(id, { ...row, ...changes }) }, evidence);
    assert.ok(acceptsRun(score({})), id);
    if (tenure !== "owner" || !seniorResidence?.njClaims) {
      assert.equal(row["nj-freeze"], "0.0000");
      assert.equal(row["nj-stay"], "0.0000");
      continue;
    }
    owners++;
    // p736-nj.md, 2025 Freeze and ANCHOR, and three quarters of the 2024 Stay award.
    const freeze = 8500 - 8000;
    const stay = (8000 / 2 - 1750) * 0.75;
    assert.equal(Number(row["nj-freeze"]), freeze);
    assert.equal(Number(row["nj-stay"]), stay);
    assert.equal(Number(row["review-anchor"]), 1500 + 50);
    assert.equal(Number(row["review-relief"]), 1500 + freeze + stay);
    const swap = score({ "nj-freeze": String(freeze + 50), "nj-stay": String(stay - 50) });
    assert.deepEqual(swap.filedWorksheets?.aligned?.failures, ["nj-freeze", "nj-stay"]);
    assert.ok(!acceptsRun(swap));
    for (const field of ["nj-senior-property-programs", "nj-anchor-prior-year-proxy"]) {
      const changed = score({ [field]: String(Number(row[field]) + 50) });
      assert.deepEqual(changed.filedWorksheets?.aligned?.failures, [field], id);
      assert.ok(!acceptsRun(changed), `${id} accepts an extra $50 in ${field}`);
    }
    assert.ok(!acceptsRun(score({ "review-relief": "3737.5000" })), "duplicated $50");
  }
  assert.equal(owners, 4);
});
