import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  differenceFields,
  modeledAgreement,
  parseTable,
  scoreCase,
  selected,
} from "../../../scripts/us/acceptance/compare.ts";
import type { Evidence } from "../../../scripts/us/acceptance/scope.ts";

// The affected independent worksheet rows from the #950 review, plus a net refund control.
// https://github.com/yuorme/tax-visualizer/pull/950#issuecomment-7793660590
const ma =
  parseTable(`state,profile,tenure,sales,property,federal_gasoline,state_gasoline,county-income,city-income,ma-pfml-family,ma-pfml-medical,ma-ui-worker-zero,ma-low-income,ma-earned-income,ma-child-family,ma-conservation-land-donation,ma-community-investment,ma-residential-improvement-credits,ma-senior-circuit-breaker,state-refund,state-income
MA,mfj-senior-working,owner,759.0000,5000.0000,163.6303,245.0836,0.0000,0.0000,99.0000,154.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,2175.0000
MA,single-senior-retired,renter,532.0000,0.0000,81.8152,122.5418,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,1556.0000,1556.0000,-1012.0000`);
const ri =
  parseTable(`state,profile,tenure,sales,property,federal_gasoline,state_gasoline,county-income,city-income,ri-tdi-tci,ri-ui-worker-zero,ri-municipal-credit,ri-child-dependent-care,ri-earned-income,ri-elderly-disabled-property,ri-residential-lead-credit,state-refund,state-income
RI,single-senior-working-pension,owner,979.0000,3770.8000,65.2697,145.8636,0.0000,0.0000,1100.0000,0.0000,229.2000,0.0000,0.0000,0.0000,0.0000,0.0000,5067.0000`);

const base = captures();
const samples = [...launchCases(new Set(["MA", "RI"]))];
function fixture(id: string) {
  const [state, profile, tenure] = id.split("/");
  const states = new Set([state]);
  const tables = selected(base, states);
  const sample = samples.find(c => c.input.state === state && c.input.profile === profile && c.input.tenure === tenure);
  const sheet = (state === "MA" ? ma : ri).get(id);
  assert.ok(sample && sheet);
  const evidence: Evidence = {
    state,
    year: 2026,
    oracle: "p736-policyengine",
    hand: "hand.csv",
    model: "policyengine-us@2.162.1/core@3.39.0",
    coverage: [],
    probes: [],
    facts: [],
    findings: [],
    digest: "0".repeat(64),
  };
  const pe = tables.oracle.get(id);
  assert.ok(pe);
  return (changes: Record<string, string> = {}, federalChange = 0) => {
    const oracle = new Map(tables.oracle).set(id, { ...pe, income_tax: String(Number(pe.income_tax) + federalChange) });
    return scoreCase(sample, { ...tables, oracle, hand: new Map([[id, { ...sheet, ...changes }]]) }, evidence);
  };
}

for (const [id, field, cell, signedChange] of [
  ["MA/mfj-senior-working/owner", "state-income", "2200.0000", -25],
  ["RI/single-senior-working-pension/owner", "ri-tdi-tci", "0.0000", 1100],
] as const) {
  test(`${id} rejects a changed worksheet ${field}`, () => {
    const score = fixture(id);
    const control = score();
    const changed = score({ [field]: cell });
    assert.ok(acceptsRun(control));
    for (const key of differenceFields) assert.equal(changed[key], control[key], key);
    assert.equal(acceptsRun(changed), false);
    const baseline = control.filedWorksheets?.aligned;
    const worksheet = changed.filedWorksheets?.aligned;
    assert.ok(baseline && worksheet);
    assert.ok(worksheet.failures.includes(field));
    assert.equal((worksheet.delta - baseline.delta).toFixed(2), signedChange.toFixed(2));
    assert.equal(acceptsRun(score({ [field]: "" })), false);
  });
}

test("the signed Massachusetts total counts the refundable circuit breaker once", () => {
  const score = fixture("MA/single-senior-retired/renter");
  const control = score();
  const wrongSign = score({ "state-refund": "-1556.0000" });
  assert.ok(acceptsRun(control));
  assert.equal(acceptsRun(wrongSign), false);
  assert.deepEqual(wrongSign.filedWorksheets?.aligned?.failures, ["state-refund"]);
  assert.equal(wrongSign.filedWorksheets?.aligned?.delta, control.filedWorksheets?.aligned?.delta);
});

test("individually passing federal and worksheet differences must meet the signed annual limit together", () => {
  const score = fixture("RI/single-senior-working-pension/owner");
  const changes = { "state-income": "5066.0000" };
  const baseline = score(changes).filedWorksheets?.aligned;
  assert.ok(baseline);
  for (const [delta, accepted] of [
    [15, true],
    [15.01, false],
  ] as const) {
    const run = score(changes, baseline.delta - delta);
    assert.ok(modeledAgreement(run));
    assert.deepEqual(run.filedWorksheets?.aligned?.failures, []);
    assert.equal(run.filedWorksheets?.aligned?.delta.toFixed(2), delta.toFixed(2));
    assert.equal(acceptsRun(run), accepted);
  }
});
