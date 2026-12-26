import assert from "node:assert/strict";
import test from "node:test";
import { wageEdit } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { creditAssumption, usualCredits } from "../../../src/us/ui/wages/credits.ts";
import { linkedDraft, savedDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";
import { readFilingUnit, savedEntries, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";

const d = household([60000], [40], [5]).filingUnit.dependents[0];
const answers = (ctc: boolean, odc: boolean, eitc: boolean) => ({
  childTaxCreditQualifyingChild: ctc,
  otherDependentCreditEligible: odc,
  eitcQualifyingChild: eitc,
});
const relative = answers(false, true, false);
const none = answers(false, false, false);
const young = answers(true, false, true);
const older = answers(false, true, true);

for (const relationship of ["stepchild", "foster-child", "sibling", "descendant"] as const) {
  test(`${relationship} · §§152(c), 24 and 32 before state identification rules`, () => {
    const person = { ...d, relationship };
    for (const monthsInHome of [0, 3, 6]) {
      assert.deepEqual(usualCredits({ ...person, monthsInHome }, [40]), none);
      assert.deepEqual(usualCredits({ ...person, monthsInHome, age: 0 }, [40]), young);
    }
    assert.deepEqual(usualCredits({ ...person, monthsInHome: 7 }, [40]), young);
    assert.deepEqual(usualCredits({ ...person, permanentlyDisabled: true }, [40]), none);
    assert.deepEqual(usualCredits({ ...person, providedOverHalfOwnSupport: true }, [40]), answers(false, false, true));
    assert.deepEqual(usualCredits({ ...person, eligibleSsn: false }, [40]), older);
    assert.deepEqual(usualCredits({ ...person, age: 16 }, [16]), relative);
    assert.deepEqual(usualCredits({ ...person, age: 16 }, [16, 17]), young);
    for (const age of [17, 18, 19, 23, 24, 40, 70]) {
      assert.deepEqual(usualCredits({ ...person, age }, [40]), age < 19 ? older : relative);
      assert.deepEqual(usualCredits({ ...person, age, fullTimeStudent: true }, [40]), age < 24 ? older : relative);
    }
  });
}

test("only a qualifying relative has the 2026 gross income test", () => {
  for (const person of [
    { ...d, relationship: "other" as const, age: 70 },
    { ...d, age: 24, fullTimeStudent: true },
  ]) {
    assert.deepEqual(usualCredits({ ...person, grossIncome: 5299 }, [40]), relative);
    assert.deepEqual(usualCredits({ ...person, grossIncome: 5300 }, [40]), none);
    assert.deepEqual(usualCredits({ ...person, providedOverHalfOwnSupport: true }, [40]), none);
  }
  assert.deepEqual(usualCredits({ ...d, age: 19, fullTimeStudent: true, grossIncome: 5300 }, [40]), older);
  assert.deepEqual(usualCredits({ ...d, age: 16, grossIncome: 5300 }, [40]), young);
  assert.deepEqual(usualCredits({ ...d, relationship: "other" }, [40]), relative);
});

test("income entries clear and reapply the relative test without changing the student rule", () => {
  const s = household([60000], [40], [70]);
  s.filingUnit.dependents[0].relationship = "other";
  const roster = rosterOf(s.filingUnit);
  const defaults = new Set(Object.keys(none).map(k => `${k}-1`));
  for (const income of [0, 5299, 5300, undefined]) {
    const values = savedEntries(s);
    values["dependent-income-1"] = income;
    const entries = withCreditDefaults(k => values[k], defaults, roster, s.filingUnit);
    s.filingUnit = readFilingUnit(s.filingUnit, entries, roster);
    assert.equal(savedEntries(s)["dependent-income-1"], income);
    assert.equal(s.filingUnit.dependents[0].otherDependentCreditEligible, income !== 5300);
  }
});

test("entered claims override each box independently and the disclosure names the income limit and ITIN", () => {
  const s = wageEdit(household([60000], [40], [5]), {
    "relationship-1": "sibling",
    "childTaxCreditQualifyingChild-1": false,
    "otherDependentCreditEligible-1": true,
    "eitcQualifyingChild-1": false,
  });
  assert.deepEqual(s.filingUnit.dependents[0], { ...d, relationship: "sibling", ...relative });
  const parent = wageEdit(s, { "relationship-1": "other", "dependent-age-1": 70, "eligibleSsn-1": false });
  const assumption = creditAssumption(parent.filingUnit, 0);
  assert.match(assumption?.description ?? "", /parent or relative.*support.*ITIN/);
  assert.match(assumption?.relative ?? "", /\$5,300/);
  assert.equal(creditAssumption(parent.filingUnit, 0, false)?.relative, "");
});

test("old links and saves with unchecked defaults retain the previous claims", t => {
  const scenario = household([60000], [40], [5]);
  Object.assign(scenario.filingUnit.dependents[0], { relationship: "stepchild", ...none });
  const defaults = Object.keys(none).map(k => `${k}-1`);
  const raw = { scenario, defaults };
  const link = linkedDraft(scenario, wageHash(raw));
  assert.deepEqual(link.defaults, []);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => JSON.stringify(raw) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  assert.deepEqual(savedDraft(), link);
  assert.deepEqual(linkedDraft(scenario, wageHash({ scenario, defaults: [] })).defaults, []);
  Object.assign(scenario.filingUnit.dependents[0], young);
  assert.deepEqual(linkedDraft(scenario, wageHash(raw)).defaults, defaults);
});
