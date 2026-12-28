import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { undoableChange } from "../../../src/us/ui/cleared.ts";
import { removePeople } from "../../../src/us/ui/people.ts";
import { labelOf, placeOf } from "../../../src/us/ui/topics/cards.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft } from "../../../src/us/ui/wages/draft.ts";

// See docs/verification/2026/us/p1266.md for the two returns.
const year = productionYear(2026);
const topic = "Dependent care";
const key = "orWfhdcHouseholdMember";
const id = (n: number) => `${key}-${n}`;

function family(away = false) {
  const s = defaultUsScenario();
  s.home = away ? "US-TX" : "US-OR";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  const u = s.filingUnit;
  u.filingStatus = "head-of-household";
  Object.assign(u.adults[0], { grossAnnualWages: 21640, annualHealthPremium: 0 });
  u.dependents = [7, 14].map((age, i) => ({
    id: `dependent-${i + 1}`,
    age,
    relationship: "child",
    monthsInHome: 12,
    eligibleSsn: true,
    permanentlyDisabled: false,
    fullTimeStudent: false,
    childTaxCreditQualifyingChild: i === 0,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: true,
  }));
  u.dependentCare = { persons: [{ personId: u.dependents[0].id, ageAtCare: 7, netExpenses: 1000 }] };
  return s;
}

function page(s: UsScenario, destination: UsScenario["home"] = s.home === "US-OR" ? "US-TX" : "US-OR") {
  const view = viewSchema.parse({ topic, destination });
  const estimate = topicEstimate({ scenario: s, destination, chartMembers: ["US-OR"] }, year, ["US-DC"]);
  const result = estimate.states.find(r => r.jurisdiction === "US-OR");
  assert.ok(result);
  const fields = fieldsFor(topic, s, view, estimate).filter(f => f.id.startsWith(key));
  return { view, result, fields };
}

function answer(s: UsScenario, n: number, value?: boolean) {
  const { view, fields } = page(s);
  const field = fields.find(f => f.id === id(n));
  assert.ok(field?.set, `missing editable question for child ${n}`);
  const entry = value === undefined ? "" : field.choices?.find(([, label]) => label === (value ? "Yes" : "No"))?.[0];
  assert.notEqual(entry, undefined);
  applyTopicPending(topic, s, view, new Map([[field.id, entry ?? ""]]));
  assert.equal(s.filingUnit.dependents[n - 1][key], value);
}

for (const away of [false, true]) {
  test(`Oregon ${away ? "comparison" : "home"} asks only for child 2 and preserves each answer`, () => {
    const s = family(away);
    for (const [value, expected] of [
      [undefined, null],
      [true, -8378.34],
      [false, -8478.34],
      [undefined, null],
    ] as const) {
      answer(s, 2, value);
      const { draft, hash } = acceptDraft({ scenario: s, defaults: [] });
      const reopened = readUsDraft(new URLSearchParams(hash.slice(1)));
      assert.ok(reopened);
      assert.deepEqual(reopened, draft.scenario);
      const { result, fields } = page(reopened);
      assert.equal(result.netTax, expected);
      if (expected === null) {
        assert.equal(result.status, "blank");
        assert.ok(result.questions.some(q => q.path === key));
        assert.ok(!hash.includes(key));
      }
      assert.deepEqual(
        fields.map(f => f.id),
        [id(2)],
      );
      const [field] = fields;
      assert.equal(field.entered, value !== undefined);
      assert.equal(field.entry, value?.toString() ?? "");
      assert.equal(placeOf(topic, field.id, true).card, "children");
      assert.match(labelOf(field.id, field.label, false, s.home), /Child 2.*Oregon/);
      const removed = structuredClone(reopened);
      removePeople(removed, ["dependent-2"]);
      const undo = undoableChange({ draft }, removed);
      assert.ok(undo);
      assert.equal(undo.snapshot.draft.scenario.filingUnit.dependents[1][key], value);
      assert.deepEqual(page(removed).fields, []);
    }
  });
}

test("two open questions, independent answers and removal by identity", () => {
  const s = family(true);
  const children = s.filingUnit.dependents;
  children.push({ ...children[1], id: "third", relationship: "stepchild", age: 16 });
  assert.deepEqual(
    page(s).fields.map(f => f.id),
    [id(2), id(3)],
  );
  answer(s, 2, true);
  assert.equal(page(s).result.netTax, null);
  answer(s, 3, false);
  assert.deepEqual(
    page(s).fields.map(f => f.entry),
    ["true", "false"],
  );
  assert.deepEqual(page(s, "US-CA").fields, []);
  removePeople(s, [children[1].id]);
  assert.deepEqual(
    page(s).fields.map(f => [f.id, f.entry]),
    [[id(2), "false"]],
  );
  assert.equal(page(s).result.netTax, -8478.34);
  assert.equal(s.filingUnit.dependents[1].id, "third");
});

test("no question where Oregon already resolves the child", () => {
  for (const facts of [
    { age: 10 },
    { monthsInHome: 5 },
    { childTaxCreditQualifyingChild: true },
    { otherDependentCreditEligible: true },
    { relationship: "sibling" },
  ]) {
    const s = family();
    Object.assign(s.filingUnit.dependents[1], facts);
    assert.deepEqual(page(s).fields, []);
  }
  const s = family();
  answer(s, 2, true);
  delete s.filingUnit.dependentCare;
  assert.deepEqual(page(s).fields, []);
  assert.equal(page(s).result.netTax, -7778.34);
});
