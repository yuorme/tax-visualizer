import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import {
  applyCareDraft,
  type CareDraftRow,
  careDraftFromScenario,
  namedPersonIds,
  nextCarePerson,
  stageCareDraft,
  syncCareDraftRows,
  syncDependentCareWithFilingUnit,
} from "../../../src/us/ui/topics/care.ts";
import { fieldsFor, fileByChild, numberByChild, stageTopicEdit } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child } from "../p5/helpers.ts";

const row = (days: number, dailyFee: number) => ({ days, dailyFee });

/** Children a and b, "other" on the federal claim and "away" known only from a New Mexico statement. */
function family(statements: Record<string, ReturnType<typeof row>[]> = {}) {
  const s = changeHome(defaultUsScenario(), "US-NV");
  const { filingUnit } = s;
  filingUnit.dependents = [
    { ...child("a"), age: 8 },
    { ...child("b"), age: 12 },
  ];
  filingUnit.dependentCare = {
    persons: [
      { personId: "a", ageAtCare: 8, netExpenses: 3000 },
      { personId: "other", ageAtCare: 9, netExpenses: 500 },
    ],
  };
  filingUnit.nmPitRc = { custodialYearEndAges: { other: 9 }, qualifyingCare: statements };
  return s;
}

function editor(statements: Record<string, ReturnType<typeof row>[]>) {
  const view = viewSchema.parse({ topic: "Dependent care", region: "west" });
  let s = family(statements);
  let filed = new Map<string, string>();
  return {
    edit(id: string, value?: string) {
      const field = fieldsFor(view.topic, s, view).find(f => f.id === id);
      assert.ok(field, id);
      const numbered = numberByChild(s.filingUnit, filed);
      const next = stageTopicEdit(s, view, numbered, field, value);
      filed = fileByChild(s.filingUnit, numbered);
      s = next;
    },
    remove(...ids: string[]) {
      const { filingUnit } = structuredClone(s);
      filingUnit.dependents = filingUnit.dependents.filter(d => !ids.includes(d.id));
      syncDependentCareWithFilingUnit(s.filingUnit, filingUnit);
      const draft = careDraftFromScenario(filingUnit);
      applyCareDraft(filingUnit, { ...draft, rows: draft.rows.filter(r => !ids.includes(r.personId)) });
      s = { ...s, filingUnit };
    },
    reverse() {
      s = { ...s, filingUnit: { ...s.filingUnit, dependents: s.filingUnit.dependents.toReversed() } };
    },
    drafts: () => Object.fromEntries(numberByChild(s.filingUnit, filed)),
    saved: () => parseScenario(s).filingUnit.nmPitRc,
  };
}

test("rejected and unfinished New Mexico text stays with its child when the list changes", () => {
  const start = { a: [row(20, 2)], b: [row(300, 1), row(10, 8)], other: [row(30, 5)], away: [row(15, 3)] };
  const { edit, remove, reverse, drafts, saved } = editor(start);
  edit("nmDays-2-1", "360");
  edit("nmFee-3-2", "4");
  edit("nmAge-3", "abc");
  edit("nmDays-4-1", "0");
  reverse();
  assert.deepEqual(drafts(), { "nmDays-1-1": "360", "nmFee-3-2": "4", "nmAge-3": "abc", "nmDays-4-1": "0" });
  remove("a");
  assert.deepEqual(drafts(), { "nmDays-1-1": "360", "nmFee-2-2": "4", "nmAge-2": "abc", "nmDays-3-1": "0" });
  remove("b");
  assert.deepEqual(drafts(), { "nmFee-1-2": "4", "nmAge-1": "abc", "nmDays-2-1": "0" });
  remove("other");
  assert.deepEqual(drafts(), { "nmDays-1-1": "0" });
  assert.deepEqual(saved(), { custodialYearEndAges: {}, qualifyingCare: { away: start.away } });
});

test("clearing a child's last statement never passes the next row to another child", () => {
  const { edit, drafts, saved } = editor({ away: [row(300, 1)], outside: [row(20, 5)] });
  edit("nmDays-4-2", "7");
  edit("nmDays-4-1");
  assert.deepEqual(drafts(), {});
  assert.deepEqual(saved()?.qualifyingCare, { outside: [row(20, 5)] });
});

test("clearing a PIT-CG row moves only the unfinished text below it", () => {
  const rows = [row(200, 1), row(100, 2), row(10, 3)];
  for (const cleared of [1, 2, 3]) {
    const { edit, drafts, saved } = editor({ b: rows });
    const kept = [1, 2, 3].filter(n => n !== cleared);
    for (const n of kept) edit(`nmFee-2-${n}`, `${n}.234`);
    edit("nmDays-2-4", "5");
    edit(`nmDays-2-${cleared}`);
    assert.deepEqual(drafts(), {
      "nmFee-2-1": `${kept[0]}.234`,
      "nmFee-2-2": `${kept[1]}.234`,
      "nmDays-2-3": "5",
    });
    assert.deepEqual(
      saved()?.qualifyingCare?.b,
      kept.map(n => rows[n - 1]),
    );
  }
});

test("freeing days accepts a rejected row above the edit while another row is unfinished", () => {
  const { edit, drafts, saved } = editor({ b: [row(300, 1), row(10, 8), row(40, 2)] });
  edit("nmDays-2-4", "5");
  edit("nmDays-2-1", "330");
  assert.deepEqual(saved()?.qualifyingCare?.b[0], row(300, 1));
  edit("nmDays-2-3", "20");
  assert.deepEqual(drafts(), { "nmDays-2-4": "5" });
  assert.deepEqual(saved()?.qualifyingCare?.b, [row(330, 1), row(10, 8), row(20, 2)]);
});

test("a child's statements can fill all 365 days of 2026 and no more", () => {
  const { edit, drafts, saved } = editor({ b: [row(300, 1), row(10, 8)] });
  edit("nmDays-2-1", "356");
  assert.deepEqual(drafts(), { "nmDays-2-1": "356" });
  assert.deepEqual(saved()?.qualifyingCare?.b[0], row(300, 1));
  edit("nmDays-2-1", "355");
  assert.deepEqual(drafts(), {});
  assert.deepEqual(saved()?.qualifyingCare?.b, [row(355, 1), row(10, 8)]);
});

test("a rejected federal entry keeps that person's last value while other edits and removals stand", () => {
  const start = family({ other: [row(30, 5)], b: [row(20, 1)] });
  start.filingUnit.dependentCare?.persons.push({ personId: "b", ageAtCare: 11, netExpenses: 700 });
  const draft = careDraftFromScenario(start.filingUnit);
  const [a, , b] = draft.rows;
  const added: CareDraftRow = { personId: "new", ageAtCare: "", netExpenses: "400", incapableOfSelfCare: false };
  const rows = [
    { ...a, netExpenses: "abc", incapableOfSelfCare: true },
    { ...b, ageAtCare: "3", netExpenses: "900" },
    added,
  ];
  const unit = structuredClone(start.filingUnit);
  assert.equal(stageCareDraft(unit, { rows, excludedBenefits: "x" }), true);
  assert.deepEqual(unit.dependentCare, {
    persons: [
      { personId: "a", ageAtCare: 8, netExpenses: 3000, incapableOfSelfCare: true },
      { personId: "b", ageAtCare: 11, netExpenses: 900 },
    ],
  });
  assert.deepEqual(unit.nmPitRc, { custodialYearEndAges: {}, qualifyingCare: { b: [row(20, 1)] } });

  // Two rows for one person leave no way to tell which claim was meant to end.
  const twice = structuredClone(start.filingUnit);
  assert.equal(stageCareDraft(twice, { ...draft, rows: [a, { ...b, personId: "a" }] }), true);
  assert.deepEqual(twice, start.filingUnit);

  assert.equal(stageCareDraft(unit, { rows: [], excludedBenefits: "" }, true), false);
  assert.equal(unit.dependentCare, undefined);
});

test("federal drafts follow the household: people who left go, and a corrected age carries over", () => {
  const { filingUnit } = family();
  const { rows } = careDraftFromScenario(filingUnit);
  rows[0].netExpenses = "abc";
  const older = { ...filingUnit, dependents: [{ ...filingUnit.dependents[0], age: 14 }] };
  assert.deepEqual(syncCareDraftRows(filingUnit, older, rows), [{ ...rows[0], ageAtCare: "14" }, rows[1]]);
  // Text that never matched the child's age is still the user's to correct.
  rows[0].ageAtCare = "3";
  assert.deepEqual(syncCareDraftRows(filingUnit, older, rows)[0], rows[0]);
  assert.deepEqual(syncCareDraftRows(filingUnit, { ...filingUnit, dependents: [] }, rows), [rows[1]]);
});

test("either age can be corrected first while a federal expense or a New Mexico fee is blank", () => {
  const view = viewSchema.parse({ topic: "Dependent care", region: "west" });
  for (const first of ["December", "service"]) {
    const statements = { other: [row(150, 8)], a: [row(10, 2)] };
    let s = family(statements);
    const draft = careDraftFromScenario(s.filingUnit);
    const other = draft.rows[1];
    let filed = new Map<string, string>();
    function edit(id: string, value: string) {
      const field = fieldsFor(view.topic, s, view).find(f => f.id === id);
      assert.ok(field);
      const numbered = numberByChild(s.filingUnit, filed);
      const next = stageTopicEdit(s, view, numbered, field, value);
      filed = fileByChild(s.filingUnit, numbered);
      s = next;
    }
    if (first === "December") {
      other.netExpenses = "";
      edit("nmAge-3", "11");
    } else {
      edit("nmFee-3-1", "");
      other.ageAtCare = "11";
    }
    assert.equal(stageCareDraft(s.filingUnit, draft, false, filed), true);
    const saved = parseScenario(s).filingUnit;
    assert.deepEqual(saved.nmPitRc, { qualifyingCare: statements, custodialYearEndAges: { other: 9 } });
    assert.deepEqual(saved.dependentCare?.persons[1], { personId: "other", ageAtCare: 9, netExpenses: 500 });

    // Change the person's position and another attribute before the ages agree.
    draft.rows.reverse();
    other.incapableOfSelfCare = true;
    if (first === "December") other.ageAtCare = "11";
    else edit("nmAge-3", "11");
    assert.equal(stageCareDraft(s.filingUnit, draft, false, filed), first === "December");
    const corrected = parseScenario(s).filingUnit;
    assert.deepEqual(corrected.nmPitRc, { qualifyingCare: statements, custodialYearEndAges: { other: 11 } });
    assert.deepEqual(corrected.dependentCare?.persons[0], {
      personId: "other",
      ageAtCare: 11,
      netExpenses: 500,
      incapableOfSelfCare: true,
    });
    assert.deepEqual(
      Object.fromEntries(numberByChild(corrected, filed)),
      first === "December" ? {} : { "nmFee-3-1": "" },
    );
  }
});

test("care edits preserve exact IDs and itemized claims even when another age cannot be staged", () => {
  const id = " Alex ";
  const statements = { [id]: [row(25, 2)], other: [row(150, 8)] };
  const { filingUnit } = family(statements);
  const payments = [{ serviceMonth: 5, qualifiedDcFacility: true, amountPaid: 123.45 }];
  const alex = { personId: id, ageAtCare: 8, residenceTestMet: true, netExpenses: payments };
  filingUnit.dependentCare?.persons.push(alex);
  const draft = careDraftFromScenario(filingUnit);
  draft.rows[2].ageAtCare = "9";
  draft.rows[1].netExpenses = "";
  // Neither the entered nor the saved service age agrees with the current December edit.
  filingUnit.nmPitRc = { qualifyingCare: statements, custodialYearEndAges: { other: 11 } };
  assert.equal(stageCareDraft(filingUnit, draft), true);
  assert.deepEqual(filingUnit.dependentCare?.persons.slice(1), [
    { personId: "other", ageAtCare: 9, netExpenses: 500 },
    { ...alex, ageAtCare: 9 },
  ]);
  assert.deepEqual(filingUnit.nmPitRc, { qualifyingCare: statements, custodialYearEndAges: { other: 11 } });
  draft.rows.splice(1, 1);
  assert.equal(stageCareDraft(filingUnit, draft), false);
  assert.deepEqual(filingUnit.nmPitRc, { qualifyingCare: { [id]: statements[id] }, custodialYearEndAges: {} });
});

test("a new person never takes an ID that a claim still names", () => {
  const { filingUnit } = family({ "care-person-1": [row(300, 5)] });
  filingUnit.neForm7203CertifiedChildIds = ["dependent-1"];
  filingUnit.dependents = [];
  assert.equal(nextCarePerson(filingUnit, []).personId, "care-person-2");
  for (const id of ["care-person-1", "dependent-1", "other", "a"]) assert.ok(namedPersonIds(filingUnit).has(id), id);
});
