import assert from "node:assert/strict";
import test from "node:test";
import { context } from "../../../scripts/us/acceptance/batch.ts";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, evaluateState, type Row, scoreCase } from "../../../scripts/us/acceptance/compare.ts";
import { readEvidence } from "../../../scripts/us/acceptance/scope.ts";

const ctx = context();

// Load the intact bundle once. Rescore copies directly, without any digest
// or snapshot check that could reject a mutation for the wrong reason.
function fixture(id: string) {
  const [state, profile, tenure] = id.split("/");
  const evidence = readEvidence(state);
  const { tables, launch } = evaluateState(evidence, ctx.launch, ctx.base, undefined, ctx.data);
  const sample = [...launchCases(new Set([state]), launch, ctx.data, true)].find(
    c => c.input.profile === profile && c.input.tenure === tenure,
  );
  assert.ok(sample);
  const score = (entry = sample) => scoreCase(entry, tables, evidence);
  const baseline = score();
  assert.ok(acceptsRun(baseline), id);
  const change = (table: keyof typeof tables, edit: (row: Row) => void) => {
    const original = tables[table].get(id);
    assert.ok(original);
    const copy = { ...original };
    edit(copy);
    const rows = new Map(tables[table]).set(id, copy);
    return scoreCase(sample, { ...tables, [table]: rows }, evidence);
  };
  return { sample, baseline, change, score };
}

for (const [id, table, plus, minus] of [
  ["CT/single/owner", "hand", "property", "state_gasoline"],
  ["VT/mfj-senior-working/owner", "supplement", "employee_social_security_tax", "employee_medicare_tax"],
  ["DE/single/owner", "supplement", "state_income_tax", "income_tax"],
  ["KY/single/owner", "supplement", "state_income_tax", "income_tax"],
  ["KS/hoh-eitc-two-children/owner", "oracle", "income_tax", "state_income_tax"],
  ["WV/mfj-high-itemizing/owner", "oracle", "state_income_tax", "income_tax"],
] as const) {
  test(`${id} rejects +14 ${plus} and -14 ${minus} without changing the signed total`, () => {
    const { change, baseline } = fixture(id);
    const changed = change(table, row => {
      row[plus] = (+row[plus] + 14).toFixed(4);
      row[minus] = (+row[minus] - 14).toFixed(4);
    });
    const net = (r: typeof baseline) =>
      table === "supplement" ? r.statewide?.delta : (r.comparable?.delta ?? NaN) + (r.handDelta ?? NaN);
    assert.ok(Math.abs((net(changed) ?? NaN) - (net(baseline) ?? NaN)) < 1e-8);
    assert.equal(acceptsRun(changed), false);
    for (const field of [plus, minus]) {
      const label = table === "supplement" && field.endsWith("income_tax") ? `default-${field}` : field;
      assert.ok(changed.lineFailures?.includes(label), label);
    }
  });
}

test("CT requires explicit zero premiums and credits, independently", () => {
  const { change } = fixture("CT/single-senior-retired/renter");
  for (const field of ["ct-paid-leave", "ct-personal", "ct-property-tax-credit", "ct-earned-income"]) {
    const run = change("hand", row => {
      assert.equal(row[field], "0.0000");
      row[field] = "";
    });
    assert.ok(run.lineFailures?.includes(field), field);
    assert.equal(acceptsRun(run), false, field);
  }
});

test("aligned ordinary and Schedule 1-A deductions cannot hide below the taxable income floor", () => {
  const { sample, score } = fixture("DE/single-senior-retired/renter");
  for (const [ordinary, senior] of [
    [1000, 0],
    [0, 1000],
    [-1000, 1000],
    [8, 8],
  ]) {
    const changed = structuredClone(sample);
    const { incomeTax } = changed.result;
    assert.equal(incomeTax.status, "complete");
    const { federal } = incomeTax.value;
    assert.equal(federal.taxableIncome, 0);
    federal.deduction += ordinary;
    Object.assign(federal.additionalLines, {
      enhancedSeniorDeduction: federal.additionalLines.enhancedSeniorDeduction + senior,
    });
    assert.equal(acceptsRun(score(changed)), false, `${ordinary}/${senior}`);
  }
});
