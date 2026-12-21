import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
const profiles = loadProfiles(2026).profiles;
const eitcIds = ["single-eitc", "hoh-eitc-two-children", "mfj-eitc-two-children"] as const;

function buildFromDefault(profileId: (typeof eitcIds)[number], home: UsScenario["home"], tenure: UsScenario["tenure"]) {
  const profile = profiles.find(p => p.id === profileId);
  assert.ok(profile, profileId);
  const scenario = changeHome(defaultUsScenario(), home);
  scenario.tenure = tenure;
  scenario.filingUnit = structuredClone(profile.filingUnit);
  return scenario;
}

function nmColumn(estimate: TopicEstimate, besideNj: boolean) {
  const column = besideNj ? estimate.destination : estimate.home;
  assert.ok(column);
  assert.equal(column.status, "available");
  return column.tax;
}

for (const besideNj of [false, true]) {
  const home: UsScenario["home"] = besideNj ? "US-NJ" : "US-NM";
  const view = viewSchema.parse({
    destination: besideNj ? "US-NM" : undefined,
    advanced: ["Household", "Home", "Dependent care"],
  });
  const label = besideNj ? "beside NJ" : "at home";

  for (const profileId of eitcIds) {
    test(`${profileId} NM owner (${label}) answers nmRebateCounty via Home editor`, () => {
      const scenario = buildFromDefault(profileId, home, "owner");

      // Answer covered quarters in Household, and confirm no PIT-CG days and $0 other PIT-RC receipts.
      applyTopicPending("Household", scenario, view, new Map([["nmCoveredQuarters-1", "4"]]));
      applyTopicPending(
        "Dependent care",
        scenario,
        view,
        new Map([
          ["nmCareClaim", "none"],
          ["nmPitRcIncome", "0"],
        ]),
      );

      // Before answering nmRebateCounty, the county choice is offered in Home and NM withholds a total without #914.
      const homeFields = fieldsFor("Home", scenario, view);
      assert.ok(homeFields.some(f => f.id === "nmRebateCounty"));
      assert.ok(homeFields.some(f => f.id === "nmPitRcIncome"));

      const before = nmColumn(topicEstimate({ scenario, destination: view.destination }, data), besideNj);
      assert.equal(before.status, "incomplete");
      assert.equal(before.netYearlyTax, null);
      assert.ok(
        before.gaps.some(
          g => (g.path === "nmRebateCounty" || g.reason.includes("nmRebateCounty")) && !g.reason.includes("914"),
        ),
        JSON.stringify(before.gaps),
      );

      // Answer No, then Yes, through the Home topic editor.
      const totals: Record<"false" | "true", number> = { false: Number.NaN, true: Number.NaN };
      for (const answer of ["false", "true"] as const) {
        applyTopicPending("Home", scenario, view, new Map([["nmRebateCounty", answer]]));
        assert.equal(scenario.filingUnit.nmRebateCounty, answer === "true");
        const tax = nmColumn(topicEstimate({ scenario, destination: view.destination }, data), besideNj);
        assert.equal(tax.status, "complete");
        assert.notEqual(tax.netYearlyTax, null);
        totals[answer] = tax.netYearlyTax;
      }

      // Participating counties give the $350 PIT-RC RC-7 cap below non-participating counties.
      assert.equal((totals.false - totals.true).toFixed(4), "350.0000");
      if (!besideNj && profileId === "mfj-eitc-two-children") {
        assert.equal(totals.false.toFixed(4), "-8565.7680");
        assert.equal(totals.true.toFixed(4), "-8915.7680");
      }
    });
  }

  test(`working-age NM renter (${label}) does not show nmRebateCounty in Home`, () => {
    const scenario = buildFromDefault("single-eitc", home, "renter");
    const homeFields = fieldsFor("Home", scenario, view);
    assert.ok(!homeFields.some(f => f.id === "nmRebateCounty"));
  });

  test(`unanswered PIT-CG message (${label}) does not cite closed #914`, () => {
    const scenario = buildFromDefault("mfj-eitc-two-children", home, "owner");
    applyTopicPending("Household", scenario, view, new Map([["nmCoveredQuarters-1", "4"]]));
    applyTopicPending(
      "Home",
      scenario,
      view,
      new Map([
        ["nmPitRcIncome", "0"],
        ["nmRebateCounty", "false"],
      ]),
    );
    const tax = nmColumn(topicEstimate({ scenario, destination: view.destination }, data), besideNj);
    assert.equal(tax.status, "incomplete");
    assert.ok(tax.gaps.length > 0);
    for (const gap of tax.gaps) assert.ok(!gap.reason.includes("914"), gap.reason);
  });
}
