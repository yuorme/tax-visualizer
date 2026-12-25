import type { FilingUnit, UsScenario } from "../contracts/household.ts";
import { syncDependentCareWithFilingUnit } from "./topics/care.ts";

/**
 * People are known by their ids: other answers, such as a Nebraska certificate or New Mexico care days, name them. An id
 * is never given to someone else, so a new person starts unanswered. Links and saves can hold any text as an id.
 */
export const peopleIn = ({ adults, dependents, dependentCare }: FilingUnit) => [
  ...new Set([...adults, ...dependents].map(({ id }) => id).concat(dependentCare?.persons.map(p => p.personId) ?? [])),
];

/**
 * Largest person number that `retired` tracks, well below MAX_SAFE_INTEGER so searching never loses precision.
 * Every id `newPersonId` gives out stays within `1 .. MAX_PERSON_NUMBER`, so every id the page gives out is remembered.
 */
export const MAX_PERSON_NUMBER = 999_999_999_999_999;

/** Whether a retired counter is a positive person number that this page tracks. */
export const isRetiredId = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= MAX_PERSON_NUMBER;

/** Only a number within the range this page tracks. */
const numberOf = (id: string) => {
  const match = /-(\d+)$/.exec(id);
  if (!match) return 0;
  const n = Number(match[1]);
  return isRetiredId(n) ? n : 0;
};

/** Remember the highest retired id, restarting from the new removal if the counter reached its ceiling. */
export function nextRetired(previous: number | undefined, removed: number) {
  if (!removed) return previous;
  if (previous && previous >= MAX_PERSON_NUMBER) return removed;
  return Math.max(previous ?? 0, removed);
}

/** The name of a person's group of controls. Names are listed with spaces between them, so an id's own are escaped. */
export const personGroup = (kind: "care" | "dc-care", id: string) =>
  `${kind}:${JSON.stringify(id).replaceAll(" ", "\\u0020")}`;

/**
 * Who the rows of the form stand for, by id. While an edit is unfinished they can differ from the accepted household:
 * rows leave and join at the end, and whoever joins is someone new, even in the place of a person who has just left.
 */
export interface Roster {
  adults: string[];
  dependents: string[];
  /** The highest number that a removed person's id had. New people get a higher one. */
  retired?: number;
}
export const rosterOf = ({ adults, dependents }: FilingUnit, retired?: number): Roster => ({
  adults: adults.map(({ id }) => id),
  dependents: dependents.map(({ id }) => id),
  retired,
});

/** Links from before the retired number was saved can still name someone who has left, so any id they hold is taken. */
export function newPersonId(
  prefix: "adult" | "dependent" | "care-person",
  household: unknown,
  { from = 1, retired = 0, used = [] }: { from?: number; retired?: number; used?: readonly string[] } = {},
) {
  const mentioned = JSON.stringify(household);
  const start = isRetiredId(retired) && retired < MAX_PERSON_NUMBER ? Math.max(from, retired + 1) : from;
  let n = start;
  while (used.includes(`${prefix}-${n}`) || mentioned.includes(`"${prefix}-${n}"`)) {
    n = n < MAX_PERSON_NUMBER ? n + 1 : 1;
    if (n === start) break;
  }
  return `${prefix}-${n}`;
}

/** `household` is the accepted one, which still names everyone who has left since. */
export function resizeRoster(
  roster: Roster,
  sizes: Partial<Record<"adults" | "dependents", number>>,
  household: UsScenario,
) {
  const { retired } = roster;
  for (const [list, prefix] of [
    ["adults", "adult"],
    ["dependents", "dependent"],
  ] as const) {
    const used = roster[list];
    const size = sizes[list] ?? used.length;
    used.splice(size);
    while (used.length < size) used.push(newPersonId(prefix, household, { from: used.length + 1, retired, used }));
  }
}

/** Entries by person, without the leavers'. An emptied record would say "none", which nobody has answered. */
function dropEntries<K extends string>(
  holder: { [key in K]?: Record<string, unknown> } | undefined,
  key: K,
  gone: readonly string[],
) {
  const entries = Object.entries(holder?.[key] ?? {});
  const staying = entries.filter(([id]) => !gone.includes(id));
  if (!holder || staying.length === entries.length) return;
  if (staying.length) holder[key] = Object.fromEntries(staying);
  else delete holder[key];
}

/** What was said about a couple, or about filing together, doesn't hold for another status or another spouse. */
export function setFilingStatus(unit: FilingUnit, status: FilingUnit["filingStatus"]) {
  if (status === unit.filingStatus) return;
  unit.filingStatus = status;
  delete unit.caRenterEligible;
  delete unit.maForm1?.assessedSpouseCount;
}

/**
 * Take people out with every fact about them. An answer about someone who stays never changes. Where it can't be priced
 * without the leaver (DC's payers and claimant, a certificate, the insured) it stays whole and the calculator asks again.
 * Returns the highest number in the ids. tests/us/p1177/people.test.ts lists every place that can name a person.
 */
export function removePeople(s: UsScenario, gone: readonly string[]) {
  const { filingUnit: unit, homeOverrides: home } = s;
  const { maForm1: form, nmPitRc } = unit;
  const before = { ...unit };
  const left = (id: string | undefined) => id !== undefined && gone.includes(id);
  unit.adults = unit.adults.filter(({ id }) => !left(id));
  unit.dependents = unit.dependents.filter(({ id }) => !left(id));
  dropEntries(s, "nmCoveredQuarters", gone);
  dropEntries(s, "orWbfHours", gone);
  dropEntries(home, "moPensions", gone);
  dropEntries(unit, "paDescendantRelationships", gone);
  dropEntries(form, "people", gone);
  dropEntries(nmPitRc, "custodialYearEndAges", gone);
  dropEntries(nmPitRc, "qualifyingCare", gone);
  if (nmPitRc && !Object.keys(nmPitRc).length) delete unit.nmPitRc;
  if (form?.filedCarePersonIds) form.filedCarePersonIds = form.filedCarePersonIds.filter(id => !left(id));
  if (left(unit.defaultPremiumPayerId)) delete unit.defaultPremiumPayerId;
  if (left(unit.dcScheduleN?.claimantId)) delete unit.dcScheduleN;
  if (left(home?.dcScheduleH?.rentShare?.id)) delete home?.dcScheduleH?.rentShare;
  // The certificate goes on naming the leaver while it is also an answer about another child.
  if (before.dependents.length && !unit.dependents.length) delete unit.neForm7203CertifiedChildIds;
  if (unit.adults.length < before.adults.length) setFilingStatus(unit, "single");
  syncDependentCareWithFilingUnit(before, unit);
  return Math.max(0, ...gone.map(numberOf));
}
