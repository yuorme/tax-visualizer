import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { preview, promote, submitted, summary, writePromotion } from "../../../scripts/us/acceptance/batch.ts";
import { controlProfiles, launchCases, selectStates } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  activeComparisons,
  captures,
  comparisons,
  evaluateState,
  evidencedJurisdictions,
  modeledAgreement,
  outcome,
  parseTable,
  type Row,
  readTable,
  replaceLine,
  scoreCase,
  selected,
} from "../../../scripts/us/acceptance/compare.ts";
import { guardCell, guardedPreview, guardInput, guardViews } from "../../../scripts/us/acceptance/guard.ts";
import { csv, report, reportRow } from "../../../scripts/us/acceptance/report.ts";
import {
  type Evidence,
  evidenceSchema,
  readEvidence,
  reviewedCaptures,
  statesDir,
  withFacts,
} from "../../../scripts/us/acceptance/scope.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { publicationProfilesFileSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, profilesPath, statusPath } from "../../../src/us/publication/load.ts";
import { acceptanceBlocker, jurisdictionStatus } from "../../../src/us/publication/status.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

function required<T>(value: T | undefined): T {
  assert.ok(value !== undefined);
  return value;
}

type LaunchSample = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;

const ctx = {
  data: productionYear(2026),
  launch: loadProfiles(2026),
  base: captures(),
  previous: readTable("triage", "live"),
};
const controls = { ...ctx, launch: controlProfiles(), previous: readTable("triage", "control") };
const controlCases = new Map<string, LaunchSample>();
const controlCase = (state: string, profile: string, tenure: "owner" | "renter") => {
  const id = [state, profile, tenure].join("/");
  let pristine = controlCases.get(id);
  if (!pristine) {
    const target = required(controls.launch.profiles.find(p => p.id === profile));
    const tenures = target.tenures.filter(t => t === tenure);
    const [entry] = launchCases(new Set([state]), { ...controls.launch, profiles: [{ ...target, tenures }] }, ctx.data);
    pristine = required(entry);
    const { input } = pristine;
    assert.equal([input.state, input.profile, input.tenure].join("/"), id);
    controlCases.set(id, pristine);
  }
  return structuredClone(pristine);
};
const sample = (state: string) => controlCase(state, "single", "owner");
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

// #1002: a signed total cannot detect a swap between two lines. These returns share
// workers and state tax rules across views. Local remittances can change federal itemization.
function checkWaveTwoLines({ runs, tables }: ReturnType<typeof preview>) {
  for (const run of runs) {
    const { id, state } = run;
    for (const [line, difference] of Object.entries(run.handDifferences))
      assert.ok(Math.abs(difference) < 0.01, `${id} ${line}: ${difference}`);
    if (state === "CT") {
      const sheet = required(tables.hand.get(id));
      for (const field of [
        "ct-paid-leave",
        "ct-personal",
        "ct-property-tax-credit",
        "ct-earned-income",
        "review-ct-grant",
      ])
        assert.ok(sheet[field]?.trim(), `${id} missing ${field}`);
    }
    for (const view of [required(run.comparable), ...(run.statewide ? [run.statewide] : [])]) {
      for (const field of ["socialSecurity", "medicare", "additionalMedicare"] as const)
        assert.ok(Math.abs(view[field]) < 0.01, `${id} ${field}: ${view[field]}`);
    }
    if (!run.statewide) continue;
    const aligned = required(tables.oracle.get(id));
    const statewide = required(tables.supplement.get(id));
    for (const field of ["state_income_tax", "state_refundable_credits", "income_tax_refundable_credits", "eitc"])
      assert.equal(statewide[field], aligned[field], `${id} raw ${field}`);
    if (statewide.taxable_income === aligned.taxable_income)
      assert.equal(statewide.income_tax, aligned.income_tax, `${id} raw federal income tax`);
  }
}

for (const state of submitted()) {
  test(`${state} runs the guarded offline comparison and real publication checks`, () => {
    const { result, check, verify } = guardedPreview(state, ctx);
    for (const { id } of result.runs) check(id);
    const detail = summary(result);
    assert.equal(detail.pass, 30, JSON.stringify(detail));
    assert.equal(detail.otherBlockers, 0, JSON.stringify(result.status.blockers));
    assert.equal(result.passing, true, state);
    if (["CT", "DE", "KS", "KY", "MD", "NY", "VT", "WV"].includes(state)) checkWaveTwoLines(result);
    assert.equal(
      result.status.status,
      ctx.launch.acceptance.verifiedJurisdictions.includes(result.code) ? "published" : "withheld",
    );
    verify();
  });
}

for (const [wave, codes, changedInputs] of [
  [3, ["AL", "ME"], []],
  [
    4,
    ["ME", "NH", "NM"],
    [
      "NH/hoh-child-care/owner",
      "NH/hoh-eitc-two-children/owner",
      "NH/mfj-eitc-two-children/owner",
      "NH/single-eitc/owner",
      "NM/hoh-eitc-two-children/owner",
      "NM/hoh-eitc-two-children/renter",
      "NM/mfj-eitc-two-children/owner",
      "NM/mfj-eitc-two-children/renter",
    ],
  ],
] as const) {
  test(`wave ${wave} verifies ${codes.join(", ")} with the reviewed rows and preserves every control observation`, () => {
    const states = new Set<string>(codes);
    const { launch } = ctx;
    for (const state of states) assert.deepEqual(launch, withFacts(launch, readEvidence(state)));
    const runs = [...activeComparisons(launch, states, ctx.base, undefined, ctx.data)];
    assert.deepEqual(
      [...evidencedJurisdictions(launch, runs)].sort(),
      codes.map(code => `US-${code}`),
    );
    const ledger = report(runs, ctx.previous, states);
    const saved = fs.readFileSync(`docs/verification/2026/sources/p736-wave${wave}-triage.csv`, "utf8");
    const staged = parseTable(saved);
    assert.equal(staged.size, 30 * states.size);
    const changed = [];
    for (const { id, state, digest } of runs) {
      const row = required(staged.get(id));
      assert.deepEqual(ctx.previous.get(id), row, id);
      assert.equal(row.acceptance, "pass", id);
      const before = required(controls.previous.get(id));
      for (const field of Object.keys(row))
        if (field.startsWith("control_")) assert.equal(row[field], before[field.slice(8)], `${id} ${field}`);
      if (required(ctx.base.oracle.get(id)).digest !== digest) changed.push(id);
      assert.ok(states.has(state));
    }
    assert.deepEqual(changed.sort(), [
      "ME/hoh-child-care/owner",
      "ME/hoh-child-care/renter",
      "ME/mfj-child-care/owner",
      "ME/mfj-child-care/renter",
      ...changedInputs,
    ]);
    const rows = csv(ledger)
      .trimEnd()
      .split("\n")
      .filter((line, i) => !i || states.has(line.split(",")[0]));
    assert.equal(`${rows.join("\n")}\n`, saved);
  });
}

test("wave 8 replays Oregon alongside ME, NH, NM and OK without changing the promoted ledger", () => {
  assert.deepEqual(reviewedCaptures.NM, {
    digest: "fb988ddb03dad53c283ed90d852692350c80216d4b6ea070083c0ec03a2d5c3e",
    review: "https://github.com/yuorme/tax-visualizer/issues/736#issuecomment-7937388139",
  });
  const approvals = new Map(["ME", "NH", "NM", "OK", "OR"].map(state => [state, reviewedCaptures[state].digest]));
  const { launch, ledger } = promote(ctx, approvals);
  assert.deepEqual(launch, ctx.launch);
  assert.equal(csv(ledger), fs.readFileSync("docs/verification/2026/sources/p736-triage.csv", "utf8"));
});

test("OR annual hours from the editor reproduce flat reporting on both published returns", () => {
  const { result, cases, check, verify } = guardedPreview("OR", ctx);
  const detail = summary(result);
  // https://github.com/yuorme/tax-visualizer/pull/1187#issuecomment-8047610326
  assert.equal(result.digest, "8f5acc71c8025a9a0105292dd26dab90a202288c7f047cf37533a9de515863e5");
  assert.deepEqual([detail.cases, detail.pass, detail.rawMismatch, detail.otherBlockers], [30, 30, 14, 0]);
  assert.equal(detail.publication, "published");
  // Without a city deduction the owner's gap is $9.97 (p1203-or.md), so the renter's is the largest.
  assert.equal(detail.worst?.id, "OR/single-eitc/renter");
  guardCell("OR/single-eitc/renter/worst", required(detail.worst).delta, -10.5214);
  const data = { ...ctx.data, jurisdictions: ctx.data.jurisdictions.filter(j => j.jurisdiction === "US-OR") };
  const evidence = readEvidence("OR");
  let paid = 0;
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = `OR/${profile}/${tenure}`;
    check(id);
    const scenario = profileScenario(required(ctx.launch.profiles.find(p => p.id === profile)), tenure, "US-OR");
    delete scenario.orWbfHours;
    const entries = new Map<string, string>();
    scenario.filingUnit.adults.forEach((adult, i) => {
      if (adult.grossAnnualWages > 0) entries.set(`orWbfHours-${i + 1}`, "2080");
    });
    if (entries.size) {
      paid++;
      applyTopicPending("Household", scenario, viewSchema.parse({}), entries);
      for (const adult of scenario.filingUnit.adults)
        if (adult.grossAnnualWages > 0) assert.equal(scenario.orWbfHours?.[adult.id], 2080, id);
    }
    const replay = structuredClone(sample);
    for (const view of ["defaultResult", "result"] as const) {
      if (view === "result")
        scenario.homeOverrides = {
          home: "US-OR",
          year: 2026,
          countyEffectivePercentOfGross: 0,
          cityEffectivePercentOfGross: 0,
        };
      const run = calculateHousehold(scenario, data).results[0];
      assert.equal(run.tax.status, "complete", id);
      guardCell(`${id}/${view}`, run.tax.netYearlyTax, required(sample[view]?.tax.netYearlyTax ?? undefined), "exact");
      const fund = required(run.tax.lines.find(line => line.id === "or-workers-benefit-fund"));
      assert.notEqual(fund.status, "missing", id);
      guardCell(`${id}/or-workers-benefit-fund`, fund.amount ?? 0, entries.size * 18.72);
      replay[view] = run;
      if (view === "defaultResult") replay.defaultTax = run.tax;
    }
    assert.ok(acceptsRun(scoreCase(replay, result.tables, evidence)), id);
  }
  assert.equal(paid, 26);
  verify();
});

test("PA preserves the four raw Philadelphia differences and requires the corrected refunds (#909)", () => {
  const evidence = readEvidence("PA");
  const { result, raw, check, verify } = guardedPreview("PA", ctx);
  const detail = summary(result);
  assert.equal(result.digest, "037febfb553b58bf0ea8d26efb873cd8890d24ccc1268cc8712038287ad3e108");
  assert.deepEqual([detail.cases, detail.pass, detail.rawMismatch, detail.otherBlockers], [30, 30, 10, 0]);
  assert.equal(detail.publication, "published");
  assert.equal(
    reviewedCaptures.PA.review,
    "https://github.com/yuorme/tax-visualizer/issues/909#issuecomment-7932056471",
  );
  assert.equal(detail.worst?.id, "PA/mfj-senior-working/owner");
  guardCell("PA/mfj-senior-working/owner/worst", required(detail.worst).delta, 3.5002);
  guardViews(ctx, result);
  const { tables, runs } = result;
  const petitions = [];
  let seniors = 0;
  for (const sample of launchCases(new Set(["PA"]), ctx.launch, ctx.data, true)) {
    const { profile, tenure } = sample.input;
    const id = `PA/${profile}/${tenure}`;
    check(id);
    guardInput(sample, required(tables.oracle.get(id)));
    const row = required(tables.supplement.get(id));
    const run = required(runs.find(r => r.id === id));
    if (profile === "single" && tenure === "owner") {
      // A submitted PA worksheet must still carry each zero award even if
      // someone removes both declarations used to identify a standalone check,
      // or strips ptrr from coverage on a one-row table that keeps probes and
      // other manifest declarations (#1104).
      const sheet = { ...required(tables.hand.get(id)), ptrr: "" };
      const undeclared: Evidence = { ...evidence, coverage: [], probes: [] };
      const withoutPtrr: Evidence = {
        ...evidence,
        coverage: evidence.coverage
          .map(locator => ({ ...locator, fields: locator.fields.filter(f => f !== "ptrr") }))
          .filter(locator => locator.fields.length > 0),
      };
      assert.ok(withoutPtrr.coverage.length > 0 && withoutPtrr.probes.length > 0);
      assert.ok(!withoutPtrr.coverage.some(locator => locator.fields.includes("ptrr")));
      for (const [hand, manifest] of [
        [new Map([[id, sheet]]), evidence],
        [new Map(tables.hand).set(id, sheet), undeclared],
        [new Map([[id, sheet]]), withoutPtrr],
      ] as const) {
        const missing = scoreCase(sample, { ...tables, hand }, manifest);
        assert.ok(missing.lineFailures?.includes("ptrr"));
        assert.equal(acceptsRun(missing), false);
      }
    }
    const cell = (field: string) => {
      assert.match(row[field], /^-?\d+\.\d{4}$/, `${id}/${field}`);
      return Number(row[field]);
    };
    const care = profile === "hoh-child-care" ? 1200 : profile === "mfj-child-care" ? 2100 : 0;
    guardCell(`${id}/pa_cdcc`, cell("pa_cdcc"), care, "exact");
    const eligible = Number(profile === "single-senior-retired");
    guardCell(
      `${id}/pa_property_tax_or_rent_rebate_eligible`,
      cell("pa_property_tax_or_rent_rebate_eligible"),
      eligible,
      "flag",
    );
    if (profile.includes("senior")) {
      seniors++;
      const income = required(tables.hand.get(id)).ptrr_income;
      assert.match(income, /^\d+\.\d{4}$/, `${id}/ptrr_income`);
      if (profile === "mfj-senior-retired") assert.equal(Number(income), 50000, id);
      const field = "pa_property_tax_or_rent_rebate_income";
      guardCell(`${id}/${field}`, cell(field), Number(income), "exact");
    }
    const refund = profile === "hoh-eitc-two-children" ? 64.7334 : profile === "mfj-eitc-two-children" ? 75.5223 : 0;
    guardCell(`${id}/raw-refund`, cell("household_refundable_local_tax_credits"), 0, "exact");
    guardCell(`${id}/refund-gap`, required(run.rawStatewide).localRefund, refund);
    assert.ok(Math.abs(required(run.statewide).localRefund) < 0.0001, id);
    const replay = () => scoreCase(sample, tables, { ...evidence, findings: [] });
    if (refund) {
      assert.throws(replay, { message: `${id} PA local refund` });
      const control = required(raw.find(r => r.id === id));
      assert.equal(acceptsRun(control), false, id);
      assert.equal(acceptsRun(run), true, id);
      const shifted = { ...required(tables.hand.get(id)), "review-philadelphia": (refund + 0.0001).toFixed(4) };
      assert.throws(() => scoreCase(sample, { ...tables, hand: new Map(tables.hand).set(id, shifted) }, evidence), {
        message: `${id} PA local refund`,
      });
      petitions.push(id);
    } else {
      assert.deepEqual(replay().statewide, run.rawStatewide, id);
    }
  }
  assert.equal(petitions.length, 4);
  assert.equal(seniors, 8);
  verify();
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
    ["KS", 27, 3],
    ["OH", 30, 0],
  ] as const) {
    const result = preview(state, controls, path.join(os.tmpdir(), "p736-no-submissions"));
    const counts = summary(result);
    assert.deepEqual(
      [counts.cases, counts.pass, counts.incomplete, counts.publication],
      [30, pass, incomplete, "withheld"],
    );
    if (state === "CO") assert.ok(result.runs.every(r => r.worksheetTotals.length >= 3));
    if (state === "OH") assert.equal(counts.otherBlockers, 0);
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
  assert.equal(ledger.get("AZ/hoh-child-care/owner")?.finding, "az-dependent-care-ceiling");
  assert.equal(ledger.get("AZ/hoh-child-care/owner")?.acceptance, "fail");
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
  const entry = controlCase("NY", "single", "renter");
  const id = "NY/single/renter";
  const tables = selected(ctx.base, new Set(["NY"]));
  // The standard deduction wins on both pinned returns. The NY single
  // renter's supplemental capture changes only the payment, SALT and local charge.
  // Hand return (#1180): $58,328 AGI less $8,000. NYC $1,813 + 3.876% x $328 = $1,826, less the $63 and
  // $108 school credits. Yonkers is 16.75% of the $2,553 state tax = $428.
  const city = (8584629 * (1826 - 63 - 108) + 212603 * 428) / 20002427;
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
    "default-local-payment": "788.2307",
    "default-state-payment": "2553.0000",
    "default-local-refund": "0.0000",
  });
  const supplement = {
    ...required(tables.oracle.get(id)),
    local_income_tax_before_refundable_credits: "714.8410",
    local_income_tax: "788.2307",
    state_and_local_sales_or_income_tax: "3341.2307",
    tax_unit_itemizes: "0.0000",
    taxable_income_deductions: "16100.0000",
    additional_senior_deduction: "0.0000",
    salt_deduction: "3341.2307",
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
  assert.ok(!acceptsRun(compare({ additional_senior_deduction: "16" })));
  assert.throws(() => compare({ additional_senior_deduction: "" }), /missing additional_senior_deduction/);
  assert.ok(!acceptsRun(compare({ state_refundable_credits: "16" })));
  assert.ok(!acceptsRun(compare({ income_tax: "4839.3599", state_income_tax: "2532.7119" })));
  assert.ok(acceptsRun(compare({ income_tax: "4809.3599" })));
  assert.ok(!acceptsRun(compare({ income_tax: "4809.3599", state_income_tax: "2542.7119" })));
});

test("statewide deductions cannot cancel each other even at zero taxable income", () => {
  const states = new Set(["DE"]);
  const entry = controlCase("DE", "single-senior-retired", "renter");
  const id = "DE/single-senior-retired/renter";
  const tables = selected(ctx.base, states);
  // p736-de-ky worksheet. No local charges or remittances in either view.
  tables.hand.set(id, {
    state: "DE",
    profile: entry.input.profile,
    tenure: entry.input.tenure,
    sales: "0",
    property: "0",
    federal_gasoline: "67.4922",
    state_gasoline: "84.3652",
    "county-income": "0",
    "city-income": "0",
    "default-county-income": "0",
    "default-city-income": "0",
    "default-state-payment": "0",
    "default-local-refund": "0",
  });
  tables.supplement.set(id, {
    ...required(tables.oracle.get(id)),
    tax_unit_itemizes: "0",
    taxable_income_deductions: "24150",
    additional_senior_deduction: "6000",
  });
  const passes = (ordinaryError: number, seniorError: number) => {
    const sample = structuredClone(entry);
    const income = required(sample.defaultResult).incomeTax;
    assert.equal(income.status, "complete");
    const federal = income.value.federal;
    assert.equal(federal.taxableIncome, 0);
    Object.assign(federal, { deduction: federal.deduction + ordinaryError });
    Object.assign(federal.additionalLines, {
      enhancedSeniorDeduction: federal.additionalLines.enhancedSeniorDeduction + seniorError,
    });
    return acceptsRun(scoreCase(sample, tables, { ...manifest, state: "DE", supplement: "supplement.csv" }));
  };
  assert.ok(passes(0, 0));
  assert.ok(!passes(0, 1000));
  assert.ok(!passes(-1000, 1000)); // Same PE total, wrong split.
  assert.ok(!passes(16, -1)); // Ordinary alone exceeds $15.
  assert.ok(!passes(-1, 16)); // Schedule 1-A alone exceeds $15.
  assert.ok(passes(0, 15));
  assert.ok(!passes(8, 8)); // Combined error exceeds $15.
});

test("A1 a copied NC result and an Alaska citation cannot establish independent evidence", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p736-copied-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, "NC");
  fs.mkdirSync(folder);
  // Deliberately counterfeit the independent worksheet with the engine's own line amounts.
  const rows = new Map<string, Row>();
  const fields = new Set(["state-refund", "nc-circuit-breaker-deferred"]);
  const parcelAndCreditFields = [
    "nc-homestead-tax-excluded",
    "nc-dependent-care-repealed",
    "nc-historic-home-rehabilitation-credit",
    "nc-ordinary-wage-credit-default",
  ];
  const committed = parseTable(fs.readFileSync(path.join(statesDir, "NC", "hand.csv"), "utf8"));
  let signedUSD = 0;
  for (const entry of launchCases(new Set(["NC"]), controls.launch, ctx.data)) {
    const { state, profile, tenure } = entry.input;
    const id = [state, profile, tenure].join("/");
    const row: Row = { state, profile, tenure };
    const { tax, incomeTax } = entry.result;
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    row["state-refund"] = incomeTax.value.stateTaxes
      .flatMap(state => state.refundableCredits)
      .reduce((sum, credit) => sum + credit.amount, 0)
      .toFixed(4);
    row["nc-circuit-breaker-deferred"] = "0.0000";
    for (const field of parcelAndCreditFields) {
      row[field] = required(committed.get(id)?.[field]);
      fields.add(field);
    }
    for (const line of tax.lines) {
      if (
        [
          "sales",
          "property",
          "county-income",
          "city-income",
          "federal-gasoline",
          "state-gasoline",
          "state-income",
        ].includes(line.id) ||
        (line.category === "employee-payroll" && line.jurisdiction !== "US")
      ) {
        const field = line.id.replace("-gasoline", "_gasoline");
        row[field] = (line.amount ?? 0).toFixed(4);
        fields.add(field);
      }
    }
    rows.set(id, row);
    if (id === "NC/single/owner") {
      const run = scoreCase(entry, { ...ctx.base, hand: rows }, manifest);
      signedUSD = tax.netYearlyTax - run.delta - required(run.handDelta);
    }
  }
  const bogus = {
    ...manifest,
    state: "NC",
    hand: "hand.csv",
    coverage: [{ ...source, line: "nonexistent reference", fields: [...fields] }],
    probes: [{ id: "NC/single/owner", source, calculation: "copied", signedUSD }],
  };
  fs.writeFileSync(path.join(folder, "hand.csv"), csv(rows));
  fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify(bogus));
  assert.throws(() => preview("NC", controls, root, false), /locator|independent worksheet/);
  // Even a real excerpt and freshly calculated digest cannot serve as independent sign-off.
  const cited = { ...source, line: "2026 Unemployment Insurance Tax Rates" };
  const counterfeit = {
    ...bogus,
    coverage: [{ ...cited, fields: [...fields] }],
    probes: [{ ...bogus.probes[0], source: cited }],
  };
  fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify(counterfeit));
  const digest = required(preview("NC", controls, root, false).digest);
  fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify({ ...counterfeit, digest }));
  assert.throws(() => promote(controls, new Map([["NC", digest]]), root), /independent capture review/);
  const launch = structuredClone(controls.launch);
  launch.acceptance.verifiedJurisdictions.push("US-NC");
  assert.throws(
    () => [...activeComparisons(launch, new Set(["NC"]), ctx.base, root, ctx.data)],
    /independent capture review/,
  );
});

test("B-nb a replaced, withdrawn or non-regular publisher source invalidates the approved digest", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p736-source-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const { file } of [...manifest.coverage, source])
    fs.copyFileSync(path.join("docs/verification/2026/sources", file), path.join(root, file));
  const check = (digest?: string) =>
    evaluateState(
      { ...manifest, digest: digest ?? manifest.digest },
      controls.launch,
      ctx.base,
      root,
      ctx.data,
      !!digest,
      pathToFileURL(root + path.sep),
    );
  const { digest } = check();
  check(digest);
  const file = path.join(root, "p4-w-ak-income.txt");
  fs.writeFileSync(file, "withdrawn");
  assert.throws(() => check(digest), /stale evidence/);
  fs.unlinkSync(file);
  fs.symlinkSync(path.join(root, source.file), file);
  assert.throws(() => check(), /regular file/);
});

test("A2 report never restores a selected missing capture from saved triage", () => {
  const states = new Set(["AK"]);
  const base = selected(ctx.base, states);
  const runs = () => [...activeComparisons(controls.launch, states, base, undefined, ctx.data)];
  const previous = new Map(controls.previous);
  const all = runs();
  assert.equal(report(all, previous, states).get("CO/single/owner"), previous.get("CO/single/owner"));
  base.oracle.delete("AK/single/owner");
  assert.throws(() => report(runs(), previous, states), /missing.*AK\/single\/owner/);
  assert.throws(() => report([...all, all[0]], previous, states), /duplicate/);
  assert.throws(() => report([], previous, states), /missing/);
});

test("A3 PE Vermont line replacement changes only the property refund aggregate", () => {
  const id = "VT/single-eitc/renter";
  const row = { ...required(ctx.base.oracle.get(id)) };
  const old = { ...row };
  replaceLine(
    row,
    { "review-rent": "1686.0000" },
    {
      id,
      view: "aligned",
      finding: "vt-rent",
      line: "vt_renter_credit",
      modeled: 1324,
      replacement: "review-rent",
      formula: "policyengine-us@2.162.1/vt_renter_credit.py#L20",
      publisher: source,
      calculation: "1124 × 12 × .125",
      review: "https://github.com/yuorme/tax-visualizer/pull/920#issuecomment-7783850883",
    },
  );
  assert.deepEqual(row, { ...old, vt_renter_credit: "1686", state_property_tax_refunds: "1686" });
});

test("B2 first-wave and regional component guards apply to staged worksheets", () => {
  for (const state of ["AK", "CO", "IN"]) {
    const tables = structuredClone(selected(ctx.base, new Set([state])));
    const entry = controlCase(state, "single", "renter");
    const sheet = required(tables.hand.get(`${state}/single/renter`));
    assert.ok(acceptsRun(scoreCase(entry, tables, manifest)));
    sheet.sales = (Number(sheet.sales) + 10).toFixed(4);
    assert.ok(!acceptsRun(scoreCase(entry, tables, manifest)), state);
  }
});

function statewideFixture(state: "NY" | "VT") {
  const profile = state === "NY" ? "single" : "single-eitc";
  const entry = controlCase(state, profile, "renter");
  const tables = selected(ctx.base, new Set([state]));
  const id = [state, profile, "renter"].join("/");
  const city = state === "NY" ? "714.8410" : "0.0000";
  const sheet: Row = {
    state,
    profile,
    tenure: "renter",
    property: "0.0000",
    "county-income": "0.0000",
    "city-income": "0.0000",
    "default-county-income": "0.0000",
    "default-city-income": city,
    ...(state === "NY" && { "default-local-payment": "788.2307" }),
    "default-local-refund": "0.0000",
    "default-state-payment": state === "NY" ? "2553.0000" : "0.0000",
    ...(state === "NY"
      ? { sales: "977.8300", federal_gasoline: "62.1208", state_gasoline: "81.6260" }
      : {
          sales: "287.5500",
          federal_gasoline: "96.8036",
          state_gasoline: "165.1131",
          "default-vt-renter-credit": "1871.1400",
          "review-aligned": "1686.0000",
          "review-statewide": "1871.1400",
        }),
  };
  const pe: Row = {
    ...required(tables.oracle.get(id)),
    local_income_tax_before_refundable_credits: state === "NY" ? "714.8410" : city,
    local_income_tax: state === "NY" ? "788.2307" : city,
    tax_unit_itemizes: "0.0000",
    taxable_income_deductions: "16100.0000",
    additional_senior_deduction: "0.0000",
    state_and_local_sales_or_income_tax: state === "NY" ? "3341.2307" : "287.5500",
    salt_deduction: state === "NY" ? "3341.2307" : "287.5500",
  };
  tables.hand.set(id, sheet);
  tables.supplement.set(id, pe);
  const findings: Evidence["findings"] =
    state === "VT"
      ? (["aligned", "statewide"] as const).map(view => ({
          id,
          view,
          finding: "vt-rent",
          line: "vt_renter_credit",
          modeled: 1324,
          replacement: `review-${view}`,
          formula: "policyengine-us@2.162.1/vt_renter_credit.py#L20",
          publisher: source,
          calculation: "Independent county awards",
          review: "https://github.com/yuorme/tax-visualizer/pull/920#issuecomment-7783850883",
        }))
      : [];
  const compare = () => scoreCase(entry, tables, { ...manifest, state, supplement: "supplement.csv", findings });
  return { sheet, pe, compare };
}

test("B1 NY statewide refund combines with a federal difference on the same return", () => {
  const { sheet, pe, compare } = statewideFixture("NY");
  pe.income_tax = "4809.3599";
  assert.ok(acceptsRun(compare()));
  sheet["default-local-refund"] = "10.0000";
  const result = compare();
  assert.ok(!acceptsRun(result));
  assert.ok(
    result.worksheetTotals.some(d => d.toFixed(2) === "19.93"),
    JSON.stringify(result.worksheetTotals),
  );
});

test("a separately filed statewide net return must pass its own worksheet gate", () => {
  const { sheet, pe, compare } = statewideFixture("NY");
  sheet["default-state-income"] = pe.state_income_tax;
  sheet["ny-paid-family-leave"] = pe.ny_employee_paid_family_leave_contribution;
  sheet["ny-disability"] = pe.ny_employee_disability_benefits_contribution;
  const control = compare();
  assert.ok(acceptsRun(control), JSON.stringify(control.filedWorksheets));
  sheet["default-state-income"] = (Number(pe.state_income_tax) + 25).toFixed(4);
  const changed = compare();
  assert.deepEqual(changed.rawStatewide, control.rawStatewide);
  assert.deepEqual(changed.filedWorksheets?.statewide?.failures, ["default-state-income"]);
  assert.equal(acceptsRun(changed), false);
});

test("B1 Vermont substitutes the reviewed statewide award once and combines the remaining hand difference", () => {
  const { sheet, pe, compare } = statewideFixture("VT");
  const original = compare();
  assert.ok(acceptsRun(original));
  assert.equal(original.rawStatewide?.programCredit.toFixed(2), "547.14");
  assert.equal(Math.abs(required(original.statewide).programCredit).toFixed(2), "0.00");
  pe.income_tax = String(Number(pe.income_tax) - 12);
  assert.ok(acceptsRun(compare()));
  sheet["default-vt-renter-credit"] = "1881.1400";
  assert.ok(!acceptsRun(compare()));
});

test("B3 a statewide-only correction retains the raw discrepancy and its own finding in both reports", () => {
  const id = "CO/single/owner";
  const tables = structuredClone(selected(ctx.base, new Set(["CO"])));
  const pe = required(tables.supplement.get(id));
  const sheet = required(tables.hand.get(id));
  sheet["review-net"] = pe.state_income_tax;
  pe.state_income_tax = String(Number(pe.state_income_tax) - 40);
  const run = scoreCase(sample("CO"), tables, {
    ...manifest,
    state: "CO",
    supplement: "p736-west-policyengine",
    findings: [
      {
        id,
        view: "statewide",
        line: "state_income_tax",
        finding: "co-default",
        modeled: Number(pe.state_income_tax),
        replacement: "review-net",
        formula: "policyengine-us@2.162.1/example.py#L1",
        calculation: "Synthetic net",
        publisher: source,
        review: "https://github.com/yuorme/tax-visualizer/pull/920#issuecomment-7783759769",
      },
    ],
  });
  assert.ok(acceptsRun(run));
  const row = reportRow(run);
  assert.equal(row.outcome, "mismatch");
  assert.equal(row.alignedOutcome, "within");
  assert.equal(row.statewideFinding, "co-default");
  assert.equal(Number(row.rawStatewide_stateTax) - Number(row.comparableStatewide_stateTax), 40);
  const baseline = preview("CO", controls, path.join(os.tmpdir(), "p736-no-submissions"));
  const result = summary({ ...baseline, runs: [run] });
  assert.equal(result.rawMismatch, 1);
  assert.equal(result.pass, 1);
  assert.match(JSON.stringify(result.exceptions), /co-default/);
});

test("A4 a promoted ledger retains the original control outcome and checks the active one independently", () => {
  const states = new Set(["NC"]);
  const previous = new Map(controls.previous);
  // Exercise serialization independently of any actual sign-off or changes to the shared captures.
  const runs = [...activeComparisons(controls.launch, states, ctx.base, undefined, ctx.data)].map(r => ({
    ...r,
    staged: true,
    handDelta: 0,
    handComponents: [0],
  }));
  const promoted = report(runs, previous, states);
  const id = "NC/single/owner";
  const saved = csv(promoted);
  assert.equal(parseTable(saved).get(id)?.acceptance, "pass");
  assert.equal(parseTable(saved, "control").get(id)?.acceptance, "fail");
  assert.equal(csv(report(runs, parseTable(saved), states)), saved);
  const stale = parseTable(saved);
  required(stale.get(id)).acceptance = "fail";
  assert.notEqual(csv(report(runs, stale, states)), csv(stale));
});

test("A4 the installed live ledger matches every active launch comparison", () => {
  const live = fs.readFileSync("docs/verification/2026/sources/p736-triage.csv", "utf8");
  const active = activeComparisons(ctx.launch, undefined, ctx.base, undefined, ctx.data);
  assert.equal(csv(report(active)), live);
});

test("B1 the statewide digest binds the actual payment split to the launch case", () => {
  const { sheet, pe, compare } = statewideFixture("VT");
  // Pinned PE rerun of VT/single-eitc/renter with zero county, city and both remittances.
  pe.statewideDigest = "3d58bd0c877b06afa215dc5f55bc51af8148fe879b57d97e257a6ec779360522";
  assert.ok(acceptsRun(compare()));
  sheet["default-state-payment"] = "0.0001";
  assert.throws(compare, /stale statewide inputs/);
});

test("B3 full returns expose both findings and legacy diagnostics retain matching attribution", () => {
  const vt = reportRow(statewideFixture("VT").compare());
  assert.equal(vt.alignedFinding, "vt-rent");
  assert.equal(vt.statewideFinding, "vt-rent");
  assert.equal(vt.rawStatewide_programCredit, "547.14");
  assert.equal(vt.comparableStatewideOutcome, "within");
  const states = new Set(["OR"]);
  const runs = activeComparisons(controls.launch, states, ctx.base, undefined, ctx.data);
  const id = "OR/hoh-one-child/owner";
  const live = required(ctx.previous.get(id));
  assert.equal(live.statewideFinding, "or-leave");
  assert.equal(live.comparableStatewideOutcome, "within");
  assert.equal(live.acceptance, "pass");
  const original = required(controls.previous.get(id));
  assert.equal(original.statewideOutcome, "");
  assert.equal(original.acceptance, "fail");
  assert.equal(original.worksheetDelta, "-47.49");
  const row = required(report(runs, new Map(controls.previous), states, true).get(id));
  assert.equal(row.finding, "or-leave");
  assert.equal(row.statewideOutcome, "mismatch");
});

test("B2 refreshing an AK overlay digest still leaves the changed case blocked", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p736-ak-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, "AK");
  fs.mkdirSync(folder);
  const id = "AK/single/renter";
  const sheet = { ...required(ctx.base.hand.get(id)) };
  sheet.sales = (Number(sheet.sales) + 10).toFixed(4);
  fs.writeFileSync(path.join(folder, "hand.csv"), csv(new Map([[id, sheet]])));
  const excerpt = (file: string) =>
    fs
      .readFileSync(path.join("docs/verification/2026/sources", file), "utf8")
      .split("\n")
      .find(line => line.trim())
      ?.trim();
  const staged = {
    ...manifest,
    hand: "hand.csv",
    coverage: manifest.coverage.map(c => ({ ...c, line: excerpt(c.file) })),
    probes: manifest.probes.map(p => ({ ...p, source: { ...p.source, line: excerpt(p.source.file) } })),
  };
  const write = (digest: string) =>
    fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify({ ...staged, digest }));
  write(manifest.digest);
  write(required(preview("AK", controls, root, false).digest));
  const result = preview("AK", controls, root);
  assert.equal(summary(result).pass, 29);
  assert.equal(result.passing, false);
  assert.equal(summary(result).exceptions[0].id, id);
});

test("a freshly digested filed return with the wrong net state tax blocks preview and promotion", t => {
  const state = "NC";
  const id = "NC/single/owner";
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "p956-nc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, state);
  fs.cpSync(path.join(statesDir, state), folder, { recursive: true });
  // Simulate the initial submission without the live NC pin rejecting it before scoring.
  const before = preview(state, controls, root);
  assert.equal(summary(before).pass, 30);

  const worksheet = path.join(folder, "hand.csv");
  const rows = parseTable(fs.readFileSync(worksheet, "utf8"));
  const original = required(rows.get(id));
  rows.set(id, { ...original, "state-income": (Number(original["state-income"]) + 25).toFixed(4) });
  fs.writeFileSync(worksheet, csv(rows));
  const digest = required(preview(state, controls, root, false).digest);
  assert.notEqual(digest, before.digest);
  const evidence = readEvidence(state, root);
  fs.writeFileSync(path.join(folder, "evidence.json"), JSON.stringify({ ...evidence, digest }));

  const changed = summary(preview(state, controls, root));
  assert.equal(changed.pass, 29);
  assert.equal(changed.rawMismatch, summary(before).rawMismatch);
  assert.deepEqual(
    changed.exceptions.map(e => e.id),
    [id],
  );
  assert.match(changed.exceptions[0].reason, /state-income/);
  assert.throws(() => promote(controls, new Map([[state, digest]]), root), /blocked NC/);
  assert.throws(() => preview(state, ctx, root), /independent capture review NC/);
});

function signStatewideInputs(pe: Row, sheet: Row) {
  const fields = ["county-income", "city-income", "local-payment", "state-payment"];
  const payload = [pe.digest, ...fields.map(field => sheet[`default-${field}`])].join("|");
  pe.statewideDigest = createHash("sha256").update(payload).digest("hex");
}

test("R2 B1 NY rejects a $40 payment transfer even with the matching statewide digest", () => {
  const { sheet, pe, compare } = statewideFixture("NY");
  sheet["default-local-payment"] = "788.2307";
  signStatewideInputs(pe, sheet);
  assert.ok(acceptsRun(compare()));
  sheet["default-local-payment"] = "748.2307";
  sheet["default-state-payment"] = "2593.0000";
  signStatewideInputs(pe, sheet);
  assert.throws(compare, /payment split/);
  // Even matching capture columns cannot make an impossible split valid.
  pe.local_income_tax = "748.2307";
  pe.state_withheld_income_tax = "2593.0000";
  assert.throws(compare, /payment split/);
});

test("#1180 both validators reject rehashed NY transfers and changes to the preliminary total", () => {
  const evidence = readEvidence("NY");
  const cases = [...launchCases(new Set(["NY"]), ctx.launch, ctx.data)];
  const fromFile = (file: string) => parseTable(fs.readFileSync(path.join(statesDir, "NY", file), "utf8"));
  const hand = fromFile("hand.csv"),
    supplement = fromFile("supplement.csv");
  const trials: unknown[] = [];
  const move = (row: Row, field: string, amount: number) => {
    row[field] = (Number(row[field]) + amount).toFixed(4);
  };
  assert.equal(cases.length, 30);
  for (const entry of cases) {
    const { profile, tenure } = entry.input;
    const id = `NY/${profile}/${tenure}`;
    const home = entry.defaultResult;
    assert.ok(home?.incomeTax.status === "complete");
    const row = {
      ...entry.input,
      digest: entry.digest,
      statewidePayment: home.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value,
    };
    const original = required(hand.get(id));
    const compare = (local: number, state: number, charge = 0) => {
      const tables = selected(ctx.base, new Set(["NY"]));
      const sheet = { ...original };
      const pe = { ...required(supplement.get(id)) };
      move(sheet, "default-local-payment", local);
      move(sheet, "default-state-payment", state);
      move(sheet, "default-city-income", charge);
      move(pe, "local_income_tax", local);
      move(pe, "state_withheld_income_tax", state);
      signStatewideInputs(pe, sheet);
      if (!charge) trials.push([row, sheet, !local && !state]);
      tables.hand.set(id, sheet);
      tables.supplement.set(id, pe);
      return scoreCase(entry, tables, evidence);
    };
    assert.ok(acceptsRun(compare(0, 0)), id);
    const difference = Number(original["default-local-payment"]) - Number(original["default-city-income"]);
    if (profile.endsWith("-high-itemizing")) assert.notEqual(difference, 0);
    for (const amount of new Set([100, 40, 3.8945, 6.9201, 0.01, difference])) {
      if (!amount) continue;
      for (const delta of [amount, -amount]) assert.throws(() => compare(-delta, delta), /payment split/, id);
    }
    for (const amount of [0.01, 1, 100]) assert.throws(() => compare(amount, 0), /payment split/, id);
    assert.throws(() => compare(0, 0, 16), /local charge/, id);
  }
  execFileSync(
    "python3",
    [
      "-B",
      "-c",
      `
import csv, io, json, sys
sys.path.insert(0, "scripts/us/acceptance")
from oracle import statewide_inputs
for row, sheet, valid in json.load(sys.stdin):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=sheet)
    writer.writeheader()
    writer.writerow(sheet)
    stream.seek(0)
    try:
        result, = statewide_inputs([row], stream)
    except ValueError:
        if valid:
            raise
    else:
        assert valid, (row["profile"], row["tenure"], result["localPayment"], result["incomeTaxPayment"])
`,
    ],
    { input: JSON.stringify(trials) },
  );
});

test("R2 B1 VT binds nonnegative charges even when the remittance is capped at zero", () => {
  const { sheet, pe, compare } = statewideFixture("VT");
  sheet["default-local-payment"] = "0.0000";
  signStatewideInputs(pe, sheet);
  assert.ok(acceptsRun(compare()));
  sheet["default-city-income"] = "4.0000";
  signStatewideInputs(pe, sheet);
  assert.throws(compare, /local charge/);
  sheet["default-county-income"] = "-4.0000";
  signStatewideInputs(pe, sheet);
  assert.throws(compare, /payment split/);
});

test("R2 B1 CO binds both remittances and the occupational charge to the raw capture", () => {
  const entry = sample("CO");
  const tables = structuredClone(selected(ctx.base, new Set(["CO"])));
  const id = "CO/single/owner";
  const sheet = required(tables.hand.get(id));
  sheet["default-local-payment"] = "8.6408";
  sheet["default-state-payment"] = "1849.3592";
  const pe: Row = {
    ...required(tables.oracle.get(id)),
    local_income_tax: "8.6408",
    local_occupational_tax: "8.6408",
    state_withheld_income_tax: "1849.3592",
    tax_unit_itemizes: "0.0000",
    taxable_income_deductions: "16100.0000",
    additional_senior_deduction: "0.0000",
    salt_deduction: "4846.9702",
  };
  tables.supplement.set(id, pe);
  const compare = () => scoreCase(entry, tables, { ...manifest, state: "CO", supplement: "supplement.csv" });
  signStatewideInputs(pe, sheet);
  assert.ok(acceptsRun(compare()));
  for (const field of ["local_income_tax", "state_withheld_income_tax"]) {
    const original = pe[field];
    pe[field] = "0.0000";
    assert.throws(compare, /payment/);
    pe[field] = original;
  }
  pe.local_income_tax_before_refundable_credits = "8.6408";
  pe.local_occupational_tax = "0.0000";
  assert.throws(compare, /local charge/);
  pe.local_income_tax_before_refundable_credits = "0.0000";
  pe.local_occupational_tax = "8.6408";
  sheet["default-local-payment"] = "7.6408";
  sheet["default-state-payment"] = "1850.3592";
  signStatewideInputs(pe, sheet);
  assert.throws(compare, /payment split/);
});

test("R2 B2 KS requires the exact refundable homestead award, including zero", () => {
  const entry = sample("KS");
  const tables = structuredClone(selected(ctx.base, new Set(["KS"])));
  const sheet = required(tables.hand.get("KS/single/owner"));
  const passes = () => acceptsRun(scoreCase(entry, tables, { ...manifest, state: "KS" }));
  assert.equal(sheet["ks-homestead-deferred"], "0.0000");
  assert.ok(passes());
  sheet["ks-homestead-deferred"] = "0.0001";
  assert.ok(!passes());
  sheet["ks-homestead-deferred"] = "0.0000";
  const election = entry.result.incomeTax;
  assert.equal(election.status, "complete");
  for (const tax of election.value.stateTaxes) {
    tax.refundableCredits = tax.refundableCredits.filter(c => c.programId !== "ks-homestead-deferred");
  }
  assert.ok(!passes(), "absence of the award is not a zero");
});

for (const [id, fields] of Object.entries({
  "AK/mfj-senior-retired/renter": ["sales"],
  "TX/single/renter": ["sales"],
  "WA/single/owner": ["wa-workers-compensation-employee"],
  "AZ/mfj-senior-retired/renter": ["sales"],
  "CA/mfj-senior-retired/owner": ["sales"],
  "HI/single/owner": ["hi-temporary-disability"],
  "IA/single-senior-working-pension/renter": ["county-income", "city-income"],
  "IN/single/owner": ["county-income", "default-county-income", "sales", "state_gasoline"],
  "IN/mfj-senior-working/owner": [
    "property",
    "in-acs-property-before-relief",
    "county-income",
    "default-county-income",
  ],
  "IN/mfj-senior-working/renter": ["county-income", "default-county-income"],
  "MI/single/owner": ["city-income", "default-city-income"],
  "MO/mfj-high-itemizing/owner": ["city-income", "mo-st-louis-earnings-tax", "default-city-income"],
  "MO/mfj-high-itemizing/renter": ["mo-st-louis-earnings-tax"],
  "NE/single/owner": ["ne-community-college-credit"],
})) {
  test(`R2 B2 staged ${id} keeps each pinned worksheet amount`, () => {
    const [state, profile, tenure] = id.split("/");
    const states = new Set([state]);
    const entry = controlCase(state, profile, tenure as "owner" | "renter");
    const tables = structuredClone(selected(ctx.base, states));
    const sheet = required(tables.hand.get(id));
    const passes = () => acceptsRun(scoreCase(entry, tables, { ...manifest, state }));
    assert.ok(passes());
    for (const field of fields) {
      const original = sheet[field];
      // Washington checks the rounded cent. Other pinned cells use four decimals.
      sheet[field] = (Number(original) - (state === "WA" ? 0.002 : 0.0001)).toFixed(4);
      assert.ok(!passes(), field);
      sheet[field] = original;
    }
  });
}

test("R2 B2 MI keeps its signed worksheet residual to the cent", () => {
  const entry = sample("MI");
  const tables = structuredClone(selected(ctx.base, new Set(["MI"])));
  const sheet = required(tables.hand.get("MI/single/owner"));
  const passes = () => acceptsRun(scoreCase(entry, tables, { ...manifest, state: "MI" }));
  assert.ok(passes());
  for (const field of ["sales", "property"]) sheet[field] = (Number(sheet[field]) + 0.009).toFixed(4);
  assert.ok(!passes());
});
