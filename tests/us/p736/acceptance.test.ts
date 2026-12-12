import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  comparisons,
  differenceFields,
  evidencedJurisdictions,
  readTable,
  outcome as score,
  validateExclusions,
} from "../../../scripts/us/acceptance/compare.ts";
import { handStates, oracleLimitations } from "../../../scripts/us/acceptance/scope.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { acceptanceBlocker } from "../../../src/us/publication/status.ts";

test("each home is priced against its pinned signed liabilities and first-wave hand worksheets", () => {
  const inventory = readTable("triage");
  const launch = loadProfiles(2026);
  const results = [...comparisons()];
  const worksheets = readTable("hand");
  for (const result of results) {
    assert.equal(worksheets.has(result.id), handStates.has(result.state), result.id);
    const saved = inventory.get(result.id);
    assert.ok(saved, result.id);
    inventory.delete(result.id);
    const outcome = score(result);
    assert.ok(!result.complete || Number.isFinite(result.delta), result.id);
    assert.equal(saved.outcome, outcome, result.id);
    assert.equal(saved.gaps, result.gaps, result.id);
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
    if (result.complete || result.state !== "NH") {
      assert.equal(result.handDelta !== undefined, handStates.has(result.state));
    }
    if (result.complete && result.handDelta !== undefined) {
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
  assert.equal(byId.get("AL/single-high-itemizing/renter")?.delta.toFixed(2), "-17.77");
  assert.equal(inventory.size, 0, "unexpected triage rows");
  const requiredKeys = jurisdictionSchema.options.flatMap(code =>
    launch.profiles.flatMap(p => p.tenures.map(t => [code.slice(3), p.id, t].join("/"))),
  );
  assert.deepEqual(results.map(r => r.id).sort(), requiredKeys.sort());
  assert.deepEqual(
    [...evidencedJurisdictions(launch, results)].sort(),
    [...launch.acceptance.verifiedJurisdictions].sort(),
  );
});

test("a declared jurisdiction retains the acceptance blocker if its oracle row is deleted", () => {
  const launch = loadProfiles(2026);
  const sample = launchCases().next().value;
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
    const oracle = readTable("policyengine").get(id);
    const hand = readTable("hand").get(id);
    assert.ok(oracle && hand);
    if (missingHandField) delete hand[missingHandField];
    const runs = comparisons(new Map(missing ? [] : [[id, oracle]]), new Map([[id, hand]]), [sample].values());
    return evidencedJurisdictions(declaration, runs);
  };
  assert.equal(acceptanceBlocker(declaration, code, evidence(false)), undefined);
  assert.equal(acceptanceBlocker(declaration, code, evidence(true))?.check, "acceptance");
  assert.equal(
    acceptanceBlocker(declaration, code, evidence(false, "ak-other-employee-programs-zero"))?.check,
    "acceptance",
  );
});

function washingtonSingleOwner() {
  for (const run of launchCases()) {
    if (run.input.state === "WA" && run.input.profile === "single" && run.input.tenure === "owner") return run;
  }
}

test("Washington retains its acceptance blocker when the workers’ compensation line or cell is missing", () => {
  const sample = washingtonSingleOwner();
  assert.ok(sample);
  const launch = loadProfiles(2026);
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
  const oracle = readTable("policyengine").get(id);
  const sheet = readTable("hand").get(id);
  assert.ok(oracle && sheet);
  assert.equal(Number(sheet[program]).toFixed(2), "209.46");
  const blocker = () => {
    const runs = comparisons(new Map([[id, oracle]]), new Map([[id, sheet]]), [sample]);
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

test("material component differences survive offsetting taxes and hand expectations", () => {
  const pass = {
    complete: true,
    delta: -15,
    handDelta: 0,
    handComponents: [0],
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
