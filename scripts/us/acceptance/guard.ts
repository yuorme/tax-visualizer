import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after } from "node:test";
import { checkJurisdiction, offered } from "../../../src/us/publication/check.ts";
import { loadStatus } from "../../../src/us/publication/load.ts";
import michigan from "../../../tests/us/p812/mi-city-golden.json" with { type: "json" };
import { type context, preview } from "./batch.ts";
import { controlProfiles, launchCases } from "./cases.ts";
import {
  type Comparison,
  captures,
  differenceFields,
  parseTable,
  type Row,
  replaceLine,
  scoreCase,
  selected,
} from "./compare.ts";
import {
  type Evidence,
  handStates,
  localIncome,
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

const overlays = new Map<string, Map<string, string>>();
function pinnedDigest(id: string, staged: boolean) {
  const [state] = id.split("/");
  const baseline = original.oracle.get(id)?.digest;
  assert.ok(baseline, id);
  if (!staged) return baseline;
  let changes = overlays.get(state);
  if (!changes) {
    const evidence = readEvidence(state);
    guardDigest(state, evidence.digest);
    changes = new Map();
    if (evidence.oracle === "supplement.csv") {
      const rows = parseTable(readFileSync(join(statesDir, state, evidence.oracle), "utf8"));
      for (const [key, row] of rows) {
        const digest = evidence.supplement === evidence.oracle ? row["aligned-digest"] : row.digest;
        if (digest) changes.set(key, digest);
      }
    }
    overlays.set(state, changes);
  }
  return changes.get(id) ?? baseline;
}

export function guardInput({ input, digest }: Pick<Sample, "input" | "digest">, row: Row, staged = false) {
  const id = [input.state, input.profile, input.tenure].join("/");
  const pinned = pinnedDigest(id, staged);
  assert.equal(row.digest, pinned, `${id} pinned capture digest`);
  assert.equal(digest, pinned, `${id} capture digest`);
  assert.equal(createHash("sha256").update(JSON.stringify(input)).digest("hex"), pinned, `${id} input`);
}

// Use the very objects consumed by the state test, including tests that build
// their own tables. WI is a comparison control with no staged submission.
export function guardedCases(...args: Parameters<typeof launchCases>) {
  const cases = [...launchCases(...args)];
  for (const sample of cases) {
    const { state, profile, tenure } = sample.input;
    const staged = existsSync(join(statesDir, state, "evidence.json"));
    const digest = pinnedDigest([state, profile, tenure].join("/"), staged);
    guardInput(sample, { digest }, staged);
  }
  const verified = structuredClone(cases);
  after(() => assert.deepEqual(cases, verified, "state test changed a guarded input or result"));
  return cases;
}

type Kind = "flag" | "count" | "exact" | "amount";
type Precision = Kind | "cent-bound" | "four-place-bound" | "city-bound";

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

const exactFields: Record<string, readonly string[]> = {
  AL: ["state-income"],
  AR: ["state-income"],
  GA: ["state-income", "ga-schedule-a-payment"],
  LA: ["state-income"],
  MS: ["state-income"],
  NC: ["state-income"],
  SC: ["state-income", "sc-capped-eitc", "sc-dependent-care", "sc-two-wage-earner"],
  CT: ["ct-paid-leave"],
  RI: ["ri-municipal-credit", "ri-elderly-disabled-property", "ri-residential-lead-credit"],
  ME: ["state_withheld_income_tax", "state-payment", "me-other-worker"],
  WV: ["state-income"],
  OR: ["or-net", "default-or-net"],
};

const sheets = new Map<string, Map<string, Row>>();
function handRows(state: string) {
  let rows = sheets.get(state);
  if (!rows) {
    const path = join(statesDir, state, "hand.csv");
    rows = existsSync(path) ? parseTable(readFileSync(path, "utf8")) : original.hand;
    sheets.set(state, rows);
  }
  return rows;
}

// Keep the trusted worksheet separate from the state test's mutable tables.
// A test must supply both operands and cover the entire column once.
export function requiredColumn(state: string, field: string, column = field) {
  const rows = handRows(state);
  const pending = new Set(selected(original, new Set([state])).oracle.keys());
  assert.equal(pending.size, 30);
  return {
    check(id: string, actual: number | undefined, expected: number) {
      const label = `${id}/${field}`;
      const value = rows.get(id)?.[column];
      assert.ok(value?.trim(), label);
      assert.equal(expected, Number(value), label);
      assert.ok(actual !== undefined, label);
      guardCell(label, actual, expected, "exact");
      assert.ok(pending.delete(id), `${label} duplicate`);
    },
    verify() {
      assert.deepEqual([...pending], [], `${state}/${field} missing comparisons`);
    },
  };
}

function precision(label: string, kind: Kind): Precision {
  if (kind !== "amount") return kind;
  const [state, profile, tenure, field, extra] = label.split("/");
  const id = [state, profile, tenure].join("/");
  if (!field || extra !== undefined || !original.oracle.has(id)) return kind;
  if (exactFields[state]?.includes(field)) return "exact";
  if (state === "MI" && field === "city-income") return "city-bound";
  if (!handRows(state).get(id)?.[field]?.trim()) return kind;
  if (state === "MD" || state === "ME") return "four-place-bound";
  if (fourPlaceCharges.has(state) && commonCharges.includes(field)) return "four-place-bound";
  if (centCharges.has(state) && (commonCharges.includes(field) || centPayroll.has(field))) return "cent-bound";
  return kind;
}

// A bound is open at both ends. Compare with the endpoints directly so subtracting
// two nearby binary floats cannot move a full-step mutation just inside the bound.
export function guardCell(label: string, actual: number, expected: number, kind: Kind = "amount") {
  assert.ok(Number.isFinite(expected), `${label} invalid expectation`);
  const rule = precision(label, kind);
  const whole = Number.isInteger(expected);
  const step =
    rule === "count" || rule === "flag"
      ? 1
      : rule === "city-bound"
        ? 1e-8
        : whole || rule === "cent-bound"
          ? 0.01
          : 0.0001;
  const matches = (value: number) => {
    if (!Number.isFinite(value)) return false;
    if (rule === "count") return Number.isInteger(value) && value === expected;
    if (rule === "flag") return (value === 0 || value === 1) && value === expected;
    if (rule === "exact") return value === expected;
    // At most two representable steps in the expected amount's binade.
    if (whole) {
      const spacing = Math.max(Number.MIN_VALUE, 2 ** (Math.floor(Math.log2(Math.abs(expected))) - 52));
      return Math.abs(value - expected) <= 2 * spacing;
    }
    if (rule === "city-bound" || rule === "cent-bound" || rule === "four-place-bound")
      return Math.abs(value - expected) < step && value > expected - step && value < expected + step;
    return value.toFixed(4) === expected.toFixed(4);
  };
  assert.ok(matches(actual), `${label} expected ${expected}, received ${actual}`);
  // Perturb the pinned value. Moving a nonzero residual toward zero could
  // otherwise stay inside its committed bound and would not test the boundary.
  for (const changed of [expected - step, expected + step])
    assert.ok(!matches(changed), `${label} accepted ${changed}`);
}

// Keep both operands up to the comparison, including for independently calculated
// method differences (which have their own bounds, separate from live charges).
export type StateAssertions = Pick<
  typeof assert,
  "equal" | "deepEqual" | "notEqual" | "match" | "ok" | "throws" | "AssertionError"
> & {
  within(actual: number, expected: number, limit: number): boolean;
  atMost(actual: number, expected: number, limit: number): boolean;
  above(actual: number, threshold: number): boolean;
  below(actual: number, threshold: number): boolean;
  differs(actual: number, expected: number): boolean;
};

// Minimum successful equality checks and bound evaluations in each complete
// state test file. Count by operator AND precision: an added loose comparison
// cannot take the place of a removed equality or a strict bound.
const requiredCoverage: Record<string, Record<string, number>> = {
  AL: { "<0.01": 860, "<=15": 220, deep: 9, equal: 580, exact: 501 },
  AZ: { "<0.01": 116, deep: 6, equal: 336, exact: 24 },
  CT: { "<0.01": 174, "<=15": 60, equal: 458, exact: 404 },
  DE: { "<0.0001": 7344, "<0.01": 248, "<0.02": 16, "<0.04": 120, deep: 652, equal: 950, exact: 132 },
  GA: { "<0.01": 218, "<=15": 30, equal: 60, exact: 190 },
  LA: { "<0.01": 14, deep: 4, equal: 28, exact: 36 },
  MA: { "<0.01": 270, "<=15": 30, deep: 30, equal: 90, exact: 272 },
  MD: { "<0.0001": 19953, "<0.001": 494, "<0.01": 270, deep: 31, equal: 3624, exact: 12105 },
  ME: {
    "<0.0001": 1326,
    "<0.0003": 35,
    "<0.01": 378,
    "<0.016": 39,
    "<=0.0001": 30,
    "<=15": 30,
    deep: 329,
    equal: 602,
    exact: 339,
  },
  MI: { "<0.01": 176, "<=15": 60, deep: 66, equal: 1402, exact: 157 },
  MS: { "<0.01": 536, deep: 8, equal: 244, exact: 214 },
  NC: { equal: 123, exact: 31 },
  NE: { "<0.001": 31, "<0.01": 118, deep: 10, equal: 219, exact: 84 },
  NJ: { deep: 12, equal: 52, exact: 19 },
  NY: {
    "<0.0001": 6370,
    "<0.01": 1197,
    "<0.5": 64,
    "<2": 196,
    "<3.01": 56,
    "<=15": 172,
    deep: 211,
    equal: 690,
    exact: 453,
  },
  OR: { "<0.0001": 28, "<0.01": 369, "<0.02": 30, "<=15": 270, deep: 34, equal: 922, exact: 820 },
  RI: { "<0.01": 244, "<1": 90, "<2": 30, "<=15": 30, deep: 30, equal: 90, exact: 62 },
  SC: { equal: 93, exact: 121 },
  VA: { "<0.01": 30, "<=15": 88, "<=2": 30, deep: 2, equal: 150, exact: 92 },
  VT: { "<0.0001": 1316, "<0.001": 60, "<0.01": 180, "<=15": 60, deep: 62, equal: 166, exact: 262 },
  WV: { "<0.01": 88, "<=15": 30, equal: 1320, exact: 101 },
};

export function verifyCoverage(state: string, counts: Record<string, number>) {
  const required = requiredCoverage[state];
  assert.ok(required, `${state} missing state assertion coverage`);
  for (const [rule, minimum] of Object.entries(required))
    assert.ok(
      counts[rule] >= minimum,
      `${state} ${rule} expected at least ${minimum} comparisons, received ${counts[rule] ?? 0}`,
    );
}

export function stateAssertions(state: string): StateAssertions {
  const counts: Record<string, number> = {};
  function register(rule: string) {
    counts[rule] = (counts[rule] ?? 0) + 1;
  }
  function bounded(actual: number, expected: number, limit: number, inclusive: boolean) {
    assert.ok(Number.isFinite(limit) && limit > 0, `${state} invalid comparison bound`);
    const matches = (difference: number) => (inclusive ? difference <= limit : difference < limit);
    const rule = `${inclusive ? "<=" : "<"}${limit}`;
    // Probe the operator at its limit without subtracting two rounded floats.
    assert.equal(matches(limit), inclusive, rule);
    assert.ok(!matches(limit + limit * Number.EPSILON), rule);
    register(rule);
    return matches(Math.abs(actual - expected));
  }
  // Four worksheet generators import their tests solely to export edit inputs.
  if (!process.argv.includes("--export-edits")) after(() => verifyCoverage(state, counts));
  return {
    equal(...args) {
      Reflect.apply(assert.equal, assert, args);
      const [actual, expected, message] = args;
      if (typeof actual === "number" && typeof expected === "number") {
        guardCell(String(message ?? "state assertion"), actual, expected, "exact");
        register("exact");
      } else register("equal");
    },
    deepEqual(...args) {
      Reflect.apply(assert.deepEqual, assert, args);
      register("deep");
    },
    notEqual: assert.notEqual,
    match: assert.match,
    ok: assert.ok,
    throws: assert.throws,
    AssertionError: assert.AssertionError,
    above: (actual, threshold) => actual > threshold,
    below: (actual, threshold) => actual < threshold,
    differs: (actual, expected) => actual !== expected,
    within: (actual, expected, limit) => bounded(actual, expected, limit, false),
    atMost: (actual, expected, limit) => bounded(actual, expected, limit, true),
  };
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
      let expected = Number(hand[field]);
      if (hand.state === "MI" && field === "city-income") {
        const city = michigan.launch[hand.profile as keyof typeof michigan.launch].city;
        assert.equal(expected.toFixed(4), city.toFixed(4), label);
        expected = city;
      }
      guardCell(label, line.status === "inapplicable" ? 0 : (line.amount ?? NaN), expected);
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

// Rebuild the signed filed totals from the declared lines without reading the
// scorer's worksheet objects. Legacy statewide supplements contain PE nets only.
function worksheetDeltas(sample: Sample, tables: Preview["tables"], evidence: Evidence, corrected: boolean) {
  const { state, profile, tenure } = sample.input;
  const id = [state, profile, tenure].join("/");
  const sheet = tables.hand.get(id);
  assert.ok(sheet, id);
  const declared = new Set(evidence.coverage.flatMap(c => c.fields));
  const aligned = { ...tables.oracle.get(id) };
  const statewide = { ...tables.supplement.get(id) };
  if (corrected)
    for (const f of evidence.findings)
      if (f.id === id) replaceLine(f.view === "aligned" ? aligned : statewide, sheet, f);
  const deltas: Partial<Record<"aligned" | "statewide", number>> = {};
  for (const [view, prefix, result, oracle] of [
    ["aligned", "", sample.result, aligned],
    ["statewide", "default-", sample.defaultResult, { ...aligned, ...statewide }],
  ] as const) {
    if (prefix && evidence.supplement !== "supplement.csv") continue;
    const net = prefix + (state === "OR" ? "or-net" : "state-income");
    if (!declared.has(net)) continue;
    assert.ok(result && result.tax.status === "complete", id);
    const read = (row: Row, field: string) => {
      assert.ok(row[field]?.trim() && Number.isFinite(Number(row[field])), `${id}/${field}`);
      return Number(row[field]);
    };
    const hand = (field: string) => read(sheet, field);
    const pe = (field: string) => read(oracle, field);
    const local = `${prefix}local-refund`;
    const refund = declared.has(local)
      ? hand(local)
      : localIncome.has(state)
        ? pe("household_refundable_local_tax_credits")
        : 0;
    const federal = `${prefix}federal-itemized-net`;
    const premiums = result.tax.lines.filter(l => l.category === "employee-payroll" && l.jurisdiction !== "US");
    const amounts = [
      sheet[federal]?.trim() ? hand(federal) : pe("income_tax"),
      pe("employee_social_security_tax"),
      pe("employee_medicare_tax"),
      pe("additional_medicare_tax"),
      hand(net),
      ...commonCharges.map(k => hand(k.endsWith("-income") ? prefix + k : k)),
      ...premiums.map(l => hand(l.id)),
    ];
    deltas[view] = result.tax.netYearlyTax - amounts.reduce((sum, n) => sum + n, -refund);
  }
  return deltas;
}

export function guardRun(
  run: Comparison,
  hand: Row,
  raw: Comparison,
  sample: Sample,
  tables: Preview["tables"],
  evidence: Evidence,
) {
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
    const deltas = worksheetDeltas(sample, tables, evidence, result === run);
    assert.deepEqual(Object.keys(result.filedWorksheets ?? {}).sort(), Object.keys(deltas).sort(), id);
    for (const view of ["aligned", "statewide"] as const) {
      if (deltas[view] === undefined) continue;
      const field = (view === "aligned" ? "" : "default-") + (run.state === "OR" ? "or-net" : "state-income");
      assert.ok(hand[field]?.trim(), `${id}/${field}`);
      const worksheet = result.filedWorksheets?.[view];
      assert.ok(worksheet && Number.isFinite(worksheet.delta), `${id}/${view} worksheet`);
      assert.deepEqual(worksheet.failures, [], `${id}/${view} worksheet`);
      assert.equal(worksheet.delta, deltas[view], `${id}/${result === raw ? "raw" : "staged"}/${view} worksheet delta`);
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
  const cases = [...launchCases(states, withFacts(ctx.launch, evidence), ctx.data, true)];
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = [state, profile, tenure].join("/");
    guardInput(sample, { digest: pinnedDigest(id, true) }, true);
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
    guardInput(sample, pe, true);
    if (state === "OR" && filingUnit.adults.some(a => a.grossAnnualWages > 0))
      expectedHolds.push({
        check: "editable-inputs",
        profile: `${profile}/${tenure}`,
        view: "home",
        path: "orWbfHours",
        reason: "The US editor cannot enter Oregon WBF assessable hours or confirm flat reporting per worker (#1015).",
      });
    const control = scoreCase(sample, tables, { ...evidence, findings: [] });
    guardRun(run, hand, control, sample, tables, evidence);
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
