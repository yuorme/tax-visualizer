// The publication decision for a year: deterministic, with no timing, so the committed status.yaml can be compared
// with it in CI (tests/us/p10/status.test.ts) and by npm run verify:publication.
import type { Jurisdiction } from "../contracts/values.ts";
import {
  type PublicationBlocker,
  type PublicationProfilesFile,
  type PublicationStatusFile,
  publicationStatusFileSchema,
  type UsYearData,
} from "../data/schema.ts";
import { blockers, compareBlockers, type JurisdictionCheck } from "./check.ts";

/** Missing coverage in any fixture keeps the jurisdiction withheld. */
export function acceptanceBlocker(
  launch: PublicationProfilesFile,
  code: Jurisdiction,
  evidence: ReadonlySet<Jurisdiction>,
): PublicationBlocker | undefined {
  const { issue, verifiedJurisdictions } = launch.acceptance;
  if (verifiedJurisdictions.includes(code) && evidence.has(code)) return undefined;
  return {
    check: "acceptance",
    path: "launch-profiles",
    issues: [issue],
    reason: evidence.has(code)
      ? `All launch comparisons pass for ${code}. Publication acceptance is pending (#${issue}).`
      : `Independent launch comparisons are incomplete or outside the $15 threshold for ${code} (#${issue}).`,
    profiles: ["every launch profile"],
  };
}

export function jurisdictionStatus(
  check: JurisdictionCheck,
  launch: PublicationProfilesFile,
  launchBlockers: readonly PublicationBlocker[],
  evidence: ReadonlySet<Jurisdiction>,
): PublicationStatusFile["jurisdictions"][Jurisdiction] {
  const acceptance = acceptanceBlocker(launch, check.jurisdiction, evidence);
  const found = [...blockers(check.findings, launch, check.jurisdiction), ...(acceptance ? [acceptance] : [])];
  // Case facts price the reviewed return but bypass the shared editor input scan.
  if (check.jurisdiction === "US-ME") {
    const profiles = launch.profiles.flatMap(p =>
      (p.caseFacts ?? [])
        .filter(f => f.jurisdiction === "US-ME" && !f.edit && f.filingUnit?.meCareProviderExpenses)
        .map(f => `${p.id}/${f.tenure}`),
    );
    if (profiles.length)
      found.push({
        check: "editable-inputs",
        path: "filingUnit.meCareProviderExpenses",
        issues: [1052],
        reason: "The care editor cannot split Maine expenses between regular and Star 5 providers (#1052).",
        profiles: profiles.sort(),
      });
  }
  // The editor now accepts hours. Keep every wage profile held for the remaining publication checks.
  if (check.jurisdiction === "US-OR")
    for (const hold of found)
      if (hold.check === "editable-inputs" && hold.path === "orWbfHours") {
        hold.issues = [906];
        hold.reason = "Oregon WBF publication requires per-worker hours edits and propagation checks (#906).";
      }
  found.sort(compareBlockers);
  return { status: found.length || launchBlockers.length ? "withheld" : "published", blockers: found };
}

export function publicationStatus(
  data: UsYearData,
  launch: PublicationProfilesFile,
  checks: readonly JurisdictionCheck[],
  launchBlockers: readonly PublicationBlocker[],
  evidence: ReadonlySet<Jurisdiction>,
): PublicationStatusFile {
  const jurisdictions = Object.fromEntries(
    checks.map(check => [check.jurisdiction, jurisdictionStatus(check, launch, launchBlockers, evidence)]),
  );
  return publicationStatusFileSchema.parse({ year: data.year, launchBlockers, jurisdictions });
}
