import type { FilingUnit, UsScenario } from "../contracts/household.ts";

/**
 * People are known by their ids: other answers, such as a Nebraska certificate or New Mexico care days, name them. An id
 * is never given to someone else, so a new person starts unanswered.
 */
function peopleIn(unit: FilingUnit) {
  return new Set([
    ...[...unit.adults, ...unit.dependents].map(person => person.id),
    ...(unit.dependentCare?.persons.map(person => person.personId) ?? []),
  ]);
}

const numberOf = (id: string) => {
  const n = Number(/-(\d+)$/.exec(id)?.[1] ?? 0);
  return Number.isSafeInteger(n) ? n : 0;
};

/**
 * An id for a new person. `retired` is the highest number that a removed person had. Links from before it was saved can
 * still name someone who has left, so any id the household mentions is taken too.
 */
export function newPersonId(
  prefix: "adult" | "dependent" | "care-person",
  household: unknown,
  { from = 1, retired = 0, used = [] }: { from?: number; retired?: number; used?: Iterable<string> } = {},
) {
  const mentioned = JSON.stringify(household);
  const taken = new Set(used);
  let n = retired ? Math.max(from, retired + 1) : from;
  while (taken.has(`${prefix}-${n}`) || mentioned.includes(`"${prefix}-${n}"`)) n++;
  return `${prefix}-${n}`;
}

/** Drop what the household still says about people who have left. Returns the highest number that any of them had. */
export function removePeople(before: UsScenario, after: UsScenario) {
  const present = peopleIn(after.filingUnit);
  const gone = new Set([...peopleIn(before.filingUnit)].filter(id => !present.has(id)));
  function forget(part: object) {
    for (const [key, value] of Object.entries(part)) {
      const held = part as Record<string, unknown>;
      if (gone.has(key)) delete held[key];
      if (!value || typeof value !== "object" || gone.has(key)) continue;
      const size = Object.keys(value).length;
      if (Array.isArray(value) && value.some(item => gone.has(item))) held[key] = value.filter(item => !gone.has(item));
      else forget(value);
      // An empty list or record would say "none", which nobody has answered.
      if (size && !Object.keys(held[key] as object).length) delete held[key];
    }
  }
  if (gone.size) forget(after);
  const dcClaim = after.homeOverrides?.dcScheduleH;
  if (dcClaim?.claimantId && gone.has(dcClaim.claimantId)) delete dcClaim.claimantId;
  return Math.max(0, ...[...gone].map(numberOf));
}
