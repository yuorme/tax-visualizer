import { z } from "zod";
import { restoreUsScenario } from "../../../ui/country/us-scenario.ts";
import { changeHome, retainKansasReceipt, type UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import * as owners from "./owners.ts";
import { care, type GroupId, groupOf, homeBill, personOf, within } from "./owners.ts";
import * as paths from "./paths.ts";
import { at, drop, type Field, get, isBox, Refusal, readText, set, showText, type Tree } from "./paths.ts";
import * as saved from "./saves.ts";
import { type Drafts, type Linked, linkOf, type OpenGroup, readJson, readLink, type Snapshot } from "./saves.ts";

/**
 * The answers on the US form: one accepted household, and the unfinished entries beside it. docs/us-ui-plan.md,
 * appendix E, has the numbered rules. This module never touches the page and knows no tax rule.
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
  /** A message about the last action, such as a refused move. */
  notice: string;
  /** The last calculation, for limits that only the calculator knows. */
  reply?: Request & { maineCare?: MaineCare };
}

export type Action =
  | { type: "type"; group: GroupId; field: Field; text: string }
  | { type: "leave" | "undo"; group: GroupId }
  /** Blank an answer, or a whole section such as a benefit statement, and leave the box. */
  | { type: "clear"; group: GroupId; field: Field }
  /** `row` needs its list. `care` is for somebody in the household, or without `person` for a child living elsewhere. */
  | { type: "add"; what: "dependent" }
  | { type: "add"; what: "care"; person?: string }
  | { type: "add"; what: "row"; list: Field }
  /** A dependent, a care statement or a row. */
  | { type: "remove"; field: Field }
  | { type: "move"; home: Jurisdiction }
  | { type: "setTenure"; tenure: UsScenario["tenure"] }
  | { type: "setStatus"; status: UsScenario["filingUnit"]["filingStatus"] }
  /** A link or Back, read with `readLink`. */
  | { type: "open"; link: Linked }
  | { type: "reply"; request: Request; view: string; maineCare?: MaineCare };

const maineSplit = "filingUnit/meCareProviderExpenses";
const adults = "filingUnit/adults";
const dependents = "filingUnit/dependents";
const status = "filingUnit/filingStatus";

const statementOf = (id: string) => `${care}/${at(id)}`;
const rosterOf = ({ household: { filingUnit } }: Tree) => [...filingUnit.adults, ...filingUnit.dependents];
const inRoster = (tree: Tree, id: string) => rosterOf(tree).some(person => person.id === id);
const isAccepted = (tree: Tree, id: string) =>
  owners.people.some(place => get(tree, `${place}/${at(id)}`) !== undefined);
/** Accepted, or still being filled in. */
const isHere = ({ snapshot, drafts }: State, id: string) => isAccepted(snapshot, id) || !!drafts.open[`person/${id}`];
const isTyped = (open: OpenGroup | undefined, start: Field) =>
  Object.keys(open?.text ?? {}).some(field => within(field, start));

/** The text in a box: what the visitor typed, or the accepted answer. */
export function read({ snapshot, drafts }: State, field: Field) {
  return drafts.open[groupOf(snapshot, field) ?? ""]?.text[field] ?? showText(get(snapshot, field));
}

// ---- Opening and saving -------------------------------------------------------------------------------------------

/** The device keeps the finished household. The tab keeps its own copy with the unfinished entries. */
export const saves = ({ snapshot, drafts }: State) => ({
  device: JSON.stringify(snapshot),
  tab: JSON.stringify({ snapshot, drafts }),
});

/** The highest number in the household's ids, such as 3 in `dependent-3`, wherever an answer names it. */
function highestId(household: UsScenario) {
  const found = JSON.stringify(household).matchAll(/-(\d{1,9})"/g);
  return Math.max(0, ...Array.from(found, match => Number(match[1])));
}

function begin(from: Linked | Snapshot, session: string, nextId: number, previous?: State): State {
  let next = Math.max(nextId, highestId(from.household) + 1);
  const old = "revision" in from ? from : undefined;
  const rows = paths.alignRows({ household: from.household, rows: old?.rows ?? {} }, () => `row-${next++}`);
  const changes = (previous?.changes ?? 0) + 1;
  const revision = old?.revision ?? `${session}-${changes}`;
  // A box from the household this one replaces can't reach a bill here.
  const raised = Object.entries(previous?.snapshot.bills ?? {}).map(([state, version]) => [state, version + 1]);
  const snapshot = { bills: Object.fromEntries(raised), ...from, revision, rows, nextId: next };
  return { snapshot, drafts: { revision, nextId: next, open: {} }, session, changes, notice: "" };
}

/**
 * Open the page. A reload returns to this tab's own copy and its unfinished entries. A link to another household, or
 * Back, opens that household without them. `prepare` rounds older links and saves to whole dollars, as the page does.
 */
export function start(
  stored: { hash?: string; tab?: string | null; device?: string | null },
  session: string,
  prepare = (household: UsScenario) => household,
): State {
  const prepared = (from: Linked | undefined) => from && { ...from, household: prepare(from.household) };
  const link = prepared(readLink(stored.hash ?? ""));
  const tab = readJson(stored.tab, z.object({ snapshot: saved.snapshotSchema, drafts: saved.draftsSchema }));
  const device = readJson(stored.device, saved.snapshotSchema);
  const nextId = Math.max(1, ...[tab?.snapshot, tab?.drafts, device].map(copy => copy?.nextId ?? 1));
  if (!tab || (link && !isSame(link, tab.snapshot)))
    return begin(
      link ?? device ?? prepared(readJson(stored.device, saved.earlierSave)) ?? saved.firstVisit(),
      session,
      nextId,
    );
  const state = begin(tab.snapshot, session, nextId);
  if (tab.drafts.revision === tab.snapshot.revision) state.drafts.open = tab.drafts.open;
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
    household = restoreUsScenario(JSON.parse(JSON.stringify(next.household)));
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

/** Typing can't take a child over the year's days. Older links that do still open, and their rows can be removed. */
function checkCareDays(next: UsScenario, before: UsScenario) {
  const limit = (Date.UTC(next.year + 1, 0) - Date.UTC(next.year, 0)) / 86_400_000;
  for (const [id, rows] of Object.entries(next.filingUnit.nmPitRc?.qualifyingCare ?? {})) {
    const days = rows.reduce((sum, row) => sum + row.days, 0);
    if (days > limit && sorted(rows) !== sorted(before.filingUnit.nmPitRc?.qualifyingCare?.[id]))
      throw new Refusal(`These statements add up to ${days} days and ${next.year} has ${limit}.`);
  }
}

const raise = (next: Proposal, state: string) => {
  next.bills = { ...next.bills, [state]: (next.bills[state] ?? 0) + 1 };
};

/** A bill that replaces another one starts without the old one's amounts. */
function replaceBill(next: Proposal, before: Tree, state: string, typed: OpenGroup) {
  const atHome = state === next.household.home;
  const bill = atHome ? homeBill : `${state.slice(3).toLowerCase()}ComparisonPropertyBill`;
  const was = get(before, bill);
  const now = get(next, bill);
  if (was === undefined || was === now) return;
  raise(next, state);
  const amounts = Object.keys(owners.billAmounts).filter(field => owners.billAmounts[field] === state);
  if (atHome) amounts.push(...owners.homeBillAmounts);
  if (atHome && now === undefined) {
    retainKansasReceipt(next.household);
    amounts.push(...owners.homeBillFacts);
  }
  for (const field of amounts) if (!isTyped(typed, field)) drop(next, field);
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

/** Put a group's boxes into a copy of the household. */
function write(state: State, group: GroupId, open: OpenGroup): Proposal {
  const next = structuredClone(state.snapshot);
  const isPerson = group.startsWith("person/");
  let id = "";
  for (const [field, text] of Object.entries(open.text)) {
    const person = personOf(field);
    if (isPerson && person) id = person;
    else if (person && !isAccepted(state.snapshot, person)) throw new Refusal("Finish this person first.");
    const value = readText(field, text);
    if (within(field, maineSplit)) splitMaineCare(state, next, value);
    else set(next, field, value);
  }
  next.assumed = next.assumed.filter(field => !open.touched.includes(field));
  if (group.startsWith("bill/")) replaceBill(next, state.snapshot, group.split("/")[1], open);
  if (isTyped(open, statementOf(id)) && !get(next, statementOf(id))) throw new Refusal("Finish this entry.");
  const member = rosterOf(next).find(person => person.id === id);
  if (!member) return next;

  const { filingUnit } = next.household;
  if (!inRoster(state.snapshot, id)) {
    const joins = filingUnit.adults.some(adult => adult.id === id) ? status : dependents;
    if (joins === status) filingUnit.filingStatus = "married-filing-jointly";
    next.assumed = next.assumed.filter(field => field !== joins);
    next.assumed.push(...Object.keys(open.text).filter(field => !open.touched.includes(field) && !within(field, care)));
  }
  // Age during care follows the year-end age until somebody types it.
  const careAge = `${statementOf(id)}/ageAtCare`;
  if (get(next, statementOf(id)) && !(careAge in open.text)) {
    if (get(next, careAge) === undefined) next.assumed.push(careAge);
    if (next.assumed.includes(careAge)) set(next, careAge, member.age);
  }
  return next;
}

const withOpen = (state: State, open: Drafts["open"]): State => ({ ...state, drafts: { ...state.drafts, open } });
function close(state: State, group: GroupId) {
  const { [group]: _closed, ...open } = state.drafts.open;
  return withOpen(state, open);
}

/** Forget the unfinished text of answers that are gone. */
function forget(state: State, isGone: (field: Field) => boolean): State {
  const open: Drafts["open"] = {};
  for (const [group, entry] of Object.entries(state.drafts.open)) {
    if (group.startsWith("row/") && isGone(group.slice("row/".length))) continue;
    const text = Object.fromEntries(Object.entries(entry.text).filter(([field]) => !isGone(field)));
    if (Object.keys(entry.text).length && !Object.keys(text).length) continue;
    open[group] = { ...entry, text, touched: entry.touched.filter(field => !isGone(field)) };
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
    const next = accept(state, write(state, group, open));
    checkCareDays(next.snapshot.household, state.snapshot.household);
    for (const field of open.touched) {
      const value = within(field, maineSplit) ? undefined : readText(field, open.text[field]);
      if (value !== undefined && sorted(get(next.snapshot, field)) !== sorted(value))
        throw new Refusal("This answer needs another one first.");
    }
    // An answer about a whole section, such as "No qualifying days", replaces what was typed inside it.
    return forget(close(next, group), field => open.touched.some(whole => field !== whole && within(field, whole)));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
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

/** Take answers out of the household and the open groups together, then look again at the groups that remain. */
function change(state: State, isGone: (field: Field) => boolean, edit: (next: Proposal) => void): State {
  const next = structuredClone(state.snapshot);
  edit(next);
  next.assumed = next.assumed.filter(field => !isGone(field));
  try {
    return settle(forget(accept(state, next), isGone));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { ...state, notice: error.message };
  }
}

/** Take people out with every answer about them. Lists copied from a filed form still name them. */
function removePeople(
  state: State,
  ids: readonly string[],
  isGoneToo: (field: Field) => boolean = () => false,
  edit: (next: Proposal) => void = () => {},
): State {
  const share = "homeOverrides/dcScheduleH/rentShare";
  const isPayer = state.snapshot.household.filingUnit.adults.some(({ id }) => ids.includes(id));
  const isGone = (field: Field) =>
    ids.includes(personOf(field) ?? "") || (isPayer && within(field, share)) || isGoneToo(field);
  return change(state, isGone, next => {
    const { filingUnit } = next.household;
    if (isPayer) drop(next, share);
    for (const id of ids) {
      if (filingUnit.dependents.some(child => child.id === id))
        next.assumed = next.assumed.filter(field => field !== dependents);
      if (get(next, statementOf(id))) drop(next, maineSplit);
      for (const place of [...owners.people, ...owners.chosen]) drop(next, `${place}/${at(id)}`);
      for (const choice of owners.choices) if (get(next, choice) === id) drop(next, choice);
      if (filingUnit.dcScheduleN?.claimantId === id) delete filingUnit.dcScheduleN;
    }
    edit(next);
  });
}

function remove(state: State, field: Field): State {
  const { snapshot, drafts } = state;
  const id = personOf(field) ?? "";
  const isStatement = field === statementOf(id);
  const isGone = (other: Field) => within(other, field);
  const isOpen =
    groupOf(snapshot, field) === `row/${field}`
      ? drafts.open[`row/${field}`]
      : isTyped(drafts.open[`person/${id}`], field);
  if (get(snapshot, field) === undefined && !isOpen) return state;
  if (isStatement || field === `${dependents}/${at(id)}`) {
    const open = drafts.open[`person/${id}`];
    const isMember = inRoster(snapshot, id) || [adults, dependents].some(list => isTyped(open, `${list}/${at(id)}`));
    // A child living elsewhere is here only for the care statement, so they leave with it.
    if (!isStatement || !isMember) return removePeople(state, [id]);
  } else if (groupOf(snapshot, field) !== `row/${field}`) return state;
  return change(state, isGone, next => {
    if (isStatement && get(next, field)) drop(next, maineSplit);
    drop(next, field);
  });
}

function move(state: State, to: Jurisdiction): State {
  const from = state.snapshot.household.home;
  const both = [from, to];
  const isGone = (field: Field) =>
    field === "home" ||
    (from !== to && (within(field, "homeOverrides") || both.some(place => place === owners.billState(field, from))));
  return change(state, isGone, next => {
    if (from === to) return;
    for (const [field, place] of Object.entries(owners.billAmounts)) if (both.includes(place)) drop(next, field);
    next.household = changeHome(next.household, to);
    for (const place of both) raise(next, place);
  });
}

function setTenure(state: State, tenure: UsScenario["tenure"]): State {
  const { household } = state.snapshot;
  const isNew = household.tenure !== tenure;
  const answers = [
    ...Object.keys(household).filter(key => owners.comparisonBill.test(key)),
    ...Object.keys(owners.billAmounts),
    ...owners.housingAnswers,
  ];
  const isGone = (field: Field) =>
    field === "tenure" ||
    (isNew && (owners.comparisonBill.test(field) || answers.some(answer => within(field, answer))));
  return change(state, isGone, next => {
    if (!isNew) return;
    retainKansasReceipt(next.household);
    for (const field of answers) drop(next, field);
    next.household.tenure = tenure;
    const states = new Set(answers.map(field => owners.billState(field, household.home)));
    for (const place of states) if (place) raise(next, place);
  });
}

function openWith(state: State, group: GroupId, text: OpenGroup["text"], typed: Field[] = []): State {
  const open = state.drafts.open[group] ?? { text: {}, touched: [] };
  const touched = [...new Set([...open.touched, ...typed])];
  return withOpen(state, { ...state.drafts.open, [group]: { text: { ...open.text, ...text }, touched, error: "" } });
}

/** Hand out an id. The counter is saved with the drafts, so a reload never hands it out again. */
function newId(state: State, prefix: string): [string, State] {
  const { nextId } = state.drafts;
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
  const [first, second] = snapshot.household.filingUnit.adults;
  const waiting = Object.keys(drafts.open)
    .map(group => group.slice("person/".length))
    .find(id => !inRoster(snapshot, id) && isTyped(drafts.open[`person/${id}`], `${adults}/${id}`));
  const isJoint = to === "married-filing-jointly";
  if (isJoint && waiting) return state;
  if (isJoint && !second)
    return addPerson(state, "adult", adults, { grossAnnualWages: "", age: "", eligibleSsn: "yes" });
  const leaving = isJoint ? undefined : (second?.id ?? waiting);
  // Only a joint return claims care for an adult who files it.
  const statement = statementOf(first.id);
  return removePeople(
    state,
    leaving === undefined ? [] : [leaving],
    field => field === status || (!isJoint && within(field, statement)),
    next => {
      next.household.filingUnit.filingStatus = to;
      if (isJoint || !second) return;
      drop(next, "filingUnit/dependentCare/deemedEarningsMonths");
      if (get(next, statement)) for (const field of [statement, maineSplit]) drop(next, field);
    },
  );
}

function add(state: State, action: Extract<Action, { type: "add" }>): State {
  const { snapshot, drafts } = state;
  if (action.what === "dependent")
    return addPerson(state, "dependent", dependents, { age: "", ...saved.startingChild });
  if (action.what === "row") {
    const { list } = action;
    const owner = personOf(`${list}/`);
    if (!paths.holdsRows(paths.keysOf(list)) || (owner !== undefined && !isHere(state, owner))) return state;
    const [id, next] = newId(state, "row");
    return openWith(next, `row/${list}/${id}`, {});
  }
  const { person } = action;
  if (person === undefined) return addPerson(state, "care-person", care, { ageAtCare: "", netExpenses: "" });
  const statement = statementOf(person);
  const [first, second] = snapshot.household.filingUnit.adults;
  const isClaimed = get(snapshot, statement) !== undefined || isTyped(drafts.open[`person/${person}`], statement);
  if (isClaimed || !isHere(state, person) || (person === first.id && !second)) return state;
  return openWith(state, `person/${person}`, { [`${statement}/netExpenses`]: "" });
}

function type(state: State, group: GroupId, field: Field, text: string): State {
  const { snapshot, drafts } = state;
  const open = drafts.open[group];
  const id = personOf(field);
  // A box can still report after its person, statement, row or bill has gone.
  const isRow = group.startsWith("row/");
  const isHere = isRow
    ? get(snapshot, group.slice("row/".length)) !== undefined
    : id === undefined || isAccepted(snapshot, id);
  const isClaimed =
    id === undefined || !within(field, care) || get(snapshot, statementOf(id)) || isTyped(open, statementOf(id));
  if (groupOf(snapshot, field) !== group || !(open || isHere) || !isClaimed) return state;
  return openWith(state, group, { [field]: text }, [field]);
}

function leave(state: State, group: GroupId): State {
  if (!state.drafts.open[group]) return state;
  const next = attempt(state, group);
  return next.drafts.open[group] ? next : settle(next);
}

/** The next state after one action. An action on something that has gone changes nothing. */
export function apply(before: State, action: Action): State {
  const state = before.notice ? { ...before, notice: "" } : before;
  switch (action.type) {
    case "type":
      return type(state, action.group, action.field, action.text);
    case "leave":
      return leave(state, action.group);
    case "undo": {
      const id = action.group.startsWith("person/") ? action.group.slice("person/".length) : undefined;
      return id === undefined || isAccepted(state.snapshot, id)
        ? close(state, action.group)
        : removePeople(state, [id]);
    }
    case "clear": {
      const inside = (field: Field) => field !== action.field && within(field, action.field);
      const next = type(state, action.group, action.field, "");
      return next === state ? state : leave(forget(next, inside), action.group);
    }
    case "add":
      return add(state, action);
    case "remove":
      return remove(state, action.field);
    case "move":
      return move(state, action.home);
    case "setTenure":
      return setTenure(state, action.tenure);
    case "setStatus":
      return setStatus(state, action.status);
    case "open":
      // Back to the same household keeps the unfinished entries.
      return isSame(action.link, state.snapshot)
        ? state
        : begin(action.link, state.session, state.drafts.nextId, state);
    case "reply": {
      const { request, view, maineCare } = action;
      // The household or the view has changed since this was asked.
      if (request.revision !== state.snapshot.revision || request.view !== view) return state;
      return settle({ ...state, reply: { ...request, maineCare } });
    }
  }
}
