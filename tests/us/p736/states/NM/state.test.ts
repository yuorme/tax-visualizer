import test from "node:test";
import { context, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { type Row, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("NM");
const rebate = "nm-low-income-comprehensive-rebate";
const county = "nm-county-low-income-property-rebate";

function amount(row: Row, field: string) {
  assert.match(row[field], /^\d+\.\d{4}$/, field);
  return Number(row[field]);
}

test("NM uses the after-election worksheet and the original PE credit exactly once", () => {
  const { result, cases } = assert.preview(context());
  const { tables } = result;
  const detail = summary(result);
  assert.equal(detail.pass, 30);
  assert.equal(detail.rawMismatch, 0);
  assert.equal(detail.otherBlockers, 0);
  assert.equal(detail.publication, "published");
  let changed = 0;
  for (const sample of cases) {
    const id = ["NM", sample.input.profile, sample.input.tenure].join("/");
    assert.check(id);
    const hand = tables.hand.get(id);
    const west = tables.supplement.get(id);
    assert.ok(hand && west);
    const award = amount(hand, "nm-line14-after-section125");
    assert.equal(amount(hand, rebate), award, id);
    assert.equal(amount(west, "nm_low_income_comprehensive_tax_rebate"), award, id);
    assert.equal(west.digest, sample.digest, id);
    if (assert.differs(amount(hand, "nm-line14-gross-wages"), award)) changed++;
    if (id === "NM/mfj-eitc-two-children/owner") {
      assert.equal(amount(hand, county), amount(hand, "nm-county-rebate-after-section125"));
      for (const field of [rebate, county]) {
        const wrong = new Map(tables.hand).set(id, { ...hand, [field]: "0.0000" });
        const run = scoreCase(sample, { ...tables, hand: wrong }, readEvidence("NM"));
        assert.ok(run.lineFailures?.includes(field), field);
      }
    }
  }
  assert.equal(changed, 8);
});
