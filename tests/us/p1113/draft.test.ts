import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, comparisonBills, type UsScenario } from "../../../src/us/contracts/household.ts";
import { regions } from "../../../src/us/data/load.ts";
import { fieldsFor, stageTopicEdit } from "../../../src/us/ui/topics/fields.ts";
import { type TopicView, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { linkedDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";
import { child } from "../p5/helpers.ts";

function roundTrip(scenario: UsScenario, view: TopicView) {
  const hash = wageHash({ scenario, view, defaults: [] });
  const saved = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(saved);
  assert.deepEqual(linkedDraft(saved, hash).view, view);
  return saved;
}

function careDraft() {
  const view = viewSchema.parse({ topic: "Dependent care", region: "west" });
  let s = changeHome(defaultUsScenario(), "US-NV");
  s.filingUnit.dependents = [child("a"), child("b")];
  s.filingUnit.nmPitRc = {
    additionalHouseholdIncome: 0,
    qualifyingCare: {
      a: [
        { days: 300, dailyFee: 1 },
        { days: 10, dailyFee: 8 },
      ],
      b: [{ days: 15, dailyFee: 3 }],
    },
  };
  const pending = new Map<string, string>();
  function edit(id: string, value?: string) {
    const field = fieldsFor(view.topic, s, view).find(f => f.id === id);
    assert.ok(field, id);
    s = stageTopicEdit(s, view, pending, field, value);
  }
  return { edit, pending, saved: () => roundTrip(s, view).filingUnit.nmPitRc };
}

for (const choice of ["none", "", undefined]) {
  test(`PIT-CG claim choice ${choice === "" ? "Default" : (choice ?? "Clear")} supersedes all rejected rows`, () => {
    for (const daysFirst of [true, false]) {
      const { edit, pending, saved } = careDraft();
      if (daysFirst) edit("nmDays-1-1", "360");
      edit("nmFee-1-1", "2");
      if (!daysFirst) edit("nmDays-1-1", "360");
      edit("nmFee-2-2", "4");
      assert.ok(pending.has("nmDays-1-1"));
      edit("nmCareClaim", choice);
      assert.equal(pending.size, 0);
      assert.deepEqual(saved(), { additionalHouseholdIncome: 0, ...(choice && { qualifyingCare: {} }) });
    }
  });
}

for (const change of ["edit", "Clear", "erase"]) {
  test(`PIT-CG row ${change} survives an unfinished sibling in either order`, () => {
    for (const first of [true, false]) {
      const { edit, pending, saved } = careDraft();
      if (first) edit("nmDays-1-3", "5");
      if (change === "erase") {
        edit("nmDays-1-1", "");
        edit("nmFee-1-1", "");
      } else edit("nmDays-1-1", change === "edit" ? "20" : undefined);
      const last = change === "edit" ? 3 : 2;
      if (!first) edit(`nmDays-1-${last}`, "5");
      assert.deepEqual([...pending], [[`nmDays-1-${last}`, "5"]]);
      const rows = [{ days: 10, dailyFee: 8 }];
      if (change === "edit") rows.unshift({ days: 20, dailyFee: 1 });
      assert.deepEqual(saved()?.qualifyingCare?.a, rows);
      edit(`nmFee-1-${last}`, "2.50");
      assert.deepEqual(saved()?.qualifyingCare?.a, [...rows, { days: 5, dailyFee: 2.5 }]);
      assert.deepEqual(saved()?.qualifyingCare?.b, [{ days: 15, dailyFee: 3 }]);
    }
  });
}

test("PIT-CG retries a rejected pair when a sibling frees days even with another unfinished fee", () => {
  const { edit, pending, saved } = careDraft();
  edit("nmDays-1-3", "5");
  edit("nmDays-1-2", "100");
  edit("nmFee-1-2", "9");
  assert.deepEqual(saved()?.qualifyingCare?.a[1], { days: 10, dailyFee: 8 });
  edit("nmDays-1-1", "20");
  assert.deepEqual([...pending], [["nmDays-1-3", "5"]]);
  assert.deepEqual(saved()?.qualifyingCare?.a[1], { days: 100, dailyFee: 9 });
});

for (const { state, key } of comparisonBills) {
  test(`${state} comparison edits follow the household through a hidden chart and link`, () => {
    const region = Object.entries(regions).find(([, codes]) => codes.some(code => code === state))?.[0];
    assert.ok(region);
    const hidden = region === "midwest" ? "west" : "midwest";
    for (const trigger of ["region", "destination", "home", "move into comparison", "rent"]) {
      for (const value of ["2300", "0", "", undefined]) {
        const view = viewSchema.parse(
          trigger === "destination" ? { topic: "Home", region: hidden, destination: state } : { topic: "Home", region },
        );
        const committed = changeHome(defaultUsScenario(), "US-NV");
        committed[key] = 3300;
        const pending = new Map<string, string>();
        const edit = (s: UsScenario, id: string, text?: string) => {
          const f = fieldsFor("Home", s, view).find(field => field.id === id);
          assert.ok(f?.set, id);
          return stageTopicEdit(s, view, pending, f, text);
        };
        let draft = edit(committed, "homeValue", "oops");
        draft = edit(draft, key, value);
        assert.equal(committed[key], 3300);
        assert.deepEqual([...pending], [["homeValue", "oops"]]);
        view.region = hidden;
        delete view.destination;
        if (trigger === "home") {
          delete view.region;
          draft = changeHome(draft, hidden === "west" ? "US-UT" : "US-OH");
        }
        if (trigger === "move into comparison") draft = changeHome(changeHome(draft, state), "US-NV");
        if (trigger === "rent") draft = edit(edit(draft, "tenure", "renter"), "tenure", "owner");
        assert.ok(!fieldsFor("Home", draft, view).some(f => f.id === key));
        draft = edit(draft, "homeValue", "100000");
        assert.equal(pending.size, 0);
        const expected = !value || trigger === "move into comparison" || trigger === "rent" ? undefined : Number(value);
        assert.equal(roundTrip(draft, view)[key], expected, `${trigger}, typed ${value}`);
      }
    }
  });
}
