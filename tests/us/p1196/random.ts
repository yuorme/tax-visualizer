import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { restoreUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type * as Answers from "../../../src/us/ui/answers/store.ts";
import { openedScenario } from "../../../src/us/ui/wages/draft.ts";
import { samples } from "./contract.ts";
import { type Card, cards } from "./facts.ts";
import * as m from "./model.ts";

/** One step a visitor could take. Names are the model's, so a step still reads the same when others are left out. */
type Step =
  | { do: "type" | "enter"; box: string; text: string }
  | { do: "late"; box: string; text: string }
  | { do: "clear"; box: string }
  | { do: "leave" | "undo"; group: string }
  | { do: "addPerson" | "addCare" | "addRow" | "remove" | "removeCare" | "removeRow"; name: string }
  | { do: "move"; to: string }
  | { do: "tenure"; to: "owner" | "renter" }
  | { do: "status"; to: m.Status; spouse: string }
  | { do: "save" | "back" | "visit"; name: string }
  | { do: "reload" | "newTab" | "ask" }
  | { do: "view"; to: string }
  | { do: "reply"; total: number; quality: number; rate: number };
type Store = typeof Answers;

// ---- The household a card is about, in the page's own form ------------------------------------------------------------

type Part = Record<string, unknown>;
const isPart = (value: unknown): value is Part => typeof value === "object" && value !== null && !Array.isArray(value);

/** The model's household as the page keeps it. `id` gives the page's id for one of the model's names. */
function build(saved: m.Saved, id: (name: string) => string): UsScenario {
  const root: Part = {};
  const inside = (path: string[], start: Part = root) =>
    path.reduce<Part>((part, key) => {
      part[key] ??= {};
      return part[key] as Part;
    }, start);
  for (const [box, value] of saved.answers) {
    const path = box.split("/");
    const key = path.pop() ?? "";
    const list = Array.isArray(value) ? value.map(item => (typeof item === "string" ? id(item) : item)) : value;
    inside(path)[key] = m.namesSomebody(box) ? id(String(value)) : structuredClone(list);
  }
  for (const [list, names] of saved.rows) {
    if (!names.length) continue;
    const path = list.split("/");
    const key = path.pop() ?? "";
    const rows = inside(path)[key] as Part;
    inside(path)[key] = names.map(name => rows[name]);
  }
  const unit = inside(["filingUnit"]);
  const byId = (from: unknown, names: string[], key: string) =>
    names.map(name => ({ [key]: id(name), ...((from as Record<string, Part> | undefined)?.[name] ?? {}) }));
  unit.adults = byId(unit.adults, saved.adults, "id");
  unit.dependents = byId(unit.dependents, saved.children, "id");
  if (saved.care.length || unit.dependentCare) {
    const claim = inside(["dependentCare"], unit);
    claim.persons = byId(claim.persons, saved.care, "personId");
  }
  const renamed = (value: unknown): unknown =>
    isPart(value)
      ? Object.fromEntries(
          Object.entries(value).map(([key, part]) => [/^[aco]\d+$/.test(key) ? id(key) : key, renamed(part)]),
        )
      : Array.isArray(value)
        ? value.map(renamed)
        : value;
  const home = root.homeOverrides && { home: saved.home, year: 2026, ...(root.homeOverrides as Part) };
  return renamed({
    country: "US",
    year: 2026,
    home: saved.home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: saved.tenure,
    household: {},
    ...root,
    ...(home ? { homeOverrides: home } : {}),
    filingUnit: { filingStatus: saved.status, eligibleForFilingStatus: true, ...unit },
  }) as UsScenario;
}
/** Whether today's page can open this household from a link and keeps all of it. */
function holds(saved: m.Saved) {
  const built = build(saved, name => name);
  try {
    return isDeepStrictEqual(openedScenario(restoreUsScenario(structuredClone(built))), built);
  } catch {
    return false;
  }
}

// ---- The store beside the model ----------------------------------------------------------------------------------------

const assumedFields: Record<string, string> = {
  home: "home",
  tenure: "tenure",
  status: "filingUnit/filingStatus",
  children: "filingUnit/dependents",
};
/** Boxes that every card has around it. `<r>` is a row of the list in front of it. */
const basics = `<a>/grossAnnualWages <a>/age <a>/eligibleSsn <c>/age <c>/monthsInHome <c>/childTaxCreditQualifyingChild
  <c>/providedOverHalfOwnSupport <p>/ageAtCare <p>/ageAtCare <p>/netExpenses filingUnit/nmPitRc/custodialYearEndAges/<p>
  filingUnit/neForm7203CertifiedChildIds/<c> <a>/socialSecurityBenefits/gross <a>/socialSecurityBenefits/taxable
  <a>/annualQualifyingPension filingUnit/nmPitRc/qualifyingCare filingUnit/nmPitRc/qualifyingCare/<p>/<r>/days
  filingUnit/nmPitRc/qualifyingCare/<p>/<r>/dailyFee filingUnit/caRenterEligible homeOverrides/annualPropertyBill
  maComparisonPropertyBill maComparisonPropertyBill filingUnit/maEligiblePropertyTax nmComparisonPropertyBill
  household/annualMortgageInterest ${m.star5} ${m.star5}`
  .split(/\s+/)
  .map(name =>
    name
      .replace(/^<a>/, "filingUnit/adults/<a>")
      .replace(/^<c>/, "filingUnit/dependents/<c>")
      .replace(/^<p>/, "filingUnit/dependentCare/persons/<p>"),
  );
const amountList = (name: string) => name.endsWith("/<r>");
const asked = (card: Card) => Object.keys(card.asks).map(name => (card.at ?? "") + name);

/** One tab with the store, beside the model. `difference` compares everything they hold. */
class Pair {
  model = m.firstVisit(holds);
  state: Answers.State;
  /** The store's id for each name, and every id this tab has seen. */
  ids = new Map([["a1", "adult-1"]]);
  seen = new Set(["adult-1"]);
  /** Boxes as they were when somebody typed in them, for a late event after they have gone. */
  shown: { name: string; box: Answers.Box; identity: string; isOld: boolean }[] = [];
  links = new Map<string, { hash: string; saved: m.Saved }>();
  view = "US-ME";
  asked?: { request: Answers.Request; version: number };
  loads = 0;
  openedRows = 0;
  /** What was compared last. Neither side changes a household in place. */
  checked: { version?: number; household?: UsScenario } = {};
  /** A box is read after every key typed in it. All of them, and the link, are read after every fourth step. */
  compared = 0;
  constructor(
    readonly store: Store,
    readonly card: Card | undefined,
    seen: Set<string>,
  ) {
    this.model.seen = seen;
    if (!card) this.state = store.start({}, "load");
    else {
      if (card.couple) this.ids.set("a2", "adult-2");
      if (card.child) this.ids.set("c1", "dependent-1");
      for (const id of this.ids.values()) this.seen.add(id);
      this.model.saved = m.household(card);
      this.state = store.start({ hash: usScenarioHash(this.household()) }, "load");
    }
    this.links.set("start", { hash: store.linkOf(this.state.snapshot), saved: structuredClone(this.model.saved) });
  }

  id = (name: string) => this.ids.get(name) ?? name;
  household = () => build(this.model.saved, this.id);
  field = (box: string) => box.split("/").map(this.id).join("/");
  /** What is typed for a person is the page's id. */
  text = (box: string, text: string) => (m.namesSomebody(box) ? this.id(text) : text);
  box(name: string): Answers.Box {
    const box = this.store.boxOf(this.state, this.field(name));
    if (!box) throw new Error(`${name} has no box`);
    return box;
  }
  /** Any box of a group. */
  boxIn(group: string) {
    const [open] = this.model.open.get(group)?.text.keys() ?? [];
    return this.box(open ?? group.replace("row ", ""));
  }
  send(action: Answers.Action) {
    this.state = this.store.apply(this.state, action);
  }

  type(name: string, text: string) {
    const box = this.box(name);
    const identity = m.identity(this.model, name) ?? "";
    const others = this.shown.filter(old => old.name !== name || old.isOld);
    this.shown = [...others.slice(-7), { name, box, identity, isOld: false }];
    const { snapshot } = this.state;
    const words = this.text(name, text);
    for (let end = Math.min(1, words.length); end <= words.length; end++) {
      const typed = words.slice(0, end);
      this.send({ type: "type", box, text: typed });
      if (this.store.read(this.state, box.field) !== typed) throw new Error(`${name} doesn't show ${typed}`);
      if (this.state.snapshot !== snapshot) throw new Error(`${name} counts before it's left`);
    }
    m.type(this.model, name, text);
  }
  leave(group: string) {
    this.send({ type: "leave", box: this.boxIn(group) });
    m.leave(this.model, group);
  }
  /** Learn the id that the store gave to something new. It must never have been used before. */
  learn(name: string, before: Answers.State) {
    const group = Object.keys(this.state.drafts.open).find(key => !before.drafts.open[key]);
    const id = group?.split("/").at(-1);
    if (!id || this.seen.has(id)) throw new Error(`${name} got the id ${id}, which isn't new`);
    this.seen.add(id);
    this.ids.set(name, id);
  }
  openLink(name: string, open: (hash: string) => void) {
    const link = this.links.get(name);
    if (!link) return;
    open(link.hash);
    m.openLink(this.model, link.saved, () => `r${1000 + ++this.openedRows}`);
    // The names of rows the store has just opened from the link.
    for (const [list, rows] of this.model.saved.rows)
      rows.forEach((row, i) => {
        const id = this.state.snapshot.rows[this.field(list)]?.[i];
        this.ids.set(row, id);
        this.seen.add(id);
      });
  }
  start(stored: Parameters<Store["start"]>[0]) {
    this.state = this.store.start(stored, `load${++this.loads}`);
    // No event or reply outlasts the page it was for.
    this.shown = [];
    this.asked = undefined;
    this.model.limits = undefined;
    this.model.rate = undefined;
  }

  /** The page asks owners for other states' bills, and never for a second one for their own state. */
  shows(box: string) {
    const { home, tenure } = this.model.saved;
    const state = /^(..)ComparisonPropertyBill$/.exec(box)?.[1].toUpperCase();
    return !(state && (tenure === "renter" || home === `US-${state}`)) && m.isThere(this.model, box);
  }
  get late() {
    return this.shown.filter(old => old.isOld);
  }

  step(step: Step) {
    this.model.news = [];
    this.take(step);
    for (const old of this.shown)
      old.isOld ||=
        old.identity !== m.identity(this.model, old.name) ||
        this.model.news.some(cause => m.isReplaced(cause, old.name));
  }
  take(step: Step) {
    const { model, state } = this;
    switch (step.do) {
      case "type":
      case "enter":
        if (!this.shows(step.box)) return;
        this.type(step.box, step.text);
        if (step.do === "enter") this.leave(m.groupOf(model, step.box));
        return;
      case "late": {
        const old = this.late.find(({ name }) => name === step.box);
        if (!old) return;
        this.send({ type: "type", box: old.box, text: step.text });
        this.send({ type: "leave", box: old.box });
        if (this.state.drafts !== state.drafts) throw new Error(`An old box of ${step.box} still counts`);
        return;
      }
      case "clear":
        if (!this.shows(step.box)) return;
        this.send({ type: "clear", box: this.box(step.box) });
        m.type(model, step.box, "");
        return m.leave(model, m.groupOf(model, step.box));
      case "leave":
        return model.open.has(step.group) && this.leave(step.group);
      case "undo":
        if (!model.open.has(step.group)) return;
        this.send({ type: "undo", box: this.boxIn(step.group) });
        return m.undo(model, step.group);
      case "addPerson":
        if (this.ids.has(step.name)) return;
        this.send({ type: "add", what: step.name[0] === "c" ? "dependent" : "care" });
        this.learn(step.name, state);
        return m.add(model, step.name);
      case "addCare": {
        const isAlone = step.name[0] === "a" && model.saved.adults.length < 2;
        if (!m.isHere(model, step.name) || isAlone || m.isClaimed(model, step.name)) return;
        this.send({ type: "add", what: "care", person: this.id(step.name) });
        return m.addCare(model, step.name);
      }
      case "addRow": {
        const [list, row] = [step.name.replace(/\/[^/]*$/, ""), step.name.split("/").at(-1) ?? ""];
        const person = m.ownerOf(list);
        const isClaim = list.startsWith("filingUnit/dependentCare/persons/");
        if (this.ids.has(row) || (person && !(isClaim ? m.isClaimed : m.isHere)(model, person))) return;
        this.send({ type: "add", what: "row", box: this.box(list) });
        this.learn(row, state);
        return m.addRow(model, step.name);
      }
      case "removeRow":
        if (!this.shows(step.name)) return;
        this.send({ type: "remove", box: this.box(step.name) });
        return m.removeRow(model, step.name);
      case "remove": {
        if (!m.isHere(model, step.name)) return;
        const list = step.name[0] === "o" ? m.start.care : m.start.child;
        this.send({ type: "remove", box: this.box(list(step.name)) });
        return m.removePerson(model, step.name);
      }
      case "removeCare":
        if (!m.isClaimed(model, step.name)) return;
        this.send({ type: "remove", box: this.box(m.start.care(step.name)) });
        return m.removeCare(model, step.name);
      case "move":
        this.send({ type: "move", home: step.to as Answers.Snapshot["household"]["home"] });
        return m.move(model, step.to);
      case "tenure":
        this.send({ type: "setTenure", tenure: step.to });
        return m.setTenure(model, step.to);
      case "status": {
        this.send({ type: "setStatus", status: step.to });
        m.setStatus(model, step.to, step.spouse);
        if (model.open.has(step.spouse) && !this.ids.has(step.spouse)) this.learn(step.spouse, state);
        return;
      }
      case "save":
        this.links.set(step.name, { hash: this.store.linkOf(state.snapshot), saved: structuredClone(model.saved) });
        return;
      case "back":
        return this.openLink(step.name, hash => {
          const link = this.store.readLink(hash);
          if (link) this.send({ type: "open", link });
        });
      case "visit":
        return this.openLink(step.name, hash => this.start({ hash, ...this.store.saves(state) }));
      case "reload":
        return this.start({ hash: this.store.linkOf(state.snapshot), ...this.store.saves(state) });
      case "newTab": {
        // Another tab of the same browser. It has the finished household and none of this tab's entries.
        this.start({ device: this.store.saves(state).device });
        // Ids that never got further than this tab's unfinished entries mean nothing there.
        const known = JSON.stringify(state.snapshot) + [...this.links.values()].map(link => link.hash).join();
        for (const id of this.seen) if (!known.includes(id)) this.seen.delete(id);
        return model.open.clear();
      }
      case "ask":
        this.asked = { request: { revision: state.snapshot.revision, view: this.view }, version: model.version };
        return;
      case "view":
        this.view = step.to;
        return;
      case "reply": {
        if (!this.asked) return;
        const { request, version } = this.asked;
        const { total, quality, rate } = step;
        const answer = {
          maineCare: { total, possibleQuality: quality },
          limits: { socialSecurityMaxTaxableRate: rate },
        };
        this.send({ type: "reply", request, view: this.view, ...answer });
        return m.reply(model, version, request.view === this.view, total, quality, rate);
      }
    }
  }

  /** The store's name for a group, spelled out here so that a wrong one shows. */
  group(name: string) {
    const { saved, bills } = this.model;
    if (/^[aco]\d+$/.test(name)) return `person/${this.id(name)}`;
    if (name.startsWith("row ")) return `row/${this.field(name.slice("row ".length))}`;
    if (name.startsWith("bill ")) return `bill/US-${name.slice(-2)}/${bills[name.slice(-2)] ?? 0}`;
    return `answer/${name}${name.startsWith("homeOverrides") ? `@${saved.home}` : ""}`;
  }

  /** The first difference between the store and the model. */
  difference(): string | undefined {
    const { model, state, store } = this;
    const { snapshot, drafts } = state;
    const show = (name: string, actual: unknown, expected: unknown) =>
      isDeepStrictEqual(actual, expected)
        ? undefined
        : `${name}\n    store: ${JSON.stringify(actual)}\n    model: ${JSON.stringify(expected)}`;
    const isChanged = this.checked.version !== model.version;
    const isNew = isChanged || this.checked.household !== snapshot.household;
    const isTurn = this.compared++ % 4 === 0;
    const opened = isTurn ? store.readLink(store.linkOf(snapshot)) : undefined;
    this.checked = { version: model.version, household: snapshot.household };
    const assumed = [...model.saved.assumed].map(box => assumedFields[box] ?? this.field(box));
    const open = [...model.open].map(([group, { text, left }]) => [
      this.group(group),
      [...text].map(([box, words]) => [this.field(box), this.text(box, words)]),
      left,
    ]);
    const unfinished = Object.entries(drafts.open).map(([group, entry]) => [
      group,
      Object.entries(entry.text),
      entry.error !== "",
    ]);
    /** Whether the store still listens to a box, which must be so until it's about something else. */
    const listens = ({ box }: { box: Answers.Box }) => {
      const now = store.boxOf(state, box.field);
      return now?.group === box.group && now.of === box.of;
    };
    const shownIn = (box: string) => store.read(state, this.field(box)).replace(/^[{[].*/, m.parts);
    const different = (isTurn ? this.boxes() : []).filter(box => shownIn(box) !== this.text(box, m.read(model, box)));
    return (
      (isNew ? show("household", snapshot.household, this.household()) : undefined) ??
      show("unfinished", unfinished, open) ??
      show("assumed", snapshot.assumed.toSorted(), assumed.toSorted()) ??
      show(
        "boxes",
        different.map(box => [box, shownIn(box)]),
        different.map(box => [box, this.text(box, m.read(model, box))]),
      ) ??
      (opened && show("link", opened.household, snapshot.household)) ??
      (opened && show("link's starting values", opened.assumed.toSorted(), snapshot.assumed.toSorted())) ??
      show("revisions", drafts.revision, snapshot.revision) ??
      show(
        "boxes that still count",
        this.shown.filter(listens).map(({ name }) => name),
        this.shown.filter(({ isOld }) => !isOld).map(({ name }) => name),
      ) ??
      show("reply", state.reply?.maineCare?.total, model.limits?.total)
    );
  }

  get people() {
    const open = [...this.model.open.keys()].filter(group => /^[aco]\d+$/.test(group));
    return [...new Set([...m.everybody(this.model.saved), ...open])];
  }
  /** The rows of a list, finished or not. */
  rows(list: string) {
    const open = [...this.model.open.keys()].filter(group => group.startsWith(`row ${list}/`));
    const waiting = open.map(group => group.split("/").at(-1) ?? "");
    return [...new Set([...(this.model.saved.rows.get(list) ?? []), ...waiting])];
  }
  /** The boxes on the page for these names. */
  boxesFor(names: readonly string[], rows = true): string[] {
    const { people } = this;
    return names.flatMap(name => {
      const kind = /<([acpx])>/.exec(name)?.[1];
      const who = kind === "a" || kind === "c" ? people.filter(person => person[0] === kind) : people;
      const withPeople = kind ? who.map(person => name.replace(`<${kind}>`, person)) : [name];
      return withPeople
        .flatMap(box => {
          const [list, rest] = box.split("/<r>");
          return rest === undefined || !rows ? [box] : this.rows(list).map(row => `${list}/${row}${rest}`);
        })
        .filter(box => this.shows(box.split("/<r>")[0]));
    });
  }
  boxes() {
    return this.boxesFor([...asked(this.card ?? { asks: {} }), ...basics]);
  }
}

// ---- Choosing the next step --------------------------------------------------------------------------------------------

/** Mulberry32: the same numbers from the same seed everywhere. */
function numbers(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Few enough values that entries often meet, miss or repeat each other. */
const texts: Record<string, string[]> = {
  grossAnnualWages: ["25000", "2,300", "50000.6", "1,5", "abc"],
  ages: ["5", "11", "12", "12", "13", "11.5", "130"],
  adult: ["35", "70", "70", "130"],
  idFoodMonths: ["0", "12", "13"],
  monthsInHome: ["5", "12", "12", "13"],
  days: ["5", "10", "20", "300", "355", "360", "0"],
  dailyFee: ["1", "8", "8", "8.25"],
  annualQualifyingPension: ["9000", "9000", "12000", "0"],
  qualifyingCare: ["none"],
  money: ["0", "500", "2300", "3300", "3300", "12000", "1,500"],
};
function textsFor(pair: Pair, box: string): string[] {
  if (m.namesSomebody(box)) return pair.people.filter(person => person[0] === "a");
  if (m.listOf(box)) return ["yes", "no", "no"];
  const names = box.split("/").filter(part => !/^[acor]\d+$/.test(part));
  const name = names.at(-1) ?? "";
  if (/^(?:age|ageAtCare)$|custodialYearEnd/.test(name)) return /adults/.test(box) ? texts.adult : texts.ages;
  const own = pair.card?.texts?.[name] ?? texts[name];
  if (own) return own;
  const found = samples(m.placeOf(box));
  return found.includes("500") ? texts.money : found;
}

const pairOf = (box: string, reason: string) => `${m.placeOf(box).replace(/\/#$/, "")} ${reason}`;
const bothWays = (reasons: Iterable<string>) =>
  [...reasons].flatMap(reason => (m.twoWays.test(reason) ? [reason, `${reason}, replaced`] : [reason]));
const reasonsOf = (name: string) => bothWays(m.reasonsAt(m.placeOf(name)));
/** Every answer on a card with everything that ends it there, which a full run has to try. */
function endings(cards: readonly Card[]): Set<string> {
  const found = new Set<string>();
  for (const card of cards) {
    if (card.unasked || card.refused) continue;
    for (const name of asked(card)) {
      const list = m.listOf(name);
      // A renter has no bill to lose.
      const reasons = Object.entries(card.asks).find(([ask]) => (card.at ?? "") + ask === name)?.[1] ?? "";
      for (const reason of bothWays(reasons.split(/\s+/).filter(Boolean)))
        if (!card.rents || !reason.startsWith("nobill:home")) found.add(pairOf(list ?? name, reason));
      // A statement goes before its person does.
      const isClaim = name.includes("dependentCare/persons/<p>");
      if (/<[acp]>/.test(name)) found.add(pairOf(name, isClaim ? "care" : "person"));
      if (name.startsWith("homeOverrides/")) found.add(pairOf(list ?? name, "home"));
    }
  }
  return found;
}

/** Steps that make something happen to an answer for one of its reasons. */
function plan(pair: Pair, box: string, ending: string, pick: <T>(list: readonly T[]) => T, count: number): Step[] {
  const { saved } = pair.model;
  const [reason, isReplaced] = ending.split(", ");
  const person = m.ownerOf(box);
  const enter = (box: string, text: string): Step => ({ do: "enter", box, text });
  const pension = `${m.start.adult(person ?? "a1")}/annualQualifyingPension`;
  const single: Step = { do: "status", to: "single", spouse: `a${count}` };
  const joins: Step[] = [
    { do: "status", to: "married-filing-jointly", spouse: `a${count}` },
    { do: "type", box: `${m.start.adult(`a${count}`)}/grossAnnualWages`, text: "25000" },
    enter(`${m.start.adult(`a${count}`)}/age`, "70"),
  ];
  const billBox = (state: string) =>
    state === "home" || saved.home === `US-${state}` ? m.homeBill : `${state.toLowerCase()}ComparisonPropertyBill`;
  const [, no, state] = /^(no)?bill:(\w+)$/.exec(reason) ?? [];
  if (state && !saved.answers.has(billBox(state))) return [enter(billBox(state), "2300")];
  if (state) return [no || !isReplaced ? { do: "clear", box: billBox(state) } : enter(billBox(state), "4100")];
  if (reason.startsWith("moved:")) return [{ do: "move", to: `US-${reason.slice("moved:".length)}` }];
  const other = /^([^!?=^]*?[^!?=^0]|[^!?=^]*)(!|\?|0|=|\^)(.*)$/.exec(reason);
  if (other) {
    const name = other[1].startsWith("/") ? other[1].slice(1) : `${box.slice(0, box.lastIndexOf("/"))}/${other[1]}`;
    const allowed = other[3].split("|");
    const choices = textsFor(pair, name).filter(text => text !== m.read(pair.model, name));
    const wrong = choices.filter(text => !allowed.includes(text) && !/,/.test(text));
    if (other[2] === "=" && wrong.length) return [enter(name, pick(wrong))];
    // An older claim is cleared as a whole.
    if (name.includes("/paScheduleDC/")) return [{ do: "clear", box: "filingUnit/paScheduleDC" }];
    if (/[!^]/.test(other[2]) && choices.length && pick([true, true, false])) return [enter(name, pick(choices))];
    return [{ do: "clear", box: name }];
  }
  const steps: Record<string, () => Step[]> = {
    home: () => [{ do: "move", to: pick(["US-NV", "US-TX"]) }],
    tenure: () => [{ do: "tenure", to: saved.tenure === "owner" ? "renter" : "owner" }],
    status: () => (saved.adults.length > 1 ? [single] : [{ do: "status", to: "head-of-household", spouse: "" }]),
    couple: () => (saved.adults.length > 1 ? [single] : joins),
    newcomer: () => (saved.adults.length > 1 ? [single, ...joins] : joins),
    children: () => [{ do: "remove", name: pick(saved.children) ?? "c1" }],
    statement: () => [{ do: "removeCare", name: pick(saved.care) ?? "c1" }],
    care: () => [{ do: "removeCare", name: person ?? "c1" }],
    person: () => (person?.startsWith("a") ? [single] : [{ do: "remove", name: person ?? "c1" }]),
    leaver: () => [single],
    payment: () => [enter(pension, pick(isReplaced ? ["9500", "12000"] : ["", "0"]))],
    pension: () => [enter(pension, pick(["", "0"]))],
    payers: () => [enter(`homeOverrides/dcScheduleH/eligibleClaimantIds/${pick(saved.adults)}`, "no")],
    federalclaim: () => [{ do: "addCare", name: "c1" }, enter(`${m.start.care("c1")}/netExpenses`, "3000")],
    relief: () => [{ do: "clear", box: "homeOverrides/propertyReliefAlreadyIncluded" }],
  };
  return steps[reason]?.() ?? [];
}

/** Fill in every box that counts together with this one, or only this one. */
function fill(pair: Pair, name: string, pick: <T>(list: readonly T[]) => T, count: number): Step[] {
  if (name === m.star5)
    return [
      { do: "ask" },
      { do: "reply", total: 6000, quality: 3000, rate: 0.85 },
      { do: "enter", box: name, text: "2300" },
    ];
  const group = m.groupOf(pair.model, name);
  const list = name.split("/<r>")[0];
  const added = `${list}/r${count}`;
  const names = asked(pair.card ?? { asks: {} });
  const boxes = name.includes("/<r>")
    ? names.flatMap(other => {
        const [box] = pair.boxesFor([other], false).filter(box => box.startsWith(`${list}/<r>`));
        return box ? [box.replace(`${list}/<r>`, added)] : [];
      })
    : pick([true, false])
      ? pair.boxesFor(names).filter(box => m.groupOf(pair.model, box) === group)
      : [name];
  const typed = boxes.flatMap((box): Step[] => {
    const choices = textsFor(pair, box).filter(text => !/,|abc|130/.test(text));
    return choices.length ? [{ do: "type", box, text: pick(choices) }] : [];
  });
  // What else has to be said first, for the same person or household.
  const needs = [...m.reasonsAt(m.placeOf(name))].flatMap((reason): Step[] => {
    const { other = "", values = [] } = m.otherIn(reason, name) ?? {};
    const isSaid = values.includes(m.read(pair.model, other)) || !values.some(Boolean);
    return isSaid || !pair.shows(other) ? [] : [{ do: "enter", box: other, text: values[0] }];
  });
  const last = typed.at(-1);
  if (last?.do !== "type") return [];
  return [
    ...needs,
    ...(name.includes("/<r>") ? [{ do: "addRow", name: added } as Step] : []),
    ...typed.slice(0, -1),
    { do: "enter", box: last.box, text: last.text },
  ];
}

/** Short sequences that random steps seldom make, for the first visit. */
const stories: ((count: number, pick: <T>(list: readonly T[]) => T) => Step[])[] = [
  // Two rows wait for a new child, and only one of them fits in a year.
  (count, pick) => [
    { do: "addPerson", name: `c${count}` },
    ...careDays(`c${count}`, count + 1, pick(["200", "300"])),
    ...careDays(`c${count}`, count + 2, pick(["200", "300"])),
    { do: "enter", box: `${m.start.child(`c${count}`)}/age`, text: "5" },
  ],
  (count, pick) => [
    ...careDays("a1", count, pick(["5", "10"])),
    ...careDays("a1", count + 1, "20"),
    { do: "removeRow", name: `${m.start.days("a1")}/r${count}` },
  ],
  count => [
    { do: "addRow", name: `${m.start.days("a1")}/r${count}` },
    { do: "undo", group: `row ${m.start.days("a1")}/r${count}` },
    { do: "reload" },
    { do: "addRow", name: `${m.start.days("a1")}/r${count + 1}` },
  ],
  (_, pick) => [
    { do: "ask" },
    { do: "reply", total: 3000, quality: 500, rate: 0.85 },
    { do: "type", box: `${m.start.adult("a1")}/socialSecurityBenefits/gross`, text: "12000" },
    { do: "enter", box: `${m.start.adult("a1")}/socialSecurityBenefits/taxable`, text: pick(["12000", "3300"]) },
  ],
  (count, pick) => [
    { do: "ask" },
    { do: "addPerson", name: `c${count}` },
    { do: "view", to: pick(["US-ME", "US-NH"]) },
    { do: "reply", total: 3000, quality: 500, rate: 0.85 },
  ],
];
function careDays(person: string, row: number, days: string): Step[] {
  const box = `${m.start.days(person)}/r${row}`;
  return [
    { do: "addRow", name: box },
    { do: "type", box: `${box}/days`, text: days },
    { do: "enter", box: `${box}/dailyFee`, text: "8" },
  ];
}

/** The next steps, from what is on the page. */
function choose(pair: Pair, random: () => number, count: number, isLikely: (name: string) => boolean): Step[] {
  const { model, card } = pair;
  const { saved } = model;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const { people } = pair;
  const names = card ? asked(card) : [];

  const reasonsFor = (name: string) => [...reasonsOf(name), "home", "person", "care"];
  const isMissing = (name: string, reason: string) => {
    const wanted = pairOf(m.listOf(name) ?? name, reason);
    return needed.has(wanted) && !model.seen.has(wanted);
  };
  // Go for something on this card that hasn't ended for one of its reasons yet.
  if (card && random() < 0.5) {
    const candidates = pair.boxesFor(names, false);
    const isFresh = (name: string) => reasonsFor(name).some(reason => isMissing(name, reason));
    const missing = candidates.filter(isFresh);
    const name = pick(missing.length && random() < 0.8 ? missing : candidates);
    if (name) {
      const rows = name.includes("/<r>") ? pair.rows(name.split("/<r>")[0]) : [];
      const box = rows.length ? name.replace("<r>", rows[0]) : name;
      const list = m.listOf(box);
      const isHeld = amountList(name) || saved.answers.has(list ?? box);
      if (!isHeld && !rows.length) return fill(pair, name, pick, count);
      const reasons = reasonsFor(name);
      const fresh = reasons.filter(reason => isMissing(name, reason));
      if (isHeld && (fresh.length || random() < 0.3)) {
        const reason = pick(fresh.length ? fresh : reasons);
        return [
          ...plan(pair, box, reason, pick, count),
          ...(random() < 0.5 ? [{ do: "back", name: "start" } as Step] : []),
        ];
      }
    }
  }

  const pending = people.filter(person => !m.isAccepted(model, person));
  const lists = pair
    .boxesFor([...names, ...basics], false)
    .filter(box => /<r>\//.test(box))
    .map(box => box.split("/<r>")[0]);
  const rows = lists.flatMap(list => pair.rows(list).map(row => `${list}/${row}`));
  const own = pair.boxesFor(names);
  const boxes = [...own, ...own, ...pair.boxesFor(basics.filter(name => isLikely(name)))].filter(
    box => textsFor(pair, box).length,
  );
  // In some tabs a new person's age comes last, so that their other entries wait for it.
  const isWaiting = (box: string) =>
    box.endsWith("/age") && isLikely("age last") && random() < 0.8 && pending.includes(m.ownerOf(box) ?? "");
  // Go back to an unfinished entry half of the time.
  const unfinished = boxes.filter(box => !isWaiting(box) && model.open.has(m.groupOf(model, box)));
  const box = pick(unfinished.length && random() < 0.5 ? unfinished : boxes);
  const text = random() < 0.12 ? "" : random() < 0.05 ? "abc" : pick(textsFor(pair, box));
  const slot = pick(["x", "y", "start"]);
  const { late } = pair;
  const status = ["single", "head-of-household", "married-filing-jointly", "married-filing-jointly"] as const;
  if (!card && random() < 0.05) return pick(stories)(count, pick);
  const anyone = random() < 0.5 && pending.length ? pending : people;
  const sections = [
    `${m.start.adult(pick(saved.adults))}/socialSecurityBenefits`,
    "filingUnit/neForm7203CertifiedChildIds",
    ...(Object.keys(card?.given ?? {}).some(name => name.includes("paScheduleDC")) ? ["filingUnit/paScheduleDC"] : []),
  ];
  const home = card?.home ?? "US-NV";
  const steps: Record<Step["do"], [weight: number, () => Step]> = {
    enter: [30, () => ({ do: "enter", box, text })],
    type: [14, () => ({ do: "type", box, text })],
    leave: [5, () => ({ do: "leave", group: pick([...model.open.keys(), "a1"]) })],
    undo: [2, () => ({ do: "undo", group: pick([...model.open.keys(), "a1"]) })],
    clear: [3, () => ({ do: "clear", box: random() < 0.3 ? pick(sections) : box })],
    late: [late.length ? 6 : 0, () => ({ do: "late", box: pick(late).name, text: text || "2300" })],
    addPerson: [people.length < 6 ? 5 : 0, () => ({ do: "addPerson", name: `${pick(["c", "c", "o"])}${count}` })],
    addCare: [4, () => ({ do: "addCare", name: pick(people) })],
    addRow: [
      rows.length < 6 ? 6 : 0,
      () => ({
        do: "addRow",
        name: `${random() < 0.5 && lists.length ? pick(lists) : m.start.days(pick(anyone))}/r${count}`,
      }),
    ],
    removeRow: [rows.length ? 2 : 0, () => ({ do: "removeRow", name: pick(rows) })],
    remove: [3, () => ({ do: "remove", name: pick([...people.filter(name => name[0] !== "a"), "c0"]) })],
    removeCare: [2, () => ({ do: "removeCare", name: pick(people) })],
    move: [3, () => ({ do: "move", to: pick([home, home, "US-CA", "US-NV", "US-MA", "US-NM"]) })],
    tenure: [2, () => ({ do: "tenure", to: pick(["owner", "owner", "renter"] as const) })],
    status: [3, () => ({ do: "status", to: pick(status), spouse: `a${count}` })],
    save: [2, () => ({ do: "save", name: pick(["x", "y"]) })],
    back: [2, () => ({ do: "back", name: slot })],
    visit: [1, () => ({ do: "visit", name: slot })],
    reload: [4, () => ({ do: "reload" })],
    newTab: [0.5, () => ({ do: "newTab" })],
    ask: [5, () => ({ do: "ask" })],
    view: [5, () => ({ do: "view", to: pick(["US-ME", "US-NH"]) })],
    reply: [
      6,
      () => ({ do: "reply", total: pick([3000, 6000]), quality: pick([500, 2300, 3000]), rate: pick([0.85, 0.5]) }),
    ],
  };
  const likely = Object.entries(steps).filter(([name]) => isLikely(name));
  let place = random() * likely.reduce((sum, [, [weight]]) => sum + weight, 0);
  for (const [, [weight, step]] of likely) {
    place -= weight;
    if (place < 0) return [step()];
  }
  return [{ do: "reload" }];
}
const needed = endings(cards);

const always = /^(?:enter|addPerson|back)$|(?:Wages|\/age|monthsInHome|ageAtCare|netExpenses|\/days|dailyFee)$/;
/** Each tab leaves out some of the optional boxes and steps, so that the others meet more often. */
function habits(random: () => number) {
  const known = new Map<string, boolean>();
  return (name: string) => {
    const isLikely = always.test(name) || (known.get(name) ?? random() < 0.6);
    known.set(name, isLikely);
    return isLikely;
  };
}

// ---- Running -------------------------------------------------------------------------------------------------------------

function attempt(pair: Pair, step: Step) {
  try {
    pair.step(step);
    return pair.difference();
  } catch (error) {
    return `threw ${error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : error}`;
  }
}
/** Where a sequence first goes wrong, and how. */
function replay(store: Store, card: Card | undefined, steps: readonly Step[]) {
  const pair = new Pair(store, card, new Set());
  for (const [i, step] of steps.entries()) {
    const problem = attempt(pair, step);
    if (problem) return { problem, steps: steps.slice(0, i + 1) };
  }
}
/** Leave out steps as long as what's left still goes wrong. */
function shorten(store: Store, card: Card | undefined, failing: Step[]) {
  let steps = failing;
  for (let size = failing.length >> 1; size >= 1; size = size > 1 ? size >> 1 : 0) {
    let isShorter = true;
    while (isShorter) {
      isShorter = false;
      for (let i = 0; i < steps.length; i += size) {
        const found = replay(store, card, steps.toSpliced(i, size));
        if (!found) continue;
        steps = found.steps;
        isShorter = true;
        i -= size;
      }
    }
  }
  return steps;
}

const stepsInTab = 150;
const asking = cards.filter(card => !card.unasked);
/** The random test runs in this many files, so that each takes well under a minute in CI. */
export const parts = 4;
/** The first visit now and then. Otherwise each card once, and then those that still miss an ending. */
function nextCard(tab: number, seen: ReadonlySet<string>, asking: readonly Card[]) {
  const turn = tab - Math.ceil(tab / 4);
  if (tab % 4 === 0) return;
  if (turn < asking.length) return asking[turn];
  // Many cards miss little at the end, so take turns.
  const unfinished = asking.filter(card => [...endings([card])].some(ending => !seen.has(ending)));
  const next = unfinished.length ? unfinished : asking;
  return next[turn % next.length];
}
/**
 * Take this many random steps, with another one of these cards in each tab, or always the one with `about`. Returns how
 * often each step was taken, what ended and why, and a shorter sequence that fails in the same store if there is one.
 */
export function run(store: Store, seed: number, steps: number, about?: string, from: readonly Card[] = asking) {
  const taken: Record<string, number> = {};
  const seen = new Set<string>();
  const only = asking.find(card => about !== undefined && asked(card).some(name => name.includes(about)));
  for (let done = 0; done < steps; done += stepsInTab) {
    const random = numbers(seed + done);
    const isLikely = habits(random);
    const card = only ?? nextCard(done / stepsInTab, seen, from);
    const pair = new Pair(store, card, seen);
    const sequence: Step[] = [];
    let next: Step[] = [];
    while (sequence.length < stepsInTab) {
      if (!next.length) next = choose(pair, random, sequence.length + 2, isLikely);
      const step = next.shift();
      if (!step) continue;
      sequence.push(step);
      taken[step.do] = (taken[step.do] ?? 0) + 1;
      if (!attempt(pair, step)) continue;
      const short = shorten(store, card, sequence);
      const lines = short.map((one, i) => `  ${i + 1}. ${JSON.stringify(one)}`);
      const where = card ? `${card.home ?? "US-NV"}: ${asked(card)[0]}` : "the first visit";
      const problem = replay(store, card, short)?.problem;
      return {
        taken,
        missing: [],
        failure: `Card ${where}\n${lines.join("\n")}\n  ${problem}`,
        length: short.length,
      };
    }
  }
  return { taken, missing: [...endings(from)].filter(ending => !seen.has(ending)) };
}

/**
 * A run in which nothing may differ, every step is tried, and each answer of facts.ts ends for each of its reasons. Each
 * part has every fourth card of the page, so together they have them all.
 */
export function check(store: Store, part: number) {
  const seed = Number(process.env.ANSWER_SEED ?? 1196) + part * 1_000_000;
  const steps = Number(process.env.ANSWER_STEPS ?? 100_000) / parts;
  const own = asking.filter((_, i) => i % parts === part - 1);
  const { failure, taken, missing } = run(store, seed, steps, undefined, own);
  assert.equal(failure, undefined, `\n${failure}`);
  for (const [step, count] of Object.entries(taken)) assert.ok(count > steps / 1000, `${step} was hardly tried`);
  assert.equal(Object.keys(taken).length, 23);
  assert.deepEqual(missing, []);
}
