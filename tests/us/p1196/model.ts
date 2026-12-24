/**
 * A second, simpler reading of the rules in docs/us-ui-plan.md, appendix E, for the random test. It shares no code with
 * the store: it names people and rows itself, keeps the answers in one flat list, and restates the few limits it needs.
 */
export type Place = "US-CA" | "US-NV" | "US-MA" | "US-NM";
export type Status = "single" | "head-of-household" | "married-filing-jointly";
type Value = string | number | boolean;
/** One question, such as `c2.age`, `r5.days` or `US-MA.share`. */
export type Box = string;
interface Open {
  text: Map<Box, string>;
  typed: Set<Box>;
  /** Left with something wrong, so it's tried again whenever the household changes. */
  left: boolean;
}
export interface Saved {
  home: Place;
  tenure: "owner" | "renter";
  status: Status;
  adults: string[];
  children: string[];
  care: string[];
  rows: Map<string, string[]>;
  noDays: boolean;
  /** Children on a filed certificate. An empty list says nobody is, and a missing one that nobody has answered. */
  certified?: string[];
  split?: { regular: number; star5: number };
  answers: Map<Box, Value>;
  assumed: Set<string>;
}
export interface Model {
  saved: Saved;
  open: Map<string, Open>;
  /** Changes with every accepted change, so an old reply shows. */
  version: number;
  limits?: { version: number; total: number; quality: number };
  /** Counts the bills each state has had. */
  bills: Record<string, number>;
}
/** Which bill a box is about, or undefined for a box about something else. */
export function billOf({ saved, bills }: Model, box: Box) {
  const state = box.startsWith("home.") ? saved.home : box.startsWith("US-") ? ownerOf(box) : undefined;
  return state && `${state} ${bills[state] ?? 0}`;
}
const newBill = ({ bills }: Model, states: readonly string[]) => {
  for (const state of states) bills[state] = (bills[state] ?? 0) + 1;
};

export const kinds = {
  a: ["wages", "age", "ssn", "food", "pension", "military", "gross", "taxable"],
  c: ["age", "months", "support", "credit", "yearEnd", "certificate"],
  o: ["yearEnd"],
};
export const billStates = ["US-MA", "US-NM"] as const;
const ownerOf = (box: Box) => box.split(".")[0];
const nameOf = (box: Box) => box.split(".")[1];
const isPerson = (owner: string) => /^[aco]\d+$/.test(owner);
export const personOfRow = (row: string) => row.split("@")[1];

export function firstVisit(): Model {
  const saved: Saved = {
    home: "US-CA",
    tenure: "owner",
    status: "single",
    adults: ["a1"],
    children: [],
    care: [],
    rows: new Map(),
    noDays: false,
    answers: new Map<Box, Value>([
      ["a1.wages", 0],
      ["a1.age", 35],
      ["a1.ssn", true],
    ]),
    assumed: new Set(["home", "status", "a1.wages", "a1.age", "a1.ssn", "children", "tenure"]),
  };
  return { saved, open: new Map(), version: 0, bills: {} };
}

/** Boxes that count together. */
export function groupOf({ saved }: Model, box: Box) {
  const owner = ownerOf(box);
  if (owner === "home") return `bill:${saved.home}`;
  if (owner.startsWith("US-")) return `bill:${owner}`;
  return isPerson(owner) || owner.startsWith("r") ? owner : box;
}

const whole = new Set(["wages", "pension", "careCost", "bill", "mortgage"]);
const integer = new Set(["age", "careAge", "yearEnd", "food", "months", "days", "star5"]);
const most: Record<string, number> = { age: 120, careAge: 120, yearEnd: 120, food: 12, months: 12 };
const yesNo = new Set(["ssn", "support", "credit", "certificate", "relief", "renter"]);
/** What a box's text says. Undefined is blank, and "?" is something the box can't hold. */
function meaning(box: Box, text: string): Value | undefined {
  const name = nameOf(box);
  if (text === "") return undefined;
  if (name === "noDays") return text === "none" ? true : "?";
  if (yesNo.has(name)) return text === "yes" ? true : text === "no" ? false : "?";
  const digits = name === "wages" ? text.replace(/,(\d{3})$/, "$1") : text;
  if (!/^\d+(\.\d\d?)?$/.test(digits)) return "?";
  const amount = whole.has(name) ? Math.round(Number(digits)) : Number(digits);
  if (integer.has(name) && !Number.isInteger(amount)) return "?";
  return amount > (most[name] ?? Number.POSITIVE_INFINITY) || (name === "days" && amount === 0) ? "?" : amount;
}

const all = ({ adults, children, care }: Saved) => [...adults, ...children, ...care];
const dropBoxes = (saved: Saved, gone: (box: Box) => boolean) => {
  for (const box of [...saved.answers.keys()]) if (gone(box)) saved.answers.delete(box);
  for (const box of [...saved.assumed]) if (box.includes(".") && gone(box)) saved.assumed.delete(box);
};
const without = <T>(list: T[], item: T) => list.filter(other => other !== item);

/** Whether the whole household holds together. */
function isValid(saved: Saved) {
  const { answers, adults, children, care, tenure, home } = saved;
  const n = (box: Box) => answers.get(box) as number | undefined;
  const has = (owner: string, names: string[]) => names.every(name => answers.has(`${owner}.${name}`));
  if (!adults.every(a => has(a, ["wages", "age", "ssn"]))) return false;
  if (!children.every(c => has(c, ["age", "months", "credit"]))) return false;
  if (!care.every(p => has(p, ["careAge", "careCost"]))) return false;
  for (const rows of saved.rows.values()) if (!rows.every(row => has(row, ["days", "fee"]))) return false;
  for (const a of adults) {
    if (answers.has(`${a}.gross`) !== answers.has(`${a}.taxable`)) return false;
    if ((n(`${a}.taxable`) ?? 0) > (n(`${a}.gross`) ?? 0)) return false;
    if ((n(`${a}.military`) ?? 0) > (n(`${a}.pension`) ?? 0)) return false;
  }
  if (children.some(c => answers.get(`${c}.support`) && answers.get(`${c}.credit`))) return false;
  for (const p of care) {
    const during = n(`${p}.careAge`) ?? 0;
    for (const later of [n(`${p}.age`), n(`${p}.yearEnd`)])
      if (later !== undefined && later !== during && later !== during + 1) return false;
  }
  if (tenure === "renter" && ["home.bill", "US-MA.bill", "US-NM.bill", "all.mortgage"].some(b => answers.has(b)))
    return false;
  if (answers.has("home.relief") && !answers.has("home.bill")) return false;
  return !answers.has(`${home}.bill`);
}

const daysOf = ({ rows, answers }: Saved, person: string) =>
  (rows.get(person) ?? []).map(row => [answers.get(`${row}.days`), answers.get(`${row}.fee`)]);

/** The household with a group's text in it, or undefined if it can't count yet. */
function accepted(model: Model, group: string, { text, typed }: Open): Saved | undefined {
  const saved = structuredClone(model.saved);
  const { answers, assumed } = saved;
  const before = model.saved.answers;
  for (const [box, words] of text) {
    const value = meaning(box, words);
    if (value === "?") return undefined;
    if (nameOf(box) === "benefits") for (const name of ["gross", "taxable"]) answers.delete(`${group}.${name}`);
    else if (value === undefined) answers.delete(box);
    else answers.set(box, value);
    if (typed.has(box)) assumed.delete(box);
  }
  if (isPerson(group)) {
    const kind = group[0];
    if (!all(saved).includes(group) && kind !== "o") {
      (kind === "a" ? saved.adults : saved.children).push(group);
      if (kind === "a") saved.status = "married-filing-jointly";
      for (const box of text.keys()) if (!typed.has(box) && !nameOf(box).startsWith("care")) assumed.add(box);
      assumed.delete(kind === "a" ? "status" : "children");
    }
    const age = `${group}.careAge`;
    if (!saved.care.includes(group) && text.has(`${group}.careCost`)) {
      saved.care.push(group);
      if (kind !== "o" && !text.has(age)) assumed.add(age);
    }
    // Nobody typed the age during care, so it follows the child's age.
    if (assumed.has(age)) answers.set(age, answers.get(`${group}.age`) ?? "?");
    const certificate = text.get(`${group}.certificate`);
    if (certificate !== undefined) {
      const others = without(saved.certified ?? [], group);
      const wasOn = saved.certified?.includes(group);
      if (certificate === "yes") saved.certified = wasOn ? saved.certified : [...others, group];
      if (certificate === "no") saved.certified = others;
      if (certificate === "" && wasOn) saved.certified = others.length ? others : undefined;
      answers.delete(`${group}.certificate`);
    }
    if (!answers.get(`${group}.pension`)) {
      if (text.get(`${group}.military`)) return undefined;
      answers.delete(`${group}.military`);
    }
  }
  if (group.startsWith("r")) {
    const person = personOfRow(group);
    if (!all(saved).includes(person)) return undefined;
    const rows = saved.rows.get(person) ?? [];
    const isBlank = !answers.has(`${group}.days`) && !answers.has(`${group}.fee`);
    if (isBlank) saved.rows.set(person, without(rows, group));
    else if (!rows.includes(group)) saved.rows.set(person, [...rows, group]);
    if (!isBlank) saved.noDays = false;
  }
  if (group === "all.noDays") {
    saved.rows.clear();
    dropBoxes(saved, box => box.startsWith("r"));
    saved.noDays = answers.delete(group);
  }
  if (group === "all.star5") {
    const star5 = answers.get(group) as number | undefined;
    answers.delete(group);
    const { limits, version } = model;
    if (star5 !== undefined && (limits?.version !== version || star5 > limits.quality)) return undefined;
    saved.split = star5 === undefined || !limits ? undefined : { regular: limits.total - star5, star5 };
  }
  if (group.startsWith("bill:")) {
    const state = group.slice("bill:".length);
    const bill = state === saved.home ? "home.bill" : `${state}.bill`;
    if (before.has(bill) && before.get(bill) !== answers.get(bill)) {
      if (!text.has(`${state}.share`)) answers.delete(`${state}.share`);
      if (!answers.has("home.bill") && !text.has("home.relief")) answers.delete("home.relief");
    }
  }
  for (const person of saved.rows.keys()) {
    const days = daysOf(saved, person);
    const total = days.reduce((sum, [count]) => sum + (count as number), 0);
    if (total > 365 && String(days) !== String(daysOf(model.saved, person))) return undefined;
  }
  return isValid(saved) ? saved : undefined;
}

function tryGroup(model: Model, group: string): boolean {
  const open = model.open.get(group);
  if (!open) return false;
  const isNewRow = group.startsWith("r") && !model.saved.rows.get(personOfRow(group))?.includes(group);
  if (isNewRow && [...open.text.values()].every(text => text === "")) return model.open.delete(group);
  const saved = accepted(model, group, open);
  open.left = true;
  if (!saved) return false;
  const bill = group === `bill:${saved.home}` ? "home.bill" : `${group.slice("bill:".length)}.bill`;
  const old = model.saved.answers.get(bill);
  if (old !== undefined && old !== saved.answers.get(bill)) newBill(model, [group.slice("bill:".length)]);
  model.saved = saved;
  model.version++;
  model.open.delete(group);
  if (group === "all.noDays") closeGroups(model, other => other.startsWith("r"));
  return true;
}

/** Whatever was left with something wrong may fit now. The one opened first goes first. */
function settle(model: Model) {
  while ([...model.open].some(([group, { left }]) => left && tryGroup(model, group)));
}
function closeGroups(model: Model, gone: (group: string) => boolean) {
  for (const group of [...model.open.keys()]) if (gone(group)) model.open.delete(group);
}
function changed(model: Model) {
  model.version++;
  settle(model);
}

export const isPending = (model: Model, owner: string) => model.open.has(owner) && !isAccepted(model, owner);
export const isAccepted = ({ saved }: Model, owner: string) =>
  all(saved).includes(owner) || [...saved.rows.values()].some(rows => rows.includes(owner));
export const isClaimed = (model: Model, person: string) =>
  model.saved.care.includes(person) || !!model.open.get(person)?.text.has(`${person}.careCost`);
/** The new spouse who isn't finished yet. */
const waiting = (model: Model) =>
  [...model.open.keys()].find(group => group[0] === "a" && isPending(model, group) && isPerson(group));

export function type(model: Model, box: Box, text: string, isTyped = true) {
  const group = groupOf(model, box);
  const open = model.open.get(group) ?? { text: new Map(), typed: new Set(), left: false };
  open.text.set(box, text);
  if (isTyped) open.typed.add(box);
  open.left = false;
  model.open.set(group, open);
}
export function leave(model: Model, group: string) {
  if (tryGroup(model, group)) settle(model);
}
export function clear(model: Model, box: Box) {
  type(model, box, "");
  const group = groupOf(model, box);
  const { text, typed } = model.open.get(group) as Open;
  if (nameOf(box) === "benefits")
    for (const name of ["gross", "taxable"]) {
      text.delete(`${group}.${name}`);
      typed.delete(`${group}.${name}`);
    }
  leave(model, group);
}
export function undo(model: Model, group: string) {
  if (isPending(model, group) && isPerson(group)) removePerson(model, group);
  else model.open.delete(group);
}

export function add(model: Model, person: string) {
  const starting: Record<string, [string, string][]> = {
    a: [
      ["wages", ""],
      ["age", ""],
      ["ssn", "yes"],
    ],
    c: [
      ["age", ""],
      ["months", "12"],
      ["credit", "no"],
    ],
    o: [
      ["careAge", ""],
      ["careCost", ""],
    ],
  };
  for (const [name, text] of starting[person[0]]) type(model, `${person}.${name}`, text, false);
}
export const addCare = (model: Model, person: string) => type(model, `${person}.careCost`, "", false);
export function addRow(model: Model, row: string) {
  model.open.set(row, { text: new Map(), typed: new Set(), left: false });
}

function takeOut(model: Model, person: string) {
  const { saved } = model;
  const isTheirs = (owner: string) => owner === person || personOfRow(owner) === person;
  if (saved.children.includes(person)) saved.assumed.delete("children");
  if (saved.care.includes(person)) saved.split = undefined;
  for (const list of ["adults", "children", "care"] as const) saved[list] = without(saved[list], person);
  saved.rows.delete(person);
  dropBoxes(saved, box => isTheirs(ownerOf(box)));
  closeGroups(model, isTheirs);
}
export function removePerson(model: Model, person: string) {
  takeOut(model, person);
  changed(model);
}
export function removeRow(model: Model, row: string) {
  const { saved } = model;
  const person = personOfRow(row);
  saved.rows.set(person, without(saved.rows.get(person) ?? [], row));
  dropBoxes(saved, box => ownerOf(box) === row);
  model.open.delete(row);
  changed(model);
}
function takeCareOut(model: Model, person: string) {
  const { saved } = model;
  if (saved.care.includes(person)) saved.split = undefined;
  saved.care = without(saved.care, person);
  dropBoxes(saved, box => box === `${person}.careAge` || box === `${person}.careCost`);
  const open = model.open.get(person);
  for (const box of [`${person}.careAge`, `${person}.careCost`]) {
    open?.text.delete(box);
    open?.typed.delete(box);
  }
  if (!open?.text.size) model.open.delete(person);
}
export function removeCare(model: Model, person: string) {
  if (person[0] === "o") return removePerson(model, person);
  takeCareOut(model, person);
  changed(model);
}

export function move(model: Model, to: Place) {
  const { saved } = model;
  const both = [saved.home, to];
  saved.assumed.delete("home");
  if (to !== saved.home) {
    dropBoxes(saved, box => ownerOf(box) === "home" || both.includes(box.replace(".share", "") as Place));
    saved.answers.delete(`${to}.bill`);
    closeGroups(model, group => both.includes(group.replace("bill:", "") as Place));
    saved.home = to;
    newBill(model, both);
  }
  changed(model);
}
export function setTenure(model: Model, tenure: Saved["tenure"]) {
  const { saved } = model;
  saved.assumed.delete("tenure");
  if (tenure !== saved.tenure) {
    dropBoxes(saved, box => ownerOf(box) === "home" || box.startsWith("US-") || box === "all.mortgage");
    closeGroups(model, group => group.startsWith("bill:") || group === "all.mortgage");
    saved.tenure = tenure;
    newBill(model, [saved.home, ...billStates]);
  }
  changed(model);
}
/** `spouse` is the name for a new one. */
export function setStatus(model: Model, status: Status, spouse: string) {
  const { saved } = model;
  const pending = waiting(model);
  if (status === "married-filing-jointly") {
    if (pending) return;
    if (saved.adults.length === 1) return add(model, spouse);
  } else {
    const leaving = saved.adults[1] ?? pending;
    if (leaving) takeOut(model, leaving);
    // Nobody else can claim care for the only adult.
    takeCareOut(model, saved.adults[0]);
    saved.status = status;
  }
  saved.assumed.delete("status");
  changed(model);
}
export function reply(model: Model, version: number, sameView: boolean, total: number, quality: number) {
  if (version !== model.version || !sameView) return;
  model.limits = { version, total, quality };
  settle(model);
}

/** The household as text, with its rows by position. */
export function contents(saved: Saved) {
  const rows = [...saved.rows].filter(([, ids]) => ids.length).map(([person]) => [person, daysOf(saved, person)]);
  const answers = [...saved.answers].filter(([box]) => !box.startsWith("r"));
  const parts = [answers, [...saved.assumed].map(name => [name]), rows].map(list => (list as [string][]).toSorted());
  const { adults, children, care, certified, split, home, tenure, status } = saved;
  return JSON.stringify([
    parts,
    adults,
    children,
    care,
    certified,
    split,
    !rows.length && saved.noDays,
    home,
    tenure,
    status,
  ]);
}
/** Open a saved household. `name` gives each of its rows a new name. */
export function openLink(model: Model, link: Saved, name: (person: string) => string) {
  if (contents(link) === contents(model.saved)) return;
  const saved = structuredClone(link);
  for (const [person, rows] of saved.rows)
    saved.rows.set(
      person,
      rows.map(row => {
        const fresh = name(person);
        for (const box of ["days", "fee"])
          saved.answers.set(`${fresh}.${box}`, saved.answers.get(`${row}.${box}`) ?? 0);
        dropBoxes(saved, box => ownerOf(box) === row);
        return fresh;
      }),
    );
  model.saved = saved;
  newBill(model, [saved.home, ...billStates]);
  model.open.clear();
  model.limits = undefined;
  model.version++;
}
