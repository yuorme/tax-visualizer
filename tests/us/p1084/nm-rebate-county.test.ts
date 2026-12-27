import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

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

function owner(home: UsScenario["home"] = "US-NM") {
  const s = changeHome(defaultUsScenario(), home);
  s.filingUnit.adults[0].grossAnnualWages = 19000;
  applyTopicPending(
    "Household",
    s,
    viewSchema.parse({ destination: home === "US-NJ" ? "US-NM" : undefined }),
    new Map([
      ["premium-1", "0"],
      ["nmCoveredQuarters-1", "4"],
    ]),
  );
  return s;
}

function countyVisible(scenario: UsScenario, view = viewSchema.parse({})) {
  const estimate = topicEstimate({ scenario, destination: view.destination }, data);
  return fieldsFor("Home", scenario, view, estimate).some(f => f.id === "nmRebateCounty");
}

test("RC-7 Los Alamos example applies the rebate once when the owner enters the bill after choosing Yes", () => {
  const scenario = owner();
  const view = viewSchema.parse({ advanced: ["Home"] });
  const edit = (key: string, value: string) => applyTopicPending("Home", scenario, view, new Map([[key, value]]));
  const total = () => nmColumn(topicEstimate({ scenario }, data), false).netYearlyTax?.toFixed(4);
  edit("nmPitRcIncome", "0");
  edit("nmRebateCounty", "true");
  edit("annualPropertyBill", "800");
  // RC-7 Table 3 and lines 18a–c. $800 × 45% = $360, limited to $350.
  assert.equal(total(), "2845.6552");
  edit("nmRebateCounty", "false");
  assert.equal(total(), "3195.6552");
  edit("nmRebateCounty", "true");
  edit("relief", "true");
  assert.equal(total(), "3195.6552");
  assert.equal(countyVisible(scenario), false);
  edit("annualPropertyBill", "801");
  assert.equal(scenario.homeOverrides?.propertyReliefAlreadyIncluded, true);
  edit("relief", "");
  assert.equal(total(), "2846.6552");
  assert.ok(countyVisible(scenario));
});

test("A senior enters the bill after valuation relief and can still claim line 18c", () => {
  const scenario = owner();
  scenario.filingUnit.adults[0].age = 65;
  const view = viewSchema.parse({});
  applyTopicPending(
    "Home",
    scenario,
    view,
    new Map([
      ["annualPropertyBill", "800"],
      ["nmPensionBasis", "0"],
      ["nmPitRcIncome", "0"],
    ]),
  );
  assert.equal(scenario.homeOverrides?.propertyReliefAlreadyIncluded, undefined);
  assert.ok(countyVisible(scenario));
  applyTopicPending("Home", scenario, view, new Map([["relief", "true"]]));
  assert.ok(countyVisible(scenario));
});

test("The county question follows Section 125 wages and excludes a claimable filer", () => {
  const scenario = owner();
  const adult = scenario.filingUnit.adults[0];
  adult.grossAnnualWages = 24001;
  adult.annualHealthPremium = 1;
  adult.healthPremiumTreatment = "after-tax";
  assert.equal(countyVisible(scenario), false);
  adult.healthPremiumTreatment = "section125";
  assert.ok(countyVisible(scenario));
  adult.claimableAsDependent = true;
  assert.equal(countyVisible(scenario), false);
});

test("A small line 18c award remains editable with a weighted default", () => {
  const scenario = owner();
  const view = viewSchema.parse({});
  const edit = (key: string, value: string) => applyTopicPending("Home", scenario, view, new Map([[key, value]]));
  edit("nmPitRcIncome", "5000");
  // At $24,000, $1 × 35% rounds to zero and $2 × 35% rounds to $1.
  edit("annualPropertyBill", "1");
  assert.equal(countyVisible(scenario), false);
  edit("annualPropertyBill", "2");
  assert.ok(countyVisible(scenario));
  const before = nmColumn(topicEstimate({ scenario }, data), false);
  assert.equal(before.status, "complete");
  edit("nmRebateCounty", "true");
  const after = nmColumn(topicEstimate({ scenario }, data), false);
  assert.equal(after.status, "complete");
  assert.equal((before.netYearlyTax - after.netYearlyTax).toFixed(4), "0.4952");
  edit("nmRebateCounty", "Taos");
  const outside = nmColumn(topicEstimate({ scenario }, data), false);
  assert.equal(outside.status, "complete");
  assert.equal((outside.netYearlyTax - after.netYearlyTax).toFixed(4), "1.0000");
});

test("Choosing Yes before entering PIT-RC receipts prompts for other income, including zero", () => {
  const scenario = owner();
  applyTopicPending("Home", scenario, viewSchema.parse({}), new Map([["nmRebateCounty", "true"]]));
  const tax = nmColumn(topicEstimate({ scenario }, data), false);
  assert.equal(tax.status, "incomplete");
  const gap = tax.gaps.find(
    g => g.path === "nmPitRc.additionalHouseholdIncome" || g.reason.includes("nmPitRc.additionalHouseholdIncome"),
  );
  assert.ok(gap, JSON.stringify(tax.gaps));
  assert.match(gap.reason, /other PIT-RC household income, including zero/i);
  assert.doesNotMatch(gap.reason, /914/);
});

for (const besideNj of [false, true]) {
  const home: UsScenario["home"] = besideNj ? "US-NJ" : "US-NM";
  const view = viewSchema.parse({
    destination: besideNj ? "US-NM" : undefined,
    advanced: ["Household", "Home", "Dependent care"],
  });
  const label = besideNj ? "beside NJ" : "at home";

  test(`NM county choice tracks modified income and the NM bill (${label})`, () => {
    const scenario = owner(home);
    const edit = (key: string, value: string) => applyTopicPending("Home", scenario, view, new Map([[key, value]]));
    const visible = () => countyVisible(scenario, view);
    edit("annualPropertyBill", besideNj ? "0" : "800");
    edit("nmPitRcIncome", "5000");
    assert.ok(visible());
    for (const answer of ["false", "true"]) {
      edit("nmRebateCounty", answer);
      assert.ok(visible());
      edit("nmPitRcIncome", "5001");
      assert.equal(visible(), false);
      edit("nmPitRcIncome", "5000");
      assert.ok(visible());
    }
    edit("homeValue", "0");
    if (!besideNj) {
      assert.ok(visible());
      edit("annualPropertyBill", "0");
    }
    assert.equal(visible(), false);
  });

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

      const estimate = topicEstimate({ scenario, destination: view.destination }, data);
      const homeFields = fieldsFor("Home", scenario, view, estimate);
      assert.ok(homeFields.some(f => f.id === "nmRebateCounty"));
      assert.ok(homeFields.some(f => f.id === "nmPitRcIncome"));

      const before = nmColumn(estimate, besideNj);
      assert.equal(before.status, "complete");
      const reviewed = {
        "single-eitc": [2669.74, 3914.13],
        "hoh-eitc-two-children": [-8107.14, -6891.64],
        "mfj-eitc-two-children": [-8742.46, -7663.39],
      };
      assert.equal(before.netYearlyTax.toFixed(2), reviewed[profileId][Number(besideNj)].toFixed(2));

      if (!besideNj) {
        const comparison = topicEstimate({ scenario, destination: "US-NJ" }, data);
        assert.equal(nmColumn(comparison, false).netYearlyTax, before.netYearlyTax);
        // Match the NM-home household quantities in the reverse column. The NJ defaults above differ.
        const shared = changeHome(structuredClone(scenario), "US-NJ");
        const spendingCell = { "single-eitc": 366, "hoh-eitc-two-children": 444, "mfj-eitc-two-children": 650 };
        shared.household = {
          homeValue: 293400,
          annualMiles: 15208.06454 * shared.filingUnit.adults.length,
          annualTaxableSpending: spendingCell[profileId] / 0.0488,
        };
        const reverse = topicEstimate({ scenario: shared, destination: "US-NM" }, data);
        assert.equal(nmColumn(reverse, true).netYearlyTax?.toFixed(2), reviewed[profileId][0].toFixed(2));
      }

      // Retain the two legacy endpoints and verify the blank is the weighted award between them.
      const totals: Record<"false" | "true", number> = { false: Number.NaN, true: Number.NaN };
      for (const answer of ["false", "true"] as const) {
        applyTopicPending("Home", scenario, view, new Map([["nmRebateCounty", answer]]));
        assert.equal(scenario.filingUnit.nmRebateCounty, answer === "true");
        const tax = nmColumn(topicEstimate({ scenario, destination: view.destination }, data), besideNj);
        assert.equal(tax.status, "complete");
        assert.notEqual(tax.netYearlyTax, null);
        totals[answer] = tax.netYearlyTax;
      }

      assert.equal((totals.false - before.netYearlyTax).toFixed(4), "176.6890");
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
