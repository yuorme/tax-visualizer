import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, comparisons, readTable, tolerance } from "../../../scripts/us/acceptance/compare.ts";
import { westHandStates } from "../../../scripts/us/acceptance/scope.ts";

test("West worksheets price every launch case and retain known discrepancies", () => {
  const cases = [...launchCases()].filter(run => westHandStates.has(run.input.state));
  const westOnly = (table: string) => new Map([...readTable(table)].filter(([, row]) => westHandStates.has(row.state)));
  const hand = westOnly("hand");
  const uncertain = "NM/mfj-eitc-two-children/owner";
  const pending = hand.get(uncertain);
  assert.ok(pending);
  assert.equal(pending["nm-county-low-income-property-rebate"], "");
  assert.equal(pending["nm-county-rebate-gross-wages"], "0.0000");
  assert.equal(pending["nm-county-rebate-after-section125"], "176.6890");
  assert.equal(hand.size, cases.length);

  const results = [...comparisons(westOnly("policyengine"), hand, cases)];
  const passes: Record<string, number> = {};
  const premiumDifferences = new Set<string>();
  for (const run of results) {
    const { id, state, profile, handDifferences } = run;
    assert.equal(run.handDelta === undefined, id === uncertain, id);
    for (const [field, difference] of Object.entries(handDifferences)) {
      if (field.endsWith("property-tax-assistance") || field === "nm-county-low-income-property-rebate") {
        // The worksheet gives an independent award even when the state return cannot be calculated.
        if (!run.complete) continue;
      }
      if (Math.abs(difference) > tolerance && field === "hi-prepaid-health-worker-premium") {
        premiumDifferences.add(profile);
        assert.equal(acceptsRun(run), false, id);
      } else {
        assert.ok(Math.abs(difference) < 0.01, `${id} ${field}: ${difference}`);
      }
    }
    passes[state] = (passes[state] ?? 0) + Number(acceptsRun(run));
  }
  assert.deepEqual(passes, { AZ: 18, CA: 22, CO: 22, HI: 6, ID: 18, MT: 22, NM: 16, OR: 8, UT: 22 });
  assert.deepEqual([...premiumDifferences].sort(), [
    "hoh-child-care",
    "hoh-eitc-two-children",
    "hoh-one-child",
    "mfj-child-care",
    "mfj-eitc-two-children",
    "mfj-no-children",
    "mfj-two-children",
    "single",
  ]);
  const oregon = results.find(r => r.id === "OR/mfj-no-children/owner");
  assert.ok(oregon);
  assert.ok(Math.abs(oregon.handDifferences["or-paid-family-medical-leave"]) < 0.01);
  assert.equal(oregon.worstPayrollProgram.toFixed(2), "44.83");
});

test("a West payroll program needs its own worksheet cell even when PolicyEngine covers it", () => {
  const id = "CA/single/owner";
  const sample = [...launchCases()].find(
    run => run.input.state === "CA" && run.input.profile === "single" && run.input.tenure === "owner",
  );
  const oracle = readTable("policyengine").get(id);
  const hand = readTable("hand").get(id);
  assert.ok(sample && oracle && hand);
  const compare = () => comparisons(new Map([[id, oracle]]), new Map([[id, hand]]), [sample]).next().value;
  const withCell = compare();
  assert.ok(withCell && acceptsRun(withCell));
  hand["ca-state-disability"] = "";
  const withoutCell = compare();
  assert.ok(withoutCell && !acceptsRun(withoutCell));
});
