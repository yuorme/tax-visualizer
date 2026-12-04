import type { Evidence } from "../../contracts/values.ts";

/** Use the loader's source labels and preserve the publication vintage and any derivation. */
export function evidenceText(evidence: Evidence, sources: Record<string, string>) {
  return [
    evidence.estimated ? "Estimated." : "",
    ...evidence.sources.map(id => sources[id] ?? id),
    evidence.vintage,
    evidence.derivation,
  ]
    .filter(Boolean)
    .join(" ");
}
