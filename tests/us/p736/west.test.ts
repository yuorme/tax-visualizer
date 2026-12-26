import assert from "node:assert/strict";
import test from "node:test";
import { controlProfiles, launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  comparisons,
  readTable,
  selected,
  tolerance,
} from "../../../scripts/us/acceptance/compare.ts";
import { westHandStates } from "../../../scripts/us/acceptance/scope.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";

const data = productionYear(2026);
const base = captures();
const westBase = selected(base, westHandStates);
const west = readTable("west-policyengine");
const cases = [...launchCases(westHandStates, controlProfiles(), data)].filter(run =>
  westHandStates.has(run.input.state),
);

test("live West acceptance retains Arizona care and Oregon leave corrections", () => {
  const passes: Record<string, number> = {};
  for (const row of readTable("triage", "live").values()) {
    if (!westHandStates.has(row.state) || row.acceptance !== "pass") continue;
    if (row.outcome === "mismatch") {
      assert.ok(row.state === "AZ" || row.state === "OR");
      assert.equal(row.finding, row.state === "OR" ? "or-leave" : "az-dependent-care-ceiling");
    }
    passes[row.state] = (passes[row.state] ?? 0) + 1;
  }
  assert.deepEqual(passes, { AZ: 30, CA: 30, CO: 30, HI: 30, ID: 30, MT: 30, NM: 30, OR: 30, UT: 30 });
});

function fixture(id: string) {
  const sample = cases.find(({ input }) => [input.state, input.profile, input.tenure].join("/") === id);
  const oracleRow = westBase.oracle.get(id);
  const sheetRow = westBase.hand.get(id);
  assert.ok(sample && oracleRow && sheetRow);
  const row = { ...oracleRow };
  const sheet = { ...sheetRow };
  const compare = (cells = sheet, household = sample) => {
    const run = comparisons(new Map([[id, row]]), new Map([[id, cells]]), [household], west).next().value;
    assert.ok(run);
    return run;
  };
  return { sample, row, sheet, west, compare };
}

test("West worksheets price every launch case and retain known discrepancies", () => {
  const hand = new Map(westBase.hand);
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

  const results = [...comparisons(new Map(westBase.oracle), hand, cases, westBase.supplement)];
  const passes: Record<string, number> = {};
  for (const run of results) {
    const { id, state, profile, handDifferences } = run;
    assert.equal(run.handDelta === undefined, state === "NM" && disputed.has(profile), id);
    for (const [field, difference] of Object.entries(handDifferences)) {
      if (field.endsWith("property-tax-assistance") || field.endsWith("-rebate")) {
        // The worksheet gives an independent award even when the state return cannot be calculated.
        if (!run.complete) continue;
      }
      assert.ok(Math.abs(difference) < 0.01, `${id} ${field}: ${difference}`);
    }
    passes[state] = (passes[state] ?? 0) + Number(acceptsRun(run));
  }
  assert.deepEqual(passes, { AZ: 26, CA: 30, CO: 30, HI: 30, ID: 30, MT: 30, NM: 22, OR: 16, UT: 30 });
  const seniors = results.filter(
    r => ["AZ", "CA", "HI", "ID", "NM", "OR"].includes(r.state) && r.profile.includes("senior"),
  );
  assert.equal(seniors.length, 48);
  for (const r of seniors) assert.ok(acceptsRun(r), r.id);
  const oregon = results.find(r => r.id === "OR/mfj-no-children/owner");
  assert.ok(oregon);
  assert.ok(Math.abs(oregon.handDifferences["or-paid-family-medical-leave"]) < 0.01);
  assert.equal(oregon.worstPayrollProgram.toFixed(2), "44.83");
});

test("PE-covered payroll and each statewide locality require their own West worksheet cells", () => {
  const required: Record<string, string[]> = {
    "CA/single/owner": ["ca-state-disability"],
    "HI/single-high-itemizing/owner": ["hi-temporary-disability"],
    "CO/mfj-two-children/renter": ["co-famli", "default-city-income", "default-county-income"],
    "OR/single-high-itemizing/renter": [
      "or-statewide-transit",
      "or-paid-family-medical-leave",
      "default-city-income",
      "default-county-income",
    ],
  };
  for (const [id, fields] of Object.entries(required)) {
    const { compare, sheet, sample } = fixture(id);
    assert.ok(acceptsRun(compare(sheet)), id);
    for (const field of fields) assert.ok(!acceptsRun(compare({ ...sheet, [field]: "" })), `${id} ${field}`);
    if (sample.input.state === "CO") {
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
  }
});

test("NM line 14 requires the engine award and replaces the PE rebate once in signed tax", () => {
  const id = "NM/hoh-child-care/renter";
  const { compare, row, sheet, west } = fixture(id);
  const rebate = "nm-low-income-comprehensive-rebate";
  // Align the PE refund and net tax to the engine's $41 award to isolate the independent hand check.
  const baseline = compare();
  row.state_income_tax = String(Number(row.state_income_tax) + baseline.stateTax);
  row.state_refundable_credits = String(Number(row.state_refundable_credits) + baseline.stateRefund);
  const pe = west.get(id);
  assert.ok(pe);
  assert.equal(Number(pe.nm_low_income_comprehensive_tax_rebate), 41);
  assert.ok(!acceptsRun(compare()));
  const resolved = compare({ ...sheet, [rebate]: "41" });
  assert.equal(resolved.handDifferences[rebate], 0);
  assert.ok(acceptsRun(resolved));
  const disputed = compare({ ...sheet, [rebate]: "0" });
  assert.equal(disputed.handDifferences[rebate], -41);
  assert.ok(!acceptsRun(disputed));
  for (const [i, total] of disputed.worksheetTotals.entries()) {
    assert.ok(Math.abs(total - resolved.worksheetTotals[i] + 41) < 0.01);
  }
  // Two individually immaterial discrepancies also combine with the credit's tax sign.
  const partial = { ...sheet, [rebate]: "51" };
  assert.ok(acceptsRun(compare(partial)));
  assert.ok(!acceptsRun(compare({ ...partial, sales: String(Number(sheet.sales) - 10) })));
});

test("OR statewide total rejects collecting the local payment without its income-tax deductions", () => {
  const { sample, compare, sheet } = fixture("OR/mfj-high-itemizing/owner");
  const household = structuredClone(sample);
  const statewide = household.defaultTax;
  const aligned = household.result.tax;
  assert.ok(statewide?.status === "complete" && aligned.status === "complete");
  assert.ok(acceptsRun(compare()));
  assert.equal(statewide.netYearlyTax.toFixed(2), "136088.31");
  // Keep the default charge and replace only the federal and state income lines with the zero-locality amounts.
  const lines = [
    ...statewide.lines.filter(l => l.category !== "income"),
    ...aligned.lines.filter(l => l.category === "income"),
  ];
  const netYearlyTax = lines.reduce((n, l) => n + (l.amount ?? 0), 0);
  household.defaultTax = { ...statewide, lines, netYearlyTax, knownTaxSubtotal: netYearlyTax };
  assert.equal(netYearlyTax.toFixed(2), "136258.05");
  const changed = compare(sheet, household);
  assert.ok(Math.abs(changed.worksheetTotals[0]) <= tolerance);
  assert.ok(changed.worksheetTotals[1] > tolerance);
  assert.ok(!acceptsRun(changed));
});

test("CO statewide income components must agree even when the signed total is unchanged", () => {
  const { sample, compare, sheet } = fixture("CO/mfj-two-children/renter");
  const household = structuredClone(sample);
  const statewide = household.defaultTax;
  assert.ok(statewide?.status === "complete" && acceptsRun(compare()));
  const federal = statewide.lines.find(line => line.id === "federal-income");
  const state = statewide.lines.find(line => line.id === "state-income");
  assert.ok(federal?.amount != null && state?.amount != null);
  federal.amount += 25;
  state.amount -= 25;
  assert.ok(!acceptsRun(compare(sheet, household)));
  assert.ok(!acceptsRun(compare({ ...sheet, "default-local-refund": "" })));
});
