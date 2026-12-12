import { comparisons, differenceFields, readTable, tolerance } from "./compare.ts";

// Write to a scratch file, compare to the committed triage and review any rows that need new attribution.
const previous = readTable("triage");
console.log(["state", "profile", "tenure", "outcome", "cause", "finding", ...differenceFields, "gaps"].join(","));
for (const result of comparisons()) {
  const outcome = !result.complete ? "incomplete" : Math.abs(result.delta) <= tolerance ? "within" : "mismatch";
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
    ].join(","),
  );
}
