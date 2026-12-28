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
import { applyTopicPending, fieldsFor, oregonCareQuestions } from "../../../src/us/ui/topics/fields.ts";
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

async function page(s: UsScenario, destination: UsScenario["home"] = s.home === "US-OR" ? "US-TX" : "US-OR") {
  const view = viewSchema.parse({ topic, destination });
  const estimate = topicEstimate({ scenario: s, destination, chartMembers: ["US-OR"] }, year, ["US-DC"]);
  const result = estimate.states.find(r => r.jurisdiction === "US-OR");
  assert.ok(result);
  const membership = await oregonCareQuestions(s, destination, estimate, async scenario =>
    topicEstimate({ scenario, destination }, year, ["US-DC"]),
  );
  assert.ok(membership);
  const fields = fieldsFor(topic, s, view, estimate, false, undefined, undefined, undefined, membership).filter(f =>
    f.id.startsWith(key),
  );
  return { view, result, fields, membership };
}

async function answer(s: UsScenario, n: number, value?: boolean) {
  const { view, fields, membership } = await page(s);
  const field = fields.find(f => f.id === id(n));
  assert.ok(field?.set, `missing editable question for child ${n}`);
  const entry = value === undefined ? "" : field.choices?.find(([, label]) => label === (value ? "Yes" : "No"))?.[0];
  assert.notEqual(entry, undefined);
  applyTopicPending(
    topic,
    s,
    view,
    new Map([[field.id, entry ?? ""]]),
    false,
    undefined,
    undefined,
    undefined,
    membership,
  );
  assert.equal(s.filingUnit.dependents[n - 1][key], value);
}

for (const away of [false, true]) {
  test(`Oregon ${away ? "comparison" : "home"} asks only for child 2 and preserves each answer`, async () => {
    const s = family(away);
    for (const [value, expected] of [
      [undefined, null],
      [true, -8378.34],
      [false, -8478.34],
      [undefined, null],
    ] as const) {
      await answer(s, 2, value);
      const { draft, hash } = acceptDraft({ scenario: s, defaults: [] });
      const reopened = readUsDraft(new URLSearchParams(hash.slice(1)));
      assert.ok(reopened);
      assert.deepEqual(reopened, draft.scenario);
      const { result, fields } = await page(reopened);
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
      assert.deepEqual((await page(removed)).fields, []);
    }
  });
}

test("two open questions, independent answers and removal by identity", async () => {
  const s = family(true);
  const children = s.filingUnit.dependents;
  children.push({ ...children[1], id: "third", relationship: "stepchild", age: 16 });
  assert.deepEqual(
    (await page(s)).fields.map(f => f.id),
    [id(2), id(3)],
  );
  await answer(s, 2, true);
  assert.equal((await page(s)).result.netTax, null);
  await answer(s, 3, false);
  assert.deepEqual(
    (await page(s)).fields.map(f => f.entry),
    ["true", "false"],
  );
  assert.deepEqual((await page(s, "US-CA")).fields, []);
  removePeople(s, [children[1].id]);
  assert.deepEqual(
    (await page(s)).fields.map(f => [f.id, f.entry]),
    [[id(2), "false"]],
  );
  assert.equal((await page(s)).result.netTax, -8478.34);
  assert.equal(s.filingUnit.dependents[1].id, "third");
});

test("no question where Oregon already resolves the child", async () => {
  for (const facts of [
    { age: 10 },
    { monthsInHome: 5 },
    { childTaxCreditQualifyingChild: true },
    { otherDependentCreditEligible: true },
    { relationship: "sibling" },
  ]) {
    const s = family();
    Object.assign(s.filingUnit.dependents[1], facts);
    assert.deepEqual((await page(s)).fields, []);
  }
  const s = family();
  await answer(s, 2, true);
  delete s.filingUnit.dependentCare;
  assert.deepEqual((await page(s)).fields, []);
  assert.equal((await page(s)).result.netTax, -7778.34);
});

test("300 Oregon care households keep all existing totals and resolve only open questions", async () => {
  let seed = 1266;
  const pick = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
  let open = 0;
  for (let i = 0; i < 300; i++) {
    const s = family(i % 2 === 0);
    const u = s.filingUnit;
    u.adults[0].grossAnnualWages = 10000 + pick(90001);
    if (pick(2)) {
      u.filingStatus = "married-filing-jointly";
      u.adults.push({ ...u.adults[0], id: "adult-2", grossAnnualWages: 5000 + pick(30001) });
    }
    const young = u.dependents[0];
    young.age = 1 + pick(12);
    young.januaryFirstBirthday = !pick(2);
    u.dependentCare = { persons: [{ personId: young.id, ageAtCare: young.age, netExpenses: 1 + pick(15000) }] };
    const count = 2 + pick(4);
    for (let n = 1; n < count; n++) {
      const age = 8 + pick(11);
      const claimed = !pick(2);
      u.dependents[n] = {
        ...young,
        id: `child-${n}`,
        age,
        monthsInHome: [5, 6, 7, 12][pick(4)],
        relationship: pick(2) ? "child" : "stepchild",
        childTaxCreditQualifyingChild: claimed && age < 17,
        otherDependentCreditEligible: claimed && age >= 17,
        januaryFirstBirthday: !pick(2),
      };
      if (pick(4) === 0) u.dependents[n][key] = !!pick(2);
    }
    const data = {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OR" || j.jurisdiction === s.home),
    };
    const price = () =>
      calculateHousehold(s, data, { typicalSeniorHomes: [s.home, "US-OR"] }).results.find(
        r => r.jurisdiction === "US-OR",
      )?.tax.netYearlyTax ?? null;
    const before = price();
    const original = structuredClone(s);
    const { fields, result } = await page(s);
    assert.deepEqual(s, original);
    assert.equal(result.netTax, before);
    const blanks = fields.filter(f => !f.entered);
    if (before !== null) {
      assert.equal(blanks.length, 0);
      assert.equal(price(), before);
      continue;
    }
    assert.ok(blanks.length, `missing Oregon question, family ${i}`);
    open++;
    for (const [j, f] of blanks.entries()) f.set?.(String((i + j) % 2 === 0));
    const after = (await page(s)).result.netTax;
    assert.notEqual(after, null);
    assert.equal(after, price());
    for (const [n, d] of original.filingUnit.dependents.entries())
      if (d[key] !== undefined) assert.equal(u.dependents[n][key], d[key]);
  }
  assert.equal(open, 122);
});

test("a saved answer can still override later custody information without losing a previous total", async () => {
  const s = family();
  const child = s.filingUnit.dependents[1];
  s.filingUnit.maForm1 = { people: { [child.id]: { dependency: "signed-release" } } };
  assert.equal((await page(s)).result.netTax, -8478.34);
  assert.deepEqual((await page(s)).fields, []);
  child.orWfhdcHouseholdMember = true;
  const { result, fields } = await page(s);
  assert.equal(result.netTax, -8378.34);
  assert.equal(fields[0]?.entered, true);
  assert.equal(fields[0]?.choices, undefined);
  fields[0]?.set?.("");
  assert.equal((await page(s)).result.netTax, -8478.34);
});

test("membership follows the engine through changes to residence, credits and care", async () => {
  const s = family();
  const unit = s.filingUnit;
  const child = unit.dependents[1];
  const questions = async () => (await page(s)).fields.filter(f => f.choices).map(f => f.id);
  child.monthsInHome = 6;
  assert.deepEqual(await questions(), [id(2)]);
  assert.ok(unit.dependentCare);
  const row = { personId: child.id, netExpenses: 0, ageAtCare: 14, residenceTestMet: false };
  unit.dependentCare.persons.push(row);
  assert.deepEqual(await questions(), []);
  row.residenceTestMet = true;
  assert.deepEqual(await questions(), [id(2)]);
  unit.maForm1 = { people: { [child.id]: { dependency: "released-to-other-parent" } } };
  assert.deepEqual(await questions(), []);
  delete unit.maForm1;
  await answer(s, 2, false);
  child.childTaxCreditQualifyingChild = true;
  assert.deepEqual(await questions(), []);
  child.childTaxCreditQualifyingChild = false;
  unit.dependentCare.persons[0].netExpenses = 0;
  assert.deepEqual((await page(s)).fields, []);
  unit.dependentCare.persons[0].netExpenses = 1000;
  const { fields } = await page(s);
  assert.deepEqual(
    fields.map(f => [f.id, f.entry]),
    [[id(2), "false"]],
  );
});
