import assert from "node:assert/strict";
import test from "node:test";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft, linkedDraft, openedScenario } from "../../../src/us/ui/wages/draft.ts";

const data = productionYear(2026);
const view = viewSchema.parse({});
function fromLink(hash: string) {
  const restored = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(restored);
  const draft = linkedDraft(restored, hash);
  return openedScenario(draft.scenario, draft.exact);
}
function reopen(s: UsScenario) {
  const { draft, hash } = acceptDraft({ scenario: s, defaults: [] });
  const restored = fromLink(hash);
  assert.deepEqual(restored, draft.scenario);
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

function carolina() {
  const s = household([62819], [39], []);
  s.home = "US-NC";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  s.household = { homeValue: 487321, annualMortgageInterest: 24377, annualCharitableGifts: 15512 };
  return s;
}

test("North Carolina keeps the estimate across the federal table boundary", () => {
  const s = carolina();
  const blank = result(s);
  // $487,321 × 0.006345735046573234, including the fraction of a cent.
  const box = blank.box("Home", "annualPropertyBill");
  assert.equal(box.entry, "3092.409948631115");
  const typed = box.enter();
  assert.equal(typed.homeOverrides?.annualPropertyBill, 3092.409948631115);
  for (const r of [blank, result(typed)]) {
    assert.equal(r.amount("federal-income"), 2035);
    assert.equal(r.total.toFixed(2), "12294.14");
  }
  const rounded = result(box.enter("3092"));
  assert.equal(rounded.amount("federal-income"), 2041);
  assert.equal(rounded.total.toFixed(2), "12299.73");
  assert.equal(result(fromLink(usScenarioHash(typed))).total, rounded.total);
  assert.equal(result(box.enter("0")).amount("property"), 0);
  const cleared = result(typed).box("Home", "annualPropertyBill").enter("");
  assert.deepEqual(cleared, { ...s, homeOverrides: { home: s.home, year: s.year } });
  assert.equal(result(cleared).total, blank.total);
});

test("a comparison bill accepts the same precision without changing the home", () => {
  const s = carolina();
  s.home = "US-TX";
  const destination = "US-NC";
  const v = viewSchema.parse({ destination });
  const estimate = (scenario: UsScenario) => topicEstimate({ scenario, destination }, data, ["US-DC"]);
  const before = estimate(s);
  const box = fieldsFor("Home", s, v, before).find(f => f.id === "ncComparisonPropertyBill");
  assert.equal(box?.entry, "3092.409948631115");
  applyTopicPending("Home", s, v, new Map([[box.id, box.entry]]));
  const after = reopen(s);
  assert.equal(after.ncComparisonPropertyBill, 3092.409948631115);
  assert.deepEqual(
    estimate(after).states.map(r => r.netTax),
    before.states.map(r => r.netTax),
  );
});

test("the shared spending, miles and fuel answers reopen at the precision used for both totals", () => {
  const s = carolina();
  const totals = (scenario: UsScenario) =>
    topicEstimate({ scenario, destination: "US-TX" }, data, ["US-DC"]).states.map(state => state.netTax);
  const before = totals(s);
  const blank = result(s);
  for (const [topic, key, shown, stored] of [
    ["Household", "annualTaxableSpending", 648 / 0.0475, 648 / 0.0475],
    ["Driving", "annualMiles", 120403936800 / 8151045, 120403936800 / 8151045],
    ["Driving", "litresPer100Km", 26.1349537037037, 9],
  ] as const) {
    const box = blank.box(topic, key);
    assert.equal(box.entry, String(shown));
    const typed = box.enter();
    assert.equal(typed.household[key], stored);
    assert.deepEqual(totals(typed), before);
    assert.equal(box.enter("0").household[key], 0);
    assert.deepEqual(result(typed).box(topic, key).enter(""), s);
  }
});
