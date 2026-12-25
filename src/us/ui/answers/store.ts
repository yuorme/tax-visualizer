import { z } from "zod";
import { restoreUsScenario } from "../../../ui/country/us-scenario.ts";
import { newCareDaysProblem, type UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { FederalTopicLimits } from "../topics/estimate.ts";
import { FieldError, validateCombinedSocialSecurity } from "../topics/fields.ts";
import { openedScenario } from "../wages/draft.ts";
import * as owners from "./owners.ts";
import { care, type GroupId, groupOf, personOf, within } from "./owners.ts";
import * as paths from "./paths.ts";
import { at, drop, type Field, get, isBox, Refusal, readText, set, showText, type Tree } from "./paths.ts";
import * as saved from "./saves.ts";
import { type Drafts, type Linked, linkOf, type OpenGroup, readJson, readLink, type Snapshot } from "./saves.ts";

/**
 * The answers on the US form: one accepted household, and the unfinished entries beside it. docs/us-ui-plan.md,
 * appendix E, has the numbered rules. table.ts says what each answer belongs to and which changes end it. This module
 * never touches the page and knows no tax rule.
 */
export type { Drafts, OpenGroup, Snapshot };
export { groupOf, linkOf, readLink };
/** Sent with each calculation. `view` names the region and compared state, which the household doesn't hold. */
export interface Request {
  revision: string;
  view: string;
}
type MaineCare = { total: number; possibleQuality: number };
export interface State {
  snapshot: Snapshot;
  drafts: Drafts;
  /** Names this page load, so two tabs never make the same revision. */
  session: string;
  changes: number;
  /** How often each thing that boxes depend on has changed on this page, such as `tenure` or `care/dependent-2`. */
  versions: Record<string, number>;
  /** A message about the last action, such as a refused move. */
  notice: string;
  /** The last calculation, for limits that only the calculator knows. `limits` hold for any household this year. */
  reply?: Request & { maineCare?: MaineCare; limits?: FederalTopicLimits };
}

/**
 * A box on the page, a row or a card, from `boxOf`. It can still report after its person, row, statement or bill has
 * gone or been replaced, and then it changes nothing. The page asks for its boxes again after every action.
 */
export interface Box {
  field: Field;
  group: GroupId;
  /** The versions of what the box belongs to. */
  of: string;
}

export type Action =
  | { type: "type"; box: Box; text: string }
  /** Any box of the group will do. */
  | { type: "leave" | "undo"; box: Box }
  /** Blank an answer, or a whole section such as a benefit statement, and leave the box. */
  | { type: "clear"; box: Box }
  /** `row` needs the box of its list. `care` is for somebody here, or without `person` for a child living elsewhere. */
  | { type: "add"; what: "dependent" }
  | { type: "add"; what: "care"; person?: string }
  | { type: "add"; what: "row"; box: Box }
  /** A dependent, a care statement or a row. */
  | { type: "remove"; box: Box }
  | { type: "move"; home: Jurisdiction }
  | { type: "setTenure"; tenure: UsScenario["tenure"] }
  | { type: "setStatus"; status: UsScenario["filingUnit"]["filingStatus"] }
  /** A link or Back, read with `readLink`. */
  | { type: "open"; link: Linked }
  | { type: "reply"; request: Request; view: string; maineCare?: MaineCare; limits?: FederalTopicLimits };

const maineSplit = "filingUnit/meCareProviderExpenses";
const adults = "filingUnit/adults";
const dependents = "filingUnit/dependents";
const status = "filingUnit/filingStatus";

const statementOf = (id: string) => `${care}/${at(id)}`;
const rosterOf = ({ household: { filingUnit } }: Tree) => [...filingUnit.adults, ...filingUnit.dependents];
const inRoster = (tree: Tree, id: string) => rosterOf(tree).some(person => person.id === id);
const personIn = (group: GroupId) => (group.startsWith("person/") ? group.slice("person/".length) : "");
const isAccepted = (tree: Tree, id: string) =>
  owners.personalPlaces.some(place => get(tree, `${place}/${at(id)}`) !== undefined);
/** Accepted, or still being filled in. */
const isHere = ({ snapshot, drafts }: State, id: string) => isAccepted(snapshot, id) || !!drafts.open[`person/${id}`];
const isTyped = (open: OpenGroup | undefined, start: Field) =>
  Object.keys(open?.text ?? {}).some(field => within(field, start));
const isClaimed = ({ snapshot, drafts }: State, id: string) =>
  get(snapshot, statementOf(id)) !== undefined || isTyped(drafts.open[`person/${id}`], statementOf(id));

/** The text in a box: what the visitor typed there or for its whole section, or the accepted answer. */
export function read({ snapshot, drafts }: State, field: Field) {
  const text = drafts.open[groupOf(snapshot, field) ?? ""]?.text ?? {};
  const typed = Object.keys(text).findLast(start => within(field, start));
  if (typed === undefined) return showText(get(snapshot, field));
  return typed === field ? text[field] : "";
}

/** A box as it is now. Undefined when its person, statement or row isn't here. */
export function boxOf(state: State, field: Field): Box | undefined {
  const { snapshot, drafts, versions } = state;
  const group = groupOf(snapshot, field);
  if (group === undefined || !owners.isKnown(field)) return;
  if (group.startsWith("row/") && !drafts.open[group] && get(snapshot, group.slice("row/".length)) === undefined)
    return;
  const id = personOf(field);
  if (id !== undefined && (!isHere(state, id) || (within(field, care) && !isClaimed(state, id)))) return;
  const of = ["opened", ...owners.dependsOn(field, snapshot)].map(name => versions[name] ?? 0).join("/");
  return { field, group, of };
}

// ---- Opening and saving -------------------------------------------------------------------------------------------

/** The device keeps the finished household. The tab keeps its own copy with the unfinished entries. */
export const saves = ({ snapshot, drafts }: State) => ({
  device: JSON.stringify(snapshot),
  tab: JSON.stringify({ snapshot, drafts }),
});

/** The highest number in any id, such as 3 in `dependent-3`, wherever something names it. */
function highestId(...from: unknown[]) {
  const found = JSON.stringify(from).matchAll(/-(\d{1,15})(?=["/~])/g);
  return Math.max(0, ...Array.from(found, match => Number(match[1])));
}

/** New versions, which the boxes of the old ones can't reach. */
const raise = (versions: Record<string, number>, names: Iterable<string>) =>
  Object.fromEntries([...Object.entries(versions), ...Array.from(names, name => [name, (versions[name] ?? 0) + 1])]);

function begin(from: Linked | Snapshot, session: string, nextId: number, previous?: State): State {
  let next = Math.max(nextId, highestId(from.household) + 1);
  const old = "revision" in from ? from : undefined;
  const rows = paths.alignRows({ household: from.household, rows: old?.rows ?? {} }, () => `row-${next++}`);
  const changes = (previous?.changes ?? 0) + 1;
  const revision = old?.revision ?? `${session}-${changes}`;
  // A link holds no other starting values, so with one of those from a damaged save nothing would count.
  const assumed = from.assumed.filter(field => [...saved.linkPlaces(from.household).values()].includes(field));
  const snapshot = { bills: {}, ...from, assumed, revision, rows, nextId: next };
  const versions = raise(previous?.versions ?? {}, ["opened"]);
  return { snapshot, drafts: { revision, nextId: next, open: {} }, session, changes, versions, notice: "" };
}

/** Whether every unfinished entry has a place in the household it was saved with. */
const isWhole = (snapshot: Snapshot, { revision, open }: Drafts) =>
  revision === snapshot.revision &&
  Object.entries(open).every(([group, { text, touched }]) => {
    const fields = Object.keys(text);
    return (
      (fields.length || group.startsWith("row/")) &&
      touched.every(field => fields.includes(field)) &&
      fields.every(field => owners.isKnown(field) && groupOf(snapshot, field) === group)
    );
  });

/**
 * Open the page. A reload returns to this tab's own copy and its unfinished entries. A link to another household, or
 * Back, opens that household without them.
 */
export function start(stored: { hash?: string; tab?: string | null; device?: string | null }, session: string): State {
  const link = readLink(stored.hash ?? "");
  const tab = readJson(stored.tab, z.object({ snapshot: saved.snapshotSchema, drafts: saved.draftsSchema }));
  const device = readJson(stored.device, saved.snapshotSchema);
  const counters = [tab?.snapshot, tab?.drafts, device].map(copy => copy?.nextId ?? 1);
  const nextId = Math.max(1, highestId(tab, device) + 1, ...counters);
  if (!tab || (link && !isSame(link, tab.snapshot)))
    return begin(link ?? device ?? readJson(stored.device, saved.earlierSave) ?? saved.firstVisit(), session, nextId);
  const state = begin(tab.snapshot, session, nextId);
  if (isWhole(state.snapshot, tab.drafts)) state.drafts.open = tab.drafts.open;
  else state.notice = "Your unfinished entries were for another version of this household, so they were dropped.";
  return state;
}

// ---- Accepting ----------------------------------------------------------------------------------------------------

type Proposal = Omit<Snapshot, "revision" | "nextId">;

/** The same text for the same answers, whatever the order of their entries. */
const sorted = (value: unknown) =>
  JSON.stringify(value, (_, part) =>
    isBox(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part,
  );

const isSame = (a: Linked, b: Linked) =>
  sorted([a.household, a.assumed.toSorted()]) === sorted([b.household, b.assumed.toSorted()]);

function explain(error: unknown) {
  if (error instanceof RangeError) return "This household is too large for its link. Remove some entries.";
  if (!(error instanceof z.ZodError)) return "A link can't hold this answer yet.";
  const rule = error.issues.find(issue => issue.code === "custom")?.message;
  return rule ? `${rule.replace(/\.$/, "")}.` : "Finish this entry.";
}

/** The one way to change the accepted household. All of it must be valid, and its link must open as the same one. */
function accept(state: State, { assumed, ...next }: Proposal): State {
  let household: UsScenario;
  let opened: Linked | undefined;
  try {
    household = openedScenario(restoreUsScenario(JSON.parse(JSON.stringify(next.household))));
    opened = readLink(linkOf({ household, assumed }));
  } catch (error) {
    throw new Refusal(explain(error));
  }
  if (!opened || !isSame(opened, { household, assumed }))
    throw new Refusal("The link to this household wouldn't open.");
  let { nextId } = state.drafts;
  const rows = paths.alignRows({ household, rows: next.rows }, () => `row-${nextId++}`);
  const changes = state.changes + 1;
  const revision = `${state.session}-${changes}`;
  const snapshot = { ...next, assumed, revision, household, rows, nextId };
  return { ...state, snapshot, drafts: { ...state.drafts, revision, nextId }, changes };
}

/** What an action changes besides the answers it writes. */
interface Edit {
  /** The answers the visitor typed, which stay when what they belong to is replaced by the same entry. */
  typed?: readonly Field[];
  leaving?: readonly string[];
  removed?: readonly Field[];
}

/** Two answers say the same thing in another place once the section around them ends. */
const heirs: Record<Field, Field> = {
  "filingUnit/paScheduleDC/excludedDependentCareBenefits": "filingUnit/dependentCare/excludedDependentCareBenefits",
  "homeOverrides/ksHomestead/federalEitcReceived": "filingUnit/ksFederalEitcReceived",
};

/** Take out every answer the change ends, and then those that end with these, until nothing more does. */
function sweep(before: Tree, next: Tree, { typed = [], leaving = [] }: Edit) {
  for (;;) {
    const change = owners.changeBetween(before, next, leaving, typed);
    const ended = paths
      .fieldsIn(next)
      .filter(field => owners.isEnded(change, field, get(next, field)) && !typed.some(start => within(field, start)));
    if (!ended.length) return change;
    for (const field of ended) {
      const person = personOf(field) ?? "";
      const value = get(next, field);
      if (within(field, care)) drop(next, statementOf(person));
      // A list still says No about the others after somebody on it leaves.
      else if (value === true && change.left.has(person)) set(next, field, false);
      else drop(next, field);
      const heir = heirs[field];
      if (heir && !typed.includes(heir)) set(next, heir, value);
    }
  }
}

/** The launch examples state that a pension's class is unknown, so there a class goes back to that and not to blank. */
function declassify(before: Tree, next: Tree, change: owners.Change) {
  if (!next.household.seniorResidence) return;
  for (const { id, annualQualifyingPension } of next.household.filingUnit.adults)
    for (const field of annualQualifyingPension ? owners.pensionClasses(id) : [])
      if (get(next, field) === undefined && (get(before, field) !== undefined || owners.isEnded(change, field, "")))
        set(next, field, "unclassified");
}

/** Accept an edited copy of the household, without the answers and unfinished entries that the edit ends. */
function commit(state: State, next: Proposal, edit: Edit): State {
  const { typed = [], leaving = [], removed = [] } = edit;
  for (const id of leaving) for (const list of [adults, dependents, care]) drop(next, `${list}/${at(id)}`);
  for (const field of removed) drop(next, field);
  const change = sweep(state.snapshot, next, edit);
  declassify(state.snapshot, next, change);
  const { events } = change;
  const isChosen = (field: Field) => events.has({ [dependents]: "children", [status]: "status" }[field] ?? "");
  next.assumed = next.assumed.filter(field => get(next, field) !== undefined && !isChosen(field));
  next.bills = raise(next.bills, owners.endedBills(change));
  return forget(
    { ...accept(state, next), versions: raise(state.versions, owners.replacedBy(change)) },
    (field, text) =>
      owners.isEnded(change, field, text) ||
      // A form that has been filed can still name somebody who left, but a new entry can't.
      change.left.has(personOf(field) ?? "") ||
      removed.some(start => within(field, start)) ||
      // An answer about a whole section, such as "No qualifying days", replaces what was typed inside it.
      typed.some(whole => field !== whole && within(field, whole)),
  );
}

/** Maine's other column is the rest of the federal care bills, which only a calculation of this household knows. */
function splitMaineCare({ reply, snapshot }: State, next: Tree, star5: unknown) {
  if (star5 === undefined) return drop(next, maineSplit);
  const limits = reply?.revision === snapshot.revision ? reply.maineCare : undefined;
  if (!limits) throw new Refusal("Waiting for this household's care total.");
  if (typeof star5 !== "number" || star5 > limits.possibleQuality)
    throw new Refusal(`Enter ${limits.possibleQuality} or less.`);
  set(next, maineSplit, { regular: limits.total - star5, star5 });
}

/** Put a group's boxes into a copy of the household, and return those that count. */
function write(state: State, next: Proposal, group: GroupId, open: OpenGroup) {
  const fields = Object.keys(open.text);
  const id = personIn(group);
  const refused = new Map<Field, Refusal>();
  for (const field of fields) {
    try {
      const value = readText(field, open.text[field]);
      const named = owners.namesPerson(field) ? open.text[field].trim() : personOf(field);
      if (named && named !== id && !isAccepted(state.snapshot, named)) throw new Refusal("Finish this person first.");
      if (within(field, maineSplit)) splitMaineCare(state, next, value);
      else set(next, field, value);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      refused.set(field, error);
    }
  }
  const after = (field: Field) => fields.slice(fields.indexOf(field) + 1);
  // A pension cleared after its class was typed takes the class with it, even one that couldn't be read.
  const counted = fields.filter(field => !after(field).some(later => owners.isRuledOut(next, field, later)));
  for (const field of fields)
    if (!counted.includes(field) && !after(field).some(whole => within(field, whole))) drop(next, field);
  for (const field of counted) if (refused.has(field)) throw refused.get(field);

  next.assumed = next.assumed.filter(field => !open.touched.includes(field));
  // Somebody who was added stays unfinished while every box is blank.
  const entries = id ? [adults, dependents, care].map(list => `${list}/${at(id)}`) : [];
  if (entries.some(entry => isTyped(open, entry) && !get(next, entry))) throw new Refusal("Finish this entry.");
  const member = rosterOf(next).find(person => person.id === id);
  if (!member) return counted;

  if (!inRoster(state.snapshot, id)) {
    const { filingUnit } = next.household;
    if (filingUnit.adults.some(adult => adult.id === id)) filingUnit.filingStatus = "married-filing-jointly";
    next.assumed.push(...fields.filter(field => !open.touched.includes(field) && !within(field, care)));
  }
  // Age during care follows the year-end age until somebody types it.
  const careAge = `${statementOf(id)}/ageAtCare`;
  if (get(next, statementOf(id)) && !(careAge in open.text)) {
    if (get(next, careAge) === undefined) next.assumed.push(careAge);
    if (next.assumed.includes(careAge)) set(next, careAge, member.age);
  }
  return counted;
}

const withOpen = (state: State, open: Drafts["open"]): State => ({ ...state, drafts: { ...state.drafts, open } });
function close(state: State, group: GroupId) {
  const { [group]: _closed, ...open } = state.drafts.open;
  return withOpen(state, open);
}

/** Forget the unfinished text of answers that are gone. */
function forget(state: State, isGone: (field: Field, text: string) => boolean): State {
  const open: Drafts["open"] = {};
  for (const [group, entry] of Object.entries(state.drafts.open)) {
    if (group.startsWith("row/") && isGone(group.slice("row/".length), "")) continue;
    const stays = ([field, text]: [Field, string]) => groupOf(state.snapshot, field) === group && !isGone(field, text);
    const text = Object.fromEntries(Object.entries(entry.text).filter(stays));
    if (Object.keys(entry.text).length && !Object.keys(text).length) continue;
    open[group] = { ...entry, text, touched: entry.touched.filter(field => field in text) };
  }
  return withOpen(state, open);
}

/** Count a group if all of it is valid, or keep it open with the reason. */
function attempt(state: State, group: GroupId): State {
  const open = state.drafts.open[group];
  // A new row that was never filled in answers nothing.
  const isBlank = Object.values(open.text).every(text => !text.trim());
  if (isBlank && group.startsWith("row/") && get(state.snapshot, group.slice("row/".length)) === undefined)
    return close(state, group);
  try {
    const proposal = structuredClone(state.snapshot);
    const typed = write(state, proposal, group, open);
    const next = commit(state, proposal, { typed });
    // Older links with too many days for one child still open, and their rows can be removed.
    const tooManyDays = newCareDaysProblem(next.snapshot.household, state.snapshot.household);
    if (tooManyDays) throw new Refusal(tooManyDays);
    // Only clearing an older claim says that it had no expenses.
    const older = state.snapshot.household.filingUnit.paScheduleDC?.qualifyingExpenses.some(Boolean);
    const { dependentCare } = next.snapshot.household.filingUnit;
    const paid = dependentCare?.persons.flatMap<number | { amountPaid: number }>(({ netExpenses }) => netExpenses);
    if (older && paid?.every(amount => !(typeof amount === "number" ? amount : amount.amountPaid)))
      throw new Refusal("Enter care expenses above $0, or clear the older care claim.");
    if (typed.some(field => /\/(?:socialSecurity|railroadEquivalent)Benefits/.test(field))) {
      const maxTaxableRate = state.reply?.limits?.socialSecurityMaxTaxableRate;
      validateCombinedSocialSecurity(next.snapshot.household.filingUnit.adults, new Map(), maxTaxableRate);
    }
    typed.forEach((field, i) => {
      const isReplaced =
        within(field, maineSplit) || typed.slice(i + 1).some(part => within(part, field) && open.text[part]);
      const value = isReplaced || !open.touched.includes(field) ? undefined : readText(field, open.text[field]);
      if (value !== undefined && sorted(get(next.snapshot, field)) !== sorted(value))
        throw new Refusal("This answer needs another one first.");
    });
    return close(next, group);
  } catch (error) {
    if (!(error instanceof Refusal || error instanceof FieldError)) throw error;
    return withOpen(state, { ...state.drafts.open, [group]: { ...open, error: error.message } });
  }
}

/** Try the groups that were left with a reason again, in the order they were opened. One of them may fit now. */
function settle(state: State): State {
  let current = state;
  for (const [group, { error }] of Object.entries(state.drafts.open)) {
    if (!error) continue;
    current = attempt(current, group);
    if (!current.drafts.open[group]) return settle(current);
  }
  return current;
}

// ---- Actions ------------------------------------------------------------------------------------------------------

/** Change the household outside its boxes, then look again at the groups that remain. */
function change(state: State, edit: Edit, write: (next: Proposal) => void = () => {}): State {
  const next = structuredClone(state.snapshot);
  try {
    write(next);
    return settle(commit(state, next, edit));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { ...state, notice: error.message };
  }
}

/** Make a choice that has an action of its own, such as the home state. */
const choose = (state: State, field: Field, value: string, leaving: readonly string[] = []) =>
  change(state, { leaving }, next => {
    set(next, field, value);
    next.assumed = next.assumed.filter(other => other !== field);
  });

function remove(state: State, { field, group }: Box): State {
  const id = personOf(field) ?? "";
  if (group === `row/${field}`) return change(state, { removed: [field] });
  if (field === `${dependents}/${at(id)}`) return change(state, { leaving: [id] });
  if (field !== statementOf(id)) return state;
  const open = state.drafts.open[group];
  const isMember =
    inRoster(state.snapshot, id) || [adults, dependents].some(list => isTyped(open, `${list}/${at(id)}`));
  // A child living elsewhere is here only for the care statement, so they leave with it.
  return change(state, isMember ? { removed: [field] } : { leaving: [id] });
}

/** Open a group with these texts. The last one typed is the last in the list. */
function openWith(state: State, group: GroupId, text: OpenGroup["text"], typed: Field[] = []): State {
  const open = state.drafts.open[group] ?? { text: {}, touched: [] };
  const touched = [...new Set([...open.touched, ...typed])];
  const others = Object.fromEntries(Object.entries(open.text).filter(([field]) => !(field in text)));
  return withOpen(state, { ...state.drafts.open, [group]: { text: { ...others, ...text }, touched, error: "" } });
}

/** Hand out an id. The counter is saved with the drafts, so a reload never hands it out again. */
function newId(state: State, prefix: string): [string, State] {
  const known = JSON.stringify([state.snapshot, state.drafts.open]);
  let { nextId } = state.drafts;
  while (known.includes(`${prefix}-${nextId}`)) nextId++;
  return [`${prefix}-${nextId}`, { ...state, drafts: { ...state.drafts, nextId: nextId + 1 } }];
}

/** Ask for a new person, whose blank boxes keep them out of the household until they're filled in. */
function addPerson(state: State, prefix: string, list: Field, answers: Record<string, string>): State {
  const [id, next] = newId(state, prefix);
  const text = Object.entries(answers).map(([key, answer]) => [`${list}/${id}/${key}`, answer]);
  return openWith(next, `person/${id}`, Object.fromEntries(text));
}

function setStatus(state: State, to: UsScenario["filingUnit"]["filingStatus"]): State {
  const { snapshot, drafts } = state;
  const [, second] = snapshot.household.filingUnit.adults;
  const waiting = Object.keys(drafts.open)
    .map(personIn)
    .find(id => !inRoster(snapshot, id) && isTyped(drafts.open[`person/${id}`], `${adults}/${id}`));
  const isJoint = to === "married-filing-jointly";
  if (isJoint && waiting) return state;
  if (isJoint && !second)
    return addPerson(state, "adult", adults, { grossAnnualWages: "", age: "", eligibleSsn: "yes" });
  const leaving = isJoint ? undefined : (second?.id ?? waiting);
  return choose(state, status, to, leaving === undefined ? [] : [leaving]);
}

function add(state: State, action: Extract<Action, { type: "add" }>): State {
  if (action.what === "dependent")
    return addPerson(state, "dependent", dependents, { age: "", ...saved.startingChild });
  if (action.what === "row") {
    const { field: list } = action.box;
    if (!paths.holdsRows(paths.keysOf(list))) return state;
    const [id, next] = newId(state, "row");
    return openWith(next, `row/${list}/${id}`, {});
  }
  const { person } = action;
  if (person === undefined) return addPerson(state, "care-person", care, { ageAtCare: "", netExpenses: "" });
  const [first, second] = state.snapshot.household.filingUnit.adults;
  if (isClaimed(state, person) || !isHere(state, person) || (person === first.id && !second)) return state;
  return openWith(state, `person/${person}`, { [`${statementOf(person)}/netExpenses`]: "" });
}

function leave(state: State, group: GroupId): State {
  const next = state.drafts.open[group] ? attempt(state, group) : state;
  return next.drafts.open[group] ? next : settle(next);
}

function act(state: State, action: Action): State {
  if ("box" in action) {
    const { box } = action;
    const now = boxOf(state, box.field);
    if (now?.group !== box.group || now.of !== box.of) return state;
  }
  switch (action.type) {
    case "type":
      return openWith(state, action.box.group, { [action.box.field]: action.text }, [action.box.field]);
    case "leave":
      return leave(state, action.box.group);
    case "undo": {
      const { group } = action.box;
      const id = personIn(group);
      return !id || isAccepted(state.snapshot, id) ? close(state, group) : change(state, { leaving: [id] });
    }
    case "clear": {
      const { field, group } = action.box;
      return leave(openWith(state, group, { [field]: "" }, [field]), group);
    }
    case "add":
      return add(state, action);
    case "remove":
      return remove(state, action.box);
    case "move":
      return choose(state, "home", action.home);
    case "setTenure":
      return choose(state, "tenure", action.tenure);
    case "setStatus":
      return setStatus(state, action.status);
    case "open":
      // Back to the same household keeps the unfinished entries.
      return isSame(action.link, state.snapshot)
        ? state
        : begin(action.link, state.session, state.drafts.nextId, state);
    case "reply": {
      const { request, view, maineCare, limits } = action;
      // The household or the view has changed since this was asked.
      if (request.revision !== state.snapshot.revision || request.view !== view) return state;
      return settle({ ...state, reply: { ...request, maineCare, limits } });
    }
  }
}

/** The next state after one action. An action on something that has gone changes nothing. */
export function apply(before: State, action: Action): State {
  const state = before.notice ? { ...before, notice: "" } : before;
  const next = act(state, action);
  if (next === state || action.type === "open") return next;
  // A statement removed before it was finished has gone too, with its payments, though the household never had it.
  const claims = Object.keys(state.drafts.open)
    .map(personIn)
    .filter(id => isClaimed(state, id) && !isClaimed(next, id));
  const names = claims.map(id => `care/${id}`);
  const isGone = (field: Field) => claims.some(id => within(field, statementOf(id)));
  return { ...forget(next, isGone), versions: raise(next.versions, names) };
}
