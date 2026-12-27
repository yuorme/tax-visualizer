import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { context, preview, promote, summary } from "../../../scripts/us/acceptance/batch.ts";
import { controlProfiles, launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  differenceFields,
  parseTable,
  readTable,
  scoreCase,
  selected,
} from "../../../scripts/us/acceptance/compare.ts";
import { csv } from "../../../scripts/us/acceptance/report.ts";
import { type Evidence, readEvidence, statesDir } from "../../../scripts/us/acceptance/scope.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import type { PublicationProfilesFile, UsYearData } from "../../../src/us/data/schema.ts";
import { checkJurisdiction, type JurisdictionCheck } from "../../../src/us/publication/check.ts";

// Only worksheet cells and signatures change here. Reuse the pure check, never a preview.
function publicationFor(year: UsYearData, check = checkJurisdiction): typeof checkJurisdiction {
  const original = structuredClone(year);
  const checks = new Map<Jurisdiction, { launch: PublicationProfilesFile; result: JurisdictionCheck }>();
  return (data, launch, code, options) => {
    if (data !== year || options?.clock) return check(data, launch, code, options);
    // The previous column supplies the comparison household. Guard the whole year, including neighbours.
    assert.ok(isDeepStrictEqual(data, original), "worksheet test changed the publication year");
    const hit = checks.get(code);
    if (hit && isDeepStrictEqual(launch, hit.launch)) return structuredClone(hit.result);
    const result = check(data, launch, code, options);
    checks.set(code, structuredClone({ launch, result }));
    return result;
  };
}

// Engine proxies wrap nested program parameters, so the year must remain writable.
const live = context();
const control = { launch: controlProfiles(), previous: readTable("triage", "control") };
let ctx: ReturnType<typeof context>;
let pending: typeof ctx & { checkPublication: typeof checkJurisdiction };
test.beforeEach(() => {
  ctx = structuredClone(live);
  // Exercise worksheet rejection before sign-off, then check the live review pin separately.
  pending = { ...ctx, ...structuredClone(control), checkPublication: publicationFor(ctx.data) };
});

test.before(() => {
  const year = { ...live.data, jurisdictions: live.data.jurisdictions.slice(0, 2) };
  const [neighbour, home] = year.jurisdictions.map(j => j.jurisdiction);
  const launch = structuredClone(control.launch);
  let calls = 0;
  const check = publicationFor(year, (_data, _launch, jurisdiction) => ({
    jurisdiction,
    findings: [],
    runs: [],
    barMilliseconds: [],
    skippedEdits: ++calls,
  }));
  check(year, launch, home).skippedEdits = -1;
  const copy = check(year, structuredClone(launch), home);
  assert.equal(copy.skippedEdits, 1);
  copy.skippedEdits = -1;
  assert.equal(check(year, launch, neighbour).skippedEdits, 2);
  assert.equal(check({ ...year }, launch, home).skippedEdits, 3);
  assert.equal(check(year, launch, home, { clock: () => 0 }).skippedEdits, 4);
  assert.equal(check(year, launch, home).skippedEdits, 1);
  launch.profiles[0].caseFacts = [{ jurisdiction: neighbour, tenure: "owner" }];
  assert.equal(check(year, launch, home).skippedEdits, 5);
  year.jurisdictions.reverse();
  assert.throws(() => check(year, launch, home), /changed the publication year/);
});

function rejectScratchMutation(
  t: TestContext,
  id: string,
  field: string,
  value: string,
  view: "aligned" | "statewide",
) {
  const state = id.split("/")[0];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p956-r1-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, state);
  fs.cpSync(path.join(statesDir, state), directory, { recursive: true });
  const control = preview(state, pending, root);
  assert.equal(summary(control).pass, 30);
  const worksheet = path.join(directory, "hand.csv");
  const rows = parseTable(fs.readFileSync(worksheet, "utf8"));
  const original = rows.get(id);
  assert.ok(original, id);
  assert.ok(original[field]?.trim(), `${id} ${field}`);
  assert.notEqual(original[field], value);
  rows.set(id, { ...original, [field]: value });
  fs.writeFileSync(worksheet, csv(rows));
  const { digest } = preview(state, pending, root, false);
  assert.ok(digest);
  assert.notEqual(digest, control.digest);
  const manifest = path.join(directory, "evidence.json");
  fs.writeFileSync(manifest, JSON.stringify({ ...readEvidence(state, root), digest }));

  const changed = preview(state, pending, root);
  const before = control.runs.find(r => r.id === id);
  const after = changed.runs.find(r => r.id === id);
  assert.ok(before && after);
  for (const key of differenceFields) assert.equal(after[key], before[key], key);
  assert.deepEqual(after.rawRegional, before.rawRegional);
  assert.deepEqual(after.rawStatewide, before.rawStatewide);
  const detail = summary(changed);
  assert.equal(detail.pass, 29);
  assert.equal(detail.rawMismatch, summary(control).rawMismatch);
  assert.ok(after.filedWorksheets?.[view]?.failures.includes(field), JSON.stringify(after.filedWorksheets));
  assert.throws(() => promote(pending, new Map([[state, digest]]), root), new RegExp(`blocked ${state}`));
  if (ctx.launch.acceptance.verifiedJurisdictions.includes(control.code))
    assert.throws(() => preview(state, ctx, root), new RegExp(`independent capture review ${state}`));
}

for (const [id, field, value, view] of [
  ["NC/single-senior-retired/owner", "nc-homestead-tax-excluded", "0.0000", "aligned"],
  ["SC/single-senior-retired/owner", "sc-homestead-tax-excluded", "0.0000", "aligned"],
  ["OR/single/owner", "or-exemption", "0.0000", "aligned"],
  ["OR/single/owner", "default-or-exemption", "0.0000", "statewide"],
  ["OR/single-high-itemizing/owner", "federal-itemized-net", "", "aligned"],
  ["OR/single-high-itemizing/owner", "default-federal-itemized-net", "", "statewide"],
] as const) {
  test(`review gap blocks ${id} after changing ${field}`, t => rejectScratchMutation(t, id, field, value, view));
}

// The Virginia capture was reviewed at 1178b6dd in #953. Keep just the affected launch row here.
test("review gap blocks VA/hoh-eitc-two-children/renter after zeroing the refundable EITC", () => {
  const states = new Set(["VA"]);
  const tables = selected(ctx.base, states);
  const id = "VA/hoh-eitc-two-children/renter";
  const sample = [...launchCases(states, ctx.launch, ctx.data)].find(
    c => c.input.profile === "hoh-eitc-two-children" && c.input.tenure === "renter",
  );
  const sheet =
    parseTable(`state,profile,tenure,sales,property,federal_gasoline,state_gasoline,county-income,city-income,va-no-2026-paid-leave-contribution,va-local-housing-refund,va-low-income-credit,va-refundable-eitc,state-income
VA,hoh-eitc-two-children,renter,403.9000,0.0000,95.7629,218.6063,0.0000,0.0000,0.0000,0.0000,0.0000,1322.0000,-1202.0000`).get(
      id,
    );
  assert.ok(sample && sheet);
  const evidence: Evidence = {
    state: "VA",
    year: 2026,
    oracle: "p736-policyengine",
    hand: "hand.csv",
    model: "policyengine-us@2.162.1/core@3.39.0",
    coverage: [],
    probes: [],
    facts: [],
    findings: [],
    digest: "0".repeat(64),
  };
  const control = scoreCase(sample, { ...tables, hand: new Map([[id, sheet]]) }, evidence);
  const hand = new Map([[id, { ...sheet, "va-refundable-eitc": "0.0000" }]]);
  const changed = scoreCase(sample, { ...tables, hand }, evidence);
  assert.ok(acceptsRun(control));
  for (const key of differenceFields) assert.equal(changed[key], control[key], key);
  assert.equal(acceptsRun(changed), false);
  assert.deepEqual(changed.filedWorksheets?.aligned?.failures, ["va-refundable-eitc"]);
});

for (const [id, field, value] of [
  ["RI/single-senior-working-pension/owner", "ri-municipal-credit", "0.0000"],
  ["RI/hoh-eitc-two-children/renter", "ri-earned-income", "0.0000"],
  ["RI/hoh-child-care/renter", "ri-child-dependent-care", "0.0000"],
  ["SC/single-senior-retired/owner", "sc-homestead-supplement", "0.0000"],
  ["NC/single/owner", "state-income", "1820.0000"],
] as const) {
  test(`existing control blocks ${id} after changing ${field}`, t =>
    rejectScratchMutation(t, id, field, value, "aligned"));
}
