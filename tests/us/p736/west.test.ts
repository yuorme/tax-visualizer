import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, comparisons, readTable, tolerance } from "../../../scripts/us/acceptance/compare.ts";
import { westHandStates } from "../../../scripts/us/acceptance/scope.ts";

test("West worksheets price every launch case and retain known discrepancies", () => {
  const cases = [...launchCases()].filter(run => westHandStates.has(run.input.state));
  const westOnly = (table: string) => new Map([...readTable(table)].filter(([, row]) => westHandStates.has(row.state)));
  const hand = westOnly("hand");
  const pending = hand.get("NM/mfj-eitc-two-children/owner");
  assert.ok(pending);
  assert.equal(pending["nm-county-low-income-property-rebate"], "");
  assert.equal(pending["nm-county-rebate-gross-wages"], "0.0000");
  assert.equal(pending["nm-county-rebate-after-section125"], "176.6890");
  assert.equal(hand.size, cases.length);
  // PIT-RC line 14, in dollars under each interpretation of §125 wages.
  const disputed = new Map([
    ["single-eitc", [124, 136]],
    ["hoh-eitc-two-children", [142, 195]],
    ["hoh-child-care", [0, 41]],
    ["mfj-eitc-two-children", [136, 195]],
  ]);
  for (const [profile, amounts] of disputed) {
    for (const tenure of ["owner", "renter"]) {
      const row = hand.get(`NM/${profile}/${tenure}`);
      assert.ok(row);
      assert.equal(row["nm-low-income-comprehensive-rebate"], "");
      assert.deepEqual([Number(row["nm-line14-gross-wages"]), Number(row["nm-line14-after-section125"])], amounts);
      if (tenure === "renter") assert.equal(row["nm-county-low-income-property-rebate"], "0.0000");
    }
  }
  // Two-person $70,000 IRS row, including $40,000 Social Security.
  assert.equal(hand.get("AZ/mfj-senior-retired/renter")?.sales, "1226.2714");
  assert.equal(hand.get("CA/mfj-senior-retired/owner")?.sales, "1202.8000");
  assert.equal(hand.get("HI/single/owner")?.["hi-temporary-disability"], "295.5000");

  const results = [...comparisons(westOnly("policyengine"), hand, cases)];
  const passes: Record<string, number> = {};
  const premiumDifferences = new Set<string>();
  for (const run of results) {
    const { id, state, profile, handDifferences } = run;
    assert.equal(run.handDelta === undefined, state === "NM" && disputed.has(profile), id);
    for (const [field, difference] of Object.entries(handDifferences)) {
      if (field.endsWith("property-tax-assistance") || field === "nm-county-low-income-property-rebate") {
        // The worksheet gives an independent award even when the state return cannot be calculated.
        if (!run.complete) continue;
      }
      if (Math.abs(difference) > tolerance && field === "hi-prepaid-health-worker-premium") {
        premiumDifferences.add(profile);
        assert.equal(acceptsRun(run), false, id);
      } else if (field === "sales" && profile.includes("senior") && state !== "MT" && state !== "OR") {
        assert.ok(difference < -55 && difference > -351, id);
      } else if (field === "hi-temporary-disability" && handDifferences["hi-prepaid-health-worker-premium"] > 15) {
        assert.ok(Math.abs(difference + 0.005 * handDifferences["hi-prepaid-health-worker-premium"]) < 0.0001, id);
      } else {
        assert.ok(Math.abs(difference) < 0.01, `${id} ${field}: ${difference}`);
      }
    }
    passes[state] = (passes[state] ?? 0) + Number(acceptsRun(run));
  }
  assert.deepEqual(passes, { AZ: 18, CA: 22, CO: 22, HI: 6, ID: 18, MT: 22, NM: 14, OR: 8, UT: 22 });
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

test("PE-covered payroll and each statewide locality require their own West worksheet cells", () => {
  const required: Record<string, string[]> = {
    "CA/single/owner": ["ca-state-disability"],
    "CO/mfj-two-children/renter": ["co-famli", "default-city-income", "default-county-income"],
    "OR/single-high-itemizing/renter": [
      "or-statewide-transit",
      "or-paid-family-medical-leave",
      "default-city-income",
      "default-county-income",
    ],
  };
  const oracle = readTable("policyengine");
  const hand = readTable("hand");
  for (const sample of launchCases()) {
    const { state, profile, tenure } = sample.input;
    const id = [state, profile, tenure].join("/");
    if (!(id in required)) continue;
    const row = oracle.get(id);
    const sheet = hand.get(id);
    assert.ok(row && sheet);
    const compare = (cells: typeof sheet) => {
      const run = comparisons(new Map([[id, row]]), new Map([[id, cells]]), [sample]).next().value;
      assert.ok(run);
      return run;
    };
    assert.ok(acceptsRun(compare(sheet)), id);
    for (const field of required[id]) assert.ok(!acceptsRun(compare({ ...sheet, [field]: "" })), `${id} ${field}`);
    if (state === "CO") {
      // Each error passes alone. Together they exceed $15, with aligned Adams County still at zero.
      const sales = String(Number(sheet.sales) - 12);
      assert.ok(acceptsRun(compare({ ...sheet, sales })));
      for (const field of [
        "default-city-income",
        "default-county-income",
        "co-famli",
        "city-income",
        "county-income",
      ]) {
        const changed: Record<string, string> = { ...sheet, [field]: String(Number(sheet[field]) - 12) };
        assert.ok(acceptsRun(compare(changed)), field);
        const combined = compare({ ...changed, sales });
        assert.ok(Math.abs(combined.delta + (combined.handDelta ?? NaN)) < 15);
        assert.ok(
          combined.worksheetTotals.some(total => total > 15),
          field,
        );
        assert.ok(!acceptsRun(combined), field);
      }
    }
    delete required[id];
  }
  assert.deepEqual(Object.keys(required), []);
});
