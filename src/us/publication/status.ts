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

/** The acceptance blocker every jurisdiction carries until the launch comparisons exist. */
export function acceptanceBlocker(launch: PublicationProfilesFile): PublicationBlocker | undefined {
  const pending = launch.pendingAcceptance;
  if (!pending) return undefined;
  return {
    check: "acceptance",
    path: "launch-profiles",
    issues: [pending.issue],
    reason:
      "No independent hand/table or pinned PolicyEngine comparison per launch profile yet (docs/SCOPE.md; " +
      `#${pending.issue}). The other checks prove completeness, signs and source IDs, not the amounts.`,
    profiles: ["every launch profile"],
  };
}

export function jurisdictionStatus(
  check: JurisdictionCheck,
  launch: PublicationProfilesFile,
  launchBlockers: readonly PublicationBlocker[],
): PublicationStatusFile["jurisdictions"][Jurisdiction] {
  const acceptance = acceptanceBlocker(launch);
  const found = [...blockers(check.findings, launch, check.jurisdiction), ...(acceptance ? [acceptance] : [])];
  found.sort(compareBlockers);
  return { status: found.length || launchBlockers.length ? "withheld" : "published", blockers: found };
}

export function publicationStatus(
  data: UsYearData,
  launch: PublicationProfilesFile,
  checks: readonly JurisdictionCheck[],
  launchBlockers: readonly PublicationBlocker[],
): PublicationStatusFile {
  const jurisdictions = Object.fromEntries(
    checks.map(check => [check.jurisdiction, jurisdictionStatus(check, launch, launchBlockers)]),
  );
  return publicationStatusFileSchema.parse({ year: data.year, launchBlockers, jurisdictions });
}
