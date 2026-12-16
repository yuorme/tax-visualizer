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
  worksheetTotalDifference,
} from "./compare.ts";

export function reportRow(result: Comparison, saved?: Row): Row {
  const outcome = score(result);
  const differences = Object.fromEntries(
    differenceFields.map(k => [k, Number.isFinite(result[k]) ? result[k].toFixed(2) : ""]),
  );
  const same =
    outcome === "mismatch" &&
    saved?.outcome === outcome &&
    differenceFields.every(field => saved[field] === differences[field]);
  const attributed = outcome === "mismatch" && result.attribution;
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
    worksheetDelta: worksheetTotalDifference(result.worksheetTotals)?.toFixed(2) ?? "",
  };
}

// Overlay selected keys without changing the order or attribution of unrelated rows.
export function report(runs: Iterable<Comparison>, previous = readTable("triage")) {
  const rows = new Map(previous);
  for (const run of runs) rows.set(run.id, reportRow(run, previous.get(run.id)));
  return rows;
}

export function csv(rows: Map<string, Row>) {
  const fields = [...new Set([...rows.values()].flatMap(row => Object.keys(row)))];
  return `${[fields.join(","), ...[...rows.values()].map(row => fields.map(f => row[f] ?? "").join(","))].join("\n")}\n`;
}

if (import.meta.main) {
  const states = selectStates(process.argv.slice(2));
  const rows = report(activeComparisons(loadProfiles(2026), states.size ? states : undefined));
  if (states.size) for (const [id, row] of rows) if (!states.has(row.state)) rows.delete(id);
  process.stdout.write(csv(rows));
}
