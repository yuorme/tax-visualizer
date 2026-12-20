import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkJurisdiction, offered } from "../../../src/us/publication/check.ts";
import { loadStatus } from "../../../src/us/publication/load.ts";
import { type context, preview } from "./batch.ts";
import { controlProfiles, launchCases } from "./cases.ts";
import { type Comparison, captures, differenceFields, parseTable, type Row, scoreCase, selected } from "./compare.ts";
import {
  handStates,
  payrollCrossChecks,
  readEvidence,
  reviewedCaptures,
  separatePayrollPrograms,
  statesDir,
  withFacts,
} from "./scope.ts";

type Context = ReturnType<typeof context>;
type Preview = ReturnType<typeof preview>;
type Sample = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;

// Original regional bundles and unpromoted submissions have no integrator review pin.
// Copy their committed digests, never a hash computed by the candidate replay.
const submittedDigests: Record<string, string> = {
  AK: "b3fff9eb4a56ca27a67b395cff11c70f44da32f667ea757124ff9643057a3757",
  AL: "6feb8e6e25569d15ae7ad1819624e15d61abb138831a37c5124c4f5e46c5d6f8",
  CA: "c22ef3cbd1eb53d72f49a06600dd0247a9c6e502d536c42a221dd0b4efa597e7",
  CO: "b823fe295489ad57cff954b4a03f7fdcfd97355ed83959c7badbe7d5e90df27d",
  FL: "caeb911ad8f2371eb49f21b64fa5985be28cfb12fbced66264f219cb45316833",
  HI: "d9220282c46a414c7ea7e636c8d85f338cded8a739f03c2e56e338d38356ec21",
  IA: "ca1804fdf0ef7364f00ae7832e4c818ba2328f7b9f0fb576a6adb3fe9e61c541",
  ID: "d9e542c4b4cb42404ed6fdd287673481fb61687d32e59149945febd85ba2126d",
  IL: "1cf16d73152abb05ddbb529cba1df09b7867e0ef5c47f08636abb026e7337dfe",
  IN: "64e8d5e69b85099f5227b90f2eaf6f6a77d3460710c0616e442b27d337774bec",
  ME: "5587d6d7e2869e27eff19591969e3010c9b39238884ded88dd4c1e3285f62708",
  MO: "3f30113ef60e8c2341ba6cfae554d72d15b085427f28cd0fe2e8d5f7cfe240b0",
  MT: "8d75399bfed62389c7f97d65e0d9fa26ebf6e3c6eadd7792b427d0a5942a253f",
  ND: "48dccbf3505dc7d0f89a7e8fd95ede5486fed6cfeb82c196ba9a9eb88a59bc43",
  NV: "f2836baffa29f4d61094e300c36771d160cf8d3c565d71d67917c79ebf83340a",
  OR: "461e44b379ec6fe562763321366d2be95a6540501a5c797fd4ed6f0b1788f5e5",
  SD: "983d10cbb6cb6b6fd687c25d628a4af93a45b94c7486cef6da05bff69266b728",
  TN: "3a7bd19d7034775dab61a4879d1e98ddf369c5cc7d380f9983f56e4caf94a6fd",
  TX: "5056e597b5cf25a7ef1fedf149290129ad3ad8e1f212129926d4f7dbf18ad184",
  UT: "2231c4a67dea1c4ac4231d951f06396debca7d6c6c9e8ada6bebbe2a2880c0c2",
  WA: "15540be862a0545240f571def457b9617083d9df7f0b7503ccdc1ebb777f898a",
  WY: "ff4f6de66313607ee212db985d5d77149dfac3881bfa247d1642a9cab73070f0",
};

const original = captures();
const controls = controlProfiles();
const status = loadStatus(2026);

export function guardDigest(state: string, digest: string) {
  assert.equal(digest, reviewedCaptures[state]?.digest ?? submittedDigests[state], `${state} capture pin`);
}

export function guardInput({ input, digest }: Pick<Sample, "input" | "digest">, row: Row) {
  const id = [input.state, input.profile, input.tenure].join("/");
  assert.equal(digest, row.digest, `${id} capture digest`);
  assert.equal(createHash("sha256").update(JSON.stringify(input)).digest("hex"), row.digest, `${id} input`);
}

type Kind = "flag" | "count" | "exact" | "amount";
type Precision = Kind | "cent-bound" | "four-place-bound";

// Direct line comparisons in acceptance, west, midwest (including IA city-income),
// #1002 and the state tests. These bounds apply to live charges only. Captured
// cells, including those used by tighter one-off probes, always replay exactly.
const centCharges = new Set([...handStates, "AL", "AR", "CT", "GA", "LA", "MA", "MS", "RI", "VA", "WV"]);
const fourPlaceCharges = new Set(["DE", "KY", "MD", "ME", "NY", "VT"]);
const commonCharges = ["sales", "property", "federal_gasoline", "state_gasoline", "county-income", "city-income"];
const centPayroll = new Set([
  ...Object.keys(separatePayrollPrograms),
  ...Object.values(payrollCrossChecks).flat(),
  "ma-pfml-family",
  "ma-pfml-medical",
  "ri-tdi-tci",
  "ri-ui-worker-zero",
]);

function precision(label: string, kind: Kind): Precision {
  if (kind !== "amount") return kind;
  const [state, , , field] = label.split("/");
  if (!field) return kind;
  if (field === "ct-paid-leave") return "exact";
  if (state === "MI" && field === "city-income") return "amount"; // four-place MI worksheet, midwest.test.ts
  if (fourPlaceCharges.has(state)) return "four-place-bound";
  if (centCharges.has(state) && (commonCharges.includes(field) || centPayroll.has(field))) return "cent-bound";
  return kind;
}

// A bound is open at both ends. Compare with the endpoints directly so subtracting
// two nearby binary floats cannot move a full-step mutation just inside the bound.
export function guardCell(label: string, actual: number, expected: number, kind: Kind = "amount") {
  assert.ok(Number.isFinite(expected), `${label} invalid expectation`);
  const rule = precision(label, kind);
  const whole = Number.isInteger(expected);
  const step = rule === "count" || rule === "flag" ? 1 : whole || rule === "cent-bound" ? 0.01 : 0.0001;
  const matches = (value: number) => {
    if (!Number.isFinite(value)) return false;
    if (rule === "count") return Number.isInteger(value) && value === expected;
    if (rule === "flag") return (value === 0 || value === 1) && value === expected;
    if (rule === "exact") return value === expected;
    // Only absorb binary representation noise around an integer-dollar amount.
    if (whole) return Math.abs(value - expected) <= 1e-9 * Math.max(1, Math.abs(value));
    if (rule === "cent-bound" || rule === "four-place-bound") return value > expected - step && value < expected + step;
    return value.toFixed(4) === expected.toFixed(4);
  };
  assert.ok(matches(actual), `${label} expected ${expected}, received ${actual}`);
  // Perturb the pinned value. Moving a nonzero residual toward zero could
  // otherwise stay inside its committed bound and would not test the boundary.
  for (const changed of [expected - step, expected + step])
    assert.ok(!matches(changed), `${label} accepted ${changed}`);
}

// Use the same assertion for an exact replay and its single-cell mutations.
// Retain the key set too: a missing zero and a zero in an absent field both matter.
function guardRecord(label: string, actual: unknown, expected: unknown) {
  if (typeof expected === "number") {
    assert.ok(typeof actual === "number", label);
    guardCell(label, actual, expected, "exact");
  } else if (expected && typeof expected === "object") {
    assert.ok(actual && typeof actual === "object", label);
    assert.equal(Array.isArray(actual), Array.isArray(expected), label);
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), label);
    for (const [key, value] of Object.entries(expected))
      guardRecord(`${label}/${key}`, Reflect.get(actual, key), value);
  } else {
    assert.equal(actual, expected, label);
    if (typeof expected === "boolean") guardCell(label, Number(actual), Number(expected), "flag");
    if (typeof expected === "string" && /^-?\d+\.\d{4}$/.test(expected))
      guardCell(
        label,
        Number(actual),
        Number(expected),
        /\/(tax_unit_itemizes|ar-split)$/.test(label) ? "flag" : "exact",
      );
  }
}

export function guardLiveHolds(ctx: Context, result: Preview) {
  assert.deepEqual(result.status, status.jurisdictions[result.code], result.code);
  assert.deepEqual(result.blockers, status.launchBlockers);
  // Grouping drops the view and can hide a second reason on an already-held renter.
  const held = result.status.blockers.some(b => b.check !== "acceptance");
  const findings = held ? checkJurisdiction(ctx.data, ctx.launch, result.code).findings : [];
  assert.deepEqual(result.checks.findings, findings, result.code);
}

function checkCharges(id: string, { result }: Sample, hand: Row, errors: string[]) {
  const fields = new Set(commonCharges);
  for (const line of result.tax.lines)
    if (line.category === "employee-payroll" && hand[line.id]?.trim()) fields.add(line.id);
  for (const field of fields) {
    const label = `${id}/${field}`;
    const lines = result.tax.lines.filter(l => l.id === field.replace("_", "-"));
    assert.equal(lines.length, 1, label);
    assert.ok(hand[field]?.trim(), label);
    const [line] = lines;
    try {
      guardCell(label, line.status === "inapplicable" ? 0 : (line.amount ?? NaN), Number(hand[field]));
    } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error;
      errors.push(error.message);
    }
  }
}

export function guardViews(ctx: Context, { checks, code, launch }: Preview) {
  const columns = ctx.data.jurisdictions.map(j => j.jurisdiction);
  const neighbour = columns[(columns.indexOf(code) + columns.length - 1) % columns.length];
  const expected = [];
  let skipped = 0;
  for (const p of controls.profiles) {
    for (const tenure of ["owner", "renter"] as const) {
      const profile = `${p.id}/${tenure}`;
      expected.push({ profile, view: "home", home: code }, { profile, view: `column:${neighbour}`, home: neighbour });
      if (!launch.editableInputs.profiles.includes(p.id)) continue;
      for (const edit of launch.editableInputs.edits) {
        if (offered(edit, p.id, tenure, code)) expected.push({ profile, view: `edit:${edit.id}`, home: code });
        else skipped++;
      }
    }
  }
  const keys = (rows: typeof checks.runs) => rows.map(r => [r.profile, r.home, r.view].join("/")).sort();
  assert.equal(checks.jurisdiction, code);
  guardCell(`${code}/homes`, checks.runs.filter(r => r.view === "home").length, 30, "count");
  assert.deepEqual(keys(checks.runs), keys(expected), code);
  guardCell(`${code}/skipped edits`, checks.skippedEdits, skipped, "count");
}

export function guardRun(run: Comparison, hand: Row, raw: Comparison) {
  const { id } = run;
  for (const result of [raw, run]) {
    assert.equal(result.id, id);
    assert.equal(result.complete, true, id);
    assert.equal(result.gaps, "", id);
    assert.ok(result.comparable && Number.isFinite(result.handDelta), id);
    assert.ok(result.worksheetControls && result.handComponents.length > 0, id);
    assert.ok(result.worksheetTotals.every(Number.isFinite), id);
    for (const field of differenceFields) {
      assert.ok(Number.isFinite(result.comparable[field]), `${id}/${field}`);
      assert.equal(result[field], raw.comparable?.[field], `${id}/raw/${field}`);
    }
    for (const [view, prefix] of [
      ["aligned", ""],
      ["statewide", "default-"],
    ] as const) {
      const field = prefix + (run.state === "OR" ? "or-net" : "state-income");
      if (!hand[field]?.trim()) continue;
      const worksheet = result.filedWorksheets?.[view];
      assert.ok(worksheet && Number.isFinite(worksheet.delta), `${id}/${view} worksheet`);
      assert.deepEqual(worksheet.failures, [], `${id}/${view} worksheet`);
    }
  }
  assert.equal(raw.handDelta, run.handDelta, id);
  assert.equal(raw.worksheetTotals.length, run.worksheetTotals.length, id);
  assert.deepEqual(raw.handDifferences, run.handDifferences, id);
  assert.deepEqual(raw.statewide, run.rawStatewide, id);
  assert.deepEqual(raw.regionalReturn, run.rawRegional, id);
}

export function guardedPreview(state: string, ctx: Context) {
  const evidence = readEvidence(state);
  guardDigest(state, evidence.digest);
  const states = new Set([state]);
  const base = selected(original, states);
  assert.equal(base.hand.size, handStates.has(state) ? 30 : 0, `${state} original worksheets`);
  assert.deepEqual(selected(ctx.base, states), base, `${state} original captures before overlay`);
  for (const sample of launchCases(states, controls, ctx.data)) {
    const { profile, tenure } = sample.input;
    const row = base.oracle.get([state, profile, tenure].join("/"));
    assert.ok(row);
    guardInput(sample, row);
  }
  const overlay =
    evidence.oracle === "supplement.csv"
      ? parseTable(readFileSync(join(statesDir, state, evidence.oracle), "utf8"))
      : undefined;
  const cases = [...launchCases(states, withFacts(ctx.launch, evidence), ctx.data, true)];
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = [state, profile, tenure].join("/");
    const row = overlay?.get(id);
    const digest = evidence.supplement === evidence.oracle ? row?.["aligned-digest"] : row?.digest;
    const pinned = digest ? { digest } : base.oracle.get(id);
    assert.ok(pinned, id);
    guardInput(sample, pinned);
  }
  const result = preview(state, ctx);
  const { launch, tables, checks, runs, code } = result;
  assert.equal(result.digest, evidence.digest);
  guardViews(ctx, result);
  if (launch.acceptance.verifiedJurisdictions.includes(code)) guardLiveHolds(ctx, result);
  assert.deepEqual(result.blockers, status.launchBlockers);
  const holds = status.jurisdictions[code].blockers.filter(b => b.check !== "acceptance");
  // A staged provider statement can resolve a live hold. Oregon's editor hold remains.
  const pending = launch.acceptance.verifiedJurisdictions.includes(code)
    ? []
    : [
        {
          check: "acceptance",
          path: "launch-profiles",
          issues: [736],
          reason: `All launch comparisons pass for ${code}. Publication acceptance is pending (#736).`,
          profiles: ["every launch profile"],
        },
      ];
  assert.deepEqual(result.status.blockers, [...pending, ...(state === "OR" ? holds : [])], code);
  const keys = [...base.oracle.keys()].sort();
  assert.equal(keys.length, 30);
  assert.deepEqual(runs.map(r => r.id).sort(), keys);
  assert.deepEqual([...tables.hand.keys()].sort(), keys);
  const expectedHolds = [];
  const raw: Comparison[] = [];
  const errors: string[] = [];
  for (const sample of cases) {
    const { profile, tenure, filingUnit } = sample.input;
    const id = [state, profile, tenure].join("/");
    const hand = tables.hand.get(id);
    const pe = tables.oracle.get(id);
    const run = runs.find(r => r.id === id);
    assert.ok(pe && hand && run, id);
    guardInput(sample, pe);
    if (state === "OR" && filingUnit.adults.some(a => a.grossAnnualWages > 0))
      expectedHolds.push({
        check: "editable-inputs",
        profile: `${profile}/${tenure}`,
        view: "home",
        path: "orWbfHours",
        reason: "The US editor cannot enter Oregon WBF assessable hours or confirm flat reporting per worker (#1015).",
      });
    const control = scoreCase(sample, tables, { ...evidence, findings: [] });
    guardRun(run, hand, control);
    checkCharges(id, sample, hand, errors);
    raw.push(control);
  }
  assert.deepEqual(checks.findings, expectedHolds, code);
  if (errors.length) assert.fail(errors.join("\n"));
  // Seal only after validating the independent pins, structural checks and both
  // scoring paths. State-specific code gets separate objects, including the maps.
  const verified = structuredClone({ result, raw, cases });
  function verify() {
    for (const name of ["hand", "oracle", "supplement"] as const) {
      const rows = result.tables[name];
      const pinned = verified.result.tables[name];
      assert.deepEqual(new Set(rows.keys()), new Set(pinned.keys()), name);
      for (const [id, expected] of pinned) guardRecord(`${id}/${name}`, rows.get(id), expected);
    }
    guardRecord(`${state}/raw`, raw, verified.raw);
    guardRecord(`${state}/staged`, result.runs, verified.result.runs);
    assert.deepEqual(result.checks, verified.result.checks);
    assert.deepEqual(result.status, verified.result.status);
    assert.deepEqual(result.blockers, verified.result.blockers);
    assert.deepEqual(cases, verified.cases);
  }
  return { result, raw, cases, verify };
}
