import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import { controlProfiles, launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  comparisons,
  differenceFields,
  evidencedJurisdictions,
  readTable,
  outcome as score,
  validateExclusions,
  worksheetTotalDifference,
} from "../../../scripts/us/acceptance/compare.ts";
import { handStates, oracleLimitations, regionalHandStates } from "../../../scripts/us/acceptance/scope.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import type { PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { acceptanceBlocker } from "../../../src/us/publication/status.ts";

const data = productionYear(2026);
const liveLaunch = loadProfiles(2026);
const controlLaunch = controlProfiles();
const base = captures();
const controlTriage = readTable("triage");
const liveTriage = readTable("triage", "live");

function singleLaunchCase(state: string, profile: string, tenure: "owner" | "renter", launch: PublicationProfilesFile) {
  const target = launch.profiles.find(p => p.id === profile);
  assert.ok(target, `${state}/${profile}/${tenure}`);
  assert.ok(target.tenures.includes(tenure), `${state}/${profile}/${tenure}`);
  const [entry] = launchCases(new Set([state]), { ...launch, profiles: [{ ...target, tenures: [tenure] }] }, data);
  assert.ok(entry, `${state}/${profile}/${tenure}`);
  return entry;
}

test("each original home is priced against its pinned signed liabilities and the hand worksheet inventory", () => {
  const inventory = new Map(controlTriage);
  // Preserve the pending inventory and raw controls even after the integrator approves a state.
  const launch = controlLaunch;
  const results = [
    ...comparisons(new Map(base.oracle), new Map(base.hand), launchCases(undefined, launch, data), base.supplement),
  ];
  const worksheets = base.hand;
  for (const result of results) {
    assert.equal(worksheets.has(result.id), handStates.has(result.state), result.id);
    const saved = inventory.get(result.id);
    assert.ok(saved, result.id);
    inventory.delete(result.id);
    const outcome = score(result);
    assert.ok(!result.complete || Number.isFinite(result.delta), result.id);
    assert.equal(saved.outcome, outcome, result.id);
    assert.equal(saved.gaps, result.gaps, result.id);
    assert.equal(saved.acceptance, !result.complete ? "incomplete" : acceptsRun(result) ? "pass" : "fail", result.id);
    assert.equal(saved.worksheetDelta, worksheetTotalDifference(result.worksheetTotals)?.toFixed(2) ?? "", result.id);
    // Record raw differences even for sourced PE limitations. A changed difference needs retriage.
    // Rows without a complete return can still expose a measurable payroll difference.
    for (const field of differenceFields) {
      const amount = result[field];
      assert.equal(saved[field], Number.isFinite(amount) ? amount.toFixed(2) : "", `${result.id} ${field}`);
    }
    if (outcome === "mismatch") assert.ok(["a", "b", "c", "open"].includes(saved.cause) && saved.finding, result.id);
    if (result.state === "DC" && result.profile.endsWith("-child-care") && result.complete) {
      const limitation = oracleLimitations[result.id];
      assert.ok(limitation, result.id);
      assert.deepEqual([outcome, saved.cause, saved.finding], ["mismatch", "b", limitation.finding], result.id);
      assert.equal(acceptsRun(result), false, "DC still needs independent hand evidence");
      const withWorksheet = { ...result, handDelta: 0, handComponents: [0] };
      assert.ok(acceptsRun(withWorksheet), result.id);
      assert.ok(!acceptsRun({ ...withWorksheet, stateBeforeRefund: result.stateBeforeRefund + 20 }));
      assert.ok(!acceptsRun({ ...withWorksheet, federal: 20 }));
      assert.ok(!acceptsRun({ ...withWorksheet, handDelta: -20, handComponents: [-20] }));
      assert.ok(!acceptsRun({ ...withWorksheet, id: "DC/single/owner" }));
    }
    if (!regionalHandStates.has(result.state) && (result.complete || result.state !== "NH")) {
      assert.equal(result.handDelta !== undefined, handStates.has(result.state));
    }
    if (!regionalHandStates.has(result.state) && result.complete && result.handDelta !== undefined) {
      assert.ok(
        result.handComponents.every(d => Math.abs(d) < 0.01) && Math.abs(result.handDelta) < 0.01,
        `${result.id} hand components differ by ${result.handDelta}`,
      );
    }
  }
  // Independent round-one reproductions. A future recapture must still exercise these alignment cases.
  const byId = new Map(results.map(r => [r.id, r]));
  assert.equal(byId.get("DC/mfj-high-itemizing/renter")?.stateTax.toFixed(2), "461.70");
  assert.equal(byId.get("OR/mfj-no-children/owner")?.delta.toFixed(2), "-45.72");
  assert.equal(byId.get("VT/single-eitc/renter")?.programCredit.toFixed(2), "362.00");
  assert.equal(byId.get("AL/single-high-itemizing/renter")?.delta.toFixed(2), "-17.85");
  assert.equal(inventory.size, 0, "unexpected triage rows");
  const requiredKeys = jurisdictionSchema.options.flatMap(code =>
    launch.profiles.flatMap(p => p.tenures.map(t => [code.slice(3), p.id, t].join("/"))),
  );
  assert.deepEqual(results.map(r => r.id).sort(), requiredKeys.sort());
  // #771, #801, #808 and #664 (Ohio) verify these returns; publication sign-off is separately owned by #736.
  const original = [
    "US-AK",
    "US-CA",
    "US-CO",
    "US-FL",
    "US-HI",
    "US-IA",
    "US-ID",
    "US-IL",
    "US-IN",
    "US-MO",
    "US-MT",
    "US-ND",
    "US-NV",
    "US-OH",
    "US-SD",
    "US-TN",
    "US-TX",
    "US-UT",
    "US-WA",
    "US-WY",
  ] as const;
  const evidence = evidencedJurisdictions(launch, results);
  assert.deepEqual([...evidence].sort(), original);
  for (const code of original) assert.deepEqual(acceptanceBlocker(launch, code, evidence)?.issues, [736]);
});

test("the control export preserves missing claims and only changed inputs use supplemental captures", () => {
  const original = base.oracle;
  const ledger = liveTriage;
  const controls = controlTriage;
  const exported = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/us/acceptance/export.ts", "--control", "KS", "LA", "NE", "WV"],
    { encoding: "utf8" },
  );
  const remaining = new Set<string>();
  for (const line of exported.trim().split("\n")) {
    const { state, profile, tenure, digest, caseFacts } = JSON.parse(line);
    const id = [state, profile, tenure].join("/");
    assert.equal(caseFacts, undefined, id);
    assert.equal(original.get(id)?.digest, digest, id);
    remaining.add(id);
  }
  assert.equal(remaining.size, 120);
  const changed: string[] = [];
  const incomplete: string[] = [];
  for (const { input, digest } of launchCases(new Set(["KS", "LA", "NE", "WV"]), liveLaunch, data)) {
    const id = [input.state, input.profile, input.tenure].join("/");
    assert.ok(remaining.delete(id));
    if (original.get(id)?.digest !== digest) changed.push(input.state);
    if (controls.get(id)?.acceptance === "incomplete") incomplete.push(input.state);
    assert.equal(ledger.get(id)?.acceptance, "pass", id);
  }
  assert.equal(remaining.size, 0);
  assert.deepEqual(changed.sort(), [
    ...Array(3).fill("KS"),
    "LA",
    "LA",
    ...Array(10).fill("NE"),
    ...Array(26).fill("WV"),
  ]);
  assert.deepEqual(incomplete.sort(), [...Array(3).fill("KS"), "LA", "LA", ...Array(8).fill("NE")]);
});

test("a declared jurisdiction retains the acceptance blocker if its oracle row is deleted", () => {
  const launch = liveLaunch;
  const firstState = data.jurisdictions[0].jurisdiction.slice(3);
  const sample = singleLaunchCase(firstState, launch.profiles[0].id, launch.profiles[0].tenures[0], launch);
  assert.ok(sample);
  const { state, profile, tenure } = sample.input;
  const code = jurisdictionSchema.parse(`US-${state}`);
  const declaration = {
    ...launch,
    profiles: [{ ...launch.profiles[0], id: profile, tenures: [tenure] }],
    acceptance: { ...launch.acceptance, verifiedJurisdictions: [code] },
  };
  const id = [state, profile, tenure].join("/");
  const evidence = (missing: boolean, missingHandField?: string) => {
    const oracleRow = base.oracle.get(id);
    const handRow = base.hand.get(id);
    assert.ok(oracleRow && handRow);
    const oracle = { ...oracleRow };
    const hand = { ...handRow };
    if (missingHandField) delete hand[missingHandField];
    const runs = comparisons(
      new Map(missing ? [] : [[id, oracle]]),
      new Map([[id, hand]]),
      [sample].values(),
      base.supplement,
    );
    return evidencedJurisdictions(declaration, runs);
  };
  assert.equal(acceptanceBlocker(declaration, code, evidence(false)), undefined);
  assert.equal(acceptanceBlocker(declaration, code, evidence(true))?.check, "acceptance");
  assert.equal(
    acceptanceBlocker(declaration, code, evidence(false, "ak-other-employee-programs-zero"))?.check,
    "acceptance",
  );
});

function launchCase(state: string, tenure: "owner" | "renter") {
  return singleLaunchCase(state, "single", tenure, controlLaunch);
}

test("Washington retains its acceptance blocker when the workers’ compensation line or cell is missing", () => {
  const sample = launchCase("WA", "owner");
  assert.ok(sample);
  const launch = liveLaunch;
  const profile = launch.profiles.find(p => p.id === sample.input.profile);
  assert.ok(profile);
  const code = jurisdictionSchema.parse("US-WA");
  const declaration = {
    ...launch,
    profiles: [{ ...profile, tenures: [sample.input.tenure] }],
    acceptance: { ...launch.acceptance, verifiedJurisdictions: [code] },
  };
  const id = "WA/single/owner";
  const program = "wa-workers-compensation-employee";
  const oracleRow = base.oracle.get(id);
  const sheetRow = base.hand.get(id);
  assert.ok(oracleRow && sheetRow);
  const oracle = { ...oracleRow };
  const sheet = { ...sheetRow };
  assert.equal(Number(sheet[program]).toFixed(2), "209.46");
  const blocker = () => {
    const runs = comparisons(new Map([[id, oracle]]), new Map([[id, sheet]]), [sample], base.supplement);
    return acceptanceBlocker(declaration, code, evidencedJurisdictions(declaration, runs));
  };
  assert.equal(blocker(), undefined);
  const expected = sheet[program];
  sheet[program] = "";
  assert.equal(blocker()?.check, "acceptance");
  sheet[program] = expected;
  const tax = sample.result.tax;
  assert.equal(tax.status, "complete");
  const charge = tax.lines.find(l => l.id === program);
  assert.ok(charge?.amount);
  tax.lines = tax.lines.filter(l => l.id !== program);
  tax.netYearlyTax -= charge.amount;
  assert.equal(blocker()?.check, "acceptance");
});

test("an exclusion requires a substantive reason and an existing publisher source", () => {
  for (const reason of ["", "  \t  "]) {
    assert.throws(() => validateExclusions({ program: [reason, "p4-w-wy-refund-form.txt"] }), /reason/);
  }
  assert.throws(() => validateExclusions({ program: ["PE omits this refund.", " "] }), /source/);
});

test("the Texas sales worksheet rejects the adjacent IRS cell even with a recaptured oracle", () => {
  const id = "TX/single/renter";
  const sample = launchCase("TX", "renter");
  const oracleRow = base.oracle.get(id);
  const sheetRow = base.hand.get(id);
  assert.ok(sample && oracleRow && sheetRow);
  const row = { ...oracleRow };
  const sheet = { ...sheetRow };
  // $60,000 - $1,672 = $58,328. The one-person IRS cell is $721; at $60,000 it becomes $768.
  const expected = (721 * 8.2) / 6.25;
  assert.equal(sheet.sales, expected.toFixed(4));
  const compare = () => {
    const run = comparisons(new Map([[id, row]]), new Map([[id, sheet]]), [sample], base.supplement).next().value;
    assert.ok(run);
    return run;
  };
  assert.ok(acceptsRun(compare()));
  const tax = sample.result.tax;
  assert.equal(tax.status, "complete");
  const sales = tax.lines.find(l => l.id === "sales");
  assert.ok(sales?.amount);
  const wrong = (768 * 8.2) / 6.25;
  tax.netYearlyTax += wrong - sales.amount;
  sales.amount = sample.input.salesTax = wrong;
  sample.input.spending = (768 * 100) / 6.25;
  row.state_and_local_sales_or_income_tax = String(wrong);
  row.digest = sample.digest = createHash("sha256").update(JSON.stringify(sample.input)).digest("hex");
  const run = compare();
  assert.equal(run.handDelta?.toFixed(2), "61.66");
  assert.equal(score(run), "within");
  assert.equal(acceptsRun(run), false);
});

test("Albany needs independent statewide lines and a signed total; local discrepancies count once", t => {
  const id = "NY/single/renter";
  const sample = launchCase("NY", "renter");
  const oracleRow = base.oracle.get(id);
  assert.ok(sample && oracleRow);
  const row = { ...oracleRow };
  // Stage one Northeast worksheet. IRS $458 cell and fuel worksheet.
  // Hand return (#1180): $58,328 AGI less $8,000. NYC $1,813 + 3.876% x $328 = $1,826, less the $63 and
  // $108 school credits. Yonkers is 16.75% of the $2,553 state tax = $428.
  const defaultCity = (8584629 * (1826 - 63 - 108) + 212603 * 428) / 20002427;
  const gallons = (8823.500946 * 1.609344 * 9) / 100 / 3.785411784;
  const sheet: Record<string, string> = {
    sales: String((458 * 8.54) / 4),
    property: "0",
    federal_gasoline: String(gallons * 0.184),
    state_gasoline: String(gallons * (0.2385 + 0.1375 / 42)),
    "county-income": "0",
    "city-income": "0",
    "default-county-income": "0",
    "default-city-income": String(defaultCity),
    // The standard deductions apply in both places. The local charge has no effect on either income tax.
    "default-federal-income": row.income_tax,
    "default-state-income": row.state_income_tax,
    "default-local-refund": "0",
  };
  handStates.add("NY");
  t.after(() => {
    handStates.delete("NY");
  });
  const compare = (cells = sheet) => {
    const run = comparisons(new Map([[id, row]]), new Map([[id, cells]]), [sample], base.supplement).next().value;
    assert.ok(run);
    return run;
  };
  assert.equal(defaultCity.toFixed(2), "714.84");
  assert.ok(acceptsRun(compare()));
  for (const field of Object.keys(sheet).filter(k => k.startsWith("default-"))) {
    assert.ok(!acceptsRun(compare({ ...sheet, [field]: "" })), field);
  }
  assert.ok(!acceptsRun(compare({ ...sheet, "default-city-income": "0" })));
  assert.ok(
    !acceptsRun(compare({ ...sheet, "default-county-income": String(defaultCity), "default-city-income": "0" })),
  );
  const small = { ...sheet, "default-city-income": String(defaultCity - 10) };
  assert.ok(acceptsRun(compare(small)));
  assert.ok(!acceptsRun(compare({ ...small, sales: String(Number(sheet.sales) - 10) })));
  row.local_income_tax_before_refundable_credits = "10";
  const peOnly = compare();
  assert.equal(peOnly.local, -10);
  assert.equal(peOnly.handDelta?.toFixed(2), "0.00");
  assert.ok(acceptsRun(peOnly));
  // Raising the aligned levy changes both local component comparisons and the actual signed total by $10.
  row.local_income_tax_before_refundable_credits = "0";
  const tax = sample.result.tax;
  assert.equal(tax.status, "complete");
  const city = tax.lines.find(l => l.id === "city-income");
  assert.ok(city);
  city.amount = 10;
  tax.netYearlyTax += 10;
  const both = compare();
  assert.equal(both.local, 10);
  assert.ok(both.handComponents.includes(10));
  assert.ok(acceptsRun(both));
});

test("material component differences survive offsetting taxes and hand expectations", () => {
  const pass = {
    complete: true,
    delta: -15,
    handDelta: 0,
    handComponents: [0],
    worksheetTotals: [],
    federal: 0,
    stateTax: -15,
    local: 0,
    localWage: 0,
    occupational: 0,
    localRefund: 0,
    payroll: 0,
    federalRefund: 0,
    stateRefund: 0,
    federalBeforeRefund: 0,
    stateBeforeRefund: 0,
    federalEitc: 0,
    programCredit: 0,
    socialSecurity: 0,
    medicare: 0,
    additionalMedicare: 0,
    statePayrollTax: 0,
    worstPayrollProgram: 0,
  };
  assert.ok(acceptsRun(pass));
  for (const variation of [
    { complete: false },
    { handDelta: undefined },
    { delta: 16, handDelta: -2 },
    { delta: -9, handDelta: -9 },
    { delta: NaN },
    { delta: 12.71, federal: -448.99, stateTax: 461.7 },
    { statePayrollTax: 0, worstPayrollProgram: 16 },
    { handComponents: [-16, 16] },
  ])
    assert.ok(!acceptsRun({ ...pass, ...variation }));
});
