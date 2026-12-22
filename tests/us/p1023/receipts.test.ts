import assert from "node:assert/strict";
import test from "node:test";
import { controlProfiles } from "../../../scripts/us/acceptance/cases.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./review.json" with { type: "json" };

const profile = loadProfiles(2026).profiles.find(p => p.id === "single-eitc");
const ok = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK") };
const comparison = {
  ...year,
  jurisdictions: year.jurisdictions.filter(j => ["US-OH", "US-OK"].includes(j.jurisdiction)),
};
const credits = createStateCreditCalculator({ federalData: year.federal });
const relief = "credit:ok-sales-relief:applied";

test("538-S keeps the ten zero controls and applies reviewed payments only to Oklahoma returns", () => {
  // The three EITC profiles received the prior federal maximum in both tenures (#738, p736-ok.md).
  const payments = new Map([
    ["single-eitc", 649],
    ["hoh-one-child", 0],
    ["hoh-eitc-two-children", 7152],
    ["hoh-child-care", 0],
    ["mfj-eitc-two-children", 7152],
  ]);
  const controls = controlProfiles();
  for (const launch of [controls, loadProfiles(2026)]) {
    const seen: string[] = [];
    for (const p of launch.profiles) {
      for (const tenure of p.tenures) {
        const payment = payments.get(p.id);
        const expected =
          payment === undefined ? undefined : { federal: launch === controls ? 0 : payment, oklahoma: 0 };
        const home = profileScenario(p, tenure, "US-OK");
        const away = profileScenario(p, tenure, "US-OH", "US-OK");
        assert.deepEqual(home.filingUnit.okEitcReceived, expected);
        assert.deepEqual(away.filingUnit.okEitcReceived, expected);
        assert.equal(profileScenario(p, tenure, "US-OH").filingUnit.okEitcReceived, undefined);
        if (expected) seen.push(`${p.id}/${tenure}`);
      }
    }
    assert.deepEqual(seen.sort(), [...payments.keys()].flatMap(id => [`${id}/owner`, `${id}/renter`]).sort());
  }
});

test("the shared traditional deferral edit confirms an ordinary 538-S claim only on the edited return", () => {
  const launch = loadProfiles(2026);
  const single = launch.profiles.find(p => p.id === "single");
  const edit = launch.editableInputs.edits.find(e => e.id === "traditional-401k");
  assert.ok(single && edit);
  for (const tenure of single.tenures) {
    const base = profileScenario(single, tenure, "US-OK");
    const s = editedScenario(base, edit);
    assert.ok(!("invalid" in s));
    assert.equal(base.filingUnit.okSalesClaim, undefined);
    assert.equal(s.filingUnit.okSalesClaim, "ordinary");
    assert.equal(complete(s, ok).line(relief), 0);
    delete s.filingUnit.okSalesClaim;
    assert.ok(incomplete(s, ok).some(g => g.path === "okSalesClaim"));
  }
});

// These controls exceed the ordinary limit but could qualify under Step 3.
const ordinaryClaims = new Set([
  "prior federal maximum",
  "known federal alone over",
  "net at half",
  "support and known state alone over",
  "support and prior federal maximum",
  "support alone over",
]);
for (const row of golden) {
  test(`538-S line 9, ${row.name}`, () => {
    assert.ok(profile);
    for (const home of ["US-OK", "US-OH"] as const) {
      for (const tenure of ["owner", "renter"] as const) {
        const s = profileScenario(profile, tenure, home, "US-OK");
        // Retain the blank controls even after publication stages explicit histories.
        delete s.filingUnit.okSalesClaim;
        delete s.filingUnit.okOtherReceipts;
        delete s.filingUnit.okEitcReceived;
        if (row.support) {
          s.filingUnit.adults[0].annualHealthPremium = 0;
          s.filingUnit.okOtherReceipts = row.support;
        }
        if (row.received) s.filingUnit.okEitcReceived = row.received;
        if (ordinaryClaims.has(row.name)) {
          const pending = calculateHousehold(s, home === "US-OK" ? ok : comparison).results.find(
            r => r.jurisdiction === "US-OK",
          );
          assert.ok(pending);
          assert.equal(pending.tax.netYearlyTax, null);
          assert.equal(pending.tax.eligibleForRanking, false);
          assert.equal(pending.incomeTax.status, "incomplete");
          assert.ok(pending.incomeTax.gaps.some(g => g.path === "okSalesClaim"));
          s.filingUnit.okSalesClaim = "ordinary";
        }
        const bar = calculateHousehold(s, home === "US-OK" ? ok : comparison).results.find(
          r => r.jurisdiction === "US-OK",
        );
        assert.ok(bar);
        if (row.gap) {
          assert.equal(bar.tax.netYearlyTax, null);
          assert.equal(bar.tax.eligibleForRanking, false);
          assert.equal(bar.incomeTax.status, "incomplete");
          assert.ok(bar.incomeTax.gaps.some(g => g.path === row.gap && g.reason.includes("#738")));
        } else {
          assert.equal(bar.incomeTax.status, "complete");
          assert.equal(bar.tax.status, "complete");
          const state = bar.incomeTax.value.stateTaxes[0];
          assert.equal(state.returnLines[relief], row.relief);
          assert.equal(state.netIncomeTax, row.state);
          if (home === "US-OK" && row[tenure] !== undefined)
            assert.equal(bar.tax.netYearlyTax.toFixed(2), row[tenure].toFixed(2));
        }
      }
    }
  });

  test(`filed 538-S with a current federal award, ${row.name}`, () => {
    const filed = input(
      {
        id: row.name,
        jurisdiction: "US-OK",
        tenure: "renter",
        wages: [15000],
        premium: row.support ? 0 : 1672,
        income: row.support ? 15000 : 13328,
        federalEitc: row.support ? 345 : 475,
        tax: row.support ? 131 : 66,
        net: 0,
        expected: {},
      },
      year,
    );
    filed.filingUnit.okOtherReceipts = row.support;
    filed.filingUnit.okEitcReceived = row.received;
    if (ordinaryClaims.has(row.name)) {
      const pending = credits(filed);
      assert.equal(pending.status, "incomplete");
      assert.equal(pending.gaps[0].path, "okSalesClaim");
      filed.filingUnit.okSalesClaim = "ordinary";
    }
    const result = credits(filed);
    if (row.gap) {
      assert.equal(result.status, "incomplete");
      assert.equal(result.gaps[0].path, row.gap);
    } else {
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines[relief], row.relief);
      assert.equal(result.value.netIncomeTax, row.state);
    }
  });
}

for (const row of review) {
  test(`538-S combined exposure, ${row.name}`, () => {
    const s = household("US-OK", { wages: [row.wages] });
    const filed = input(
      { id: row.name, jurisdiction: "US-OK", tenure: "renter", income: row.wages, tax: row.tax, net: 0, expected: {} },
      year,
    );
    const unit = s.filingUnit;
    filed.filingUnit = unit;
    if (row.launch) {
      s.seniorResidence = "launch-2026";
      filed.jurisdictionInputs.okLaunchClaims = true;
    } else {
      unit.okOtherReceipts = 0;
      unit.okEitcReceived = row.received;
    }
    function gap(path: string) {
      const result = credits(filed);
      assert.equal(result.status, "incomplete");
      assert.equal(result.gaps[0].path, path);
      assert.ok(incomplete(s, ok).some(g => g.path === path));
    }
    function settled(expected: typeof row.zero) {
      const result = credits(filed);
      assert.equal(result.status, "complete");
      assert.equal(result.value.returnLines[relief], expected.relief);
      assert.equal(result.value.netIncomeTax, expected.state);
      const home = complete(s, ok);
      assert.equal(home.line(relief), expected.relief);
      assert.equal(home.tax("state-income"), expected.state);
      near(home.bar.tax.netYearlyTax, expected.annual, row.name);
    }
    gap(row.gap);
    if (row.launch) {
      // A January 1 birthday can affect federal age without meeting Step 3 on December 31.
      const adult = unit.adults[0];
      adult.age = 64;
      adult.januaryFirstBirthday = true;
      unit.okSalesClaim = "ordinary";
      unit.okOtherReceipts = 0;
      gap("okEitcReceived");
      adult.age = 40;
      delete adult.januaryFirstBirthday;
      delete unit.okSalesClaim;
      delete unit.okOtherReceipts;
    } else {
      unit.okEitcReceived = { federal: 1.49 };
      gap("okSalesClaim");
      unit.okEitcReceived = { federal: 1.5 };
      settled(row.paid);
      unit.okEitcReceived = row.received;
      unit.okSalesClaim = "ordinary";
      settled(row.paid);
      unit.okSalesClaim = "excluded";
      settled(row.paid);
      unit.okSalesClaim = "disability";
      gap("okEitcReceived");
    }
    unit.okEitcReceived = { federal: 0, oklahoma: 0 };
    settled(row.zero);
    unit.okEitcReceived = { federal: 150, oklahoma: 0 };
    if (row.launch) {
      gap("okSalesClaim");
      unit.okSalesClaim = "ordinary";
    }
    settled(row.paid);
  });
}

test("a 511-EIC election cannot supply a missing Oklahoma payment or override zero", () => {
  const s = household("US-OK", { status: "head-of-household", wages: [50000], dependents: [child(8), child(10)] });
  s.filingUnit.okPriorYearEic = { earnedIncome: 20000, agi: 20000 };
  s.filingUnit.okEitcReceived = { federal: 0 };
  assert.ok(incomplete(s, ok).some(g => g.path === "okEitcReceived"));
  for (const [oklahoma, award] of [
    [0, 120],
    [1, 0],
  ]) {
    s.filingUnit.okEitcReceived = { federal: 0, oklahoma };
    const result = complete(s, ok);
    assert.equal(result.credit("ok-eitc"), 289);
    assert.equal(result.line(relief), award);
  }
});
