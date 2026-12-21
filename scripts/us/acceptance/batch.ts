// Offline state preview and serial integration for #736. All writes go to a fresh scratch directory.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDocument } from "yaml";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { checkJurisdiction, offered } from "../../../src/us/publication/check.ts";
import { loadProfiles, loadStatus, profilesPath } from "../../../src/us/publication/load.ts";
import { jurisdictionStatus } from "../../../src/us/publication/status.ts";
import { editorBlockers, editorSource } from "../verify-publication/editor.ts";
import { launchCases, selectStates } from "./cases.ts";
import {
  acceptsRun,
  activeComparisons,
  type Comparison,
  captures,
  comparisons,
  differenceFields,
  evaluateState,
  evidencedJurisdictions,
  outcome,
  readTable,
  selected,
  tolerance,
  worksheetTotalDifference,
} from "./compare.ts";
import { csv, report, statewideReport } from "./report.ts";
import { readEvidence, statesDir } from "./scope.ts";

export function context() {
  return { data: loadYear(2026), launch: loadProfiles(2026), base: captures(), previous: readTable("triage", "live") };
}
type Context = ReturnType<typeof context>;

export function submitted(root = statesDir) {
  if (!fs.existsSync(root)) return [];
  const names = fs.readdirSync(root).sort();
  selectStates(names);
  return names;
}

export function preview(state: string, ctx: Context, root = statesDir, checkDigest = true) {
  const code = jurisdictionSchema.parse(`US-${state}`);
  const states = new Set([state]);
  const submitted = fs.existsSync(path.join(root, state));
  const evidence = submitted ? readEvidence(state, root) : undefined;
  const { base, launch, data } = ctx;
  const tables = selected(base, states);
  const result = evidence
    ? evaluateState(evidence, launch, base, root, data, checkDigest)
    : {
        launch,
        tables,
        digest: undefined,
        runs: [
          ...comparisons(
            new Map(tables.oracle),
            new Map(tables.hand),
            launchCases(states, launch, data),
            tables.supplement,
          ),
        ] as Comparison[],
      };
  for (const { profile, claim } of evidence?.facts ?? []) {
    if (!claim.edit) continue;
    const edit = launch.editableInputs.edits.find(e => e.id === claim.edit);
    assert.ok(edit && offered(edit, profile, claim.tenure, code), `edit not offered ${claim.edit}`);
  }
  const checks = checkJurisdiction(data, result.launch, code);
  const passing = evidencedJurisdictions(result.launch, result.runs);
  const blockers = editorBlockers(result.launch, editorSource());
  const status = jurisdictionStatus(checks, result.launch, blockers, passing);
  return { ...result, code, checks, status, blockers, passing: passing.has(code) };
}

type Preview = ReturnType<typeof preview>;
export function summary(result: Preview) {
  const details = result.runs.map(run => {
    const statewide = statewideReport(run);
    const mismatch = outcome(run) === "mismatch" || statewide?.statewideOutcome === "mismatch";
    return { run, statewide, mismatch, pass: acceptsRun(run) };
  });
  const exceptions = details.filter(d => !d.pass || d.mismatch || d.run.statewideAttribution);
  const worst = result.runs
    .flatMap(r => {
      if (!r.complete || r.handDelta === undefined) return [];
      const delta = worksheetTotalDifference([(r.comparable ?? r).delta + r.handDelta, ...r.worksheetTotals]);
      return delta === undefined ? [] : [{ id: r.id, delta }];
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const filedWorksheetWorst = result.runs
    .flatMap(r =>
      Object.entries(r.filedWorksheets ?? {}).flatMap(([view, { delta }]) =>
        Number.isFinite(delta) ? [{ id: r.id, view, delta }] : [],
      ),
    )
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const other = result.status.blockers.filter(b => b.check !== "acceptance").length + result.blockers.length;
  return {
    state: result.code.slice(3),
    cases: result.runs.length,
    pass: details.filter(d => d.pass).length,
    incomplete: result.runs.filter(r => !r.complete).length,
    rawMismatch: details.filter(d => d.mismatch).length,
    worst,
    filedWorksheetWorst,
    publication: result.status.status,
    otherBlockers: other,
    digest: result.digest,
    exceptions: exceptions.map(({ run: r, statewide, pass }) => ({
      id: r.id,
      alignedFinding: r.attribution,
      ...statewide,
      filedWorksheets: r.filedWorksheets,
      reason: pass
        ? "reviewed correction"
        : r.gaps ||
          (r.handDelta === undefined
            ? "worksheet"
            : [
                ...differenceFields.filter(f => Math.abs((r.comparable ?? r)[f]) > tolerance),
                ...Object.keys(r.handDifferences).filter(f => Math.abs(r.handDifferences[f]) > tolerance),
                ...Object.entries(r.filedWorksheets ?? {}).flatMap(([view, sheet]) => [
                  ...sheet.failures,
                  ...(!(Math.abs(sheet.delta) <= tolerance) ? [`${view} worksheet total`] : []),
                ]),
              ].join("+") || "total or default"),
    })),
  };
}

// Approval is a separate input supplied by the integrator after reviewing the exact preview digest.
export function promote(ctx: Context, approvals: Map<string, string>, root = statesDir) {
  assert.ok(approvals.size, "missing approval");
  const merged = structuredClone(ctx.base);
  let launch = ctx.launch;
  for (const [state, digest] of approvals) {
    const result = preview(state, { ...ctx, launch }, root);
    assert.ok(result.digest && digest === result.digest, `missing or stale approval ${state}`);
    assert.ok(result.passing && !summary(result).otherBlockers, `blocked ${state}`);
    launch = result.launch;
    if (!launch.acceptance.verifiedJurisdictions.includes(result.code))
      launch.acceptance.verifiedJurisdictions.push(result.code);
  }
  // Re-read all declarations, including earlier waves, under the final launch inputs.
  for (const code of launch.acceptance.verifiedJurisdictions) {
    const state = code.slice(3);
    const result = preview(state, { ...ctx, launch }, root);
    // Preserve Maine's reviewed ledger rows during other promotions. No approval can bypass #1052 above.
    if (code === "US-ME" && !approvals.has(state) && ctx.launch.acceptance.verifiedJurisdictions.includes(code)) {
      assert.ok(result.passing, "failed Maine replay");
      assert.deepEqual(result.blockers, []);
      assert.deepEqual(result.status, loadStatus(launch.year).jurisdictions[code]);
      assert.deepEqual(
        result.status.blockers.map(b => [b.check, b.path, b.issues]),
        [["editable-inputs", "filingUnit.meCareProviderExpenses", [1052]]],
      );
    } else assert.equal(result.status.status, "published", `failed promotion ${state}`);
    for (const name of ["oracle", "hand", "supplement"] as const)
      for (const [id, row] of result.tables[name]) merged[name].set(id, row);
  }
  const runs = [...activeComparisons(launch, undefined, ctx.base, root, ctx.data)];
  const passing = evidencedJurisdictions(launch, runs);
  for (const code of launch.acceptance.verifiedJurisdictions) assert.ok(passing.has(code), `missing evidence ${code}`);
  const ledger = report(runs, ctx.previous);
  for (const row of ledger.values())
    if (row.outcome === "mismatch")
      assert.ok(row.cause && row.finding, `re-triage ${row.state}/${row.profile}/${row.tenure}`);
  return { launch, merged, ledger };
}

export function writePromotion(result: ReturnType<typeof promote>) {
  const { launch, merged, ledger } = result;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "p736-"));
  const write = (file: string, content: string) => fs.writeFileSync(path.join(directory, file), content);
  const doc = parseDocument(fs.readFileSync(profilesPath(2026), "utf8"));
  doc.setIn(["acceptance", "verifiedJurisdictions"], launch.acceptance.verifiedJurisdictions);
  launch.profiles.forEach((p, i) => {
    const key = ["profiles", i, "caseFacts"];
    if (p.caseFacts) doc.setIn(key, p.caseFacts);
    else doc.deleteIn(key);
  });
  write("profiles.yaml", doc.toString({ lineWidth: 0 }));
  write("p736-triage.csv", csv(ledger));
  write("p736-hand.csv", csv(merged.hand));
  write("p736-policyengine.csv", csv(merged.oracle));
  write("supplement.csv", csv(merged.supplement));
  return directory;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const mode = args[0]?.startsWith("--") ? args.shift() : undefined;
  assert.ok(!mode || ["--digest", "--promote", "--exceptions"].includes(mode), "unknown mode");
  const ctx = context();
  if (mode === "--promote") {
    const approvals = args.map(arg => arg.split("="));
    selectStates(approvals.map(([s]) => s));
    assert.ok(
      approvals.every(a => a.length === 2),
      "use STATE=reviewed-digest",
    );
    console.log(writePromotion(promote(ctx, new Map(approvals.map(([s, d]) => [s, d])))));
  } else {
    const states = selectStates(args.length ? args : submitted());
    assert.ok(states.size, "select one or more states");
    for (const state of states) {
      const result = preview(state, ctx, statesDir, mode !== "--digest");
      const { exceptions, ...line } = summary(result);
      if (mode === "--digest") assert.ok(result.digest, "missing evidence.json");
      console.log(JSON.stringify(mode === "--exceptions" ? { ...line, exceptions } : line));
      if (!result.passing || line.otherBlockers) process.exitCode = 1;
    }
  }
}
