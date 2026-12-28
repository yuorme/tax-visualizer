import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { undoableChange } from "../../../src/us/ui/cleared.ts";
import { removePeople } from "../../../src/us/ui/people.ts";
import { labelOf, placeOf } from "../../../src/us/ui/topics/cards.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor, pitCgMovedId } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft } from "../../../src/us/ui/wages/draft.ts";
import { input as stage } from "../p6c-sc/helpers.ts";
import golden from "./golden.json" with { type: "json" };

// See docs/verification/2026/us/p1266.md for the independent returns and table boundaries.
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
  const membership = estimate.orCareMembers;
  const fields = fieldsFor(topic, s, view, estimate).filter(f => f.id.startsWith(key));
  return { view, result, fields, membership };
}

function saved(fields: ReturnType<typeof page>["fields"], ...answers: [number, boolean][]) {
  assert.deepEqual(
    fields.map(f => [f.id, f.entry]),
    answers.map(([n, value]) => [id(n), String(value)]),
  );
  for (const field of fields) {
    assert.ok(field.entered && field.set && !field.hideClear);
    assert.deepEqual(field.choices, [
      ["true", "Yes"],
      ["false", "No"],
    ]);
  }
}

function answer(s: UsScenario, n: number, value?: boolean) {
  const { view, fields, membership } = page(s);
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
  test(`Oregon ${away ? "comparison" : "home"} asks only for child 2 and preserves each answer`, () => {
    const s = family(away);
    for (const [value, expected] of [
      [undefined, null],
      [true, golden.released.yes],
      [false, golden.released.no],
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
  const from = structuredClone(s.filingUnit);
  removePeople(s, [children[1].id]);
  const edits = new Map([[id(3), "false"]]);
  assert.equal(pitCgMovedId(id(2), from, s.filingUnit, edits), undefined);
  assert.equal(pitCgMovedId(id(3), from, s.filingUnit, edits), id(2));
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
  saved(page(s).fields, [2, true]);
  assert.equal(page(s).result.netTax, -7778.34);
});

test("300 Oregon care households keep all existing totals and resolve only open questions", () => {
  let seed = 1266;
  const pick = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
  let open = 0;
  let asked = 0;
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
    const { fields, result } = page(s);
    assert.deepEqual(s, original);
    assert.equal(result.netTax, before);
    saved(
      fields.filter(f => f.entered),
      ...u.dependents.flatMap((d, n): [number, boolean][] => (d[key] === undefined ? [] : [[n + 1, d[key]]])),
    );
    const blanks = fields.filter(f => !f.entered);
    if (before !== null) {
      assert.equal(blanks.length, 0);
      assert.equal(price(), before);
      continue;
    }
    assert.ok(blanks.length, `missing Oregon question, family ${i}`);
    open++;
    // Find a pair of completed returns differing only in the answer under test.
    // Any number of the other missing children may need to be included first.
    for (const target of blanks) {
      asked++;
      const others = blanks.filter(f => f !== target);
      for (const f of others) f.set?.("false");
      let witnessed = false;
      for (let n = 0; n <= others.length; n++) {
        if (n) others[n - 1].set?.("true");
        target.set?.("false");
        const no = price();
        target.set?.("true");
        const yes = price();
        assert.notEqual(no, null);
        assert.notEqual(yes, null);
        if (no !== yes) {
          witnessed = true;
          break;
        }
      }
      assert.ok(witnessed, `unnecessary question ${target.id}, family ${i}`);
    }
    for (const [j, f] of blanks.entries()) f.set?.(String((i + j) % 2 === 0));
    const after = page(s).result.netTax;
    assert.notEqual(after, null);
    assert.equal(after, price());
    for (const [n, d] of original.filingUnit.dependents.entries())
      if (d[key] !== undefined) assert.equal(u.dependents[n][key], d[key]);
  }
  assert.deepEqual({ open, asked }, { open: 105, asked: 131 });
});

test("a saved answer can still override later custody information without losing a previous total", () => {
  const s = family();
  const child = s.filingUnit.dependents[1];
  s.filingUnit.maForm1 = { people: { [child.id]: { dependency: "signed-release" } } };
  assert.equal(page(s).result.netTax, -8478.34);
  assert.deepEqual(page(s).fields, []);
  child.orWfhdcHouseholdMember = true;
  const { result, fields } = page(s);
  assert.equal(result.netTax, -8378.34);
  saved(fields, [2, true]);
  fields[0]?.set?.("");
  assert.equal(page(s).result.netTax, -8478.34);
});

test("membership follows the engine through changes to residence, credits and care", () => {
  const s = family();
  const unit = s.filingUnit;
  const child = unit.dependents[1];
  const questions = () =>
    page(s)
      .fields.filter(f => !f.entered)
      .map(f => f.id);
  child.monthsInHome = 6;
  assert.deepEqual(questions(), [id(2)]);
  assert.ok(unit.dependentCare);
  const row = { personId: child.id, netExpenses: 0, ageAtCare: 14, residenceTestMet: false };
  unit.dependentCare.persons.push(row);
  assert.deepEqual(questions(), []);
  row.residenceTestMet = true;
  assert.deepEqual(questions(), [id(2)]);
  unit.maForm1 = { people: { [child.id]: { dependency: "released-to-other-parent" } } };
  assert.deepEqual(questions(), []);
  delete unit.maForm1;
  answer(s, 2, false);
  child.childTaxCreditQualifyingChild = true;
  saved(page(s).fields, [2, false]);
  child.childTaxCreditQualifyingChild = false;
  unit.dependentCare.persons[0].netExpenses = 0;
  saved(page(s).fields, [2, false]);
  unit.dependentCare.persons[0].netExpenses = 1000;
  const { fields } = page(s);
  assert.deepEqual(
    fields.map(f => [f.id, f.entry]),
    [[id(2), "false"]],
  );
});

test("above the income ceiling Oregon shows saved choices but never asks for a blank", () => {
  for (const away of [false, true]) {
    const s = family(away);
    s.filingUnit.adults[0].grossAnnualWages = 120000;
    for (const value of [undefined, true, false]) {
      s.filingUnit.dependents[1][key] = value;
      const { result, fields } = page(s);
      assert.equal(result.netTax?.toFixed(2), golden.aboveTable.toFixed(2));
      if (value === undefined) assert.deepEqual(fields, []);
      else saved(fields, [2, value]);
    }
  }
});

test("both saved No answers remain visible when only resetting both changes the credit", () => {
  const s = family();
  const u = s.filingUnit;
  u.adults[0].grossAnnualWages = 90000;
  assert.ok(u.dependentCare);
  u.dependentCare.persons[0].netExpenses = 10000;
  u.dependents.push({ ...u.dependents[1], age: 15, id: "teen" });
  assert.deepEqual(
    page(s).fields.map(f => f.id),
    [id(2), id(3)],
  );
  // One No already puts the other child out of range. A link can contain both.
  answer(s, 2, false);
  assert.equal(
    page(s).fields.some(f => f.id === id(3)),
    false,
  );
  u.dependents[2][key] = false;
  for (const d of u.dependents.slice(1)) d.childTaxCreditQualifyingChild = true;
  const { hash } = acceptDraft({ scenario: s, defaults: [] });
  const reopened = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(reopened);
  const { fields, result } = page(reopened);
  assert.equal(Math.round(result.netTax ?? NaN), golden.overrides.both);
  saved(fields, [2, false], [3, false]);
  answer(reopened, 2);
  assert.equal(Math.round(page(reopened).result.netTax ?? NaN), golden.overrides.one);
  answer(reopened, 3);
  assert.equal(Math.round(page(reopened).result.netTax ?? NaN), golden.overrides.neither);
  assert.deepEqual(page(reopened).fields, []);
});

function medicalFamily(away: boolean, wages: number) {
  const s = family(away);
  s.filingUnit.adults[0].grossAnnualWages = wages;
  s.household.annualUnreimbursedMedical = 19000;
  assert.ok(s.filingUnit.dependentCare);
  Object.assign(s.filingUnit.dependentCare.persons[0], { netExpenses: 10000, incapableOfSelfCare: true });
  return s;
}

function reload(s: UsScenario) {
  const { hash } = acceptDraft({ scenario: s, defaults: [] });
  const reopened = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(reopened);
  return reopened;
}

test("medical overlap cannot hide a saved answer across the two-member poverty ceiling", () => {
  for (const away of [false, true]) {
    for (const wages of [64920, 64921, 65000]) {
      const s = medicalFamily(away, wages);
      const totals = [];
      for (const value of [false, true]) {
        answer(s, 2, value);
        const reopened = reload(s);
        const { fields, result } = page(reopened);
        saved(fields, [2, value]);
        assert.ok(result.netTax !== null);
        totals.push(result.netTax);
        if (wages !== 65000) continue;
        assert.equal(result.netTax.toFixed(2), value ? "7438.60" : "9938.60");
        reopened.filingUnit.dependents[1].childTaxCreditQualifyingChild = true;
        const claimed = reload(reopened);
        const after = page(claimed);
        assert.equal(after.result.netTax?.toFixed(2), value ? "5089.60" : "7589.60");
        saved(after.fields, [2, value]);
        if (!value) {
          answer(claimed, 2);
          assert.equal(page(claimed).result.netTax?.toFixed(2), "5089.60");
        }
      }
      // Size three pays 25%. Size two pays 4% at the ceiling and zero above it.
      assert.equal((totals[0] - totals[1]).toFixed(2), wages === 64920 ? "2100.00" : "2500.00");
    }
  }
});

test("medical overlap after a combined Reset leaves both saved No answers accessible", () => {
  for (const away of [false, true]) {
    const s = medicalFamily(away, 90000);
    const children = s.filingUnit.dependents;
    Object.assign(children[1], { [key]: false, childTaxCreditQualifyingChild: true });
    children.push({ ...children[1], id: "third", age: 15 });
    const reopened = reload(s);
    for (const [i, expected] of [12798, 12798, 12398].entries()) {
      const { fields, result } = page(reopened);
      assert.equal(Math.round(result.netTax ?? NaN), expected);
      saved(fields, ...[2, 3].slice(i).map((n): [number, boolean] => [n, false]));
      if (i < 2) answer(reopened, 2 + i);
    }
  }
});

test("cohabiting parents count the teen only on the claiming return", () => {
  const s = family();
  const teens = s.filingUnit.dependents;
  teens.push({ ...teens[1], id: "cohabiting", age: 15, eitcQualifyingChild: false });
  const { fields } = page(s);
  assert.match(fields[1].hint ?? "", /If both parents live together, only the parent claiming the child counts them\./);
  answer(s, 2, true);
  answer(s, 3, false);
  assert.equal(page(s).result.netTax, golden.released.yes);
});

test("joint filers with a resident stepchild use the combined earnings and the correct household size", () => {
  const s = family();
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.adults[0].grossAnnualWages = 16500;
  u.adults.push({ ...u.adults[0], id: "spouse" });
  u.dependents[1].relationship = "stepchild";
  assert.ok(u.dependentCare);
  u.dependentCare.persons[0].netExpenses = 2000;
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  assert.equal(page(s).result.netTax, null);
  for (const yes of [true, false]) {
    answer(s, 2, yes);
    const { incomeTax } = calculateHousehold(s, data, { typicalSeniorHomes: [s.home] }).results[0];
    assert.equal(incomeTax.status, "complete");
    assert.equal(
      incomeTax.value.stateTaxes[0].returnLines["credit:or-working-family-dependent-care:applied"],
      yes ? golden.jointCredit.yes : golden.jointCredit.no,
    );
  }
});

function filed(income: number, expenses: number, teens = 1, age = 7, joint = false) {
  const input = stage(
    {
      id: "membership",
      jurisdiction: "US-OR",
      income,
      status: joint ? "married-filing-jointly" : "head-of-household",
      tax: 0,
      childAges: [age, 14, 15].slice(0, 1 + teens),
      programs: ["or-working-family-dependent-care-v1"],
      expected: {},
      net: 0,
    },
    year,
  );
  input.federalCareSource = "filed";
  for (const d of input.filingUnit.dependents.slice(1)) d.childTaxCreditQualifyingChild = false;
  input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: age, netExpenses: expenses }] };
  assert.equal(input.federal.pass, "final");
  const lines = input.federal.lines;
  lines.additionalLines = {
    careNetExpenses: expenses,
    careQualifyingPersons: 1,
    careExcludedBenefits: 0,
    careExpenseBasis: joint ? 0 : expenses,
  };
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  function check(expected: number | null, gap: string = key) {
    for (const federal of [input.federal, { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: lines }]) {
      const result = calculate({ ...input, federal });
      if (expected === null) {
        assert.equal(result.status, "incomplete");
        assert.ok(result.gaps.some(g => g.path === gap));
      } else {
        assert.equal(result.status, "complete");
        assert.equal(result.value.returnLines["credit:or-working-family-dependent-care:applied"], expected);
      }
    }
  }
  return { row: input.filingUnit.dependentCare.persons[0], teens: input.filingUnit.dependents.slice(1), check };
}

test("filed credit compares rounded dollars at the poverty ceiling and on either side", () => {
  for (const { income, expenses, no, yes } of golden.filed) {
    const { teens, check } = filed(income, expenses);
    check(no === yes ? no : null);
    teens[0][key] = false;
    check(no);
    teens[0][key] = true;
    check(yes);
  }
});

test("equal endpoint credits can hide a different credit at size three", () => {
  const { teens, check } = filed(24600, 5, 2);
  check(null);
  for (const [n, credit] of golden.interior.entries()) {
    for (const [i, d] of teens.entries()) d[key] = i < n;
    check(credit);
  }
});

const oregon = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OR") };
function personal(s: UsScenario) {
  return calculateHousehold(s, oregon, { requireExplicitAnswers: true }).results[0];
}

function careFamily(income: number, expenses: number, age: number, spouse?: number) {
  const s = family();
  const u = s.filingUnit;
  Object.assign(u.adults[0], { grossAnnualWages: income, orSevereDisability: false });
  if (spouse !== undefined) {
    u.filingStatus = "married-filing-jointly";
    u.adults.push({ ...u.adults[0], id: "spouse", grossAnnualWages: spouse });
  }
  s.orWbfHours = Object.fromEntries(u.adults.filter(a => a.grossAnnualWages).map(a => [a.id, 2080]));
  u.dependents[0].age = age;
  u.dependentCare = { persons: [{ personId: u.dependents[0].id, ageAtCare: age, netExpenses: expenses }] };
  return { s, row: u.dependentCare.persons[0], children: u.dependents };
}

for (const { income, joint, expenses, credit, total } of golden.january) {
  test(`Oregon keeps the January age stop before rounding or applying the earnings cap at $${income}`, () => {
    const { check, teens, row } = filed(income, expenses, 1, 6, joint);
    const f = careFamily(income, expenses, 6, joint ? 0 : undefined);
    for (const member of [undefined, false, true]) {
      f.children[1][key] = teens[0][key] = member;
      delete f.row.orAgeOnJanuary1;
      delete row.orAgeOnJanuary1;
      check(null, "orAgeOnJanuary1");
      const missing = personal(f.s);
      assert.equal(missing.incomeTax.status, "incomplete");
      assert.ok(missing.incomeTax.gaps.some(g => g.path === "orAgeOnJanuary1"));
      const visitor = page(f.s);
      assert.equal(visitor.result.netTax?.toFixed(2), total.toFixed(2));
      if (member !== undefined) saved(visitor.fields, [2, member]);
      for (const age of [5, 6]) {
        f.row.orAgeOnJanuary1 = row.orAgeOnJanuary1 = age;
        check(credit);
        const result = personal(f.s);
        assert.equal(result.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
        assert.equal(result.inputs.orCareMembers?.size, 0);
      }
    }
  });
}

test("January age changes the filed credit and personal return with the same two members", () => {
  const { check, teens, row } = filed(21640, 1000, 1, 6);
  const f = careFamily(21640, 1000, 6);
  f.children[1][key] = teens[0][key] = false;
  check(null, "orAgeOnJanuary1");
  const result = personal(f.s);
  assert.equal(result.incomeTax.status, "incomplete");
  assert.ok(result.incomeTax.gaps.some(g => g.path === "orAgeOnJanuary1"));
  for (const { age, credit, total } of golden.ageStep) {
    f.row.orAgeOnJanuary1 = row.orAgeOnJanuary1 = age;
    check(credit);
    assert.equal(personal(f.s).tax.netYearlyTax, total);
  }
});

test("an unclaimed sibling leaves the same tax and the saved answer after reload", () => {
  const { teens, check } = filed(90000, 10000, 2);
  Object.assign(teens[1], { relationship: "sibling", eitcQualifyingChild: false });
  // A filed return has no visitor default for the sibling. Four members can qualify.
  check(null);
  teens[1][key] = false;
  check(0);
  for (const away of [false, true]) {
    const s = family(away);
    const u = s.filingUnit;
    assert.ok(u.dependentCare);
    u.dependentCare.persons[0].netExpenses = 10000;
    u.dependents.push({
      ...u.dependents[1],
      id: "sibling",
      relationship: "sibling",
      age: 15,
      eitcQualifyingChild: false,
    });
    answer(s, 2, false);
    u.adults[0].grossAnnualWages = 90000;
    const { hash } = acceptDraft({ scenario: s, defaults: [] });
    const reopened = readUsDraft(new URLSearchParams(hash.slice(1)));
    assert.ok(reopened);
    assert.equal(reopened.filingUnit.dependents[1][key], false);
    for (const value of [false, true, undefined]) {
      reopened.filingUnit.dependents[1][key] = value;
      const { fields, result } = page(reopened);
      assert.equal(result.netTax?.toFixed(2), golden.sibling.toFixed(2));
      if (value === undefined) assert.deepEqual(fields, []);
      else saved(fields, [2, value]);
    }
  }
});

test("changing the answered teen to an unclaimed sibling keeps both No and Yes resettable", () => {
  for (const value of [false, true]) {
    const s = family();
    const teen = s.filingUnit.dependents[1];
    teen.eitcQualifyingChild = false;
    answer(s, 2, value);
    teen.relationship = "sibling";
    const reopened = reload(s);
    const { fields, result } = page(reopened);
    assert.equal(result.netTax?.toFixed(2), value ? "-5085.34" : "-5185.34");
    saved(fields, [2, value]);
    answer(reopened, 2);
    assert.equal(page(reopened).result.netTax?.toFixed(2), "-5185.34");
    assert.deepEqual(page(reopened).fields, []);
  }
});

test("two saved Yes answers count separately on both filed passes", () => {
  const { teens, check } = filed(21640, 1000, 2);
  for (const teen of teens) Object.assign(teen, { [key]: true, monthsInHome: 5, eitcQualifyingChild: false });
  for (const [i, credit] of golden.savedYesCredit.entries()) {
    if (i) delete teens[i - 1][key];
    check(credit);
  }
});

test("both saved Yes answers have Reset even when only resetting both changes tax", () => {
  const s = family();
  const u = s.filingUnit;
  u.adults[0].grossAnnualWages = 10500;
  u.dependents.push({ ...u.dependents[1], id: "third", age: 15 });
  for (const teen of u.dependents.slice(1))
    Object.assign(teen, { [key]: true, monthsInHome: 5, eitcQualifyingChild: false });
  for (const [i, total] of golden.savedYes.entries()) {
    const { fields, result } = page(s);
    assert.equal(Math.round(result.netTax ?? NaN), total);
    saved(fields, ...[2, 3].slice(i).map((n): [number, boolean] => [n, true]));
    if (fields.length) answer(s, 2 + i);
  }
});

test("500 partial Oregon returns agree with every Yes/No completion at a fixed January age", () => {
  let seed = 1281;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  for (let i = 0; i < 500; i++) {
    const age = [3, 6, 7, 1 + pick(12)][pick(4)];
    const { s, row, children } = careFamily(
      5000 + pick(105000),
      [1, 5, 1 + pick(15000)][pick(3)],
      age,
      pick(2) ? (pick(4) ? pick(40000) : 0) : undefined,
    );
    row.orAgeOnJanuary1 = age - pick(2);
    const open: typeof children = [];
    const count = 1 + pick(4);
    for (let n = 1; n <= count; n++) {
      const teen = { ...children[1], id: `teen-${n}`, age: 14 + pick(3) };
      children[n] = teen;
      teen.relationship = pick(2) ? "stepchild" : "child";
      teen.monthsInHome = [5, 7, 12, 12][pick(4)];
      teen.eitcQualifyingChild = teen.monthsInHome > 6;
      teen.childTaxCreditQualifyingChild = teen.eitcQualifyingChild && !pick(4);
      delete teen[key];
      if (teen.childTaxCreditQualifyingChild || !teen.eitcQualifyingChild) continue;
      if (pick(3)) open.push(teen);
      else teen[key] = !!pick(2);
    }
    const unanswered = children.filter(d => d[key] === undefined);
    const partial = personal(s);
    const totals = Array.from({ length: 2 ** open.length }, (_, mask) => {
      for (const [bit, teen] of open.entries()) teen[key] = !!(mask & (1 << bit));
      const complete = personal(s);
      assert.equal(complete.tax.status, "complete", `completion ${mask} of family ${i}`);
      return complete.tax.netYearlyTax;
    });
    const expected = new Set(totals).size === 1 ? totals[0] : null;
    assert.equal(partial.tax.netYearlyTax, expected, `family ${i}`);
    const relevant = open.filter((_, bit) => totals.some((v, mask) => v !== totals[mask ^ (1 << bit)]));
    const asked = unanswered.filter(d => partial.inputs.orCareMembers?.has(d.id));
    assert.deepEqual(asked, relevant, `family ${i}`);
    if (expected === null) {
      assert.equal(partial.incomeTax.status, "incomplete");
      assert.ok(partial.incomeTax.gaps.some(g => g.path === key));
    }
  }
});

test("saved answers follow the draft without an estimate, including after age and state changes", () => {
  for (const away of [false, true]) {
    const s = family(away);
    const view = viewSchema.parse({ topic, destination: away ? "US-OR" : "US-TX" });
    const fields = () => fieldsFor(topic, s, view).filter(f => f.id.startsWith(key));
    const teen = s.filingUnit.dependents[1];
    teen[key] = false;
    for (const age of [14, 10, 15]) {
      teen.age = age;
      saved(fields(), [2, false]);
    }
    if (away) view.destination = "US-FL";
    else s.home = "US-FL";
    assert.deepEqual(fields(), []);
    if (away) view.destination = "US-OR";
    else s.home = "US-OR";
    saved(fields(), [2, false]);
    removePeople(s, [teen.id]);
    assert.deepEqual(fields(), []);
  }
});

test("saved answers survive the third review’s thirteenth birthday and Someone else cases", () => {
  for (const away of [false, true]) {
    const s = family(away);
    const u = s.filingUnit;
    u.adults[0].grossAnnualWages = 30000;
    u.dependents.push({ ...u.dependents[1], age: 15, id: "third", [key]: false });
    Object.assign(u.dependents[1], { age: 13, childTaxCreditQualifyingChild: true });
    assert.ok(u.dependentCare);
    u.dependentCare.excludedDependentCareBenefits = 7000;
    saved(page(reload(s)).fields, [3, false]);

    const disabled = structuredClone(s);
    const unit = disabled.filingUnit;
    unit.adults[0].grossAnnualWages = 4000;
    Object.assign(unit.dependents[0], {
      age: 18,
      permanentlyDisabled: true,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    });
    unit.dependentCare = {
      persons: [
        {
          personId: unit.dependents[0].id,
          ageAtCare: 18,
          orAgeOnJanuary1: 18,
          incapableOfSelfCare: true,
          netExpenses: 1000,
        },
      ],
    };
    saved(page(reload(disabled)).fields, [3, false]);

    u.filingStatus = "married-filing-jointly";
    u.adults.push({ ...u.adults[0], id: "spouse" });
    u.dependentCare = { persons: [{ personId: "outside", ageAtCare: 6, netExpenses: 10000 }] };
    u.nmPitRc = { custodialYearEndAges: { outside: 7 } };
    for (const wage of [58000, 74000]) {
      for (const adult of u.adults) adult.grossAnnualWages = wage;
      u.dependents = (wage === 58000 ? [14, 15, 16] : [14, 15, 16, 14, 15]).map((age, i) => ({
        ...u.dependents[0],
        id: `teen-${i}`,
        age,
        childTaxCreditQualifyingChild: i > 0,
        [key]: undefined,
      }));
      for (const value of [true, false]) {
        u.dependents[0][key] = value;
        saved(page(reload(s)).fields, [1, value]);
      }
    }
  }
});

for (const { income, teens, no } of golden.staleJanuary) {
  test(`a stale January age at $${income} keeps Yes editable and Reset asks again`, () => {
    for (const away of [false, true]) {
      let s = family(away);
      const u = s.filingUnit;
      u.adults[0].grossAnnualWages = income;
      assert.ok(u.dependentCare);
      Object.assign(u.dependentCare.persons[0], { netExpenses: 10000, orAgeOnJanuary1: 6 });
      if (teens === 2) u.dependents.push({ ...u.dependents[1], id: "third", age: 15 });
      const ids = teens === 1 ? [2] : [2, 3];
      for (const n of ids) u.dependents[n - 1][key] = false;
      s = reload(s);
      s.filingUnit.dependents[0].age = 8;
      const check = (value: boolean) => {
        const { fields, result } = page(s);
        saved(fields, ...ids.map((n): [number, boolean] => [n, value]));
        if (value) {
          assert.equal(result.status, "blank");
          assert.ok(result.questions.some(q => q.path === "orAgeOnJanuary1"));
        } else assert.equal(result.netTax?.toFixed(2), no.toFixed(2));
      };
      check(false);
      for (const n of ids) answer(s, n, true);
      check(true);
      s = reload(s);
      check(true);
      for (const n of ids) answer(s, n, false);
      check(false);
      for (const n of ids) answer(s, n);
      const blank = page(reload(s));
      assert.equal(blank.result.status, "blank");
      assert.ok(blank.result.questions.some(q => q.path === key));
      assert.deepEqual(
        blank.fields.map(f => [f.id, f.entry]),
        ids.map(n => [id(n), ""]),
      );
      answer(s, 2, false);
      assert.equal(page(s).result.netTax?.toFixed(2), no.toFixed(2));
    }
    const { row, check, teens: people } = filed(income, 10000, teens);
    row.orAgeOnJanuary1 = 5; // Below the possible range for age seven.
    check(null);
    for (const person of people) person[key] = true;
    check(null, "orAgeOnJanuary1");
    people[0][key] = false;
    check(0);
  });
}

test("the poverty ceiling still settles a saved January age that became stale", () => {
  const { s, children, row } = careFamily(120000, 1000, 7);
  children[1][key] = true;
  row.orAgeOnJanuary1 = 6;
  for (const age of [7, 8]) {
    children[0].age = age;
    assert.equal(personal(s).tax.netYearlyTax?.toFixed(2), golden.aboveTable.toFixed(2));
    const { result, fields } = page(s);
    assert.equal(result.netTax?.toFixed(2), golden.aboveTable.toFixed(2));
    saved(fields, [2, true]);
  }
});

test("when every size needs January age, the engine asks only for that age", () => {
  // $41,000 falls in row J for both five and six members.
  const { s, children, row } = careFamily(41000, 1000, 6);
  for (let i = 0; i < 3; i++)
    children.push({ ...children[1], id: `claimed-${i}`, childTaxCreditQualifyingChild: true });
  for (const member of [undefined, true, false]) {
    children[1][key] = member;
    delete row.orAgeOnJanuary1;
    const result = personal(s);
    assert.equal(result.inputs.orCareMembers?.size, 0);
    assert.equal(result.incomeTax.status, "incomplete");
    assert.ok(result.incomeTax.gaps.some(g => g.path === "orAgeOnJanuary1"));
    for (const { age, credit } of golden.ageStep) {
      row.orAgeOnJanuary1 = age;
      const { incomeTax } = personal(s);
      assert.equal(incomeTax.status, "complete");
      assert.equal(
        incomeTax.value.stateTaxes[0].returnLines["credit:or-working-family-dependent-care:applied"],
        credit,
      );
    }
  }
});
