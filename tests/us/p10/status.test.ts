// CI freshness check for the publication decision (#434): recomputes every jurisdiction without timing and
// requires the committed status.yaml to match, so a data or engine change that moves a blocker fails here until
// npm run verify:publication -- --write is run and the change reviewed.

import assert from "node:assert/strict";
import test from "node:test";
import { evidencedJurisdictions } from "../../../scripts/us/acceptance/compare.ts";
import { editorBlockers, editorSource } from "../../../scripts/us/verify-publication/editor.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { checkJurisdiction } from "../../../src/us/publication/check.ts";
import { loadProfiles, loadStatus } from "../../../src/us/publication/load.ts";
import { publicationStatus } from "../../../src/us/publication/status.ts";

test("status.yaml matches a fresh, timing-free publication check", () => {
  const data = loadYear(2026);
  const launch = loadProfiles(2026);
  const checks = data.jurisdictions.map(j => checkJurisdiction(data, launch, j.jurisdiction));
  const evidence = evidencedJurisdictions(launch);
  assert.deepEqual(
    launch.acceptance.verifiedJurisdictions.filter(code => !evidence.has(code)),
    [],
    "declared jurisdiction lacks passing launch evidence",
  );
  const computed = publicationStatus(data, launch, checks, editorBlockers(launch, editorSource()), evidence);
  const committed = loadStatus(2026);
  assert.deepEqual(committed.launchBlockers, computed.launchBlockers);
  for (const j of data.jurisdictions)
    assert.deepEqual(
      committed.jurisdictions[j.jurisdiction],
      computed.jurisdictions[j.jurisdiction],
      `${j.jurisdiction} is stale: run npm run verify:publication -- --write and review the change`,
    );
  assert.deepEqual(committed, computed);
});
