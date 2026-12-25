import type { UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import { accepts, at, type Field, get, holdsRows, keysOf, listsPeople, showText, type Tree } from "./paths.ts";
import { table } from "./table.ts";

/** `person/<id>`, `row/<field>`, `bill/<state>/<version>` or `answer/<field>`. Its boxes count together. */
export type GroupId = string;

export const care = "filingUnit/dependentCare/persons";
const homeBill = "homeOverrides/annualPropertyBill";
/** Whether a field is this one or lies inside it. */
export const within = (field: Field, start: Field) => field === start || field.startsWith(`${start}/`);

interface Entry {
  name: Field;
  ends?: readonly string[];
  inner: Map<string, Entry>;
}
const root: Entry = { name: "", inner: new Map() };
for (const [name, ends] of table) {
  let entry = root;
  for (const key of name.split("/")) {
    const next = entry.inner.get(key) ?? { name: entry.name ? `${entry.name}/${key}` : key, inner: new Map() };
    entry.inner.set(key, next);
    entry = next;
  }
  entry.ends = ends;
}

/** The table's entry for a field. A section, such as a benefit statement, takes the entry of its first answer. */
function entryOf(field: Field) {
  let entry: Entry | undefined = root;
  for (const key of keysOf(field)) {
    const { inner }: Entry = entry;
    entry = inner.get(key) ?? inner.get("*") ?? inner.get("+") ?? inner.get("#");
    if (!entry) return;
  }
  while (!entry.ends) [entry] = entry.inner.values();
  return { name: entry.name, ends: entry.ends };
}
export const isKnown = (field: Field) => entryOf(field) !== undefined;

/** Where the household keeps answers under a person's id. */
const people = [...table.keys()].filter(name => name.includes("/*")).map(name => name.split("/*")[0]);
export const personalPlaces = [...new Set(people)].filter(place => !listsPeople(keysOf(place)));

export function personOf(field: Field) {
  const place =
    entryOf(field)
      ?.name.split("/")
      .findIndex(key => key === "*" || key === "+") ?? -1;
  return place < 0 ? undefined : keysOf(field)[place];
}
/** Whether the answer is a person's id, such as who claims the DC credit. */
export const namesPerson = (field: Field) =>
  !!entryOf(field)?.ends.includes("named") || /\/(?:rentShare\/id|workerId)$/.test(field);

const billField = (state: string, home: Jurisdiction) =>
  home === `US-${state}` ? homeBill : `${state.toLowerCase()}ComparisonPropertyBill`;
const billStates = [...table.keys()].flatMap(
  name => /^(..)ComparisonPropertyBill$/.exec(name)?.[1].toUpperCase() ?? [],
);

/** The state whose property bill a field is about, such as `MA`. */
function billOf(field: Field, home: Jurisdiction) {
  if (field === homeBill) return home.slice(3);
  const compared = /^(..)ComparisonPropertyBill$/.exec(field)?.[1].toUpperCase();
  const state = compared ?? /^(?:no)?bill:(\w+)$/.exec(entryOf(field)?.ends.find(end => /bill:/.test(end)) ?? "")?.[1];
  return state === "home" ? home.slice(3) : state;
}

/** The group a box belongs to. Undefined for the choices that have an action of their own. */
export function groupOf(
  { household, bills }: { household: UsScenario; bills: Record<string, number> },
  field: Field,
): GroupId | undefined {
  const keys = keysOf(field);
  // Who pays the DC rent is one question about two people.
  const split = "homeOverrides/dcScheduleH";
  if (within(field, split)) return `answer/${split}@${household.home}`;
  const row = keys.findIndex(key => /^row-\d+$/.test(key));
  if (row > 0 && holdsRows(keys.slice(0, row))) return `row/${at(...keys.slice(0, row + 1))}`;
  const person = personOf(field);
  // Which spouses are on a list is one question about both of them.
  if (person !== undefined && !entryOf(field)?.ends.includes("joined"))
    return keys.at(-1) === "id" || keys.at(-1) === "personId" ? undefined : `person/${person}`;
  const state = billOf(field, household.home);
  if (state) return `bill/US-${state}/${bills[state] ?? 0}`;
  if (["country", "year", "home", "tenure", "filingUnit/filingStatus"].includes(field)) return undefined;
  const answer = at(...keys.slice(0, 2));
  return `answer/${answer}${keys[0] === "homeOverrides" ? `@${household.home}` : ""}`;
}

// ---- What a change ends -------------------------------------------------------------------------------------------

export interface Change {
  before: Tree;
  after: Tree;
  /** The table's words for what changed, such as `tenure`, and `care/<id>` for a statement that has gone. */
  events: ReadonlySet<string>;
  left: ReadonlySet<string>;
}

export function changeBetween(before: Tree, after: Tree, leaving: readonly string[] = []): Change {
  const events = new Set<string>();
  const [a, b] = [before.household, after.household];
  const missing = (from: readonly string[], to: readonly string[]) => from.filter(id => !to.includes(id));
  const facts = ({ filingUnit }: UsScenario) => ({
    adults: filingUnit.adults.map(({ id }) => id),
    children: filingUnit.dependents.map(({ id }) => id),
    claim: filingUnit.dependentCare?.persons.map(({ personId }) => personId) ?? [],
  });
  const [was, now] = [facts(a), facts(b)];
  if (a.home !== b.home)
    for (const name of ["home", `moved:${a.home.slice(3)}`, `moved:${b.home.slice(3)}`]) events.add(name);
  if (a.tenure !== b.tenure) events.add("tenure");
  if (a.filingUnit.filingStatus !== b.filingUnit.filingStatus) events.add("status");
  if (missing(now.adults, was.adults).length) events.add("joined").add("adults");
  if (missing(was.adults, now.adults).length) events.add("adults");
  if (was.children.join("/") !== now.children.join("/")) events.add("children");
  for (const id of missing(was.claim, now.claim)) events.add("claim").add(`care/${id}`);
  // Only a joint return claims care for an adult who files it.
  if (was.adults.length > 1 && now.adults.length < 2) events.add(`care/${now.adults[0]}`);
  const relief = "homeOverrides/propertyReliefAlreadyIncluded";
  if (b.home === "US-WI" && get(before, relief) === false && get(after, relief) === undefined) events.add("gross");
  const everybody = ({ adults, children, claim }: typeof was) => [...adults, ...children, ...claim];
  return { before, after, events, left: new Set([...leaving, ...missing(everybody(was), everybody(now))]) };
}

/** Read `~key`, `!key`, `-key`, `key=a|b` or a bill: the answers it's about, what ends with them, and what can't stay. */
function causesOf(end: string, field: Field, { household: { home, filingUnit } }: Tree) {
  const [, no, state] = /^(no)?bill:(\w+)$/.exec(end) ?? [];
  if (state) {
    const isGone = (now: unknown) => now === undefined;
    const ends = (was: unknown, now: unknown) => was !== undefined && (no ? isGone(now) : !isSame(was, now));
    return [{ on: state === "home" ? homeBill : billField(state, home), ends, rulesOut: isGone }];
  }
  const [, mark, key, values] = /^([~!-]?)([^=]+)(?:=(.*))?$/.exec(end) ?? [];
  if (!mark && values === undefined) return [];
  const isPension = key.endsWith("/annualQualifyingPension");
  const rulesOut = (now: unknown) => {
    if (mark === "!") return !now;
    if (mark === "-") return now === undefined;
    // One payer can't have a share of the rent.
    if (mark) return now === undefined ? !isPension : Array.isArray(now) && now.length < 2;
    return !values.split("|").includes(showText(now));
  };
  // No pension and a pension of zero are the same payment.
  const amount = (value: unknown) => (isPension ? (value ?? 0) : value);
  const ends = (was: unknown, now: unknown) =>
    mark === "~" ? !isSame(amount(was), amount(now)) : rulesOut(now) && !rulesOut(was);
  const person = personOf(field);
  // A fact about the household can depend on any adult's pension.
  const ids = person === undefined && key.includes("*") ? filingUnit.adults.map(({ id }) => id) : [person ?? ""];
  return ids.map(id => ({ on: key.replace("*", at(id)), ends, rulesOut }));
}
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether an answer ended with a change. `value` is what it says. */
export function isEnded({ before, after, events, left }: Change, field: Field, value: unknown) {
  const { name = "", ends = [] } = entryOf(field) ?? {};
  const person = personOf(field) ?? "";
  if (left.has(person) && !name.includes("/+")) return true;
  if (within(field, care) && events.has(`care/${person}`)) return true;
  if (namesPerson(field) && left.has(String(value))) return true;
  return ends.some(end => {
    if (events.has(end)) return true;
    const bill = /bill:(\w+)$/.exec(end)?.[1];
    if (bill && (events.has("tenure") || events.has(`moved:${bill}`))) return true;
    return causesOf(end, field, before).some(cause => cause.ends(get(before, cause.on), get(after, cause.on)));
  });
}

/** An adult's pension answers that can say `unclassified`. */
export const pensionClasses = (id: string) =>
  [...table]
    .filter(
      ([name, ends]) => ends.includes("~filingUnit/adults/*/annualQualifyingPension") && accepts(name, "unclassified"),
    )
    .map(([name]) => name.replace("*", at(id)));

/** Whether an answer can't stand beside `later`, which was typed after it: a cleared pension, or a whole section. */
export function isRuledOut(tree: Tree, field: Field, later: Field) {
  if (within(field, later)) return field !== later;
  const list = later.slice(0, later.lastIndexOf("/"));
  // Without an answer about everybody there is no list.
  if (listsPeople(keysOf(list)) && within(field, list) && get(tree, later) === undefined) return true;
  return !!entryOf(field)?.ends.some(end =>
    causesOf(end, field, tree).some(
      ({ on, rulesOut }) => (within(later, on) || within(on, later)) && rulesOut(get(tree, on)),
    ),
  );
}

/** What a box depends on being the same one, besides its group: the table's words for changes that end it. */
export function dependsOn(field: Field) {
  const person = personOf(field);
  const statement = person !== undefined && within(field, care) ? [`care/${person}`] : [];
  return [...(entryOf(field)?.ends.filter(end => /^[a-z]+$/.test(end)) ?? []), ...statement];
}

/** The states whose bill was replaced, cleared or moved. */
export const endedBills = ({ before, after, events }: Change) =>
  [...new Set([...billStates, before.household.home.slice(3), after.household.home.slice(3)])].filter(state => {
    if (events.has("tenure") || events.has(`moved:${state}`)) return true;
    const [was, now] = [before, after].map(tree => get(tree, billField(state, tree.household.home)));
    return was !== undefined && was !== now;
  });
