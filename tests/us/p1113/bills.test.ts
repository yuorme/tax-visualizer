import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { applyTopicPending, fieldsFor, stageTopicEdit } from "../../../src/us/ui/topics/fields.ts";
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

for (const [home, child] of [
  ["US-WV", "wvSctcTax"],
  ["US-NJ", "njEmbeddedRelief"],
  ["US-KS", "ksRefundAdvance"],
] as const) {
  for (const transition of ["clear", "move", "rent"]) {
    test(`${child} follows its bill through ${transition}, even with a pending correction`, () => {
      let s = changeHome(defaultUsScenario(), home);
      const offered = () => fieldsFor("Home", s, view).some(f => f.id === child);
      edit(s, { nmComparisonPropertyBill: "3300" });
      assert.equal(offered(), false);
      // Resolve a newly supplied parent before the child in the same batch.
      edit(s, { [child]: "100", annualPropertyBill: "3300" });
      assert.equal(offered(), true);
      assert.equal(reload(s).homeOverrides?.[child], 100);
      if (transition === "move") s = changeHome(changeHome(s, "US-NV"), home);
      if (transition === "clear") edit(s, { [child]: "invalid", annualPropertyBill: "" });
      if (transition === "rent") {
        edit(s, { [child]: "500", tenure: "renter" });
        edit(s, { tenure: "owner" });
      }
      assert.equal(offered(), false);
      assert.equal(s.homeOverrides?.[child], undefined);
      edit(s, { annualPropertyBill: "3400" });
      const restored = reload(s);
      assert.equal(restored.homeOverrides?.[child], undefined);
      assert.equal(restored.nmComparisonPropertyBill, transition === "rent" ? undefined : 3300);
    });
  }
}

test("a zero bill still has a parent binding and an unrelated comparison clear preserves it", () => {
  const s = changeHome(defaultUsScenario(), "US-KS");
  edit(s, { annualPropertyBill: "3300", ksRefundAdvance: "700", nmComparisonPropertyBill: "2800" });
  for (const bill of ["0", "3", "3300"]) {
    edit(s, { annualPropertyBill: bill, nmComparisonPropertyBill: "" });
    assert.equal(reload(s).homeOverrides?.ksRefundAdvance, 700);
  }
});

test("a saved WV supplement without a home bill never attaches to a later bill", () => {
  const s = changeHome(defaultUsScenario(), "US-WV");
  s.homeOverrides = { home: s.home, year: s.year, wvSctcTax: 400, combinedSalesPercent: 5 };
  s.nmComparisonPropertyBill = 3300;
  assert.deepEqual(reload(s).homeOverrides, { home: s.home, year: s.year, combinedSalesPercent: 5 });
});

test("a saved ND owner claim cannot survive removal of its required bill", () => {
  const s = changeHome(defaultUsScenario(), "US-ND");
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: 2500,
    ndPropertyRelief: { tenure: "owner", primaryResidenceApproved: true },
  };
  const owner = reload(s);
  edit(owner, { annualPropertyBill: "" });
  assert.equal(reload(owner).homeOverrides?.ndPropertyRelief, undefined);
});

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
      if (transition === "move") s = changeHome(changeHome(s, "US-NV"), home);
      if (transition === "rent") {
        edit(s, { tenure: "renter" });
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
      // The browser stages one completed control at a time, and only on controls it shows.
      function session(s: UsScenario) {
        const pending = new Map<string, string>();
        return {
          pending,
          get: () => s,
          edit(id: string, value?: string) {
            const field = fieldsFor("Home", s, view).find(f => f.id === id);
            assert.ok(field, id);
            s = stageTopicEdit(s, view, pending, field, value);
          },
        };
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

      for (const transition of ["clear", "move", "rent"] as const)
        for (const last of ["2300", "invalid"]) {
          test(`${key} expires on ${transition} after typing ${last} (${where})`, () => {
            let s = start();
            const first = session(s);
            first.edit(bill, "3300");
            first.edit(key, "2200");
            first.edit(key, last);
            assert.equal(first.get().filingUnit[key], last === "2300" ? 2300 : 2200);
            assert.equal(first.pending.has(key), last === "invalid");
            if (transition === "clear") first.edit(bill);
            if (transition === "rent") first.edit("tenure", "renter");
            s = first.get();
            if (transition === "move") s = changeHome(s, home === state ? "US-NV" : state);
            // Check before returning. Coming back must not be what removes it.
            assert.equal(s.filingUnit[key], undefined);
            assert.equal(s.filingUnit[otherKey], transition === "rent" ? undefined : 800);
            assert.equal(s[otherBill], transition === "rent" ? undefined : 900);
            if (transition === "move") s = changeHome(s, home);
            const again = session(s);
            if (transition === "rent") again.edit("tenure", "owner");
            assert.equal(offered(again.get()), undefined);
            again.edit(bill, "3400");
            assert.equal(offered(again.get())?.entered, false);
            assert.equal(reload(again.get()).filingUnit[key], undefined);
          });
        }

      test(`${key} keeps completed edits behind an unfinished one and a hidden chart (${where})`, () => {
        for (const value of ["2300", "0", undefined]) {
          const s = start();
          apply(s, [bill, "3300"], [key, "1000"]);
          const { edit, get, pending } = session(s);
          edit("homeValue", "oops");
          edit(key, value);
          assert.deepEqual([...pending], [["homeValue", "oops"]]);
          const hidden = viewSchema.parse({ topic: "Home", region: "south-central" });
          const homeValue = fieldsFor("Home", get(), hidden).find(f => f.id === "homeValue");
          assert.ok(homeValue);
          if (home !== state) assert.ok(!fieldsFor("Home", get(), hidden).some(f => f.id === key));
          const saved = reload(stageTopicEdit(get(), hidden, pending, homeValue, "100000"));
          assert.equal(pending.size, 0);
          assert.equal(saved.filingUnit[key], value === undefined ? undefined : Number(value));
          assert.equal(offered(saved)?.entered, value !== undefined);
        }
      });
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
