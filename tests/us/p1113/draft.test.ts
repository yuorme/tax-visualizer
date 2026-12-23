import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, comparisonBills, type UsScenario } from "../../../src/us/contracts/household.ts";
import { regions } from "../../../src/us/data/load.ts";
import { fieldsFor, stageTopicEdit } from "../../../src/us/ui/topics/fields.ts";
import { type TopicView, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { linkedDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";

function roundTrip(scenario: UsScenario, view: TopicView) {
  const hash = wageHash({ scenario, view, defaults: [] });
  const saved = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(saved);
  assert.deepEqual(linkedDraft(saved, hash).view, view);
  return saved;
}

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
