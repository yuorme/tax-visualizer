import { accepts } from "./contract.ts";
import { type Card, cards } from "./facts.ts";

/**
 * A second, simpler reading of the rules in docs/us-ui-plan.md, appendix E, for the random test. It shares no code with
 * the store: it names people and rows itself, keeps the answers in one flat list, and takes from facts.ts, which is
 * written by hand, what each answer is about.
 */
export type Value = string | number | boolean | object;
/** One question, such as `filingUnit/adults/a1/age`. People are `a1`, `c2` and `o3`, and a row is `r4`. */
export type Box = string;
export type Status = "single" | "head-of-household" | "married-filing-jointly";
interface Open {
  /** The last one typed is the last one here. */
  text: Map<Box, string>;
  typed: Set<Box>;
  /** Left with something wrong, so it's tried again whenever the household changes. */
  left: boolean;
}
export interface Saved {
  home: string;
  tenure: "owner" | "renter";
  status: Status;
  adults: string[];
  children: string[];
  care: string[];
  /** The rows of each list, in order. */
  rows: Map<Box, string[]>;
  answers: Map<Box, Value>;
  assumed: Set<string>;
}
export interface Model {
  saved: Saved;
  open: Map<string, Open>;
  /** Changes with every accepted change, so an old reply shows. */
  version: number;
  limits?: { version: number; total: number; quality: number };
  /** How much of all Social Security can be taxable, once a calculation has said so. */
  rate?: number;
  /** Counts the bills each state has had. */
  bills: Record<string, number>;
  /** What the last step did to the household, so that an old box shows. The harness empties it before each step. */
  news: Cause[];
  /** Whether the contract takes a household as it is. The harness answers this. */
  holds: (saved: Saved) => boolean;
  /** Every reason for which an answer has gone, as `place reason`. */
  seen: Set<string>;
}

const people = "filingUnit/dependentCare/persons";
export const start = {
  care: (person: string) => `${people}/${person}`,
  days: (person: string) => `filingUnit/nmPitRc/qualifyingCare/${person}`,
  adult: (person: string) => `filingUnit/adults/${person}`,
  child: (person: string) => `filingUnit/dependents/${person}`,
};
const { care, adult, child } = start;
export const homeBill = "homeOverrides/annualPropertyBill";
const relief = "homeOverrides/propertyReliefAlreadyIncluded";
const split = "filingUnit/meCareProviderExpenses";
export const star5 = `${split}/star5`;
const isName = (part: string) => /^[aco]\d+$/.test(part);
const isRow = (part: string) => /^r\d+$/.test(part);
/** The same question about the same box has the same answer, and these are asked all the time. */
function once<T>(answer: (box: Box) => T) {
  const known = new Map<Box, T>();
  return (box: Box) => {
    if (!known.has(box)) known.set(box, answer(box));
    return known.get(box) as T;
  };
}
export const ownerOf = once(box => box.split("/").find(isName));
const rowOf = once(box => /^.*?\/r\d+(?=\/|$)/.exec(box)?.[0]);
const isIn = (box: Box, section: Box) =>
  box.startsWith(section) && (box.length === section.length || box[section.length] === "/");
const above = (box: Box) => box.slice(0, box.lastIndexOf("/"));
const nameOf = (box: Box) => box.slice(box.lastIndexOf("/") + 1);

// ---- What each answer is about, from facts.ts ----------------------------------------------------------------------

/** A name in facts.ts or the model, as contract.ts writes it. */
export const placeOf = once(box =>
  box
    .split("/")
    .map(part => (isName(part) || /^<[acpx]>$/.test(part) ? "@" : isRow(part) || part === "<r>" ? "#" : part))
    .join("/"),
);
const about = new Map<string, { why: Set<string>; staysOnForm: boolean }>();
for (const { at = "", asks } of cards)
  for (const [name, why] of Object.entries(asks)) {
    const place = placeOf(at + name);
    const fact = about.get(place) ?? { why: new Set(), staysOnForm: name.includes("<x>") };
    for (const reason of why.split(/\s+/)) if (reason) fact.why.add(reason);
    about.set(place, fact);
  }
/** Every place that a card knows, whether or not the page asks. */
export const places = [...about.keys()];
const nothing = { why: new Set<string>(), staysOnForm: false };
/** An answer for a whole section is about the same thing as what's inside it. */
export const fact = once(box => {
  const place = placeOf(box);
  const inside = about.get(place) ?? [...about].find(([other]) => other.startsWith(`${place}/`))?.[1];
  return inside ?? nothing;
});
export const reasonsAt = (place: string) => about.get(place)?.why ?? nothing.why;

/** Lists that hold people's ids, where each box asks whether one person is on it. */
const namesPeople = /(?:CertifiedChildIds|filedCarePersonIds|dcDisabilityClaimants|eligibleClaimantIds)$/;
export const listOf = once(box => (namesPeople.test(above(box)) ? above(box) : undefined));
export const namesSomebody = once(box => /\/(?:claimantId|workerId|rentShare\/id)$|InsuredId$|PayerId$/.test(box));

/** The state whose property bill a box holds. */
function billAt(home: string, box: Box) {
  if (box === homeBill) return home.slice(3);
  return /^(..)ComparisonPropertyBill$/.exec(box)?.[1].toUpperCase();
}
/** The state in a reason such as `bill:MA`. */
function billIn(reason: string, home: string) {
  const state = /^(?:no)?bill:(\w+)$/.exec(reason)?.[1];
  return state === "home" ? home.slice(3) : state;
}
/** The state whose bill an answer describes. */
function billFor(home: string, box: Box) {
  for (const reason of fact(box).why) if (billIn(reason, home)) return billIn(reason, home);
  return billAt(home, box);
}

/** Boxes that count together. */
export function groupOf({ saved: { home } }: Pick<Model, "saved">, box: Box) {
  if (isIn(box, "homeOverrides/dcScheduleH")) return "homeOverrides/dcScheduleH";
  const row = rowOf(box);
  if (row) return `row ${row}`;
  const person = ownerOf(box);
  if (person && !fact(box).why.has("newcomer")) return person;
  const state = billFor(home, box);
  return state ? `bill ${state}` : box.split("/").slice(0, 2).join("/");
}

// ---- Texts ----------------------------------------------------------------------------------------------------------

const whole =
  /\/(?:grossAnnualWages|annualHealthPremium|traditional401kAnnual|roth401kAnnual|annualQualifyingPension|netExpenses|annualPropertyBill)$|^household\/(?!qualifyingRentMonths|annualMiles|litres)/;
const isAge = /\/(?:age|ageAtCare)$|custodialYearEndAges/;
/** What a box's text says. Undefined is blank, and "?" is something the box can't hold. */
function meaning(box: Box, text: string): Value | undefined {
  if (text === "") return undefined;
  if (listOf(box)) return text === "yes" ? true : text === "no" ? false : "?";
  const place = placeOf(box);
  if (text === "none" && !accepts(place, text))
    return box.endsWith("inPension") || box.endsWith("qualifyingCare") ? {} : [];
  if ((text === "yes" || text === "no") && accepts(place, text === "yes")) return text === "yes";
  const digits = box.endsWith("/grossAnnualWages") ? text.replace(/,(\d{3})$/, "$1") : text;
  if (/^\d+(\.\d*)?$/.test(digits)) {
    const amount = whole.test(box) ? Math.round(Number(digits)) : Number(digits);
    if (isAge.test(box) && amount > 120) return "?";
    if (accepts(place, amount)) return amount;
  }
  return !namesSomebody(box) && accepts(place, text) ? text : namesSomebody(box) && isName(text) ? text : "?";
}
/** What a box for a whole section shows while there are answers inside it. */
export const parts = "(its parts)";
const say = (value: Value | undefined) =>
  value === undefined
    ? ""
    : value === true
      ? "yes"
      : value === false
        ? "no"
        : typeof value === "object"
          ? Object.keys(value).length
            ? parts
            : "none"
          : String(value);

/** The text a box shows. */
export function read(model: Model, box: Box): string {
  const text = model.open.get(groupOf(model, box))?.text ?? new Map<Box, string>();
  const typed = [...text.keys()].findLast(section => isIn(box, section));
  if (typed) return typed === box ? (text.get(box) ?? "") : "";
  const list = listOf(box);
  const { answers } = model.saved;
  if (!list) return [...answers.keys()].some(part => part !== box && isIn(part, box)) ? parts : say(answers.get(box));
  const names = answers.get(list);
  return Array.isArray(names) ? say(names.includes(nameOf(box))) : "";
}

// ---- What ends with what ---------------------------------------------------------------------------------------------

const without = <T>(list: readonly T[], item: T) => list.filter(other => other !== item);
export const everybody = ({ adults, children, care }: Saved) => [...new Set([...adults, ...children, ...care])];
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Something that happened, as a question about each answer: for which of its reasons does it end? */
type Cause = (box: Box, value: Value | string) => string[];

/** The full name of the other answer in a reason such as `nyPension=ordinary`, for the same person. */
export function otherIn(reason: string, box: Box) {
  const [, name = "", mark = "", values = ""] = /^([^!?=^]*?[^!?=^0]|[^!?=^]*)(!|\?|0|=|\^)(.*)$/.exec(reason) ?? [];
  if (!mark) return;
  const other = name.startsWith("/") ? name.slice(1) : `${above(box)}/${name}`;
  return { other, mark, values: values.split("|") };
}
/** Whether an answer can't stand while the other one says this. */
const isWrong = (mark: string, values: string[], now: Value | undefined) =>
  mark === "=" ? !values.includes(say(now)) : mark === "0" ? !now : now === undefined;

const isPension = (other: Box, box: Box) =>
  other.endsWith("/annualQualifyingPension") && [undefined, ownerOf(other)].includes(ownerOf(box));
/** Stands for any person's name, in the question whether a box that names somebody is still the same. */
const anybody = "(anybody)";
/** Whether something that happened has made a box one about something else. */
export const isReplaced = (cause: Cause, box: Box) => cause(box, namesSomebody(box) ? anybody : "").length > 0;
const paysTogether = (list: Value | undefined) => Array.isArray(list) && list.length > 1;

/** These end when the other answer goes, and also when there is another one. */
export const twoWays = /^(?:payment|bill:\w+)$/;
/** Another answer changed from `was` to `now`. */
const changed =
  (home: string, other: Box, was: Value | undefined, now: Value | undefined): Cause =>
  box => {
    // An entry that already waited because of this goes on waiting.
    const turnsWrong = (mark: string, values: string[]) => isWrong(mark, values, now) && !isWrong(mark, values, was);
    return [...fact(box).why]
      .filter(reason => {
        if (reason === "payment" || reason === "pension")
          return isPension(other, box) && (was ?? 0) !== (now ?? 0) && (reason === "payment" || !now);
        const state = billIn(reason, home);
        if (state)
          return billAt(home, other) === state && was !== undefined && (now === undefined || reason.startsWith("bill"));
        if (reason === "payers") return other === `${above(above(box))}/eligibleClaimantIds`;
        if (reason === "relief") return home === "US-WI" && other === relief && was === false && now === undefined;
        const cause = otherIn(reason, box);
        if (cause?.other !== other || cause.mark === "^") return false;
        return cause.mark === "!" || turnsWrong(cause.mark, cause.values);
      })
      .map(reason => (now && twoWays.test(reason) ? `${reason}, replaced` : reason));
  };
/** These boxes were answered or cleared, even if they say what they said. */
const answered =
  (boxes: readonly Box[]): Cause =>
  box =>
    [...fact(box).why].filter(reason => {
      const { mark, other = "" } = otherIn(reason, box) ?? {};
      return mark === "^" && boxes.some(one => placeOf(one) === placeOf(other));
    });
/** The household itself changed: `tenure`, `status`, `couple`, `newcomer`, `children`, `statement` or `moved:MA`. */
const happened =
  (event: string): Cause =>
  (box, value) =>
    [...fact(box).why].filter(
      reason =>
        reason === event ||
        (reason === "leaver" && event === "couple" && value === anybody) ||
        (/^(?:no)?bill:/.test(reason) && (event === "tenure" || event === reason.replace(/^.*:/, "moved:"))),
    );
const left =
  (person: string): Cause =>
  (box, value) => {
    if (box.split("/").includes(person) && !fact(box).staysOnForm) return ["person"];
    return namesSomebody(box) && value === person ? ["leaver"] : [];
  };
const isWithin =
  (section: Box, why: string): Cause =>
  box =>
    isIn(box, section) ? [why] : [];

/** Takes answers out of the household, and everything that ends with them. What was typed together stays. */
class Ending {
  causes: Cause[] = [];
  /** Everybody who left. A filed form still names them, but nothing unfinished does. */
  gone = new Set<string>();
  constructor(
    readonly saved: Saved,
    readonly seen: Set<string>,
    readonly typed: ReadonlySet<Box> = new Set(),
  ) {}
  take(box: Box) {
    const { answers, home, assumed } = this.saved;
    const was = answers.get(box);
    answers.delete(box);
    assumed.delete(box);
    if (was !== undefined) this.now(changed(home, box, was, undefined));
  }
  now(cause: Cause) {
    this.causes.push(cause);
    const { answers } = this.saved;
    const ended = [...answers].filter(([box, value]) => {
      if ([...this.typed].some(typed => isIn(box, typed) || listOf(typed) === box)) return false;
      const why = cause(box, value);
      for (const reason of why) this.seen.add(`${placeOf(box)} ${reason}`);
      return why.length;
    });
    for (const [box, value] of ended) {
      this.take(box);
      // The same answer has another place once its section goes.
      const heir = heirs[box];
      if (heir && !this.typed.has(heir)) answers.set(heir, value);
    }
  }
}
const heirs: Record<Box, Box> = {
  "filingUnit/paScheduleDC/excludedDependentCareBenefits": "filingUnit/dependentCare/excludedDependentCareBenefits",
  "homeOverrides/ksHomestead/federalEitcReceived": "filingUnit/ksFederalEitcReceived",
};

/** Forget what was typed about something that has gone. */
function forget(model: Model, causes: Cause[], gone: (box: Box) => boolean) {
  for (const [group, { text, typed }] of model.open) {
    const row = group.startsWith("row ") ? group.slice("row ".length) : undefined;
    const isGone = (box: Box, words: string) => gone(box) || causes.some(cause => cause(box, words).length);
    if (row && isGone(row, "")) model.open.delete(group);
    const before = text.size;
    for (const [box, words] of text)
      if (isGone(box, words)) {
        text.delete(box);
        typed.delete(box);
      }
    if (before && !text.size) model.open.delete(group);
  }
}

// ---- Accepting --------------------------------------------------------------------------------------------------------

function put(saved: Saved, box: Box, value: Value | undefined) {
  const { answers } = saved;
  const list = listOf(box);
  if (list) {
    const names = answers.get(list);
    const others = Array.isArray(names) ? names : [];
    if (value === undefined) answers.delete(list);
    else if (value === false) answers.set(list, without(others, nameOf(box)));
    else if (!others.includes(nameOf(box))) answers.set(list, [...others, nameOf(box)]);
    return;
  }
  // A whole section replaces its parts, and an answer inside it replaces one for the whole.
  for (const other of [...answers.keys()])
    if (other !== box && (isIn(other, box) || (value !== undefined && isIn(box, other)))) answers.delete(other);
  if (value === undefined) answers.delete(box);
  else answers.set(box, value);
}
const get = (saved: Saved, box: Box) => {
  const names = saved.answers.get(listOf(box) ?? "");
  return listOf(box) ? (Array.isArray(names) ? names.includes(nameOf(box)) : undefined) : saved.answers.get(box);
};

/** Whether what was typed later leaves no room for an earlier answer: a cleared bill, or a whole section. */
function retires(saved: Saved, box: Box, later: Box) {
  if (box === later) return false;
  if (isIn(box, later)) return true;
  const list = listOf(later);
  const now = get(saved, later);
  if (list && isIn(box, list) && now === undefined) return true;
  for (const reason of fact(box).why) {
    if (/^payment$|^pension$/.test(reason) && isPension(later, box) && !now) return true;
    const state = billIn(reason, saved.home);
    if (state && billAt(saved.home, later) === state && now === undefined) return true;
    const payers = `${above(above(box))}/eligibleClaimantIds`;
    if (reason === "payers" && isIn(later, payers) && !paysTogether(saved.answers.get(payers))) return true;
    const cause = otherIn(reason, box);
    if (cause?.other === later && cause.mark === "^") return true;
    if (cause?.other === later && isWrong(cause.mark === "!" ? "?" : cause.mark, cause.values, now)) return true;
  }
  return false;
}

const daysOf = ({ rows, answers }: Saved, person: string) => {
  const list = start.days(person);
  return (rows.get(list) ?? []).map(row => ["days", "dailyFee"].map(name => answers.get(`${list}/${row}/${name}`)));
};

/** Whether there is anything to pay in these answers: an older claim's expenses, or those of every care statement. */
const isPaid = ({ answers }: Saved, box: RegExp) =>
  [...answers].some(([name, value]) => box.test(name) && [value].flat().some(Number));

/** The household with a group's text in it and what that ends, or undefined if it can't count yet. */
function accepted(model: Model, group: string, { text, typed }: Open): { saved: Saved; ending: Ending } | undefined {
  const { saved: before } = model;
  const saved = structuredClone(before);
  const { answers, assumed, rows } = saved;
  const boxes = [...text.keys()];
  const wrong = new Set<Box>();
  for (const [box, words] of text) {
    const value = meaning(box, words);
    const { limits, version } = model;
    const owner = namesSomebody(box) ? words : ownerOf(box);
    if (value === "?" || (owner && owner !== group && !isAccepted(model, owner))) wrong.add(box);
    else if (box !== star5) put(saved, box, value);
    else if (value === undefined) put(saved, split, undefined);
    else if (limits?.version !== version || (value as number) > limits.quality) wrong.add(box);
    else {
      answers.set(star5, value);
      answers.set(`${split}/regular`, limits.total - (value as number));
    }
  }
  const counted = boxes.filter((box, i) => !boxes.slice(i + 1).some(later => retires(saved, box, later)));
  for (const box of boxes) if (!counted.includes(box) && !listOf(box)) answers.delete(box);
  if (counted.some(box => wrong.has(box))) return;
  for (const box of typed) assumed.delete(box);

  const events: string[] = [];
  if (isName(group)) {
    const isMember = [...before.adults, ...before.children].includes(group);
    const kind = group[0];
    if (!isMember && kind !== "o" && boxes.some(box => isIn(box, adult(group)) || isIn(box, child(group)))) {
      (kind === "a" ? saved.adults : saved.children).push(group);
      if (kind === "a") saved.status = "married-filing-jointly";
      for (const box of boxes) if (!typed.has(box) && !isIn(box, care(group))) assumed.add(box);
      events.push(...(kind === "a" ? ["status", "couple", "newcomer"] : ["children"]));
    }
    const isClaim = boxes.some(box => isIn(box, care(group)));
    if (isClaim && !saved.care.includes(group)) {
      if (!saved.care.length) events.push("federalclaim");
      saved.care.push(group);
    }
    // Nobody typed the age during care, so it follows the person's age.
    const during = `${care(group)}/ageAtCare`;
    if (saved.care.includes(group) && kind !== "o" && !text.has(during)) {
      if (!answers.has(during)) assumed.add(during);
      const age = answers.get(`${kind === "a" ? adult(group) : child(group)}/age`);
      if (assumed.has(during) && age !== undefined) answers.set(during, age);
    }
  }
  if (group.startsWith("row ")) {
    const box = group.slice("row ".length);
    // A payment can't come before the rest of its care statement.
    if (box.startsWith(`${people}/`) && !saved.care.includes(ownerOf(box) ?? "")) return;
    const list = above(box);
    const old = rows.get(list) ?? [];
    const isBlank = ![...answers.keys()].some(other => isIn(other, box));
    if (isBlank) rows.set(list, without(old, nameOf(box)));
    else if (!old.includes(nameOf(box))) rows.set(list, [...old, nameOf(box)]);
  }

  const ending = new Ending(saved, model.seen, new Set(counted));
  for (const event of events) ending.now(happened(event));
  for (const box of new Set([...before.answers.keys(), ...answers.keys()])) {
    const [was, now] = [before.answers.get(box), answers.get(box)];
    if (!isSame(was, now) && (was !== undefined || boxes.some(typed => isIn(box, typed) || listOf(typed) === box)))
      ending.now(changed(saved.home, box, was, now));
  }
  ending.now(answered(counted));
  settleAssumed(saved, events);
  closeUp(saved);
  // No expenses in place of some is for the visitor to say, by clearing the older claim.
  const wasPaid = isPaid(before, /paScheduleDC\/qualifyingExpenses/);
  if (wasPaid && saved.care.length && !isPaid(saved, /persons\/.*\/(?:netExpenses|amountPaid)$/)) return;
  for (const person of everybody(saved)) {
    const days = daysOf(saved, person);
    const total = days.reduce((sum, [count]) => sum + Number(count), 0);
    if (total > 365 && !isSame(days, daysOf(before, person))) return;
  }
  const isBenefit = (box: Box) => /(?:socialSecurity|railroadEquivalent)Benefits/.test(box);
  if (counted.some(isBenefit) && model.rate !== undefined) {
    const [gross, taxable] = ["gross", "taxable"].map(part =>
      [...answers].reduce((sum, [box, value]) => sum + (isBenefit(box) && nameOf(box) === part ? Number(value) : 0), 0),
    );
    if (Math.round(taxable * 100) > Math.round(gross * 100 * model.rate)) return;
  }
  // Whatever was typed is there, unless another entry in the same group replaced it.
  for (const [i, box] of counted.entries()) {
    const value = meaning(box, text.get(box) ?? "");
    const isReplaced = box === star5 || counted.slice(i + 1).some(part => part !== box && isIn(part, box));
    if (typed.has(box) && value !== undefined && !isReplaced && !isSame(get(saved, box), value)) return;
  }
  return model.holds(saved) ? { saved, ending } : undefined;
}
/** A row without answers is no row, and an unknown share of nothing is no answer. */
function closeUp({ rows, answers, adults }: Saved) {
  for (const person of adults) {
    const pay = ["annualQualifyingPension", "njGrossPension"].some(name => answers.get(`${adult(person)}/${name}`));
    const taxable = `${adult(person)}/njTaxablePension`;
    if (!pay && answers.get(taxable) === "unclassified") answers.delete(taxable);
  }
  for (const [list, names] of rows) {
    const isKept = (name: string) => [...answers.keys()].some(box => isIn(box, `${list}/${name}`));
    rows.set(list, names.filter(isKept));
  }
}
function settleAssumed({ assumed, answers }: Saved, events: string[]) {
  if (events.includes("children")) assumed.delete("children");
  if (events.includes("status")) assumed.delete("status");
  for (const box of [...assumed]) if (box.includes("/") && !answers.has(box)) assumed.delete(box);
}

const compared = [...about.keys()].flatMap(place => billAt("", place) ?? []).filter(Boolean);
/** Count each state's bills. */
function count({ saved, bills }: Model, before: Saved) {
  for (const state of new Set([...compared, before.home.slice(3), saved.home.slice(3)])) {
    const [was, now] = [before, saved].map(one =>
      one.answers.get(one.home === `US-${state}` ? homeBill : `${state.toLowerCase()}ComparisonPropertyBill`),
    );
    const isMoved = before.home !== saved.home && [before.home, saved.home].includes(`US-${state}`);
    if (state && (before.tenure !== saved.tenure || isMoved || (was !== undefined && was !== now)))
      bills[state] = (bills[state] ?? 0) + 1;
  }
}

function tryGroup(model: Model, group: string): boolean {
  const open = model.open.get(group);
  if (!open) return false;
  const row = group.startsWith("row ") ? group.slice("row ".length) : undefined;
  const isNew = row && !model.saved.rows.get(above(row))?.includes(nameOf(row));
  if (isNew && [...open.text.values()].every(text => text === "")) return model.open.delete(group);
  const result = accepted(model, group, open);
  open.left = true;
  if (!result) return false;
  const before = model.saved;
  model.saved = result.saved;
  model.version++;
  model.open.delete(group);
  count(model, before);
  model.news.push(...result.ending.causes);
  forget(model, result.ending.causes, box => [...open.text.keys()].some(whole => whole !== box && isIn(box, whole)));
  return true;
}

/** Whatever was left with something wrong may fit now. The one opened first goes first. */
function settle(model: Model) {
  while ([...model.open].some(([group, { left }]) => left && tryGroup(model, group)));
}

// ---- Steps ------------------------------------------------------------------------------------------------------------

export const isAccepted = ({ saved }: Model, person: string) =>
  everybody(saved).includes(person) ||
  [...saved.answers.keys()].some(box => ownerOf(box) === person && !fact(box).staysOnForm);
export const isHere = (model: Model, person: string) => isAccepted(model, person) || model.open.has(person);
export const isClaimed = ({ saved, open }: Model, person: string) =>
  saved.care.includes(person) || [...(open.get(person)?.text.keys() ?? [])].some(box => isIn(box, care(person)));
const waiting = ({ saved, open }: Model) =>
  [...open.keys()].find(group => /^a\d/.test(group) && !saved.adults.includes(group));

/** Whether a box's row, person and statement are here. */
export function isThere(model: Model, box: Box) {
  const row = rowOf(box);
  const person = ownerOf(box);
  if (row && !model.open.has(`row ${row}`) && !model.saved.rows.get(above(row))?.includes(nameOf(row))) return false;
  if (person && !isHere(model, person)) return false;
  return !(person && box.startsWith(`${people}/`)) || isClaimed(model, person);
}
/** What an old box has to share with a new one, if nothing in the news has replaced it. Undefined if it isn't here. */
export function identity(model: Model, box: Box) {
  if (!isThere(model, box)) return;
  const state = billFor(model.saved.home, box);
  return JSON.stringify([groupOf(model, box), state && model.bills[state]]);
}

export function type(model: Model, box: Box, text: string, isTyped = true) {
  const group = groupOf(model, box);
  const open = model.open.get(group) ?? { text: new Map(), typed: new Set(), left: false };
  open.text.delete(box);
  open.text.set(box, text);
  if (isTyped) open.typed.add(box);
  open.left = false;
  model.open.set(group, open);
}
export function leave(model: Model, group: string) {
  if (tryGroup(model, group)) settle(model);
}
export function undo(model: Model, group: string) {
  if (isName(group) && !isAccepted(model, group)) return removePerson(model, group);
  const wasClaimed = isName(group) && isClaimed(model, group);
  model.open.delete(group);
  if (!wasClaimed || isClaimed(model, group)) return;
  // Payments wait for their statement, so without it they go too.
  forget(model, [], box => isIn(box, care(group)));
  model.news.push(isWithin(care(group), "care"));
}

const starting: Record<string, Record<string, string>> = {
  a: { grossAnnualWages: "", age: "", eligibleSsn: "yes" },
  c: {
    age: "",
    monthsInHome: "12",
    relationship: "child",
    eligibleSsn: "yes",
    fullTimeStudent: "no",
    permanentlyDisabled: "no",
    eitcQualifyingChild: "no",
    childTaxCreditQualifyingChild: "no",
    otherDependentCreditEligible: "no",
  },
  o: { ageAtCare: "", netExpenses: "" },
};
export function add(model: Model, person: string) {
  const list = { a: adult, c: child, o: care }[person[0] as "a"](person);
  for (const [name, text] of Object.entries(starting[person[0]])) type(model, `${list}/${name}`, text, false);
}
export const addCare = (model: Model, person: string) => type(model, `${care(person)}/netExpenses`, "", false);
export function addRow(model: Model, row: Box) {
  model.open.set(`row ${row}`, { text: new Map(), typed: new Set(), left: false });
}

/** Change the household outside its boxes. */
function change(model: Model, edit: (saved: Saved, ending: Ending) => void, gone?: (box: Box) => boolean) {
  const before = model.saved;
  const claimed = [...model.open.keys()].filter(group => isName(group) && isClaimed(model, group));
  model.saved = structuredClone(before);
  const ending = new Ending(model.saved, model.seen);
  edit(model.saved, ending);
  settleAssumed(model.saved, before.children.length === model.saved.children.length ? [] : ["children"]);
  closeUp(model.saved);
  model.version++;
  count(model, before);
  forget(model, ending.causes, box => ending.gone.has(ownerOf(box) ?? "") || (gone?.(box) ?? false));
  model.news.push(...ending.causes);
  for (const person of claimed) if (!isClaimed(model, person)) model.news.push(isWithin(care(person), "care"));
  settle(model);
}
function takeCare(saved: Saved, ending: Ending, person: string) {
  const wasClaimed = saved.care.includes(person);
  saved.care = without(saved.care, person);
  ending.now(isWithin(care(person), "care"));
  if (wasClaimed) ending.now(happened("statement"));
}
function takeOut(saved: Saved, ending: Ending, person: string) {
  ending.gone.add(person);
  const [wasAdult, wasChild] = [saved.adults.includes(person), saved.children.includes(person)];
  const ages = [`${adult(person)}/age`, `${child(person)}/age`, `${care(person)}/ageAtCare`];
  const isGrown = ages.some(age => Number(saved.answers.get(age) ?? 0) >= 18);
  if (saved.care.includes(person)) takeCare(saved, ending, person);
  saved.adults = without(saved.adults, person);
  saved.children = without(saved.children, person);
  // The others on a list are still on it, and an empty list still says nobody is.
  for (const [box, value] of saved.answers)
    if (Array.isArray(value) && namesPeople.test(box) && !fact(`${box}/${person}`).staysOnForm) {
      if (!value.includes(person)) continue;
      saved.answers.set(box, without(value, person));
      ending.seen.add(`${placeOf(`${box}/${person}`)} person`);
      ending.now(changed(saved.home, box, value, without(value, person)));
    }
  ending.now(left(person));
  if (wasAdult) ending.now(happened("couple"));
  if (wasChild) ending.now(happened("children"));
  if (isGrown) ending.now(happened("grownup"));
}
export function removePerson(model: Model, person: string) {
  change(model, (saved, ending) => takeOut(saved, ending, person));
}
export function removeRow(model: Model, row: Box) {
  // A care statement needs its expenses, so its last payment goes only with the statement.
  const rows = model.saved.rows.get(above(row)) ?? [];
  if (above(row).endsWith("/netExpenses") && rows.length === 1 && rows.includes(nameOf(row))) return;
  change(
    model,
    (_, ending) => ending.now(isWithin(row, "row")),
    box => isIn(box, row),
  );
}
export function removeCare(model: Model, person: string) {
  if (person[0] === "o") removePerson(model, person);
  else change(model, (saved, ending) => takeCare(saved, ending, person));
}
export function move(model: Model, to: string) {
  change(model, (saved, ending) => {
    const from = saved.home;
    saved.assumed.delete("home");
    if (from === to) return;
    ending.now(isWithin("homeOverrides", "home"));
    for (const state of [from, to]) ending.now(happened(`moved:${state.slice(3)}`));
    saved.home = to;
  });
}
export function setTenure(model: Model, tenure: Saved["tenure"]) {
  change(model, (saved, ending) => {
    saved.assumed.delete("tenure");
    if (tenure === saved.tenure) return;
    saved.tenure = tenure;
    ending.now(happened("tenure"));
  });
}
/** `spouse` is the name for a new one. */
export function setStatus(model: Model, status: Status, spouse: string) {
  const isJoint = status === "married-filing-jointly";
  const pending = waiting(model);
  if (isJoint && pending) return;
  if (isJoint && model.saved.adults.length === 1) return add(model, spouse);
  change(model, (saved, ending) => {
    saved.assumed.delete("status");
    const leaving = isJoint ? undefined : (saved.adults[1] ?? pending);
    if (status !== saved.status) ending.now(happened("status"));
    saved.status = status;
    if (!leaving) return;
    const wasCouple = saved.adults.length > 1;
    takeOut(saved, ending, leaving);
    // Nobody else can claim care for the only adult.
    if (wasCouple) takeCare(saved, ending, saved.adults[0]);
  });
}
export function reply(model: Model, version: number, sameView: boolean, total: number, quality: number, rate: number) {
  if (version !== model.version || !sameView) return;
  model.rate = rate;
  model.limits = { version, total, quality };
  settle(model);
}

// ---- Links ------------------------------------------------------------------------------------------------------------

/** The household as text, with its rows by position. */
export function contents({ rows, answers, assumed, ...rest }: Saved) {
  const text = [...answers].map(([box, value]) => {
    const row = rowOf(box);
    const place = row ? box.replace(row, `${above(row)}/#${rows.get(above(row))?.indexOf(nameOf(row))}`) : box;
    return JSON.stringify([place, value]);
  });
  return JSON.stringify([text.toSorted(), [...assumed].toSorted(), Object.entries(rest).toSorted()]);
}
/** Open a saved household. `name` gives each of its rows a new name. */
export function openLink(model: Model, link: Saved, name: () => string) {
  if (contents(link) === contents(model.saved)) return;
  const saved = structuredClone(link);
  for (const [list, rows] of saved.rows)
    saved.rows.set(
      list,
      rows.map(row => {
        const fresh = name();
        for (const [box, value] of [...saved.answers])
          if (isIn(box, `${list}/${row}`)) {
            saved.answers.delete(box);
            saved.answers.set(box.replace(`${list}/${row}`, `${list}/${fresh}`), value);
          }
        return fresh;
      }),
    );
  model.saved = saved;
  model.bills = {};
  model.news.push(() => ["opened"]);
  model.open.clear();
  model.limits = undefined;
  model.rate = undefined;
  model.version++;
}

/** The household in which a card is asked. */
export function household({ home = "US-NV", rents, couple, child: hasChild, given = {} }: Card): Saved {
  const answers = new Map<Box, Value>();
  const tell = (list: Box, facts: Record<string, Value>) => {
    for (const [name, value] of Object.entries(facts)) answers.set(`${list}/${name}`, value);
  };
  tell(adult("a1"), { grossAnnualWages: 25_000, age: 70, eligibleSsn: true });
  if (couple) tell(adult("a2"), { grossAnnualWages: 25_000, age: 70, eligibleSsn: true });
  const no = ["fullTimeStudent", "permanentlyDisabled", "eitcQualifyingChild", "childTaxCreditQualifyingChild"];
  if (hasChild) {
    tell(child("c1"), { age: 5, monthsInHome: 12, relationship: "child", eligibleSsn: true });
    tell(child("c1"), Object.fromEntries([...no, "otherDependentCreditEligible"].map(name => [name, false])));
  }
  for (const [box, value] of Object.entries(given))
    for (const person of couple ? ["a1", "a2"] : ["a1"]) answers.set(box.replace("<a>", person), value);
  return {
    home,
    tenure: rents ? "renter" : "owner",
    status: couple ? "married-filing-jointly" : "single",
    adults: couple ? ["a1", "a2"] : ["a1"],
    children: hasChild ? ["c1"] : [],
    care: Object.keys(given).some(box => isIn(box, care("c1"))) ? ["c1"] : [],
    rows: new Map(),
    answers,
    assumed: new Set(),
  };
}
export function firstVisit(holds: Model["holds"]): Model {
  const saved = household({ home: "US-CA", asks: {} });
  saved.answers.set(`${adult("a1")}/grossAnnualWages`, 0).set(`${adult("a1")}/age`, 35);
  saved.assumed = new Set(["home", "status", "children", "tenure", ...saved.answers.keys()]);
  return { saved, open: new Map(), version: 0, bills: {}, news: [], holds, seen: new Set() };
}
