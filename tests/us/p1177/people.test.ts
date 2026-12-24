import assert from "node:assert/strict";
import { test } from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { newPersonId, removePeople } from "../../../src/us/ui/people.ts";
import { linkedDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";

const child = (id: string, age: number) => ({
  id,
  age,
  relationship: "child" as const,
  eligibleSsn: true,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
  monthsInHome: 12,
  fullTimeStudent: false,
  permanentlyDisabled: false,
});
const adult = (id: string) => ({ id, age: 40, eligibleSsn: true, grossAnnualWages: 30000 });
function family(more: object = {}, top: object = {}): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home: "US-NM",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      adults: [adult("adult-1"), adult("adult-2")],
      dependents: [child("dependent-1", 5), child("dependent-2", 8)],
      ...more,
    },
    ...top,
  });
}
/** Remove people the way the form does, by leaving them out of the lists. */
function without(before: UsScenario, ids: string[]) {
  const after = structuredClone(before);
  const unit = after.filingUnit;
  unit.adults = unit.adults.filter(({ id }) => !ids.includes(id));
  unit.dependents = unit.dependents.filter(({ id }) => !ids.includes(id));
  if (unit.dependentCare)
    unit.dependentCare.persons = unit.dependentCare.persons.filter(({ personId }) => !ids.includes(personId));
  return { after, retired: removePeople(before, after) };
}

test("an id is never given to a second person", () => {
  const s = family();
  assert.equal(newPersonId("dependent", s, { from: 3 }), "dependent-3");
  const { after, retired } = without(s, ["dependent-2"]);
  assert.equal(retired, 2);
  assert.equal(newPersonId("dependent", after, { from: 2, retired }), "dependent-3");
  // A lower number that was removed earlier stays retired too.
  assert.equal(newPersonId("dependent", after, { from: 1, retired: 7 }), "dependent-8");
  assert.equal(newPersonId("adult", after, { from: 2, retired, used: ["adult-3"] }), "adult-4");
  // Links from before the number was saved can still name someone who has left.
  const old = family({ neForm7203ReservedAmount: 100, neForm7203CertifiedChildIds: ["dependent-3"] });
  assert.equal(newPersonId("dependent", old, { from: 3 }), "dependent-4");
});

test("removing people removes every fact about them and nothing else", () => {
  const before = family(
    {
      dependentCare: {
        persons: [
          { personId: "dependent-1", ageAtCare: 5, netExpenses: 100 },
          { personId: "care-person-4", ageAtCare: 9, netExpenses: 200 },
        ],
      },
      nmPitRc: {
        additionalHouseholdIncome: 0,
        custodialYearEndAges: { "care-person-4": 9 },
        qualifyingCare: {
          "dependent-1": [{ days: 10, dailyFee: 5 }],
          "dependent-2": [{ days: 20, dailyFee: 5 }],
          "care-person-4": [{ days: 30, dailyFee: 5 }],
        },
      },
      neForm7203ReservedAmount: 100,
      neForm7203CertifiedChildIds: ["dependent-1", "dependent-2"],
    },
    { nmCoveredQuarters: { "adult-1": 4, "adult-2": 3 }, orWbfHours: { "adult-2": 1000 } },
  );
  const kept = structuredClone(before);
  const { after, retired } = without(before, ["dependent-2", "care-person-4", "adult-2"]);
  assert.equal(retired, 4);
  assert.deepEqual(before, kept, "the accepted household isn't touched");
  assert.deepEqual(after.filingUnit.nmPitRc, {
    additionalHouseholdIncome: 0,
    qualifyingCare: { "dependent-1": [{ days: 10, dailyFee: 5 }] },
  });
  assert.deepEqual(after.filingUnit.neForm7203CertifiedChildIds, ["dependent-1"]);
  assert.deepEqual(after.nmCoveredQuarters, { "adult-1": 4 });
  assert.equal(after.orWbfHours, undefined, "not answered, rather than answered for nobody");
  assert.equal(without(before, []).retired, 0);
  assert.deepEqual(without(before, []).after, before);
});

test("an answer of none survives when someone else is removed", () => {
  const { after } = without(family({ neForm7203CertifiedChildIds: [], nmPitRc: { qualifyingCare: {} } }), [
    "dependent-2",
  ]);
  assert.deepEqual(after.filingUnit.neForm7203CertifiedChildIds, []);
  assert.deepEqual(after.filingUnit.nmPitRc, { qualifyingCare: {} });
});

test("the retired number travels in the link only when someone was removed", () => {
  const scenario = family();
  const plain = wageHash({ scenario, defaults: [] });
  assert.doesNotMatch(plain, /retired/);
  assert.equal(linkedDraft(scenario, plain).retired, undefined);
  const hash = wageHash({ scenario, defaults: [], retired: 5 });
  assert.equal(linkedDraft(scenario, hash).retired, 5);
  for (const wrong of ["-1", "x", "1.5", "1e99"])
    assert.equal(linkedDraft(scenario, plain.concat(`&retired=${wrong}`)).retired, undefined, wrong);
});
