import assert from "node:assert/strict";
import test from "node:test";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = productionYear(2026);
const view = viewSchema.parse({});
function reopen(s: UsScenario) {
  const restored = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(restored);
  return restored;
}
function result(scenario: UsScenario) {
  const e = topicEstimate({ scenario }, data, ["US-DC"]);
  assert.equal(e.home.status, "available");
  const { tax } = e.home;
  assert.equal(tax.status, "complete");
  return {
    total: tax.netYearlyTax,
    amount: (id: string) => tax.lines.find(l => l.id === id)?.amount,
    box(topic: Topic, id: string) {
      const field = fieldsFor(topic, scenario, view, e).find(f => f.id === id);
      assert.ok(field?.set);
      return {
        entry: field.entry,
        beside: field.beside,
        enter(text = field.entry) {
          const copy = structuredClone(scenario);
          applyTopicPending(topic, copy, view, new Map([[id, text]]));
          return reopen(copy);
        },
      };
    },
  };
}

test("Michigan names the city charge beside the empty override", () => {
  const s = household([18409], [73], [5]);
  s.home = "US-MI";
  s.filingUnit.filingStatus = "head-of-household";
  s.household = { homeValue: 544562, annualMortgageInterest: 7311 };
  s.filingUnit.dependentCare = { persons: [{ personId: "child-1", ageAtCare: 5, netExpenses: 3000 }] };
  const before = result(s);
  const box = before.box("Household", "cityEffectivePercentOfGross");
  assert.equal(box.beside, "Estimated annual tax $22.58");
  assert.equal(box.entry, "");
  assert.equal(before.total.toFixed(2), "1543.61");
  assert.equal(result(box.enter("0")).total.toFixed(2), "1521.02");
});

test("Hawaii preserves a fractional premium for either payer", () => {
  for (const wages of [[50001], [0, 50001]]) {
    const s = household(
      wages,
      wages.map(() => 35),
      [],
    );
    s.home = "US-HI";
    const blank = result(s);
    const box = blank.box("Household", `premium-${wages.length}`);
    // p781-hi-phc: 1.5% of $50,001 plus the family increment when married.
    const premium = 750.015 + (wages.length === 2 ? 7471 - 1672 : 0);
    assert.equal(box.entry, "");
    assert.equal(box.beside, `Assumed $${premium}`);
    const typed = box.enter(String(premium));
    assert.equal(typed.filingUnit.adults.at(-1)?.annualHealthPremium, premium);
    assert.equal(result(typed).total, blank.total);
    assert.equal(box.enter("0").filingUnit.adults.at(-1)?.annualHealthPremium, 0);
  }
});

test("the Indiana rate supersedes a saved county until cleared", () => {
  const s = household([70000], [35], []);
  s.home = "US-IN";
  s.tenure = "renter";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 3000, qualifyingRentMonths: 1 };
  s.homeOverrides = { home: s.home, year: 2026, inCountyFips: "057" };
  const linked = result(reopen(s));
  // CT-40 Hamilton: ($70,000 - $3,000 rent - $1,000 exemption) × 1.1%.
  assert.equal(linked.amount("county-income"), 726);
  let current = linked;
  for (const [text, charge] of [
    ["1.25", 875],
    ["0", 0],
    ["", 726],
  ] as const) {
    const saved = current.box("Household", "countyEffectivePercentOfGross").enter(text);
    assert.equal(saved.homeOverrides?.inCountyFips, "057");
    assert.equal(saved.homeOverrides?.countyEffectivePercentOfGross, text ? Number(text) : undefined);
    current = result(saved);
    assert.equal(current.amount("county-income"), charge);
    assert.equal(current.total, linked.total - 726 + charge);
  }
});
