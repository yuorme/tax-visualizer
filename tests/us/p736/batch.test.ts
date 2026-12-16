import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { context, preview, promote, submitted, summary, writePromotion } from "../../../scripts/us/acceptance/batch.ts";
import { controlProfiles, launchCases, selectStates } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  activeComparisons,
  comparisons,
  evaluateState,
  evidencedJurisdictions,
  modeledAgreement,
  outcome,
  parseTable,
  scoreCase,
  selected,
} from "../../../scripts/us/acceptance/compare.ts";
import { csv, reportRow } from "../../../scripts/us/acceptance/report.ts";
import { type Evidence, evidenceSchema, readEvidence, withFacts } from "../../../scripts/us/acceptance/scope.ts";
import { publicationProfilesFileSchema } from "../../../src/us/data/schema.ts";
import { profilesPath, statusPath } from "../../../src/us/publication/load.ts";
import { acceptanceBlocker, jurisdictionStatus } from "../../../src/us/publication/status.ts";

function required<T>(value: T | undefined): T {
  assert.ok(value !== undefined);
  return value;
}

const ctx = context();
const controls = { ...ctx, launch: controlProfiles() };
const sample = (state: string) =>
  required(
    [...launchCases(new Set([state]), controls.launch, ctx.data)].find(
      c => c.input.profile === "single" && c.input.tenure === "owner",
    ),
  );
const source = { file: "p4-w-ak-ui.txt", line: "2026 worker contribution" };
const manifest: Evidence = {
  state: "AK",
  year: 2026,
  oracle: "p736-policyengine",
  hand: "p736-hand",
  model: "policyengine-us@2.162.1/core@3.39.0",
  coverage: [
    { fields: ["sales"], file: "p4-w-ak-bls-manifest.txt", line: "Interview and Diary" },
    { fields: ["property"], file: "p4-sc-acs-housing.txt", line: "B25077, B25090 and B25082, FIPS 02" },
    { fields: ["county-income", "city-income"], file: "p4-w-ak-income.txt", line: "Individual tax" },
    {
      fields: ["federal_gasoline", "state_gasoline"],
      file: "p4-sa-eia-fuel.txt",
      line: "E4 and D10, January and July",
    },
    { fields: ["ak-other-employee-programs-zero"], file: "p4-w-dol-tdi.txt", line: "Covered states" },
  ],
  probes: [
    {
      id: "AK/single/owner",
      source,
      calculation: "4819.3599 + 3616.3359 + 845.7560 + 271 + 262.7364 + 3375.6724 + 65.8476 + 32.0291",
      signedUSD: 13288.7373,
    },
  ],
  digest: "0".repeat(64),
  facts: [],
  findings: [],
};

test("every submitted state runs the offline comparison and real publication checks", () => {
  for (const state of submitted()) {
    const result = preview(state, ctx);
    const detail = summary(result);
    assert.equal(detail.pass, 30, JSON.stringify(detail));
    assert.equal(detail.otherBlockers, 0, JSON.stringify(result.status.blockers));
    assert.equal(result.passing, true, state);
    assert.equal(
      result.status.status,
      ctx.launch.acceptance.verifiedJurisdictions.includes(result.code) ? "published" : "withheld",
    );
  }
});

test("preview a pass, missing worksheets, substituted county and incomplete case without publication writes", () => {
  const files = [profilesPath(2026), statusPath(2026)];
  const read = () => files.map(f => fs.readFileSync(f, "utf8"));
  const before = read();
  for (const [state, pass, incomplete] of [
    ["AK", 30, 0],
    ["NC", 0, 0],
    ["SC", 0, 0],
    ["CO", 30, 0],
    ["OH", 0, 30],
  ] as const) {
    const result = preview(state, controls, path.join(os.tmpdir(), "p736-no-submissions"));
    const counts = summary(result);
    assert.deepEqual(
      [counts.cases, counts.pass, counts.incomplete, counts.publication],
      [30, pass, incomplete, "withheld"],
    );
    if (state === "CO") assert.ok(result.runs.every(r => r.worksheetTotals.length >= 3));
    if (state === "NC") assert.ok(result.runs.every(r => outcome(r) === "within" && r.handDelta === undefined));
  }
  assert.deepEqual(read(), before);
});

test("approval and independent evidence are both required, including after promotion", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p736-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, "AK");
  fs.mkdirSync(folder);
  const write = (e: Evidence) => fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify(e));
  const supplemental = path.join(folder, "supplement.csv");
  const original = required(ctx.base.oracle.get("AK/single/owner"));
  fs.writeFileSync(supplemental, csv(new Map([["AK/single/owner", { ...original, income_tax: "0.0000" }]])));
  write({ ...manifest, oracle: "supplement.csv" });
  assert.throws(() => preview("AK", controls, root, false), /rewritten pinned result/);
  fs.unlinkSync(supplemental);
  write(manifest);
  const pending = preview("AK", controls, root, false);
  assert.ok(pending.digest && pending.passing);
  const approval = pending.digest;
  assert.equal(pending.status.status, "withheld");
  assert.throws(() => promote(controls, new Map(), root), /approval/);
  assert.throws(() => preview("AK", controls, root), /stale evidence/);
  write({ ...manifest, digest: approval });
  assert.throws(() => promote(controls, new Map([["AK", "incorrect"]]), root), /approval/);
  const promotion = promote(controls, new Map([["AK", approval]]), root);
  const { launch, merged, ledger } = promotion;
  const output = writePromotion(promotion);
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  const written = publicationProfilesFileSchema.parse(
    parse(fs.readFileSync(path.join(output, "profiles.yaml"), "utf8")),
  );
  assert.deepEqual(written, launch);
  assert.equal(parseTable(fs.readFileSync(path.join(output, "p736-triage.csv"), "utf8")).size, 1530);
  assert.deepEqual(launch.acceptance.verifiedJurisdictions, ["US-AK"]);
  assert.deepEqual(controls.launch.acceptance.verifiedJurisdictions, []);
  assert.equal(csv(merged.hand), csv(ctx.base.hand));
  assert.equal(csv(merged.oracle), csv(ctx.base.oracle));
  assert.equal(ledger.size, 1530);
  const status = (runs: typeof pending.runs) =>
    jurisdictionStatus(pending.checks, launch, pending.blockers, evidencedJurisdictions(launch, runs));
  assert.equal(status(pending.runs).status, "published");
  assert.equal(status(pending.runs.slice(1)).status, "withheld");
  const base = selected(ctx.base, new Set(["AK"]));
  const active = () => [...activeComparisons(launch, new Set(["AK"]), base, root, ctx.data)];
  assert.equal(active().length, 30);
  base.oracle.delete("AK/single/owner");
  assert.throws(active, /missing or extra oracle/);
  fs.writeFileSync(path.join(folder, "supplement.csv"), "");
  assert.throws(() => readEvidence("AK", root), /orphan/);
});

test("key, precision, digest, attribution, proof and source failures cannot become zeros", () => {
  const id = "AK/single/owner";
  const rows = () => structuredClone(selected(ctx.base, new Set(["AK"])));
  const check = (e = manifest, base = rows()) => evaluateState(e, controls.launch, base, undefined, ctx.data, false);
  const csv = "state,profile,tenure,sales\nAK,single,owner,0.0000\n";
  assert.throws(() => parseTable(`${csv}AK,single,owner,1.0000\n`), /duplicate/);
  assert.throws(() => selectStates(["AK", "AK"]), /duplicate/);
  assert.throws(() => evidenceSchema.parse({ ...manifest, year: 2025 }));
  assert.throws(() => evidenceSchema.parse({ ...manifest, probes: [] }));
  assert.throws(() =>
    evidenceSchema.parse({ ...manifest, coverage: [{ fields: ["sales"], file: "../x.txt", line: "a" }] }),
  );
  assert.throws(() => check({ ...manifest, coverage: manifest.coverage.slice(0, -1) }), /unsourced ak-other/);
  assert.throws(
    () => check({ ...manifest, probes: [{ ...manifest.probes[0], signedUSD: -13288.7373 }] }),
    /signed probe/,
  );
  const extra = rows();
  extra.hand.set("AK/extra/owner", required(extra.hand.get(id)));
  assert.throws(() => check(manifest, extra), /extra hand/);
  const stale = rows();
  required(stale.oracle.get(id)).digest = "f".repeat(64);
  assert.throws(() => check(manifest, stale), /recapture/);
  const malformed = rows();
  required(malformed.hand.get(id)).sales = "0.1";
  assert.throws(() => check(manifest, malformed), /malformed/);
  const missing = rows();
  required(missing.hand.get(id))["ak-other-employee-programs-zero"] = "";
  assert.throws(() => check(manifest, missing), /incomplete probe/);
  const mismatch = rows();
  required(mismatch.oracle.get(id)).income_tax = "4849.3599";
  assert.throws(() => check(manifest, mismatch), /missing attribution/);
  const orphan = rows();
  orphan.supplement.set(id, required(orphan.oracle.get(id)));
  assert.throws(() => check(manifest, orphan), /extra supplement/);
});

test("new claim facts change the matching launch digest, including an explicit zero", () => {
  const evidence = {
    ...manifest,
    state: "NE",
    facts: [
      {
        profile: "single",
        source,
        claim: {
          jurisdiction: "US-NE" as const,
          tenure: "owner" as const,
          filingUnit: { neForm7203ReservedAmount: 0 },
        },
      },
    ],
  };
  const changed = withFacts(controls.launch, evidence);
  const digests = (launch: typeof changed) => [...launchCases(new Set(["NE"]), launch, ctx.data)].map(c => c.digest);
  const before = digests(controls.launch);
  assert.equal(digests(changed).filter((d, i) => d !== before[i]).length, 1);
  assert.throws(() => withFacts(changed, { ...evidence, facts: [...evidence.facts, ...evidence.facts] }), /duplicate/);
});

test("a reviewed line flows through raw diagnostics, substitutions and statewide totals exactly once", () => {
  const entry = sample("CO");
  const tables = structuredClone(selected(ctx.base, new Set(["CO"])));
  const id = "CO/single/owner";
  const row = required(tables.oracle.get(id));
  const sheet = required(tables.hand.get(id));
  const baseline = scoreCase(entry, tables, manifest);
  assert.ok(acceptsRun(baseline));
  // Simulate a pinned state refund formula paying $40 too much on both returns.
  row.state_refundable_credits = "40.0000";
  row.state_income_tax = String(Number(row.state_income_tax) - 40);
  const extra = required(tables.supplement.get(id));
  extra.state_income_tax = String(Number(extra.state_income_tax) - 40);
  sheet["review-refund"] = "0.0000";
  sheet["review-net"] = "1858.0320";
  const finding = {
    id,
    view: "aligned" as const,
    finding: "test",
    line: "state_refundable_credits",
    modeled: 40,
    replacement: "review-refund",
    formula: "policyengine-us@2.162.1/example.py#L1",
    calculation: "Synthetic award",
    publisher: source,
    review: "https://github.com/yuorme/tax-visualizer/pull/1#issuecomment-1",
  };
  const evidence = {
    ...manifest,
    findings: [
      finding,
      {
        ...finding,
        view: "statewide" as const,
        line: "state_income_tax",
        modeled: Number(extra.state_income_tax),
        replacement: "review-net",
      },
    ],
  };
  for (const field of ["id", "line", "formula", "publisher", "modeled", "replacement", "calculation", "review"])
    assert.throws(() => evidenceSchema.parse({ ...evidence, findings: [{ ...finding, [field]: undefined }] }));
  const raw = scoreCase(entry, tables, manifest);
  assert.equal(outcome(raw), "mismatch");
  assert.ok(!acceptsRun(raw));
  assert.ok(!acceptsRun(scoreCase(entry, tables, { ...manifest, findings: [finding] })));
  const corrected = scoreCase(entry, tables, evidence);
  assert.equal(corrected.stateRefund, -40);
  assert.equal(corrected.comparable?.stateRefund, 0);
  assert.equal(outcome(corrected), "mismatch");
  assert.equal(reportRow(corrected).stateRefund, "-40.00");
  assert.ok(acceptsRun(corrected));
  for (const [i, total] of corrected.worksheetTotals.entries())
    assert.ok(Math.abs(total - baseline.worksheetTotals[i]) < 0.0001);
  row.state_refundable_credits = "41.0000";
  assert.throws(() => scoreCase(entry, tables, evidence), /stale PE/);
  row.state_refundable_credits = "40.0000";
  row.income_tax = String(Number(row.income_tax) - 20);
  assert.ok(!acceptsRun(scoreCase(entry, tables, evidence)));
});

test("refund signs, exact $15, combined cents and offsetting components survive the shared scorer", () => {
  const entry = sample("WY");
  const id = "WY/single/owner";
  const oracle = required(ctx.base.oracle.get(id));
  const sheet = required(ctx.base.hand.get(id));
  const [run] = comparisons(new Map([[id, oracle]]), new Map([[id, sheet]]), [entry], new Map());
  assert.ok(acceptsRun(run));
  const [wrong] = comparisons(
    new Map([[id, oracle]]),
    new Map([[id, { ...sheet, "wy-property-tax-refund": "-716.3404" }]]),
    [entry],
    new Map(),
  );
  assert.ok(!acceptsRun(wrong));
  assert.equal(wrong.handDifferences["wy-property-tax-refund"].toFixed(2), "-1432.68");
  assert.ok(acceptsRun({ ...run, delta: 8, handDelta: 7 }));
  assert.ok(!acceptsRun({ ...run, delta: 8, handDelta: 7.01 }));
  assert.ok(!acceptsRun({ ...run, worksheetTotals: [-15.01] }));
  assert.ok(!modeledAgreement({ ...run, stateTax: -16, federal: 16, delta: 0 }));
  assert.equal(acceptanceBlocker(controls.launch, "US-WY", new Set(["US-WY"]))?.check, "acceptance");
});

test("Albany and the statewide return check remittance, election, deductions, refunds and net income separately", () => {
  const entry = required(
    [...launchCases(new Set(["NY"]), controls.launch, ctx.data)].find(
      c => c.input.profile === "single" && c.input.tenure === "renter",
    ),
  );
  const id = "NY/single/renter";
  const tables = selected(ctx.base, new Set(["NY"]));
  // NY benchmark in p4-ne. The standard deduction wins on both pinned returns. The NY single
  // renter's supplemental capture changes only the payment, SALT and local charge.
  const city = (60000 / 75000) * ((8584629 * 2201 + 212603 * 563) / 20002427);
  const gallons = (8823.500946 * 1.609344 * 9) / 100 / 3.785411784;
  tables.hand.set(id, {
    state: "NY",
    profile: "single",
    tenure: "renter",
    sales: ((458 * 8.54) / 4).toFixed(4),
    property: "0.0000",
    federal_gasoline: (gallons * 0.184).toFixed(4),
    state_gasoline: (gallons * (0.2385 + 0.1375 / 42)).toFixed(4),
    "county-income": "0.0000",
    "city-income": "0.0000",
    "default-county-income": "0.0000",
    "default-city-income": city.toFixed(4),
    "default-state-payment": "2553.0000",
    "default-local-refund": "0.0000",
  });
  const supplement = {
    ...required(tables.oracle.get(id)),
    local_income_tax_before_refundable_credits: "760.4900",
    local_income_tax: "760.4900",
    state_and_local_sales_or_income_tax: "3313.4900",
    tax_unit_itemizes: "0.0000",
    taxable_income_deductions: "16100.0000",
    salt_deduction: "3313.4900",
  };
  const compare = (change: Record<string, string> = {}) => {
    tables.supplement.set(id, { ...supplement, ...change });
    return scoreCase(entry, tables, { ...manifest, state: "NY", supplement: "supplement.csv" });
  };
  const base = compare();
  assert.ok(acceptsRun(base));
  assert.ok(base.rawStatewide && modeledAgreement(base.rawStatewide));
  assert.throws(() => compare({ local_income_tax: "0" }), /payment/);
  assert.throws(() => compare({ tax_unit_itemizes: "1" }), /election/);
  assert.ok(!acceptsRun(compare({ taxable_income_deductions: "16116" })));
  assert.ok(!acceptsRun(compare({ state_refundable_credits: "16" })));
  assert.ok(!acceptsRun(compare({ income_tax: "4839.3599", state_income_tax: "2532.7119" })));
  assert.ok(acceptsRun(compare({ income_tax: "4809.3599" })));
  assert.ok(!acceptsRun(compare({ income_tax: "4809.3599", state_income_tax: "2542.7119" })));
});
