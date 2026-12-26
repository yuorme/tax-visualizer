import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  evaluateState,
  type Row,
  readTable,
  scoreCase,
} from "../../../scripts/us/acceptance/compare.ts";
import { generateLines } from "../../../scripts/us/acceptance/generate-lines.ts";
import { guardedPreview } from "../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../scripts/us/acceptance/scope.ts";
import { worksheetLines } from "../../../scripts/us/acceptance/worksheet-credits.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";

type LaunchSample = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;

const ctx = {
  data: productionYear(2026),
  launch: loadProfiles(2026),
  base: captures(),
  previous: readTable("triage", "live"),
};

// Load each intact state bundle once. Rescore fresh copies directly, without any digest
// or snapshot check that could reject a mutation for the wrong reason.
const stateBundles = new Map<
  string,
  {
    evidence: ReturnType<typeof readEvidence>;
    tables: ReturnType<typeof evaluateState>["tables"];
    launch: ReturnType<typeof evaluateState>["launch"];
  }
>();
const caseCache = new Map<string, LaunchSample>();

function stateBundle(state: string) {
  let bundle = stateBundles.get(state);
  if (!bundle) {
    const evidence = readEvidence(state);
    const { tables, launch } = evaluateState(evidence, ctx.launch, ctx.base, undefined, ctx.data);
    bundle = { evidence, tables, launch };
    stateBundles.set(state, bundle);
  }
  return bundle;
}

function fixture(id: string) {
  const [state, profile, tenure] = id.split("/");
  const { evidence, tables, launch } = stateBundle(state);
  let pristine = caseCache.get(id);
  if (!pristine) {
    const target = launch.profiles.find(p => p.id === profile);
    assert.ok(target, id);
    const tenures = target.tenures.filter(t => t === tenure);
    const [entry] = launchCases(new Set([state]), { ...launch, profiles: [{ ...target, tenures }] }, ctx.data, true);
    assert.ok(entry, id);
    pristine = entry;
    const { input } = pristine;
    assert.equal([input.state, input.profile, input.tenure].join("/"), id);
    caseCache.set(id, pristine);
  }
  const sample = structuredClone(pristine);
  assert.ok(sample);
  const score = (entry = sample) => scoreCase(entry, tables, evidence);
  const baseline = score();
  assert.ok(acceptsRun(baseline), id);
  const change = (table: keyof typeof tables, edit: (row: Row) => void) => {
    const original = tables[table].get(id);
    assert.ok(original);
    const copy = { ...original };
    edit(copy);
    return scoreCase(sample, { ...tables, [table]: new Map(tables[table]).set(id, copy) }, evidence);
  };
  return { sample, baseline, change, score, tables, evidence };
}

function ohioMutation(id: string, field: string, mutate: (sample: LaunchSample, expected: number) => void) {
  const { score, tables } = fixture(id);
  const { cases, check } = guardedPreview("OH", ctx);
  const home = cases.find(c => `OH/${c.input.profile}/${c.input.tenure}` === id);
  const sheet = tables.hand.get(id);
  assert.ok(home && sheet);
  assert.equal(home.result.tax.status, "complete");
  const total = home.result.tax.netYearlyTax;
  mutate(home, Number(sheet[field]));
  assert.equal(home.result.tax.netYearlyTax, total);
  assert.throws(() => check(id), new RegExp(`${id}/${field} expected`));
  const run = score(home);
  assert.ok(run.lineFailures?.includes(field), field);
  assert.equal(acceptsRun(run), false);
}

test("Ohio rejects an extra local refund with the signed total held fixed", () => {
  ohioMutation("OH/single-high-itemizing/renter", "default-local-refund", ({ result }) => {
    result.tax.lines = [
      ...result.tax.lines,
      {
        kind: "tax",
        id: "oh-extra-refund",
        category: "refundable-credit",
        jurisdiction: "US-OH",
        status: "calculated",
        amount: -25,
        evidence: [],
      },
    ];
  });
});

for (const field of ["city-income", "county-income"]) {
  for (const delta of [-0.0001, 0.0001]) {
    test(`Ohio rejects ${field} at the ${delta} worksheet boundary`, () => {
      ohioMutation("OH/single/owner", field, ({ result }, expected) => {
        const line = result.tax.lines.find(l => l.id === field);
        assert.ok(line && line.amount !== undefined);
        line.amount = expected + delta;
      });
    });
  }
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

test("committed p736 line manifest matches every worksheet, coverage list and program catalog", () => {
  assert.deepEqual(generateLines(ctx.data), worksheetLines);
});

for (const [id, field, canonical, first, second, amount] of [
  ["CT/single/owner", "ct-personal", "ct-personal-credit-single", "ct-personal", "ct:personal", 248],
  [
    "DE/single-eitc/owner",
    "de-eitc-election-nonrefundable",
    "de-eitc-election:nonrefundable",
    "de-eitc-election-nonrefundable",
    "de:eitc:election:nonrefundable",
    95,
  ],
] as const) {
  test(`${id} rejects renaming or splitting ${canonical} across aliases`, () => {
    const { sample, score } = fixture(id);
    const { cases, check } = guardedPreview(sample.input.state, ctx);
    const guarded = cases.find(c => c.input.profile === sample.input.profile && c.input.tenure === sample.input.tenure);
    assert.ok(guarded);
    for (const split of [true, false]) {
      const entry = structuredClone(sample);
      const income = entry.result.incomeTax;
      assert.equal(income.status, "complete");
      const tax = income.value.stateTaxes[0];
      const award = tax.nonrefundableCredits.find(c => c.programId === canonical);
      assert.ok(award);
      assert.equal(award.amount, amount);
      if (split) {
        award.amount -= 14;
        tax.nonrefundableCredits = [
          ...tax.nonrefundableCredits,
          ...[first, second].map(programId => ({ ...award, programId, amount: 7 })),
        ];
      } else award.programId = first;
      const run = score(entry);
      assert.equal(acceptsRun(run), false);
      assert.ok(run.lineFailures?.includes(field), field);
      if (split) {
        guarded.result.incomeTax = income;
        assert.throws(() => check(id), new RegExp(field));
      }
    }
  });
}

test("CT zero EITC requires a finite live amount, including in the home guard", () => {
  const id = "CT/single/owner";
  const { score } = fixture(id);
  const { cases, check } = guardedPreview("CT", ctx);
  const entry = cases.find(c => c.input.profile === "single" && c.input.tenure === "owner");
  assert.ok(entry);
  const income = entry.result.incomeTax;
  assert.equal(income.status, "complete");
  const award = income.value.stateTaxes[0].refundableCredits.find(c => c.programId === "ct-earned-income");
  assert.equal(award?.amount, 0);
  assert.ok(award);
  for (const value of [null, undefined, NaN, Infinity, "0", "missing"]) {
    if (value === "missing") Reflect.deleteProperty(award, "amount");
    else Reflect.set(award, "amount", value);
    const run = score(entry);
    assert.equal(acceptsRun(run), false);
    assert.ok(run.lineFailures?.includes("ct-earned-income"));
  }
  Reflect.set(award, "amount", null);
  assert.throws(() => check(id), /ct-earned-income/);
});

for (const [id, key] of [
  ["DE/single-senior-retired/renter", "de-full-coverage-state-plan"],
  ["KY/single-senior-retired/renter", "ky-employee-payroll-zero"],
  ["CT/single-senior-retired/owner", "ct-paid-leave"],
]) {
  test(`${id} requires zero ${key} in every live view`, () => {
    const { sample, score } = fixture(id);
    const { cases, check } = guardedPreview(sample.input.state, ctx);
    const guarded = cases.find(c => c.input.profile === sample.input.profile && c.input.tenure === sample.input.tenure);
    assert.ok(guarded);
    for (const view of ["result", "defaultResult"] as const) {
      if (view === "defaultResult" && id.startsWith("CT/")) continue;
      const entry = structuredClone(sample);
      const tax = entry[view]?.tax;
      assert.ok(tax);
      assert.equal(tax.lines.find(l => l.id === key)?.amount, 0);
      tax.lines = tax.lines.filter(l => l.id !== key);
      const run = score(entry);
      assert.equal(acceptsRun(run), false, view);
      assert.ok(run.lineFailures?.includes(key), key);
      if (view === "defaultResult" || !sample.defaultResult) {
        const result: typeof sample.result | undefined = guarded[view];
        assert.ok(result);
        result.tax = tax;
        assert.throws(() => check(id), new RegExp(key));
      }
    }
  });
}

for (const state of ["CO", "IN", "MO"]) {
  test(`${state} rejects offsetting live statewide income changes even with matching return nets`, () => {
    const { sample, score } = fixture(`${state}/single/owner`);
    for (const delta of [14, -14]) {
      const home = structuredClone(sample.defaultResult);
      assert.ok(home);
      const { tax, incomeTax } = home;
      assert.equal(incomeTax.status, "complete");
      const federal = tax.lines.find(l => l.id === "federal-income");
      const stateLine = tax.lines.find(l => l.id === "state-income");
      assert.ok(federal?.amount !== undefined && stateLine?.amount !== undefined);
      federal.amount -= delta;
      stateLine.amount += delta;
      incomeTax.value.federal.netIncomeTax -= delta;
      incomeTax.value.stateTaxes[0].netIncomeTax += delta;
      const run = score({ ...sample, defaultResult: home, defaultTax: tax });
      assert.equal(acceptsRun(run), false);
      for (const field of ["default-state_income_tax", "default-income_tax"])
        assert.ok(run.lineFailures?.includes(field), field);
    }
  });
}

test("CT cannot rename a credit in both the worksheet and its coverage", () => {
  const id = "CT/single/owner";
  const { sample, tables, evidence } = fixture(id);
  const row = tables.hand.get(id);
  assert.ok(row);
  const key = "ct-earned-income";
  const renamed = `${key}-renamed`;
  for (const change of ["worksheet", "coverage", "both"]) {
    const sheet = { ...row };
    const manifest = structuredClone(evidence);
    if (change !== "coverage") {
      sheet[renamed] = sheet[key];
      delete sheet[key];
    }
    if (change !== "worksheet")
      for (const locator of manifest.coverage) locator.fields = locator.fields.map(f => (f === key ? renamed : f));
    const run = scoreCase(sample, { ...tables, hand: new Map([[id, sheet]]) }, manifest);
    assert.equal(acceptsRun(run), false, change);
    assert.ok(run.lineFailures?.includes(key), key);
  }
});
