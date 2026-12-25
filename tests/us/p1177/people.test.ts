import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  filingUnitSchema,
  parseScenario,
  pruneDcDisabilityClaimants,
  scenarioSchema,
  type UsScenario,
} from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import {
  MAX_PERSON_NUMBER,
  newPersonId,
  nextRetired,
  personGroup,
  type Roster,
  removePeople,
  resizeRoster,
  rosterOf,
} from "../../../src/us/ui/people.ts";
import {
  applyCareDraft,
  applyCareDrafts,
  careDraftFromScenario,
  nextCarePerson,
  reassignCareDraftRow,
} from "../../../src/us/ui/topics/care.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { acceptDraft, linkedDraft, openedScenario, savedDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";
import { newEntry, readFilingUnit, savedEntries } from "../../../src/us/ui/wages/fields.ts";

const joint = "married-filing-jointly";
const adult = (id: string, more: object = {}) => ({
  id,
  age: 40,
  eligibleSsn: true,
  grossAnnualWages: 30000,
  annualHealthPremium: 0,
  ...more,
});
const child = (id: string, age: number, more: object = {}) => ({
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
  ...more,
});
/** Joint with two children, unless `unit` says otherwise. */
function family(unit: object = {}, top: object = {}): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home: "US-NM",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    filingUnit: {
      filingStatus: joint,
      eligibleForFilingStatus: true,
      adults: [adult("adult-1"), adult("adult-2")],
      dependents: [child("dependent-1", 5), child("dependent-2", 8)],
      ...unit,
    },
    ...top,
  });
}

// ---- Every place that can name a person ----

type Definition = { type: string; [part: string]: unknown };
const definition = (schema: unknown) => (schema as { _zod: { def: Definition } })._zod.def;
/** Every place in a schema that holds free text (`path`) or the key of a record (`path{key}`). */
function textPlaces(schema: unknown, path = ""): string[] {
  const def = definition(schema);
  const inside = (part: unknown, at = path) => textPlaces(part, at);
  switch (def.type) {
    case "string":
      return [path];
    case "object":
      return Object.entries(def.shape as object).flatMap(([key, part]) => inside(part, path ? `${path}.${key}` : key));
    case "array":
      return inside(def.element, `${path}[]`);
    case "record":
      return [...inside(def.keyType, `${path}{key}`), ...inside(def.valueType, `${path}{}`)];
    case "union":
      return (def.options as unknown[]).flatMap(option => inside(option));
    case "optional":
      return inside(def.innerType);
    case "pipe":
      return [...inside(def.in), ...inside(def.out)];
    case "number":
    case "boolean":
    case "enum":
    case "literal":
    case "transform":
      return [];
    default:
      throw new Error(`Say where a ${def.type} can name a person (${path})`);
  }
}
const places = (schema: unknown) => [...new Set(textPlaces(schema))].sort();

test("the walk finds text in every branch, shared part, key and value", () => {
  const shared = z.strictObject({ who: z.string(), amount: z.number() });
  const schema = z.strictObject({
    list: z.array(shared).optional(),
    byPerson: z.record(
      z.string().min(1),
      z.union([z.literal("none"), z.array(shared), z.strictObject({ by: z.string() })]),
    ),
    either: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("a"), who: z.string() }),
      z.strictObject({ kind: z.literal("b"), also: shared.optional() }),
    ]),
    late: z.strictObject({ last: shared }).transform(value => value),
    size: z.enum(["small", "large"]),
  });
  assert.deepEqual(places(schema), [
    "byPerson{key}",
    "byPerson{}.by",
    "byPerson{}[].who",
    "either.also.who",
    "either.who",
    "late.last.who",
    "list[].who",
  ]);
  assert.throws(() => places(z.strictObject({ any: z.unknown() })), /unknown can name a person \(any\)/);
});

// The model works on plain JSON, and knows nothing of the code.
// biome-ignore lint/suspicious/noExplicitAny: any household, valid or not
type Plain = any;
const without = <T>(list: T[], id: string, idOf = (item: T): unknown => item) => list.filter(item => idOf(item) !== id);
/** An entry goes with its person. When no entry is left the question is open again. */
function dropEntry(holder: Plain, key: string, id: string) {
  if (!holder?.[key]) return;
  const left = Object.entries(holder[key]).filter(([owner]) => owner !== id);
  if (left.length) holder[key] = Object.fromEntries(left);
  else delete holder[key];
}
/** What a person's leaving does to each place that can name them. A place that isn't here fails the first test. */
const leaving: Record<string, (s: Plain, id: string) => void> = {
  "filingUnit.adults[].id": ({ filingUnit: u }, id) => {
    const adults = without(u.adults, id, (a: Plain) => a.id);
    if (adults.length === u.adults.length) return;
    // These describe the couple. The first two are asked again.
    delete u.caRenterEligible;
    delete u.maForm1?.assessedSpouseCount;
    u.filingStatus = "single";
    // Only spouses on a joint return have care, or months of deemed earnings, of their own.
    for (const spouse of u.adults) leaving["filingUnit.dependentCare.persons[].personId"]({ filingUnit: u }, spouse.id);
    delete u.dependentCare?.deemedEarningsMonths;
    u.adults = adults;
  },
  "filingUnit.dependents[].id": ({ filingUnit: u }, id) => {
    const had = u.dependents.length;
    u.dependents = without(u.dependents, id, (d: Plain) => d.id);
    // Nobody is left who was asked about the certificate.
    if (had && !u.dependents.length) delete u.neForm7203CertifiedChildIds;
  },
  "filingUnit.dependentCare.persons[].personId": ({ filingUnit: u }, id) => {
    if (!u.dependentCare?.persons.some((p: Plain) => p.personId === id)) return;
    u.dependentCare.persons = without(u.dependentCare.persons, id, (p: Plain) => p.personId);
    // Maine's split of the bills was for exactly these people.
    delete u.meCareProviderExpenses;
  },
  "filingUnit.dependentCare.deemedEarningsMonths[].workerId": () => {}, // With the spouse, above.
  "nmCoveredQuarters{key}": (s, id) => dropEntry(s, "nmCoveredQuarters", id),
  "orWbfHours{key}": (s, id) => dropEntry(s, "orWbfHours", id),
  "homeOverrides.moPensions{key}": (s, id) => dropEntry(s.homeOverrides, "moPensions", id),
  "filingUnit.paDescendantRelationships{key}": (s, id) => dropEntry(s.filingUnit, "paDescendantRelationships", id),
  "filingUnit.maForm1.people{key}": (s, id) => dropEntry(s.filingUnit.maForm1, "people", id),
  "filingUnit.nmPitRc.custodialYearEndAges{key}": (s, id) =>
    dropEntry(s.filingUnit.nmPitRc, "custodialYearEndAges", id),
  "filingUnit.nmPitRc.qualifyingCare{key}": (s, id) => dropEntry(s.filingUnit.nmPitRc, "qualifyingCare", id),
  "filingUnit.maForm1.filedCarePersonIds[]": ({ filingUnit: { maForm1: form } }, id) => {
    if (form?.filedCarePersonIds) form.filedCarePersonIds = without(form.filedCarePersonIds, id);
  },
  "filingUnit.defaultPremiumPayerId": ({ filingUnit: u }, id) => {
    if (u.defaultPremiumPayerId === id) delete u.defaultPremiumPayerId;
  },
  "filingUnit.dcScheduleN.claimantId": ({ filingUnit: u }, id) => {
    if (u.dcScheduleN?.claimantId === id) delete u.dcScheduleN;
  },
  // An emptied list is the No of the spouse who stays.
  "homeOverrides.dcDisabilityClaimants[]": ({ homeOverrides: o }, id) => {
    if (Array.isArray(o?.dcDisabilityClaimants)) o.dcDisabilityClaimants = without(o.dcDisabilityClaimants, id);
  },
  "filingUnit.dcRental.eligibleClaimantIds[]": ({ filingUnit: { dcRental } }, id) => {
    if (!dcRental?.eligibleClaimantIds?.includes(id)) return;
    dcRental.eligibleClaimantIds = without(dcRental.eligibleClaimantIds, id);
    // The split was between the two of them.
    delete dcRental.rentShare;
  },
  "filingUnit.dcRental.rentShare.id": () => {}, // With its payers, above.
  "homeOverrides.dcScheduleH.rentShare.id": ({ homeOverrides: o }, id) => {
    if (o?.dcScheduleH?.rentShare?.id === id) delete o.dcScheduleH.rentShare;
  },
  // These stay whole, so that the calculator asks again instead of pricing the household without the leaver.
  "homeOverrides.dcScheduleH.eligibleClaimantIds[]": () => {},
  "homeOverrides.dcScheduleH.claimantId": () => {},
  "filingUnit.neForm7203CertifiedChildIds[]": () => {},
  "filingUnit.ohMedicalPremiums.longTermCareInsuredId": () => {},
};
const notPeople = [
  "homeOverrides.inCountyFips",
  "homeOverrides.ohMunicipalBase.municipality",
  "nhHomesteadRelief.town",
];

test("every place in the contract that can name a person has its rule", () => {
  assert.deepEqual(places(scenarioSchema), [...Object.keys(leaving), ...notPeople].sort());
});

/** The people that a place names. */
function namedAt(household: Plain, place: string) {
  let found = [household];
  for (const part of place.match(/\{key\}|\{\}|\[\]|[^.[{]+/g) ?? []) {
    found = found.filter(item => item !== undefined);
    if (part === "[]") found = found.flat();
    else if (part === "{key}") found = found.flatMap(item => Object.keys(item));
    else if (part === "{}") found = found.flatMap(item => Object.values(item));
    else found = found.map(item => item[part]);
  }
  return found.filter(item => item !== undefined);
}

/** A household that says something about everybody in every place, whether or not one return could hold it all. */
function crowded([a1, a2, c1, c2, k]: string[]): Plain {
  const each = (ids: string[], value: unknown) => Object.fromEntries(ids.map(id => [id, value]));
  const all = [a1, a2, c1, c2, k];
  return {
    home: "US-NM",
    household: { annualTaxableSpending: 11708, annualMiles: 0 },
    nmCoveredQuarters: each([a1, a2], 4),
    orWbfHours: each([a2], 1000),
    nhHomesteadRelief: { town: a2 },
    filingUnit: {
      filingStatus: joint,
      eligibleForFilingStatus: true,
      caRenterEligible: "one-spouse",
      adults: [adult(a1), adult(a2, { hiDisability: true })],
      dependents: [child(c1, 5, { idFoodMonths: 0 }), child(c2, 8)],
      ohMedicalPremiums: { withoutMedicareOrEmployerPlan: 0, longTermCare: 1, longTermCareInsuredId: a2 },
      maForm1: { assessedSpouseCount: 1, filedCarePersonIds: all, people: each(all, { memberAtYearEnd: true }) },
      paDescendantRelationships: each([c1, c2], "grandchild"),
      neForm7203ReservedAmount: 1500,
      neForm7203CertifiedChildIds: [c1, c2],
      dcRental: {
        housing: "taxable-unassisted",
        eligibleClaimantIds: [a1, a2],
        rentShare: { id: a1, monthly: 175 },
      },
      dcScheduleN: { claimantId: a2, courtOrderDays: 200 },
      nmPitRc: {
        additionalHouseholdIncome: 0,
        custodialYearEndAges: each([k], 9),
        qualifyingCare: each([c1, c2, k], [{ days: 10, dailyFee: 5 }]),
      },
      dependentCare: {
        persons: all.map((personId, i) => ({
          personId,
          ageAtCare: [40, 40, 5, 8, 9][i],
          netExpenses: 100,
          incapableOfSelfCare: [true, false, undefined, false, true][i],
        })),
        deemedEarningsMonths: [{ month: 3, workerId: a2 }],
        excludedDependentCareBenefits: 7,
      },
      meCareProviderExpenses: { regular: 100, star5: 0 },
      defaultPremiumPayerId: a2,
    },
    homeOverrides: {
      home: "US-DC",
      year: 2026,
      dcDisabilityClaimants: [a2],
      dcScheduleH: {
        claimantId: a2,
        claimantAge: 71,
        eligibleClaimantIds: [a1, a2],
        rentShare: { id: a2, monthly: 500 },
      },
      moPensions: each([a1, a2], { public: 1 }),
      ohMunicipalBase: { municipality: c2 },
    },
  };
}
const ordinary = ["adult-1", "adult-2", "dependent-1", "dependent-2", "care-person-3"];
// Links and saves can hold any text as an id: a field's name, a place in a list, an answer, or part of another id.
const unusual = [
  ["1", "annualTaxableSpending", "0", "2", "length"],
  ["filingUnit", "adults", "dependents", "homeOverrides", "id"],
  ["kid", "kid a", "kid b", " kid", "kid a "],
  ["constructor", "__proto__", "toString", "hasOwnProperty", "prototype"],
  ["single", joint, "child", "taxable-unassisted", "grandchild"],
  ["dependent-9007199254740991", "adult-9007199254740993", "x-1e99", "-1", 'kid"a'],
];
/** What the editor does when people leave, with the contract's own rules for DC. */
function leave(before: Plain, gone: string[]) {
  const after = structuredClone(before);
  const { filingUnit: unit } = after;
  // Someone who isn't on the return leaves with their care card, which takes the row and Maine's split of the bills.
  const cards = gone.filter(id => ![...unit.adults, ...unit.dependents].some(person => person.id === id));
  if (cards.length && unit.dependentCare) {
    const { rows } = careDraftFromScenario(unit);
    applyCareDrafts(
      unit,
      rows.filter(row => !cards.includes(row.personId)),
    );
  }
  removePeople(after, gone);
  pruneDcDisabilityClaimants(after);
  return after;
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("removing anyone does what each place's rule says, and nothing else", () => {
  let removals = 0;
  for (const ids of [ordinary, ...unusual]) {
    const [, a2, c1, c2, k] = ids;
    const before = crowded(ids);
    for (const place of Object.keys(leaving))
      assert.notEqual(namedAt(before, place).length, 0, `nobody is named at ${place}`);
    for (const gone of [[], [a2], [c2], [c1], [k], [c1, c2], [a2, k], [a2, c2], [a2, c1, c2, k]]) {
      const want = structuredClone(before);
      for (const id of gone) for (const rule of Object.values(leaving)) rule(want, id);
      assert.deepEqual(plain(leave(before, gone)), plain(want), `${gone} leaving`);
      removals++;
    }
    assert.deepEqual(before, crowded(ids), "the accepted household isn't touched");
  }
  assert.equal(removals, 63);
});

test("a care person's Yes, No and blank stay apart until the visitor answers", () => {
  const facts = ["incapableOfSelfCare", "residenceTestMet"] as const;
  const answers = [true, false, undefined];
  const payments = [{ serviceMonth: 4, qualifiedDcFacility: false, amountPaid: 900 }];
  for (const netExpenses of [900, payments])
    for (const fact of facts) {
      const persons = answers.map((answer, i) => ({
        personId: `care-person-${i + 1}`,
        ageAtCare: 9,
        netExpenses,
        ...(answer !== undefined && { [fact]: answer }),
      }));
      const { filingUnit: unit } = family({ dependents: [], dependentCare: { persons } });
      // Unfinished rows wait in the tab as text.
      applyCareDraft(unit, plain(careDraftFromScenario(unit)));
      assert.deepEqual(unit.dependentCare, { persons });
      for (const gone of [0, 1, 2]) {
        const after = structuredClone(unit);
        const { rows } = careDraftFromScenario(after);
        applyCareDrafts(after, rows.toSpliced(gone, 1));
        assert.deepEqual(after.dependentCare, { persons: persons.toSpliced(gone, 1) });
      }
    }
  // Nobody has answered for someone new or for another person on the same row.
  const { filingUnit: unit } = family({
    dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 5, incapableOfSelfCare: false, netExpenses: 0 }] },
  });
  const { rows } = careDraftFromScenario(unit);
  applyCareDrafts(unit, [...reassignCareDraftRow(unit, rows, 0, "dependent-2"), nextCarePerson(unit, [])]);
  assert.deepEqual(unit.dependentCare?.persons, [
    { personId: "dependent-2", ageAtCare: 8, netExpenses: 0 },
    { personId: "dependent-1", ageAtCare: 5, netExpenses: 0 },
  ]);
});

test("answers of nobody and none survive when someone else leaves", () => {
  const none = family(
    { neForm7203CertifiedChildIds: [], nmPitRc: { qualifyingCare: {} } },
    {
      home: "US-DC",
      homeOverrides: { home: "US-DC", year: 2026, dcDisabilityClaimants: [], dcScheduleH: { eligibleClaimantIds: [] } },
    },
  );
  const { filingUnit: unit, homeOverrides } = leave(none, ["dependent-2", "adult-2"]);
  assert.deepEqual(unit.neForm7203CertifiedChildIds, []);
  assert.deepEqual(unit.nmPitRc, { qualifyingCare: {} });
  assert.deepEqual(homeOverrides, none.homeOverrides);
  // An emptied record would say "none" too, which nobody has answered.
  const claimed = family({ nmPitRc: { qualifyingCare: { "dependent-2": [{ days: 10, dailyFee: 5 }] } } });
  assert.equal(leave(claimed, ["dependent-2"]).filingUnit.nmPitRc, undefined);
  // Without any child nobody was asked about the certificate, so a later child is.
  assert.equal(leave(none, ["dependent-1", "dependent-2"]).filingUnit.neForm7203CertifiedChildIds, undefined);
});

test("facts about the couple go with a spouse, and those about the first earner stay", () => {
  const first = {
    njFirstWorkerExcludedCareBenefits: 100,
    wiFirstSpouseCareWageAddition: 200,
    scFirstSpouseCareWageAddition: 300,
    ar2441: { firstSpouseWageAddition: 400 },
    meAdultCareExpenses: [500],
  };
  const couple = family({ ...first, caRenterEligible: "one-spouse", maForm1: { assessedSpouseCount: 1 } });
  const { filingUnit: alone } = leave(couple, ["adult-2"]);
  for (const [key, value] of Object.entries(first)) assert.deepEqual(alone[key], value, key);
  assert.deepEqual([alone.caRenterEligible, alone.maForm1], [undefined, {}]);
  // They hold as long as the couple does.
  const { filingUnit: smaller } = leave(couple, ["dependent-2"]);
  assert.deepEqual([smaller.caRenterEligible, smaller.maForm1], ["one-spouse", { assessedSpouseCount: 1 }]);
});

// ---- Ids ----

test("an id is never given to a second person", () => {
  const s = family();
  assert.equal(newPersonId("dependent", s, { from: 3 }), "dependent-3");
  const after = structuredClone(s);
  const retired = removePeople(after, ["dependent-2"]);
  assert.equal(retired, 2);
  assert.equal(newPersonId("dependent", after, { from: 2, retired }), "dependent-3");
  // A lower number that was removed earlier stays retired too.
  assert.equal(newPersonId("dependent", after, { from: 1, retired: 7 }), "dependent-8");
  assert.equal(newPersonId("adult", after, { from: 2, retired, used: ["adult-3"] }), "adult-4");
  // Links from before the number was saved can still name someone who has left.
  const old = family({ neForm7203ReservedAmount: 100, neForm7203CertifiedChildIds: ["dependent-3"] });
  assert.equal(newPersonId("dependent", old, { from: 3 }), "dependent-4");
});

test("every id the page gives out is remembered after removal, reload, Undo and through links", () => {
  const step = (s: UsScenario, previous: number | undefined, id: string) => {
    const after = structuredClone(s);
    const retired = nextRetired(previous, removePeople(after, [id]));
    const { draft, hash } = acceptDraft({ scenario: after, defaults: [], ...(retired && { retired }) }, s);
    const reopened = linkedDraft(draft.scenario, hash);
    assert.equal(reopened.retired, retired);
    const roster = rosterOf(reopened.scenario.filingUnit, reopened.retired);
    resizeRoster(roster, { dependents: 1 }, reopened.scenario);
    const added = roster.dependents[0];
    const next = structuredClone(reopened.scenario);
    next.filingUnit.dependents = [child(added, 5)];
    return { next, retired: reopened.retired, added };
  };
  // Numbers around 999,999 and across the seven-digit boundary.
  for (const [startId, firstId, secondId] of [
    ["dependent-999998", "dependent-999999", "dependent-1000000"],
    ["dependent-999999", "dependent-1000000", "dependent-1000001"],
    ["dependent-1000000", "dependent-1000001", "dependent-1000002"],
    ["dependent-9999999", "dependent-10000000", "dependent-10000001"],
  ] as const) {
    const start = family({ dependents: [child(startId, 5)] });
    const first = step(start, undefined, startId);
    assert.equal(first.added, firstId, startId);
    const second = step(first.next, first.retired, first.added);
    assert.equal(second.added, secondId, startId);
  }
  // At the tracked ceiling, newPersonId never hands out an untracked id and subsequent removals still advance.
  const nearMax = family({ dependents: [child(`dependent-${MAX_PERSON_NUMBER - 1}`, 5)] });
  const atMax = step(nearMax, undefined, `dependent-${MAX_PERSON_NUMBER - 1}`);
  assert.equal(atMax.added, `dependent-${MAX_PERSON_NUMBER}`);
  const wrapped = step(atMax.next, atMax.retired, atMax.added);
  assert.equal(wrapped.added, "dependent-1");
  const afterWrap = step(wrapped.next, wrapped.retired, wrapped.added);
  assert.equal(afterWrap.added, "dependent-2");
});

test("an old save that already holds a seven-digit id remembers it on removal", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
  try {
    for (const saved of [
      { scenario: family({ dependents: [child("dependent-1000000", 5)] }), defaults: [], retired: 999999 },
      { scenario: family({ dependents: [child("dependent-1000000", 5)] }), defaults: [], retired: 1000000 },
      family({ dependents: [child("dependent-1234567", 5)] }),
    ]) {
      store.set("taxcmp-us", JSON.stringify(saved));
      const loaded = savedDraft();
      const id = loaded.scenario.filingUnit.dependents[0].id;
      const after = structuredClone(loaded.scenario);
      const retired = nextRetired(loaded.retired, removePeople(after, [id]));
      const { draft } = acceptDraft({ scenario: after, defaults: loaded.defaults, ...(retired && { retired }) });
      store.set("taxcmp-us", JSON.stringify(draft));
      const reloaded = savedDraft();
      const roster = rosterOf(reloaded.scenario.filingUnit, reloaded.retired);
      resizeRoster(roster, { dependents: 1 }, reloaded.scenario);
      assert.notEqual(roster.dependents[0], id);
      assert.equal(roster.dependents[0], id === "dependent-1000000" ? "dependent-1000001" : "dependent-1234568");
    }
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("ids with the largest numbers leave room for new people", () => {
  for (const id of [
    "dependent-999999",
    "dependent-1000000",
    `dependent-${MAX_PERSON_NUMBER}`,
    `dependent-${MAX_PERSON_NUMBER + 1}`,
    "dependent-9007199254740991",
    "dependent-9007199254740993",
  ]) {
    const s = family({ dependents: [child(id, 5)] });
    const retired = removePeople(s, [id]);
    assert.ok(retired <= MAX_PERSON_NUMBER, `${id} retires ${retired}`);
    const roster: Roster = { adults: ["adult-1", "adult-2"], dependents: [], retired };
    resizeRoster(roster, { dependents: 6 }, s);
    assert.equal(new Set(roster.dependents).size, 6);
    assert.ok(!roster.dependents.includes(id));
  }
  // Passing a huge retired value directly never makes the search endless.
  assert.equal(newPersonId("dependent", family(), { retired: 9007199254740991 }), "dependent-3");
});

test("the retired number travels in the link only when someone was removed", () => {
  const scenario = family();
  const plain = wageHash({ scenario, defaults: [] });
  assert.doesNotMatch(plain, /retired/);
  assert.equal(linkedDraft(scenario, plain).retired, undefined);
  for (const valid of [5, 999999, 1000000, 1000001, MAX_PERSON_NUMBER]) {
    const hash = wageHash({ scenario, defaults: [], retired: valid });
    assert.equal(linkedDraft(scenario, hash).retired, valid, String(valid));
  }
  for (const wrong of ["-1", "0", "x", "1.5", "1e99", String(MAX_PERSON_NUMBER + 1), "9007199254740991"])
    assert.equal(linkedDraft(scenario, plain.concat(`&retired=${wrong}`)).retired, undefined, wrong);
});

test("everybody has a group of their own, whatever is in their id", () => {
  const ids = [...new Set([ordinary, ...unusual, ["a", "b", "a b", "a  b", "a\tb", "a\\u0020b", "\ud800"]].flat())];
  const groups = ids.map(id => personGroup("care", id));
  assert.equal(new Set(groups).size, ids.length);
  // Groups are listed with spaces between them.
  for (const group of groups) assert.doesNotMatch(group, / /);
});

// ---- Reading the form ----

/** Read the form for these rows, with the same new answers for everyone who joins. */
function read(scenario: UsScenario, filing: string, count: number, roster = rosterOf(scenario.filingUnit)) {
  const { adults, dependents } = scenario.filingUnit;
  resizeRoster(roster, { adults: filing === joint ? 2 : 1, dependents: count }, scenario);
  const saved = savedEntries(scenario);
  const entries = (name: string) => {
    if (name === "filing") return filing;
    if (name === "count") return count;
    const [, field, n] = /^(.+)-(\d+)$/.exec(name) ?? [];
    const row = Number(n) - 1;
    const adultRow = /^(wages|age|ssn)$/.test(field);
    const id = adultRow ? roster.adults[row] : roster.dependents[row];
    const known = (adultRow ? adults : dependents)[row]?.id === id;
    return known ? saved[name] : (newEntry(name) ?? 30);
  };
  const after = structuredClone(scenario);
  const rows = [...roster.adults, ...roster.dependents];
  const gone = [...adults, ...dependents].map(({ id }) => id).filter(id => !rows.includes(id));
  const retired = Math.max(roster.retired ?? 0, removePeople(after, gone));
  after.filingUnit = readFilingUnit(after.filingUnit, entries, roster);
  pruneDcDisabilityClaimants(after);
  return { after, roster, retired };
}

test("someone replaced in one edit is as new as someone replaced in two", () => {
  const before = family(
    {
      caRenterEligible: "one-spouse",
      maForm1: { assessedSpouseCount: 1 },
      dcRental: {
        housing: "taxable-unassisted",
        eligibleClaimantIds: ["adult-1", "adult-2"],
        rentShare: { id: "adult-2", monthly: 500 },
      },
      dependentCare: {
        persons: [
          { personId: "adult-2", ageAtCare: 40, netExpenses: 100, incapableOfSelfCare: true },
          { personId: "dependent-2", ageAtCare: 8, netExpenses: 200 },
        ],
        deemedEarningsMonths: [{ month: 3, workerId: "adult-2" }],
      },
      nmPitRc: { qualifyingCare: { "dependent-2": [{ days: 20, dailyFee: 5 }] } },
    },
    { orWbfHours: { "adult-1": 900, "adult-2": 1000 } },
  );
  const kept = structuredClone(before);
  // Everything while the first edit is still unfinished.
  const roster = rosterOf(before.filingUnit);
  read(before, "single", 1, roster);
  const once = read(before, joint, 2, roster);
  assert.deepEqual(before, kept, "the accepted household isn't touched");
  // The same with the household accepted in between.
  const left = read(before, "single", 1);
  const twice = read(left.after, joint, 2, rosterOf(left.after.filingUnit, left.retired));
  assert.deepEqual(once.after, twice.after);
  assert.deepEqual(
    [once.roster.adults, once.roster.dependents],
    [
      ["adult-1", "adult-3"],
      ["dependent-1", "dependent-3"],
    ],
  );
  assert.doesNotMatch(JSON.stringify(once.after), /(adult|dependent)-2"/);
  assert.equal(once.after.filingUnit.caRenterEligible, undefined);
  assert.equal(once.after.filingUnit.maForm1?.assessedSpouseCount, undefined);
  assert.equal(once.after.filingUnit.dcRental && "rentShare" in once.after.filingUnit.dcRental, false);
  // Several people who join together are different people.
  const { roster: grown } = read(left.after, joint, 4, rosterOf(left.after.filingUnit, left.retired));
  assert.deepEqual(grown.dependents, ["dependent-1", "dependent-3", "dependent-4", "dependent-5"]);
  // Rows that stay keep their people, whatever happens after them.
  assert.deepEqual(read(before, joint, 1).roster.dependents, ["dependent-1"]);
  assert.deepEqual(read(before, joint, 3).roster.dependents, ["dependent-1", "dependent-2", "dependent-3"]);
});

test("a couple's answers don't pass to another status or another spouse", () => {
  const answers = { caRenterEligible: true, maForm1: { assessedSpouseCount: 1 } };
  // An older save can still hold them after the spouse has gone.
  const alone = family({ ...answers, filingStatus: "single", adults: [adult("adult-1")] });
  for (const status of ["head-of-household", joint]) {
    const { filingUnit: unit } = read(alone, status, 2).after;
    assert.deepEqual([unit.caRenterEligible, unit.maForm1], [undefined, {}], status);
  }
  assert.deepEqual(read(alone, "single", 2).after.filingUnit.maForm1, answers.maForm1);
});

/** An example of what a schema allows. */
function example(schema: unknown): unknown {
  const def = definition(schema);
  if (def.type === "optional") return example(def.innerType);
  if (def.type === "boolean") return true;
  if (def.type === "enum") return Object.values(def.entries as object)[0];
  if (def.type === "literal") return (def.values as unknown[])[0];
  if (def.type === "union") return example((def.options as unknown[])[0]);
  if (def.type === "array") return [example(def.element)];
  if (def.type === "object")
    return Object.fromEntries(Object.entries(def.shape as object).map(([key, part]) => [key, example(part)]));
  if (def.type === "number") return 1;
  throw new Error(`No example of a ${def.type}`);
}
const { adults: adultList, dependents: dependentList } = filingUnitSchema.shape;
const [person, dependent] = [adultList, dependentList].map(list => {
  const { element } = definition(list);
  const { type } = definition(element);
  return (type === "pipe" ? definition(definition(element).in).shape : definition(element).shape) as Record<
    string,
    unknown
  >;
});

test("whoever stays keeps every fact that the form doesn't show, also through a link and a save", () => {
  let linked = 0;
  for (const [list, shape] of [
    ["adults", person],
    ["dependents", dependent],
  ] as const) {
    const facts = Object.keys(shape).filter(key => definition(shape[key]).type === "optional");
    assert.ok(facts.length > 10);
    for (const fact of facts) {
      const s = structuredClone(family());
      const value = example(shape[fact]);
      const holder = s.filingUnit[list][0] as Plain;
      holder[fact] = value;
      // The contract allows these only beside something else.
      if (list === "adults" && holder.annualQualifyingPension === undefined) holder.annualQualifyingPension = 1000;
      if (fact === "providedOverHalfOwnSupport") holder.childTaxCreditQualifyingChild = false;
      for (const [status, count] of [
        [joint, 2],
        [joint, 1],
        ["single", 1],
      ] as const) {
        const { after } = read(s, status, count);
        const kept = after.filingUnit[list][0] as Plain;
        assert.deepEqual(kept[fact], value, `${list} ${fact}`);
        let opened: UsScenario;
        try {
          opened = parseScenario(structuredClone(s));
        } catch (error) {
          // An earner's pension fact can need another one beside it. A dependent's facts all stand alone.
          assert.equal(list, "adults", `${fact}: ${error}`);
          continue;
        }
        // The contract itself forgets a few answers that nothing asks about any more.
        if ((opened.filingUnit[list][0] as Plain)[fact] === undefined) {
          assert.equal(list, "adults", fact);
          continue;
        }
        const { draft, hash } = acceptDraft({ scenario: after, defaults: [] }, s);
        const link = JSON.parse(new URLSearchParams(hash.slice(1)).get("draft") ?? "");
        for (const [name, unit] of [
          ["save", draft.scenario.filingUnit],
          ["link", link.filingUnit],
          ["reopened", openedScenario(parseScenario({ country: "US", year: 2026, ...link })).filingUnit],
        ])
          assert.deepEqual(plain(unit[list][0][fact]), plain(value), `${list} ${fact} in the ${name}`);
        linked++;
      }
    }
  }
  assert.ok(linked > 100, `${linked} links`);
});

// ---- Totals ----

const data = loadYear(2026);
function home(s: UsScenario) {
  const { home: estimate } = topicEstimate({ scenario: s }, data);
  assert.equal(estimate.status, "available");
  if (estimate.status !== "available") throw new Error("unavailable");
  const { tax } = estimate;
  return {
    status: tax.status,
    tax: tax.knownTaxSubtotal,
    gaps: tax.status === "incomplete" ? JSON.stringify(tax.gaps) : "",
  };
}
const renting = {
  tenure: "renter",
  housingSubsidyStatus: "unsubsidized",
  household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
};

test("a rent payer who leaves DC's claim is asked about again, never priced ($1,475)", () => {
  const adults = [
    adult("adult-1", { age: 70, grossAnnualWages: 24500 }),
    adult("adult-2", { age: 69, grossAnnualWages: 24900 }),
  ];
  const couple = (dcScheduleH?: object) =>
    family(
      { adults, dependents: [] },
      { home: "US-DC", ...renting, homeOverrides: { home: "US-DC", year: 2026, ...(dcScheduleH && { dcScheduleH }) } },
    );
  const share = (id: string) => ({ rentShare: { id, monthly: 175 } });
  for (const [claim, tax] of [
    // Earner 1 alone gets the whole credit as the only payer, and none after saying that nobody here pays.
    [undefined, 494.25],
    [{ eligibleClaimantIds: ["adult-1"] }, 494.25],
    [{ eligibleClaimantIds: [] }, 1969.25],
    [{ eligibleClaimantIds: ["adult-2"] }, undefined],
    [{ eligibleClaimantIds: ["adult-1", "adult-2"] }, undefined],
    [{ eligibleClaimantIds: ["adult-1", "adult-2"], ...share("adult-1") }, undefined],
    [{ eligibleClaimantIds: ["adult-1", "adult-2"], ...share("adult-2") }, undefined],
    [{ claimantId: "adult-2" }, undefined],
  ] as const) {
    const { after } = read(couple(claim), "single", 0);
    const result = home(after);
    const name = JSON.stringify(claim);
    if (tax === undefined) assert.match(result.gaps, /dcScheduleH/, name);
    else assert.deepEqual([result.status, result.tax], ["complete", tax], name);
  }
});

test("a certificate that names a child who left isn't priced for the one who stays ($1,500)", () => {
  const enrolled = { neQualifyingCareProgram: true };
  const both = family(
    {
      filingStatus: "head-of-household",
      adults: [adult("adult-1", { age: 33 })],
      dependents: [child("dependent-1", 3, enrolled), child("dependent-2", 2, enrolled)],
      neForm7203ReservedAmount: 1500,
      neForm7203CertifiedChildIds: ["dependent-1", "dependent-2"],
    },
    { home: "US-NE", ...renting },
  );
  assert.equal(home(both).status, "complete");
  const { after } = read(both, "head-of-household", 1);
  assert.match(home(after).gaps, /reserved amount attributable to eligible certified children/);
  // A No about the last child isn't an answer about the next one.
  const no = structuredClone(both);
  no.filingUnit.neForm7203CertifiedChildIds = [];
  assert.equal(home(no).status, "complete");
  const none = read(no, "head-of-household", 0);
  const next = read(none.after, "head-of-household", 1, rosterOf(none.after.filingUnit, none.retired)).after;
  next.filingUnit.dependents[0] = child("dependent-3", 2, enrolled);
  assert.match(home(next).gaps, /Confirm the children named on the DOR certificate/);
});

test("Massachusetts counts neither a child who left nor the old couple's spouse ($440 each)", () => {
  // $440 a person on Form 1 line 46, https://www.mass.gov/doc/draft-2026-form-1-instructions/download#page=17.
  const each = 440;
  const facts = { dependency: "dependent", ageAtYearEnd: 5, memberAtYearEnd: true, principalHomeOverHalfYear: true };
  const listed = family(
    {
      dependents: [child("dependent-1", 14), child("dependent-2", 5)],
      maForm1: { filedCarePersonIds: ["dependent-2"], people: { "dependent-2": facts } },
    },
    { home: "US-MA" },
  );
  const never = family({ dependents: [child("dependent-1", 14)] }, { home: "US-MA" });
  assert.deepEqual(home(read(listed, joint, 1).after), home(never));
  // One spouse's incapacity was assessed. The next couple has none.
  const assessed = family({ dependents: [], maForm1: { assessedSpouseCount: 1 } }, { home: "US-MA" });
  const couple = family({ dependents: [] }, { home: "US-MA" });
  assert.equal(home(couple).tax - home(assessed).tax, each);
  const alone = read(assessed, "single", 0);
  const again = read(alone.after, joint, 0, rosterOf(alone.after.filingUnit, alone.retired));
  const roster = rosterOf(assessed.filingUnit);
  read(assessed, "single", 0, roster);
  const refused = read(assessed, joint, 0, roster);
  for (const { after } of [again, refused]) {
    Object.assign(after.filingUnit.adults[1], { age: 40, grossAnnualWages: 30000, annualHealthPremium: 0 });
    assert.equal(home(after).tax, home(couple).tax);
  }
});

test("a child without Idaho food credit months still has none when another child leaves ($155)", () => {
  // Idaho Code 63-3024A pays $155 a person for the whole year in 2026, and nothing for a month without eligibility.
  const kids = (idFoodMonths?: number) =>
    family(
      {
        filingStatus: "head-of-household",
        adults: [adult("adult-1", { idFoodMonths: 12 })],
        dependents: [
          child("dependent-1", 5, idFoodMonths === undefined ? {} : { idFoodMonths }),
          child("dependent-2", 8),
        ],
      },
      { home: "US-ID" },
    );
  const one = (months?: number) => home(read(kids(months), "head-of-household", 1).after).tax;
  assert.equal(one(0) - one(12), 155);
  assert.equal(one(), one(12), "a blank is a full year");
});
