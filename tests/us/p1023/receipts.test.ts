import assert from "node:assert/strict";
import test from "node:test";
import { controlProfiles } from "../../../scripts/us/acceptance/cases.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const profile = loadProfiles(2026).profiles.find(p => p.id === "single-eitc");
const ok = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK") };
const comparison = {
  ...year,
  jurisdictions: year.jurisdictions.filter(j => ["US-OH", "US-OK"].includes(j.jurisdiction)),
};
const credits = createStateCreditCalculator({ federalData: year.federal });
const relief = "credit:ok-sales-relief:applied";

test("the eight 538-S controls carry zero payments only into Oklahoma home and comparison returns", () => {
  const names = ["single-eitc", "hoh-eitc-two-children", "hoh-child-care", "mfj-eitc-two-children"];
  for (const launch of [controlProfiles(), loadProfiles(2026)]) {
    const seen: string[] = [];
    for (const p of launch.profiles) {
      for (const tenure of p.tenures) {
        const expected = names.includes(p.id) ? { federal: 0, oklahoma: 0 } : undefined;
        const home = profileScenario(p, tenure, "US-OK");
        const away = profileScenario(p, tenure, "US-OH", "US-OK");
        assert.deepEqual(home.filingUnit.okEitcReceived, expected);
        assert.deepEqual(away.filingUnit.okEitcReceived, expected);
        assert.equal(profileScenario(p, tenure, "US-OH").filingUnit.okEitcReceived, undefined);
        if (expected) seen.push(`${p.id}/${tenure}`);
      }
    }
    assert.deepEqual(seen.sort(), names.flatMap(id => [`${id}/owner`, `${id}/renter`]).sort());
  }
});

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
