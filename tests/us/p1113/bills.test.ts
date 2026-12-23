import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type TopicView, viewSchema } from "../../../src/us/ui/topics/view.ts";

const view = viewSchema.parse({ topic: "Home", region: "west" });
function edit(s: UsScenario, entries: Record<string, string>) {
  applyTopicPending("Home", s, view, new Map(Object.entries(entries)));
}
function reload(s: UsScenario) {
  const saved = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(saved);
  return saved;
}

// Independently calculated in p1113.md. In each case the original adjustment
// was legitimate on its own bill and is wrong on the replacement bill.
const data = loadYear(2026);
for (const [home, wages, bill, answers, key, value, before, after] of [
  [
    "US-MA",
    0,
    4000,
    { maAdditionalIncome: 10700, maAssessedValue: 300000, maWaterSewer: 0 },
    "maEligiblePropertyTax",
    0,
    4000,
    1110,
  ],
  [
    "US-RI",
    0,
    1200,
    { riPropertyClaim: "eligible", riAdditionalIncome: 10000, riAdditionalMember: false },
    "riEligibleTax",
    0,
    1200,
    485,
  ],
  ["US-ME", 40000, 1600, { meDisabledVeteran: false }, "meDeferredTax", 2000, 5500, 7500],
] as const) {
  test(`${home} replaces the old adjustment along with the bill`, () => {
    const s = changeHome(defaultUsScenario(), home);
    Object.assign(s.filingUnit.adults[0], { age: 70, grossAnnualWages: wages, annualHealthPremium: 0 });
    Object.assign(s.filingUnit, answers);
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    function total() {
      const result = topicEstimate({ scenario: reload(s) }, data).home;
      assert.equal(result.status, "available");
      return result.tax.netYearlyTax;
    }
    edit(s, { annualPropertyBill: String(bill), [key]: String(value) });
    assert.equal(total(), before);
    edit(s, { annualPropertyBill: "", [key]: "invalid" });
    edit(s, { annualPropertyBill: String(bill) });
    assert.equal(total(), after);
  });
}

for (const [home, key, comparison] of [
  ["US-MA", "maEligiblePropertyTax", "maComparisonPropertyBill"],
  ["US-RI", "riEligibleTax", "riComparisonPropertyBill"],
  ["US-ME", "meDeferredTax", "meComparisonPropertyBill"],
] as const) {
  for (const transition of ["clear", "move", "rent"]) {
    test(`${key} accepts a home estimate but expires on ${transition}`, () => {
      let s = changeHome(defaultUsScenario(), home);
      s.filingUnit.adults[0].age = 70;
      edit(s, { [key]: "100" });
      assert.equal(reload(s).filingUnit[key], 100);
      edit(s, { annualPropertyBill: "3300", [key]: "200" });
      assert.equal(reload(s).filingUnit[key], 200);
      if (transition === "clear") edit(s, { annualPropertyBill: "" });
      if (transition === "move") {
        s = changeHome(s, "US-NV");
        assert.equal(s.filingUnit[key], undefined);
        s = changeHome(s, home);
      }
      if (transition === "rent") {
        edit(s, { tenure: "renter" });
        assert.equal(s.filingUnit[key], undefined);
        edit(s, { tenure: "owner" });
      }
      edit(s, { annualPropertyBill: "5000" });
      assert.equal(reload(s).filingUnit[key], undefined);
    });
  }
  test(`${key} follows its own comparison bill only`, () => {
    const s = changeHome(defaultUsScenario(), "US-NV");
    const northeast = viewSchema.parse({ topic: "Home", region: "northeast" });
    const apply = (values: Record<string, string>) =>
      applyTopicPending("Home", s, northeast, new Map(Object.entries(values)));
    s.filingUnit.adults[0].age = 70;
    apply({ [comparison]: "3300", [key]: "1000" });
    apply({ annualPropertyBill: "", [comparison]: "0" });
    assert.equal(reload(s).filingUnit[key], 1000);
    assert.equal(changeHome(s, home).filingUnit[key], undefined);
    apply({ [comparison]: "" });
    assert.equal(s.filingUnit[key], undefined);
    apply({ [comparison]: "3400" });
    assert.equal(reload(s).filingUnit[key], undefined);
  });
}

// Unlike the claim inputs above, a qualifying share means nothing without the full bill beside it.
for (const [state, key, comparison, otherKey, otherBill] of [
  ["US-ME", "meEligiblePropertyTax", "meComparisonPropertyBill", "ilEligiblePropertyTax", "ilComparisonPropertyBill"],
  ["US-IL", "ilEligiblePropertyTax", "ilComparisonPropertyBill", "meEligiblePropertyTax", "meComparisonPropertyBill"],
] as const) {
  const chart = state === "US-ME" ? "northeast" : "midwest";
  for (const home of [state, "US-NV"] as const) {
    const bill = home === state ? "annualPropertyBill" : comparison;
    // A chart-only comparison, an explicit destination, or the home itself.
    const views: TopicView[] = [viewSchema.parse({ topic: "Home", region: home === state ? "west" : chart })];
    if (home !== state) views.push(viewSchema.parse({ topic: "Home", region: "west", destination: state }));
    for (const view of views) {
      const where = home === state ? "home" : view.destination ? "destination" : "chart";
      function start() {
        const s = changeHome(defaultUsScenario(), home);
        s[otherBill] = 900;
        s.filingUnit[otherKey] = 800;
        return s;
      }
      const offered = (s: UsScenario) => fieldsFor("Home", s, view).find(f => f.id === key);
      function apply(s: UsScenario, ...entries: [string, string][]) {
        applyTopicPending("Home", s, view, new Map(entries));
      }
      test(`${key} shows the current bill without saving a default (${where})`, () => {
        const s = start();
        for (const amount of ["3300", "0", "3400"]) {
          apply(s, [bill, amount]);
          assert.equal(offered(s)?.effective, amount);
          assert.equal(offered(s)?.entry, "");
          assert.equal(reload(s).filingUnit[key], undefined);
        }
        apply(s, [key, "0"]);
        assert.equal(offered(s)?.entry, "0");
        assert.equal(offered(s)?.effective, "0");
        apply(s, [key, ""]);
        assert.equal(offered(s)?.effective, "3400");
      });

      test(`${key} waits for its bill and survives edits to it (${where})`, () => {
        const s = start();
        assert.equal(offered(s), undefined);
        apply(s, [key, "2300"]);
        assert.equal(s.filingUnit[key], undefined);
        for (const entries of [
          [
            [bill, "3300"],
            [key, "2300"],
          ],
          [
            [key, "2300"],
            [bill, "3300"],
          ],
        ] as [string, string][][]) {
          const t = start();
          apply(t, ...entries);
          assert.equal(reload(t).filingUnit[key], 2300);
          for (const amount of ["0", "3", "3400"]) {
            apply(t, [bill, amount]);
            assert.equal(offered(t)?.entry, "2300");
            assert.equal(reload(t).filingUnit[key], 2300);
          }
          apply(t, [key, "0"]);
          assert.equal(reload(t).filingUnit[key], 0);
          apply(t, [key, ""]);
          assert.equal(reload(t).filingUnit[key], undefined);
          assert.equal(reload(t).filingUnit[otherKey], 800);
        }
      });

      for (const transition of ["clear", "move", "rent"] as const) {
        test(`${key} expires on ${transition} (${where})`, () => {
          let s = start();
          apply(s, [bill, "3300"], [key, "2200"]);
          if (transition === "clear") apply(s, [key, "invalid"], [bill, ""]);
          if (transition === "rent") apply(s, [key, "2300"], ["tenure", "renter"]);
          if (transition === "move") s = changeHome(s, home === state ? "US-NV" : state);
          // Check before returning. Coming back must not be what removes it.
          assert.equal(s.filingUnit[key], undefined);
          assert.equal(s.filingUnit[otherKey], transition === "rent" ? undefined : 800);
          assert.equal(s[otherBill], transition === "rent" ? undefined : 900);
          if (transition === "move") s = changeHome(s, home);
          if (transition === "rent") apply(s, ["tenure", "owner"]);
          assert.equal(offered(s), undefined);
          apply(s, [bill, "3400"]);
          assert.equal(offered(s)?.entered, false);
          assert.equal(reload(s).filingUnit[key], undefined);
        });
      }
    }

    test(`a saved ${key} without its bill never attaches to a later one (${home})`, () => {
      const s = changeHome(defaultUsScenario(), home);
      s.filingUnit[key] = 2300;
      // Another home bill is not this state's bill.
      if (home !== state) s.homeOverrides = { home, year: s.year, annualPropertyBill: 3300 };
      assert.equal(reload(s).filingUnit[key], undefined);
    });
  }

  test(`${key} stays with its comparison through an unrelated move`, () => {
    const s = changeHome(defaultUsScenario(), "US-NV");
    s[comparison] = 3300;
    s.filingUnit[key] = 2300;
    const moved = reload(changeHome(s, "US-TX"));
    assert.equal(moved[comparison], 3300);
    assert.equal(moved.filingUnit[key], 2300);
  });
}

test("a Maine comparison bill retires its deferral with the qualifying payment", () => {
  const s = changeHome(defaultUsScenario(), "US-NV");
  const northeast = viewSchema.parse({ topic: "Home", region: "northeast" });
  const apply = (values: Record<string, string>) =>
    applyTopicPending("Home", s, northeast, new Map(Object.entries(values)));
  // The deferral also applies to the estimated bill, so it can come first.
  apply({ meDeferredTax: "100" });
  apply({ meComparisonPropertyBill: "3300", meEligiblePropertyTax: "2300" });
  assert.equal(reload(s).filingUnit.meDeferredTax, 100);
  apply({ meComparisonPropertyBill: "" });
  assert.equal(s.filingUnit.meDeferredTax, undefined);
  assert.equal(s.filingUnit.meEligiblePropertyTax, undefined);
});
