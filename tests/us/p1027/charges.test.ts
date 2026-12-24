import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, type Row, readTable, scoreCase } from "../../../scripts/us/acceptance/compare.ts";
import type { Evidence } from "../../../scripts/us/acceptance/scope.ts";

const id = "PA/single/owner";
const samples = [...launchCases(new Set(["PA"]))];
const sample = samples[0];
assert.ok(sample);
assert.equal([sample.input.state, sample.input.profile, sample.input.tenure].join("/"), id);
const oracle = readTable("policyengine");

// PR #1026's independent single-owner worksheet and pinned PE rerun. The
// separately rounded payment and LST sum to one last decimal less than gross.
const fixture = (profile: "single" | "hoh-child-care" = "single") => {
  const id = `PA/${profile}/owner`;
  const entry = samples.find(s => s.input.profile === profile && s.input.tenure === "owner");
  assert.ok(entry);
  const input = { ...entry.input };
  const pinned = oracle.get(id);
  assert.ok(pinned);
  const aligned = { ...pinned };
  const sheet: Row = {
    state: "PA",
    profile,
    tenure: "owner",
    sales: "661.4733",
    property: "3270.1645",
    federal_gasoline: "65.0128",
    state_gasoline: "207.4049",
    "county-income": "0.0000",
    "city-income": "0.0000",
    "default-county-income": "0.0000",
    "default-city-income": "943.5009",
    "default-local-refund": "0.0000",
    "default-local-payment": "904.2223",
    "default-state-payment": "1791.0000",
    "default-lst": "39.2785",
  };
  const pe: Row = {
    ...aligned,
    local_income_tax_before_refundable_credits: "904.2223",
    local_income_tax: "904.2223",
    local_occupational_tax: "39.2785",
    state_and_local_sales_or_income_tax: "2695.2222",
    tax_unit_itemizes: "0.0000",
    taxable_income_deductions: "16100.0000",
    additional_senior_deduction: "0.0000",
    salt_deduction: "5965.3867",
  };
  function sign() {
    const fields = ["county-income", "city-income", "local-payment", "state-payment", "lst"];
    const payload = [pe.digest, ...fields.map(k => sheet[`default-${k}`])].join("|");
    pe.statewideDigest = createHash("sha256").update(payload).digest("hex");
  }
  const evidence: Evidence = {
    state: "PA",
    year: 2026,
    oracle: "p736-policyengine",
    hand: "hand.csv",
    supplement: "supplement.csv",
    model: "policyengine-us@2.162.1/core@3.39.0",
    facts: [],
    coverage: [],
    probes: [],
    findings: [],
    digest: "0".repeat(64),
  };
  // Synthetic charge and refund errors use the same replacement path as the PA care correction.
  const replace = (view: "aligned" | "statewide", line: string, replacement: string, amount: string) => {
    sheet[replacement] = amount;
    evidence.findings.push({
      id,
      view,
      finding: "test-replacement",
      line,
      modeled: Number((view === "aligned" ? aligned : pe)[line]),
      replacement,
      formula: `policyengine-us@2.162.1/${line}.py#L1`,
      publisher: { file: "p4-pa-lst.txt", line: "number of payroll periods" },
      calculation: "Test an independently supplied replacement line.",
      review: "https://github.com/yuorme/tax-visualizer/pull/1032#issuecomment-7883164163",
    });
  };
  if (profile === "hoh-child-care") {
    // PR #1026's head-of-household return, including the existing Schedule DC correction.
    Object.assign(sheet, {
      sales: "636.1133",
      "default-city-income": "603.7007",
      "default-local-payment": "564.4222",
      "default-state-payment": "1060.0000",
    });
    Object.assign(pe, {
      local_income_tax_before_refundable_credits: "564.4222",
      local_income_tax: "564.4222",
      state_and_local_sales_or_income_tax: "1624.4222",
      taxable_income_deductions: "24150.0000",
      salt_deduction: "4894.5867",
    });
    sheet["review-care-and-working"] = "1023.0000";
    for (const view of ["aligned", "statewide"] as const) {
      evidence.findings.push({
        id,
        view,
        finding: "pa-care",
        line: "state_refundable_credits",
        modeled: 1472.6887,
        replacement: "review-care-and-working",
        formula: "policyengine-us@2.162.1/policyengine_us/variables/gov/states/pa/tax/income/credits/pa_cdcc.py#L16",
        publisher: { file: "p4-ne-r2-pa-care-conformity.txt", line: "in effect for the 2022 tax year" },
        calculation: "Schedule DC at $34,529 AGI. 3000 × 25% + round(2728 × 10%) = 1023.",
        review: "https://github.com/yuorme/tax-visualizer/pull/963#issuecomment-7796745570",
      });
    }
  }
  sign();
  const one = (row: Row) => new Map([[id, row]]);
  const tables = { oracle: one(aligned), hand: one(sheet), supplement: one(pe) };
  return { sheet, pe, aligned, input, sign, replace, score: () => scoreCase({ ...entry, input }, tables, evidence) };
};

test("PA counts LST once outside Schedule A and retains the combined limit", () => {
  const { score, pe } = fixture();
  const run = score();
  assert.ok(acceptsRun(run));
  assert.ok(run.statewide);
  assert.ok(Math.abs(run.statewide.localWage) < 0.01);
  assert.ok(Math.abs(run.statewide.occupational) < 0.01);
  assert.ok(Math.abs(run.statewide.local) < 0.01);
  pe.income_tax = "4811.3599";
  assert.ok(acceptsRun(score()));
  pe.state_income_tax = "1782.6696";
  assert.ok(!acceptsRun(score()));
});

test("a fee moved into wages fails even when the local total is unchanged", () => {
  const { score, pe, sheet, sign } = fixture();
  pe.local_income_tax_before_refundable_credits = "943.5008";
  pe.local_occupational_tax = "0.0000";
  assert.throws(score, /local charge/);
  // Forge both remittances too, preserving gross, Schedule A and the fresh digest.
  sheet["default-local-payment"] = pe.local_income_tax = "943.5008";
  sheet["default-state-payment"] = pe.state_withheld_income_tax = "1751.7215";
  sheet["default-lst"] = "0.0000";
  sign();
  assert.throws(score, /payment|remittance/);
});

test("PA requires both fields, the gross identity and a digest covering LST", () => {
  for (const field of ["default-local-payment", "default-lst"]) {
    const { sheet, score } = fixture();
    sheet[field] = "";
    assert.throws(score, /missing/);
  }
  const { sheet, score } = fixture();
  sheet["default-lst"] = "39.2784";
  assert.throws(score, /payment split/);
  sheet["default-lst"] = "39.2786";
  assert.throws(score, /stale statewide inputs/);
});

test("a matching worksheet and capture cannot inflate the app's fee by $1", () => {
  const { pe, sheet, sign, score } = fixture();
  sheet["default-city-income"] = "944.5009";
  sheet["default-lst"] = pe.local_occupational_tax = "40.2785";
  sign();
  assert.throws(score, /PA occupational charge/);
});

for (const transfer of [true, false]) {
  test(`a statewide correction cannot ${transfer ? "move $14 of LST to wages" : "reduce LST by $14"}`, () => {
    const { replace, score } = fixture();
    assert.ok(acceptsRun(score()));
    replace("statewide", "local_occupational_tax", "review-lst", "25.2785");
    if (transfer) replace("statewide", "local_income_tax_before_refundable_credits", "review-wages", "918.2223");
    assert.throws(score, transfer ? /PA income charge/ : /PA occupational charge/);
  });
}

test("an aligned refund cannot offset invented wage tax and LST on the corrected care return", () => {
  const { replace, score } = fixture("hoh-child-care");
  assert.ok(acceptsRun(score()));
  replace("aligned", "local_income_tax_before_refundable_credits", "review-wages", "7.0000");
  replace("aligned", "local_occupational_tax", "review-lst", "7.0000");
  replace("aligned", "household_refundable_local_tax_credits", "review-refund", "14.0000");
  assert.throws(score, /PA income charge/);
});

test("an aligned correction cannot add $14 of LST", () => {
  const { replace, score } = fixture();
  replace("aligned", "local_occupational_tax", "review-lst", "14.0000");
  assert.throws(score, /PA occupational charge/);
});

for (const [line, error] of [
  ["local_income_tax_before_refundable_credits", /PA income charge/],
  ["local_occupational_tax", /PA occupational charge/],
] as const) {
  test(`correcting ${line} cannot hide a one-cent raw aligned error`, () => {
    const { aligned, replace, score } = fixture();
    aligned[line] = "0.0100";
    replace("aligned", line, "review-zero", "0.0000");
    assert.throws(score, error);
  });
}

for (const view of ["aligned", "statewide"] as const) {
  test(`a corrected ${view} local refund must independently agree`, () => {
    const { replace, score } = fixture();
    replace(view, "household_refundable_local_tax_credits", "review-refund", "0.0001");
    assert.throws(score, /PA local refund/);
  });
}

test("raw LST must match the worksheet even when it agrees with the app within a cent", () => {
  const { sheet, pe, sign, score } = fixture();
  sheet["default-lst"] = "39.2787";
  pe.local_occupational_tax = "39.2686";
  sign();
  assert.throws(score, /local charge/);
});

test("the raw wage charge is checked independently of LST and the local payment", () => {
  const { pe, score } = fixture();
  pe.local_income_tax_before_refundable_credits = "904.2423";
  assert.throws(score, /local charge/);
});

test("corrected LST must also match the independently rounded worksheet", () => {
  const { sheet, replace, sign, score } = fixture();
  sheet["default-lst"] = "39.2787";
  sign();
  assert.ok(acceptsRun(score()));
  replace("statewide", "local_occupational_tax", "review-lst", "39.2686");
  assert.throws(score, /local charge/);
});

test("the aligned locality must have exactly zero local payment", () => {
  const { input, score } = fixture();
  input.localPayment = 0.005;
  assert.throws(score, /PA state payment/);
});

test("the state remittance must match the aligned payment even within one cent", () => {
  const { pe, sheet, sign, score } = fixture();
  sheet["default-state-payment"] = pe.state_withheld_income_tax = "1791.0050";
  pe.state_and_local_sales_or_income_tax = "2695.2272";
  sign();
  assert.throws(score, /PA state payment/);
});

test("the local remittance must match the app even with a matching gross and fresh digest", () => {
  const { pe, sheet, sign, score } = fixture();
  sheet["default-local-payment"] = pe.local_income_tax = pe.local_income_tax_before_refundable_credits = "904.2273";
  sheet["default-lst"] = pe.local_occupational_tax = "39.2735";
  pe.state_and_local_sales_or_income_tax = "2695.2272";
  sign();
  assert.throws(score, /PA local payment/);
});

test("the offline oracle supplies distinct income, fee and withholding inputs", () => {
  const { sheet, pe } = fixture();
  execFileSync("python3", ["-B", "tests/us/p1027/check_inputs.py"], {
    input: JSON.stringify([{ ...sample.input, digest: sample.digest }, sheet, pe.statewideDigest]),
  });
});
