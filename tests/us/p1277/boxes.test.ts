import assert from "node:assert/strict";
import test from "node:test";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft, linkedDraft, openedScenario } from "../../../src/us/ui/wages/draft.ts";

test("an Indiana rate supersedes a linked county until cleared", () => {
  const data = productionYear(2026);
  const view = viewSchema.parse({});
  const s = household([70000], [35], []);
  s.home = "US-IN";
  s.tenure = "renter";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 3000, qualifyingRentMonths: 1 };
  s.homeOverrides = { home: s.home, year: 2026, inCountyFips: "057" };

  function reopen(scenario: UsScenario) {
    const { hash } = acceptDraft({ scenario, defaults: [] });
    const restored = readUsDraft(new URLSearchParams(hash.slice(1)));
    assert.ok(restored);
    return openedScenario(linkedDraft(restored, hash).scenario);
  }
  function total(scenario: UsScenario, charge: number) {
    const { home } = topicEstimate({ scenario }, data, ["US-DC"]);
    assert.equal(home.status, "available");
    assert.equal(home.tax.status, "complete");
    assert.equal(home.tax.lines.find(l => l.id === "county-income")?.amount, charge);
    return home.tax.netYearlyTax;
  }

  // CT-40 county 057 uses ($70,000 − $3,000 rent − $1,000 exemption) × 1.1%.
  let current = reopen(s);
  const linked = total(current, 726);
  const key = "countyEffectivePercentOfGross";
  for (const [text, charge] of [
    ["1.25", 875],
    ["0", 0],
    ["", 726],
  ] as const) {
    applyTopicPending("Household", current, view, new Map([[key, text]]));
    current = reopen(current);
    assert.equal(current.homeOverrides?.inCountyFips, "057");
    assert.equal(current.homeOverrides?.[key], text ? Number(text) : undefined);
    assert.equal(total(current, charge), linked - 726 + charge);
  }
});
