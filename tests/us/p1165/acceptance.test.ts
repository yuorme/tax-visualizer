import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { careDaysProblem, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import {
  applyTopicPending,
  FieldError,
  fieldsFor,
  pitCgEdits,
  pitCgMovedId,
} from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft, linkedDraft, startingDraft, wageHash } from "../../../src/us/ui/wages/draft.ts";

const view = viewSchema.parse({ topic: "Dependent care", advanced: ["Dependent care"] });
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
type Statements = { days: number; dailyFee: number }[];
function family(claim?: Record<string, Statements>): UsScenario {
  const s = startingDraft().scenario;
  s.home = "US-NM";
  s.tenure = "renter";
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.adults[0].grossAnnualWages = 30000;
  s.filingUnit.dependents = [child("dependent-1", 5), child("dependent-2", 8)];
  if (claim) s.filingUnit.nmPitRc = { qualifyingCare: claim };
  return parseScenario(s);
}
/** What the editor does with finished topic boxes: write them to a copy, then accept the copy or refuse it. */
function edit(s: UsScenario, entries: Record<string, string>) {
  const next = structuredClone(s);
  applyTopicPending("Dependent care", next, view, new Map(Object.entries(entries)));
  return acceptDraft({ scenario: next, defaults: [] }, s).draft.scenario;
}
const claimOf = (s: UsScenario) => s.filingUnit.nmPitRc?.qualifyingCare;
const refuses = (s: UsScenario, entries: Record<string, string>, fieldId: string, message: RegExp) =>
  assert.throws(
    () => edit(s, entries),
    (error: unknown) => error instanceof FieldError && error.fieldId === fieldId && message.test(error.message),
  );

test("one child's care days may fill the tax year and no more", () => {
  const s = family({ "dependent-1": [{ days: 360, dailyFee: 8 }] });
  refuses(s, { "nmDays-1-2": "10", "nmFee-1-2": "9" }, "nmDays-1-2", /370 days and 2026 has 365/);
  // The box that was just edited carries the message, even when it isn't the last row.
  const two = family({
    "dependent-1": [
      { days: 300, dailyFee: 8 },
      { days: 60, dailyFee: 9 },
    ],
  });
  refuses(two, { "nmDays-1-1": "306" }, "nmDays-1-1", /366 days/);
  assert.equal(claimOf(edit(s, { "nmDays-1-2": "5", "nmFee-1-2": "9" }))?.["dependent-1"].length, 2);
  // Each child has their own year.
  assert.deepEqual(claimOf(edit(s, { "nmDays-2-1": "365", "nmFee-2-1": "9" }))?.["dependent-2"], [
    { days: 365, dailyFee: 9 },
  ]);
  assert.equal(careDaysProblem([{ days: 366 }], 2028), undefined);
  assert.match(careDaysProblem([{ days: 367 }], 2028) ?? "", /2028 has 366/);
});

test("a link saved with more than 365 days opens unchanged until that child's statements are edited", () => {
  const rows = [
    { days: 360, dailyFee: 8 },
    { days: 10, dailyFee: 9 },
  ];
  const old = family({ "dependent-1": rows });
  const hash = usScenarioHash(old);
  const opened = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.deepEqual(opened, old);
  assert.equal(acceptDraft({ scenario: old, defaults: [] }).hash, hash);
  assert.deepEqual(claimOf(edit(old, { "nmDays-2-1": "20", "nmFee-2-1": "7" }))?.["dependent-1"], rows);
  refuses(old, { "nmDays-1-2": "9" }, "nmDays-1-2", /369 days/);
  assert.deepEqual(claimOf(edit(old, { "nmDays-1-2": "5" }))?.["dependent-1"][1], { days: 5, dailyFee: 9 });
  // The same rule guards edits that don't come through the New Mexico boxes.
  const moved = family({ "dependent-2": rows });
  assert.throws(() => acceptDraft({ scenario: moved, defaults: [] }, old), /370 days/);
});

test("only choosing No records no qualifying days", () => {
  assert.equal(claimOf(edit(family(), { "nmDays-1-1": "", "nmFee-1-1": "" })), undefined);
  const claimed = family({ "dependent-1": [{ days: 20, dailyFee: 8 }] });
  assert.equal(claimOf(edit(claimed, { "nmDays-1-1": "", "nmFee-1-1": "" })), undefined);
  const no = edit(claimed, { nmCareClaim: "none" });
  assert.deepEqual(claimOf(no), {});
  assert.deepEqual(claimOf(edit(no, { "nmDays-1-1": "", "nmFee-1-1": "" })), {});
});

test("refused care text stays with its child when an earlier person leaves", () => {
  const before = family().filingUnit;
  before.nmPitRc = {
    qualifyingCare: { "other-a": [{ days: 1, dailyFee: 1 }], "other-b": [{ days: 2, dailyFee: 1 }] },
  };
  const after = structuredClone(before);
  after.dependents.pop();
  const pending = new Map([
    ["nmDays-1-1", "first"],
    ["nmDays-2-1", "second"],
    ["nmDays-4-1", "other-b"],
    ["nmCareClaim", "signed"],
  ]);
  assert.deepEqual(
    [...pitCgEdits(pending, before, after)],
    [
      ["nmDays-1-1", "first"],
      ["nmDays-3-1", "other-b"],
      ["nmCareClaim", "signed"],
    ],
  );
});

test("limits between entries are refused in words, because their links would not open", () => {
  const s = startingDraft().scenario;
  s.home = "US-IN";
  Object.assign(s.filingUnit.adults[0], { age: 70, annualQualifyingPension: 10000, inPension: { military: 12000 } });
  // Before this check the editor saved and copied this link, and its own reader refused it.
  assert.equal(readUsDraft(new URLSearchParams(wageHash({ scenario: s, defaults: [] }).slice(1))), null);
  assert.throws(() => acceptDraft({ scenario: s, defaults: [] }), {
    message: "Indiana pension portions cannot exceed taxable retirement income.",
  });
  s.filingUnit.adults[0].inPension = { military: 10000 };
  acceptDraft({ scenario: s, defaults: [] });
  Object.assign(s.filingUnit.adults[0], { age: -1 });
  assert.throws(() => acceptDraft({ scenario: s, defaults: [] }), /does not fit the rest of the household/);
});

test("a household too large for its link is refused, and the view and defaults count towards the size", () => {
  const days = Array.from({ length: 300 }, () => ({ days: 1, dailyFee: 12.34 }));
  const full = family({ "dependent-1": days, "dependent-2": days });
  assert.ok(acceptDraft({ scenario: full, defaults: [] }).hash.length <= 50_000);
  const large = structuredClone(full);
  large.filingUnit.nmPitRc = {
    qualifyingCare: Object.fromEntries(["dependent-1", "dependent-2", "c", "d"].map(id => [id, days])),
  };
  assert.throws(() => acceptDraft({ scenario: large, defaults: [] }), /too large for its link/);
  assert.throws(() => acceptDraft({ scenario: full, defaults: ["x".repeat(30_000)] }), /too large for its link/);
});

test("every launch profile is accepted unchanged and its link opens as the same household", () => {
  for (const { filingUnit } of loadProfiles(2026).profiles) {
    const scenario = parseScenario({ ...startingDraft().scenario, filingUnit });
    const draft = { scenario, defaults: ["home"], view };
    const accepted = acceptDraft(draft);
    assert.deepEqual(accepted.draft, draft);
    assert.equal(accepted.hash, wageHash(draft));
    const read = readUsDraft(new URLSearchParams(accepted.hash.slice(1)));
    assert.ok(read);
    assert.deepEqual(linkedDraft(read, accepted.hash), draft);
  }
});

test("unanswered, zero and No survive acceptance as three different answers", () => {
  const s = family();
  assert.equal("annualTaxableSpending" in acceptDraft({ scenario: s, defaults: [] }).draft.scenario.household, false);
  s.household.annualTaxableSpending = 0;
  s.filingUnit.nmPitRc = { qualifyingCare: {} };
  const { scenario } = acceptDraft({ scenario: s, defaults: [] }).draft;
  assert.equal(scenario.household.annualTaxableSpending, 0);
  assert.deepEqual(claimOf(scenario), {});
  const claim = (unit: UsScenario) => fieldsFor("Dependent care", unit, view).find(f => f.id === "nmCareClaim")?.entry;
  assert.deepEqual([claim(family()), claim(scenario)], ["", "none"]);
});

test("a care field is found again after rows above it close up or a child leaves", () => {
  const row = (days: number) => ({ days, dailyFee: 2 });
  const before = family({ "dependent-1": [row(10), row(150), row(5)], "dependent-2": [row(7)] });
  const entries = { "nmDays-1-1": "", "nmFee-1-1": "" };
  const after = edit(before, entries);
  const pending = new Map(Object.entries(entries));
  const moved = (id: string, to = after) => pitCgMovedId(id, before.filingUnit, to.filingUnit, pending);
  assert.equal(moved("nmDays-1-2"), "nmDays-1-1");
  assert.equal(moved("nmFee-1-3"), "nmFee-1-2");
  // The cleared row and the blank one at the end are both the new blank row.
  assert.equal(moved("nmDays-1-1"), "nmDays-1-3");
  assert.equal(moved("nmDays-1-4"), "nmDays-1-3");
  // Another child's rows and other fields stay.
  assert.equal(moved("nmDays-2-1"), "nmDays-2-1");
  assert.equal(moved("homeValue"), "homeValue");
  const alone = structuredClone(after);
  alone.filingUnit.dependents.shift();
  delete alone.filingUnit.nmPitRc?.qualifyingCare?.["dependent-1"];
  assert.equal(moved("nmDays-2-1", alone), "nmDays-1-1");
  assert.equal(moved("nmDays-1-2", alone), undefined);
});
