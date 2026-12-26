import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { usualCredits } from "../../../src/us/ui/wages/credits.ts";
import { readFilingUnit, savedEntries, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";

const ordinary = (d: Parameters<typeof usualCredits>[0]) => usualCredits(d, [40]);
const child = {
  age: 8,
  relationship: "child",
  eligibleSsn: true,
  monthsInHome: 12,
  fullTimeStudent: false,
  permanentlyDisabled: false,
} as const;
const answers = (ctc: boolean, odc: boolean, eitc: boolean) => ({
  childTaxCreditQualifyingChild: ctc,
  otherDependentCreditEligible: odc,
  eitcQualifyingChild: eitc,
});

test("ordinary dependent answers at each year-end age boundary", () => {
  for (const age of [0, 4, 8, 16]) assert.deepEqual(ordinary({ ...child, age }), answers(true, false, true));
  for (const age of [17, 18]) assert.deepEqual(ordinary({ ...child, age }), answers(false, true, true));
  for (const age of [19, 23]) {
    assert.deepEqual(ordinary({ ...child, age }), answers(false, true, false));
    assert.deepEqual(ordinary({ ...child, age, fullTimeStudent: true }), answers(false, true, true));
  }
  assert.deepEqual(ordinary({ ...child, age: 24, fullTimeStudent: true }), answers(false, true, false));
  assert.deepEqual(ordinary({ ...child, age: 24, permanentlyDisabled: true }), answers(false, false, false));
  assert.deepEqual(ordinary({ ...child, age: NaN }), answers(false, false, false));
});

test("relationship, months, SSN and support are separate facts", () => {
  const none = answers(false, false, false);
  for (const relationship of ["stepchild", "foster-child", "sibling", "descendant"] as const)
    assert.deepEqual(ordinary({ ...child, relationship }), answers(true, false, true));
  assert.deepEqual(ordinary({ ...child, relationship: "other" }), answers(false, true, false));
  for (const monthsInHome of [0, 5, 6]) {
    assert.deepEqual(ordinary({ ...child, monthsInHome }), none);
    assert.deepEqual(ordinary({ ...child, monthsInHome, age: 0 }), answers(true, false, true));
  }
  assert.deepEqual(ordinary({ ...child, monthsInHome: 7 }), answers(true, false, true));
  assert.deepEqual(ordinary({ ...child, eligibleSsn: false }), answers(false, true, true));
  assert.deepEqual(ordinary({ ...child, permanentlyDisabled: true }), none);
  assert.deepEqual(ordinary({ ...child, providedOverHalfOwnSupport: true }), answers(false, false, true));
});

test("an EITC child must be younger than at least one filer", () => {
  const student = { ...child, age: 23, fullTimeStudent: true };
  for (const ages of [[21], [21, 21], [23, 21]])
    assert.deepEqual(usualCredits(student, ages), answers(false, true, false));
  for (const ages of [[25], [25, 21], [21, 25]])
    assert.deepEqual(usualCredits(student, ages), answers(false, true, true));
  assert.deepEqual(usualCredits({ ...child, age: 18 }, [18]), answers(false, true, false));
});

test("old false answers change only for the named defaults, including during a refused age edit", () => {
  const s = defaultUsScenario();
  const unit = s.filingUnit;
  unit.dependents = [
    { id: "first", ...child, ...answers(false, false, false) },
    { id: "second", ...child, ...answers(false, false, true) },
  ];
  const saved = savedEntries(s);
  const roster = rosterOf(unit);
  const defaults = new Set([
    "childTaxCreditQualifyingChild-1",
    "eitcQualifyingChild-1",
    "otherDependentCreditEligible-2",
  ]);
  const read = () => withCreditDefaults(name => saved[name], defaults, roster, unit);
  assert.deepEqual(readFilingUnit(unit, read(), roster).dependents, [
    { id: "first", ...child, ...answers(true, false, true) },
    unit.dependents[1],
  ]);
  saved["dependent-age-1"] = NaN;
  saved["dependent-age-2"] = 24;
  assert.equal(read()("childTaxCreditQualifyingChild-1"), false);
  assert.equal(read()("eitcQualifyingChild-2"), true);
  saved["dependent-age-1"] = 17;
  assert.deepEqual(readFilingUnit(unit, read(), roster).dependents, [
    { id: "first", ...child, age: 17, ...answers(false, false, true) },
    { id: "second", ...child, age: 24, ...answers(false, true, true) },
  ]);
});
