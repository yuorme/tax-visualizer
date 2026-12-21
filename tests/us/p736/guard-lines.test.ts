import assert from "node:assert/strict";
import test from "node:test";
import { context } from "../../../scripts/us/acceptance/batch.ts";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, evaluateState, type Row, scoreCase } from "../../../scripts/us/acceptance/compare.ts";
import { guardedPreview } from "../../../scripts/us/acceptance/guard.ts";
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

for (const [state, changes] of [
  ["CO", { "federal-social-security": 14, "federal-medicare": -14 }],
  ["MO", { "federal-social-security": 14, "federal-medicare": -7, property: -7 }],
] as const) {
  test(`${state} checks every legacy statewide charge even with an unchanged net`, () => {
    const { sample, score } = fixture(`${state}/single/owner`);
    const home = structuredClone(sample);
    assert.ok(home.defaultResult);
    const lines = home.defaultResult.tax.lines;
    for (const [id, delta] of Object.entries(changes)) {
      const line = lines.find(l => l.id === id);
      assert.ok(line?.amount !== undefined, id);
      line.amount += delta;
    }
    const run = score(home);
    assert.equal(acceptsRun(run), false);
    for (const field of [
      "employee_social_security_tax",
      "employee_medicare_tax",
      ...(state === "MO" ? ["property"] : []),
    ])
      assert.ok(run.lineFailures?.includes(field), field);
  });
}

for (const state of ["CO", "IN", "MO"]) {
  test(`${state} guards both legacy statewide income nets`, () => {
    const { change } = fixture(`${state}/single/owner`);
    const run = change("supplement", row => {
      row.state_income_tax = (+row.state_income_tax + 14).toFixed(4);
      row.income_tax = (+row.income_tax - 14).toFixed(4);
    });
    assert.equal(acceptsRun(run), false);
    for (const field of ["default-state_income_tax", "default-income_tax"])
      assert.ok(run.lineFailures?.includes(field), field);
  });
}

test("CT requires the worksheet key and the live award even for a zero EITC", () => {
  const { change } = fixture("CT/single-senior-retired/renter");
  const missing = change("hand", row => {
    delete row["ct-earned-income"];
  });
  assert.equal(acceptsRun(missing), false);
  assert.ok(missing.lineFailures?.includes("ct-earned-income"));
  const { sample, score } = fixture("CT/single/owner");
  const { incomeTax } = structuredClone(sample.result);
  assert.equal(incomeTax.status, "complete");
  const tax = incomeTax.value.stateTaxes[0];
  assert.equal(tax.refundableCredits.find(c => c.programId === "ct-earned-income")?.amount, 0);
  tax.refundableCredits = tax.refundableCredits.filter(c => c.programId !== "ct-earned-income");
  const dropped = score({ ...sample, result: { ...sample.result, incomeTax } });
  assert.equal(acceptsRun(dropped), false);
  assert.ok(dropped.lineFailures?.includes("ct-earned-income"));
});

test("the home guard checks CT EITC membership before summing credits", () => {
  const { cases, check } = guardedPreview("CT", ctx);
  const income = cases.find(c => c.input.profile === "single" && c.input.tenure === "owner")?.result.incomeTax;
  assert.ok(income?.status === "complete");
  const tax = income.value.stateTaxes[0];
  tax.refundableCredits = tax.refundableCredits.filter(c => c.programId !== "ct-earned-income");
  assert.throws(() => check("CT/single/owner"), /ct-earned-income/);
});

test("DE rejects transfers between refundable and nonrefundable EITC", () => {
  const { change } = fixture("DE/single-eitc/owner");
  const run = change("hand", row => {
    for (const [kind, delta] of [
      ["refundable", 14],
      ["nonrefundable", -14],
    ] as const) {
      const key = `de-eitc-election-${kind}`;
      row[key] = (+row[key] + delta).toFixed(4);
    }
  });
  assert.equal(acceptsRun(run), false);
  for (const kind of ["refundable", "nonrefundable"]) assert.ok(run.lineFailures?.includes(`de-eitc-election-${kind}`));
});

for (const [id, table, first, second, step] of [
  ["CT/single/owner", "hand", "ct-personal", "ct-property-tax-credit", 0.005],
  ["VT/single-eitc/owner", "supplement", "employee_social_security_tax", "employee_medicare_tax", 0.01],
  ["IA/single-eitc/renter", "hand", "default-city-income", undefined, 0.01],
] as const) {
  test(`${id} direct scoring rejects both endpoints for ${first}`, () => {
    const { change } = fixture(id);
    for (const delta of [step, -step]) {
      const run = change(table, row => {
        row[first] = (+row[first] + delta).toFixed(4);
        if (second) row[second] = (+row[second] - delta).toFixed(4);
      });
      assert.equal(acceptsRun(run), false);
      assert.ok(run.lineFailures?.includes(first), first);
      if (second) assert.ok(run.lineFailures?.includes(second), second);
    }
  });
}

for (const state of ["DE", "KY"]) {
  test(`${state} statewide payroll cannot offset a property refund`, () => {
    const { change } = fixture(`${state}/single/owner`);
    const fields = ["employee_state_payroll_tax", "state_property_tax_refunds"];
    const run = change("supplement", row => {
      for (const field of fields) row[field] = (+row[field] + 14).toFixed(4);
    });
    assert.equal(acceptsRun(run), false);
    for (const field of fields) assert.ok(run.lineFailures?.includes(field), field);
  });
}

test("DE rejects a $14 transfer between ordinary and Schedule 1-A deductions in either view", () => {
  const { sample, score } = fixture("DE/single-senior-retired/renter");
  for (const view of ["result", "defaultResult"] as const) {
    for (const delta of [-14, 14]) {
      const entry = structuredClone(sample);
      const incomeTax = entry[view]?.incomeTax;
      assert.ok(incomeTax?.status === "complete");
      const { federal } = incomeTax.value;
      federal.deduction += delta;
      Object.assign(federal.additionalLines, {
        enhancedSeniorDeduction: federal.additionalLines.enhancedSeniorDeduction - delta,
      });
      const run = score(entry);
      assert.equal(acceptsRun(run), false, view);
      for (const field of ["ordinary-deduction", "additional_senior_deduction"])
        assert.ok(run.lineFailures?.includes(view === "result" ? field : `default-${field}`), field);
    }
  }
});
