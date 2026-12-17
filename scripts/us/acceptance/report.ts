import assert from "node:assert/strict";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { selectStates } from "./cases.ts";
import {
  acceptsRun,
  activeComparisons,
  type Comparison,
  differenceFields,
  type Row,
  readTable,
  outcome as score,
  tolerance,
  worksheetTotalDifference,
} from "./compare.ts";

const amount = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "");

export function statewideReport(result: Comparison) {
  const raw = result.rawStatewide ?? result.rawRegional ?? result.regionalReturn;
  const comparable = result.statewide ?? result.regionalReturn;
  if (!raw || !comparable) return;
  const columns = (prefix: string, values: Record<string, number>) =>
    Object.fromEntries(Object.entries(values).map(([field, n]) => [`${prefix}_${field}`, amount(n)]));
  const status = (values: Record<string, number>) =>
    Object.values(values).every(n => Math.abs(n) <= tolerance) ? "within" : "mismatch";
  return {
    alignedOutcome: score(result),
    alignedFinding: result.attribution ?? "",
    statewideOutcome: status(raw),
    comparableStatewideOutcome: status(comparable),
    statewideFinding: result.statewideAttribution ?? "",
    ...columns("rawStatewide", raw),
    ...columns("comparableStatewide", comparable),
  };
}

export function reportRow(result: Comparison, saved?: Row, includeStatewide = true): Row {
  const statewide = includeStatewide ? statewideReport(result) : undefined;
  const aligned = score(result);
  const outcome = aligned === "within" && statewide?.statewideOutcome === "mismatch" ? "mismatch" : aligned;
  const differences = Object.fromEntries(differenceFields.map(k => [k, amount(result[k])]));
  const worksheetDelta = worksheetTotalDifference(result.worksheetTotals)?.toFixed(2) ?? "";
  const same =
    outcome === "mismatch" &&
    saved?.outcome === outcome &&
    differenceFields.every(field => saved[field] === differences[field]) &&
    saved.worksheetDelta === worksheetDelta &&
    (!statewide ||
      (!result.staged && !saved.statewideOutcome && aligned === "mismatch") ||
      Object.entries(statewide).every(([field, value]) => saved[field] === value));
  const attributed =
    outcome === "mismatch" && [...new Set([result.attribution, statewide?.statewideFinding].filter(Boolean))].join("+");
  return {
    state: result.state,
    profile: result.profile,
    tenure: result.tenure,
    outcome,
    cause: attributed ? "b" : same ? saved.cause : "",
    finding: attributed || (same ? saved.finding : ""),
    ...differences,
    gaps: result.gaps,
    acceptance: !result.complete ? "incomplete" : acceptsRun(result) ? "pass" : "fail",
    worksheetDelta,
    ...Object.fromEntries(
      Object.entries(result.filedWorksheets ?? {}).map(([view, sheet]) => [
        `${view}FiledWorksheetDelta`,
        amount(sheet.delta),
      ]),
    ),
    ...statewide,
  };
}

// Saved rows supply attribution and the immutable pre-promotion observation only.
// Require every selected launch key even if both the current and saved captures are missing it.
export function report(
  runs: Iterable<Comparison>,
  previous = readTable("triage", "live"),
  states: ReadonlySet<string> = new Set(jurisdictionSchema.options.map(c => c.slice(3))),
  diagnostics = false,
) {
  const launch = loadProfiles(2026);
  const remaining = new Set(
    [...states].flatMap(state => launch.profiles.flatMap(p => p.tenures.map(t => [state, p.id, t].join("/")))),
  );
  const rows = new Map(previous);
  for (const [id, row] of previous)
    if (states.has(row.state)) assert.ok(remaining.has(id), `unexpected saved key ${id}`);
  for (const run of runs) {
    assert.ok(
      remaining.delete(run.id) && run.id === [run.state, run.profile, run.tenure].join("/"),
      `duplicate or unexpected run ${run.id}`,
    );
    const saved = previous.get(run.id);
    // Keep the original compact control ledger, but never hide a new statewide-only mismatch.
    const standalone = score(run) === "within" && statewideReport(run)?.statewideOutcome === "mismatch";
    const row = reportRow(run, saved, run.staged || diagnostics || standalone);
    if (run.staged) {
      assert.ok(saved, `missing control ${run.id}`);
      for (const field of [
        "outcome",
        "cause",
        "finding",
        ...differenceFields,
        "gaps",
        "acceptance",
        "worksheetDelta",
      ]) {
        const column = `control_${field}`;
        row[column] = saved.control_outcome ? saved[column] : saved[field];
      }
    }
    rows.set(run.id, row);
  }
  assert.equal(remaining.size, 0, `missing current run ${remaining.values().next().value}`);
  return rows;
}

export function csv(rows: Map<string, Row>) {
  const fields = [...new Set([...rows.values()].flatMap(row => Object.keys(row)))];
  return `${[fields.join(","), ...[...rows.values()].map(row => fields.map(f => row[f] ?? "").join(","))].join("\n")}\n`;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const diagnostics = args[0] === "--statewide";
  if (diagnostics) args.shift();
  const states = selectStates(args);
  const selected = states.size ? states : undefined;
  const rows = report(activeComparisons(loadProfiles(2026), selected), undefined, selected, diagnostics || !!selected);
  if (states.size) for (const [id, row] of rows) if (!states.has(row.state)) rows.delete(id);
  process.stdout.write(csv(rows));
}
