import type { FilingUnit, UsScenario } from "../contracts/household.ts";
import { syncDependentCareWithFilingUnit } from "./topics/care.ts";

/**
 * People are known by their ids: other answers, such as a Nebraska certificate or New Mexico care days, name them. An id
 * is never given to someone else, so a new person starts unanswered. Links and saves can hold any text as an id.
 */
export const peopleIn = ({ adults, dependents, dependentCare }: FilingUnit) => [
  ...new Set([...adults, ...dependents].map(({ id }) => id).concat(dependentCare?.persons.map(p => p.personId) ?? [])),
];

/** Preserve the original six-digit draft format. Longer counters travel as exact decimal text. */
type Retired = number | string;
function retireIds(previous: Retired = 0, gone: readonly string[]): Retired {
  let highest = BigInt(previous);
  for (const id of gone) {
    const number = BigInt(/^(?:adult|dependent|care-person)-(\d+)$/.exec(id)?.[1] ?? 0);
    if (number > highest) highest = number;
  }
  return highest < 1_000_000n ? Number(highest) : String(highest);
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
  retired?: Retired;
}
export const rosterOf = ({ adults, dependents }: FilingUnit, retired?: Retired): Roster => ({
  adults: adults.map(({ id }) => id),
  dependents: dependents.map(({ id }) => id),
  retired,
});

/** Links from before the retired number was saved can still name someone who has left, so any id they hold is taken. */
export function newPersonId(
  prefix: "adult" | "dependent" | "care-person",
  household: unknown,
  { from = 1, retired = 0, used = [] }: { from?: number; retired?: Retired; used?: readonly string[] } = {},
) {
  const mentioned = JSON.stringify(household);
  let n = BigInt(retired) + 1n;
  if (n < from) n = BigInt(from);
  while (used.includes(`${prefix}-${n}`) || mentioned.includes(`"${prefix}-${n}"`)) n++;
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
  // California's renter answer belongs to the adults who gave it: drop it when a spouse joins or leaves.
  if (unit.filingStatus === "married-filing-jointly" || status === "married-filing-jointly")
    delete unit.caRenterEligible;
  unit.filingStatus = status;
  delete unit.maForm1?.assessedSpouseCount;
}

/** Older claims give claim-year ages only. Resolve an unambiguous pair before either adult's details change. */
function claimantId(claim: NonNullable<UsScenario["pa1000"]>, adults: FilingUnit["adults"]) {
  if (claim.claimantId !== undefined) return claim.claimantId;
  if (adults.length !== 2 || adults[0].age === adults[1].age) return;
  return adults.find((adult, i) =>
    claim.claimantAge !== undefined ? claim.claimantAge === adult.age : claim.coResidentSpouseAge === adults[1 - i].age,
  )?.id;
}

export function rememberClaimant(s: UsScenario, updated: FilingUnit) {
  const { adults } = s.filingUnit;
  if (!adults.some(a => updated.adults.find(b => b.id === a.id)?.age !== a.age)) return;
  const claim = s.pa1000 ?? s.homeOverrides?.pa1000;
  if (!claim) return;
  const id = claimantId(claim, adults);
  if (id !== undefined) claim.claimantId = id;
}

/**
 * Take people out with every fact about them. An answer about someone who stays never changes. Where it can't be priced
 * without the leaver (DC's payers and claimant, a certificate, the insured) it stays whole and the calculator asks again.
 * Returns the highest number in the ids. tests/us/p1177/people.test.ts lists every place that can name a person.
 */
export function removePeople(s: UsScenario, gone: readonly string[], retired?: Retired) {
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
  // A past Ohio claim that only the leaver made isn't the history of the spouse who stays.
  if (before.adults.some(a => a.ohPriorDistributionRecipient) && !unit.adults.some(a => a.ohPriorDistributionRecipient))
    delete unit.ohPriorLumpSumDistributionCredit;
  if (before.adults.some(a => a.ohPriorRetirementRecipient) && !unit.adults.some(a => a.ohPriorRetirementRecipient)) {
    delete unit.ohPriorLumpSumRetirementCredit;
    delete unit.ohAnnualLumpSumCarryforward;
  }
  if (unit.adults.length < before.adults.length) {
    for (const holder of [s, home]) {
      const claim = holder?.pa1000;
      if (!holder || !claim) continue;
      if (left(claimantId(claim, before.adults))) {
        delete claim.claimantId;
        delete claim.claimantAge;
        delete claim.widowedDuringYear;
        delete claim.widowedDays;
        delete claim.permanentlyDisabledUnableToWork;
      }
      delete claim.coResidentSpouseAge;
      if (!Object.keys(claim).length) delete holder.pa1000;
    }
  }
  if (left(unit.dcScheduleN?.claimantId)) delete unit.dcScheduleN;
  if (left(home?.dcScheduleH?.rentShare?.id)) delete home?.dcScheduleH?.rentShare;
  // The certificate goes on naming the leaver while it is also an answer about another child.
  const named = unit.neForm7203CertifiedChildIds;
  if (
    before.dependents.length > unit.dependents.length &&
    (!unit.dependents.length || (named?.length && !unit.dependents.some(d => named.includes(d.id))))
  ) {
    if (named?.length) delete unit.neForm7203ReservedAmount;
    delete unit.neForm7203CertifiedChildIds;
  }
  if (before.dependents.some(d => !d.monthsInHome && left(d.id)) && !unit.dependents.some(d => !d.monthsInHome))
    delete unit.riPartialMonthMember;
  if (unit.adults.length < before.adults.length) setFilingStatus(unit, "single");
  syncDependentCareWithFilingUnit(before, unit);
  return retireIds(retired, gone);
}
