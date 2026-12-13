import {
  acceptsRun,
  comparisons,
  differenceFields,
  readTable,
  outcome as score,
  worksheetTotalDifference,
} from "./compare.ts";

// Write to a scratch file, compare to the committed triage and review any rows that need new attribution.
const previous = readTable("triage");
console.log(
  [
    "state",
    "profile",
    "tenure",
    "outcome",
    "cause",
    "finding",
    ...differenceFields,
    "gaps",
    "acceptance",
    "worksheetDelta",
  ].join(","),
);
for (const result of comparisons()) {
  const outcome = score(result);
  const saved = previous.get(result.id);
  const differences = differenceFields.map(k => (Number.isFinite(result[k]) ? result[k].toFixed(2) : ""));
  const same =
    outcome === "mismatch" &&
    saved?.outcome === outcome &&
    differenceFields.every((field, i) => saved[field] === differences[i]);
  console.log(
    [
      result.state,
      result.profile,
      result.tenure,
      outcome,
      same ? saved.cause : "",
      same ? saved.finding : "",
      ...differences,
      result.gaps,
      !result.complete ? "incomplete" : acceptsRun(result) ? "pass" : "fail",
      worksheetTotalDifference(result.worksheetTotals)?.toFixed(2) ?? "",
    ].join(","),
  );
}
