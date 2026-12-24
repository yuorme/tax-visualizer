import { isDeepStrictEqual } from "node:util";
import { usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type * as Answers from "../../../src/us/ui/answers/store.ts";
import * as m from "./model.ts";

/** One step a visitor could take. Names are the model's, so a step still reads the same when others are left out. */
type Step =
  | { do: "type" | "enter"; box: string; text: string }
  | { do: "late"; box: string; text: string }
  | { do: "clear"; box: string }
  | { do: "leave" | "undo"; group: string }
  | { do: "addPerson" | "addCare" | "addRow" | "remove" | "removeCare"; name: string }
  | { do: "move"; to: m.Place }
  | { do: "tenure"; to: "owner" | "renter" }
  | { do: "status"; to: m.Status; spouse: string }
  | { do: "save" | "back" | "visit"; name: string }
  | { do: "reload" | "newTab" | "ask" }
  | { do: "view"; to: string }
  | { do: "reply"; total: number; quality: number };

type Store = typeof Answers;
const fields: Record<string, string> = {
  wages: "grossAnnualWages",
  ssn: "eligibleSsn",
  food: "idFoodMonths",
  pension: "annualQualifyingPension",
  military: "inPension/military",
  benefits: "socialSecurityBenefits",
  gross: "socialSecurityBenefits/gross",
  taxable: "socialSecurityBenefits/taxable",
  months: "monthsInHome",
  support: "providedOverHalfOwnSupport",
  credit: "childTaxCreditQualifyingChild",
  careAge: "ageAtCare",
  careCost: "netExpenses",
  fee: "dailyFee",
};
const answers: Record<string, string> = {
  "home.bill": "homeOverrides/annualPropertyBill",
  "home.relief": "homeOverrides/propertyReliefAlreadyIncluded",
  "US-MA.bill": "maComparisonPropertyBill",
  "US-NM.bill": "nmComparisonPropertyBill",
  "US-MA.share": "filingUnit/maEligiblePropertyTax",
  "all.mortgage": "household/annualMortgageInterest",
  "all.renter": "filingUnit/caRenterEligible",
  "all.noDays": "filingUnit/nmPitRc/qualifyingCare",
  "all.star5": "filingUnit/meCareProviderExpenses/star5",
};

/** One tab with the store, beside the model. `check` compares everything they hold. */
class Pair {
  model = m.firstVisit();
  state: Answers.State;
  /** The store's id for each name, and every id this tab has seen. */
  ids = new Map([["a1", "adult-1"]]);
  seen = new Set(["adult-1"]);
  /** Where each box was first shown, for a late event from a box that has gone. */
  boxes = new Map<string, { group: string; field: string }>();
  links = new Map<string, { hash: string; saved: m.Saved }>();
  view = "US-ME";
  asked?: { request: Answers.Request; version: number };
  loads = 0;
  checked = -1;
  constructor(readonly store: Store) {
    this.state = store.start({}, "load");
  }

  field(box: string) {
    const [owner, name] = box.split(".");
    if (answers[box]) return answers[box];
    const [row, person = owner] = owner.split("@");
    const id = this.ids.get(person);
    if (row !== person) return `filingUnit/nmPitRc/qualifyingCare/${id}/${this.ids.get(owner)}/${fields[name] ?? name}`;
    if (name.startsWith("care")) return `filingUnit/dependentCare/persons/${id}/${fields[name]}`;
    if (name === "yearEnd") return `filingUnit/nmPitRc/custodialYearEndAges/${id}`;
    if (name === "certificate") return `filingUnit/neForm7203CertifiedChildIds/${id}`;
    return `filingUnit/${owner[0] === "a" ? "adults" : "dependents"}/${id}/${fields[name] ?? name}`;
  }
  group(group: string) {
    if (group.startsWith("bill:"))
      return this.store.groupOf(
        this.state.snapshot,
        answers["home.bill"].replace(/.*/, () => {
          const state = group.slice(5);
          return state === this.model.saved.home ? answers["home.bill"] : answers[`${state}.bill`];
        }),
      );
    const box = answers[group] ? group : group.includes("@") ? `${group}.days` : `${group}.careAge`;
    return this.store.groupOf(this.state.snapshot, this.field(box));
  }
  send(action: Answers.Action) {
    this.state = this.store.apply(this.state, action);
  }
  type(box: string, text: string) {
    const field = this.field(box);
    const group = this.store.groupOf(this.state.snapshot, field) ?? "none";
    if (!this.boxes.has(box)) this.boxes.set(box, { group, field });
    for (let end = Math.min(1, text.length); end <= text.length; end++)
      this.send({ type: "type", group, field, text: text.slice(0, end) });
    m.type(this.model, box, text);
  }
  leave(group: string) {
    this.send({ type: "leave", group: this.group(group) ?? "none" });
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
  /** The names of rows the store has just opened from a link. */
  learnRows() {
    for (const [person, rows] of this.model.saved.rows)
      rows.forEach((row, i) => {
        const id = this.state.snapshot.rows[`filingUnit/nmPitRc/qualifyingCare/${this.ids.get(person)}`]?.[i];
        this.ids.set(row, id);
        this.seen.add(id);
      });
  }
  openLink(name: string, open: (hash: string) => void) {
    const link = this.links.get(name);
    if (!link) return;
    open(link.hash);
    let row = 0;
    m.openLink(this.model, link.saved, person => `r${name}-${this.loads}-${++row}@${person}`);
    this.learnRows();
  }
  start(stored: Parameters<Store["start"]>[0]) {
    this.state = this.store.start(stored, `load${++this.loads}`);
    // No event or reply outlasts the page it was for.
    this.boxes.clear();
    this.asked = undefined;
    this.model.limits = undefined;
  }

  /** Whether the box is on the page now. */
  shows(box: string) {
    const { saved } = this.model;
    const [owner, name] = box.split(".");
    if (owner === "all") return true;
    if (owner === "home") return saved.tenure === "owner";
    if (owner.startsWith("US-")) return saved.tenure === "owner" && (name === "share" || saved.home !== owner);
    if (!m.isAccepted(this.model, owner) && !this.model.open.has(owner)) return false;
    return !name.startsWith("care") || m.isClaimed(this.model, owner);
  }

  step(step: Step) {
    const { model, state } = this;
    const isHere = (name: string) => m.isAccepted(model, name) || model.open.has(name);
    switch (step.do) {
      case "type":
      case "enter":
        if (!this.shows(step.box)) return;
        this.type(step.box, step.text);
        if (step.do === "enter") this.leave(m.groupOf(model, step.box));
        return;
      case "late": {
        const old = this.boxes.get(step.box);
        const isOld = old && (!this.shows(step.box) || this.store.groupOf(state.snapshot, old.field) !== old.group);
        if (!isOld) return;
        this.send({ type: "type", ...old, text: step.text });
        // Its person may still have other boxes open, which nobody has left.
        if (!state.drafts.open[old.group]) this.send({ type: "leave", group: old.group });
        return;
      }
      case "clear":
        if (!this.shows(step.box)) return;
        this.send({ type: "clear", group: this.group(m.groupOf(model, step.box)) ?? "", field: this.field(step.box) });
        return m.clear(model, step.box);
      case "leave":
        return model.open.has(step.group) && this.leave(step.group);
      case "undo":
        if (!model.open.has(step.group)) return;
        this.send({ type: "undo", group: this.group(step.group) ?? "none" });
        return m.undo(model, step.group);
      case "addPerson":
        if (this.ids.has(step.name)) return;
        this.send({ type: "add", what: step.name[0] === "c" ? "dependent" : "care" });
        this.learn(step.name, state);
        return m.add(model, step.name);
      case "addCare": {
        const isAlone = step.name[0] === "a" && model.saved.adults.length < 2;
        if (!isHere(step.name) || isAlone || m.isClaimed(model, step.name)) return;
        this.send({ type: "add", what: "care", person: this.ids.get(step.name) });
        return m.addCare(model, step.name);
      }
      case "addRow": {
        const person = m.personOfRow(step.name);
        if (!isHere(person) || this.ids.has(step.name)) return;
        this.send({ type: "add", what: "row", list: `filingUnit/nmPitRc/qualifyingCare/${this.ids.get(person)}` });
        this.learn(step.name, state);
        return m.addRow(model, step.name);
      }
      case "remove": {
        if (!isHere(step.name)) return;
        const isRow = step.name.startsWith("r");
        const box = { r: "days", o: "careAge" }[step.name[0]] ?? "age";
        this.send({
          type: "remove",
          field: this.field(`${step.name}.${box}`).replace(/\/[^/]*$/, ""),
        });
        return isRow ? m.removeRow(model, step.name) : m.removePerson(model, step.name);
      }
      case "removeCare":
        if (!m.isClaimed(model, step.name)) return;
        this.send({ type: "remove", field: this.field(`${step.name}.careAge`).replace(/\/[^/]*$/, "") });
        return m.removeCare(model, step.name);
      case "move":
        this.send({ type: "move", home: step.to });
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
      case "newTab":
        // Another tab of the same browser. It has the finished household and none of this tab's entries.
        this.start({ device: this.store.saves(state).device });
        // Ids that never got further than this tab's unfinished entries mean nothing there.
        for (const id of this.seen)
          if (
            ![JSON.stringify(state.snapshot), ...[...this.links.values()].map(link => link.hash)].some(t =>
              t.includes(id),
            )
          )
            this.seen.delete(id);
        return model.open.clear();
      case "ask":
        this.asked = { request: { revision: state.snapshot.revision, view: this.view }, version: model.version };
        return;
      case "view":
        this.view = step.to;
        return;
      case "reply": {
        if (!this.asked) return;
        const { request, version } = this.asked;
        const { total, quality } = step;
        this.send({ type: "reply", request, view: this.view, maineCare: { total, possibleQuality: quality } });
        return m.reply(model, version, request.view === this.view, total, quality);
      }
    }
  }

  /** The model's household in the page's own form. */
  household() {
    const { saved } = this.model;
    const id = (name: string) => this.ids.get(name) ?? name;
    const get = (box: string) => saved.answers.get(box);
    const some = (parts: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== undefined));
    const byPerson = (people: string[], value: (person: string) => unknown) => {
      const entries = people.map(person => [id(person), value(person)]).filter(([, answer]) => answer !== undefined);
      return entries.length ? Object.fromEntries(entries) : undefined;
    };
    const rowsOf = (person: string) =>
      saved.rows.get(person)?.map(row => ({ days: get(`${row}.days`), dailyFee: get(`${row}.fee`) }));
    const yearEnds = byPerson([...saved.children, ...saved.care], person => get(`${person}.yearEnd`));
    const everybody = [...new Set([...saved.adults, ...saved.children, ...saved.care])];
    const days = byPerson(everybody, person => (rowsOf(person)?.length ? rowsOf(person) : undefined));
    const nmPitRc = some({ custodialYearEndAges: yearEnds, qualifyingCare: days ?? (saved.noDays ? {} : undefined) });
    const bill = some({ annualPropertyBill: get("home.bill"), propertyReliefAlreadyIncluded: get("home.relief") });
    return some({
      country: "US",
      year: 2026,
      home: saved.home,
      residenceAndWork: "full-year-same-jurisdiction",
      employment: "ordinary-covered-private-sector",
      tenure: saved.tenure,
      household: some({ annualMortgageInterest: get("all.mortgage") }),
      homeOverrides: Object.keys(bill).length ? { home: saved.home, year: 2026, ...bill } : undefined,
      maComparisonPropertyBill: get("US-MA.bill"),
      nmComparisonPropertyBill: get("US-NM.bill"),
      filingUnit: some({
        filingStatus: saved.status,
        eligibleForFilingStatus: true,
        adults: saved.adults.map(a =>
          some({
            id: id(a),
            age: get(`${a}.age`),
            eligibleSsn: get(`${a}.ssn`),
            grossAnnualWages: get(`${a}.wages`),
            idFoodMonths: get(`${a}.food`),
            annualQualifyingPension: get(`${a}.pension`),
            inPension: get(`${a}.military`) === undefined ? undefined : { military: get(`${a}.military`) },
            socialSecurityBenefits:
              get(`${a}.gross`) === undefined ? undefined : { gross: get(`${a}.gross`), taxable: get(`${a}.taxable`) },
          }),
        ),
        dependents: saved.children.map(c =>
          some({
            id: id(c),
            age: get(`${c}.age`),
            eligibleSsn: true,
            monthsInHome: get(`${c}.months`),
            relationship: "child",
            fullTimeStudent: false,
            permanentlyDisabled: false,
            providedOverHalfOwnSupport: get(`${c}.support`),
            eitcQualifyingChild: false,
            childTaxCreditQualifyingChild: get(`${c}.credit`),
            otherDependentCreditEligible: false,
          }),
        ),
        dependentCare: saved.care.length
          ? {
              persons: saved.care.map(person => ({
                personId: id(person),
                ageAtCare: get(`${person}.careAge`),
                netExpenses: get(`${person}.careCost`),
              })),
            }
          : undefined,
        nmPitRc: Object.keys(nmPitRc).length ? nmPitRc : undefined,
        neForm7203CertifiedChildIds: saved.certified?.map(id),
        maEligiblePropertyTax: get("US-MA.share"),
        caRenterEligible: get("all.renter"),
        meCareProviderExpenses: saved.split,
      }),
    }) as unknown as UsScenario;
  }

  /** The first difference between the store and the model. */
  difference(): string | undefined {
    const { model, state, store } = this;
    const { snapshot, drafts } = state;
    const show = (name: string, actual: unknown, expected: unknown) =>
      isDeepStrictEqual(actual, expected)
        ? undefined
        : `${name}\n    store: ${JSON.stringify(actual)}\n    model: ${JSON.stringify(expected)}`;
    const opened = this.checked === model.version ? undefined : store.readLink(store.linkOf(snapshot));
    this.checked = model.version;
    // A child's other starting answers have no box in the model, so they stay assumed.
    const others = ["eligibleSsn", "relationship", "fullTimeStudent", "permanentlyDisabled"];
    const otherNames = [...others, "eitcQualifyingChild", "otherDependentCreditEligible"];
    const names: Record<string, string> = { home: "home", tenure: "tenure" };
    names.status = "filingUnit/filingStatus";
    names.children = "filingUnit/dependents";
    const assumed = [...model.saved.assumed].map(box => names[box] ?? this.field(box));
    const isOther = (field: string) =>
      field.startsWith("filingUnit/dependents/") && otherNames.some(name => field.endsWith(`/${name}`));
    const open = [...model.open].map(([group, { text, left }]) => [
      this.group(group),
      Object.fromEntries([...text].map(([box, words]) => [this.field(box), words]).toSorted()),
      left,
    ]);
    const unfinished = Object.entries(drafts.open).map(([group, entry]) => [
      group,
      Object.fromEntries(
        Object.entries(entry.text)
          .filter(([field]) => !isOther(field))
          .toSorted(),
      ),
      entry.error !== "",
    ]);
    return (
      show("household", snapshot.household, this.household()) ??
      show("unfinished", unfinished, open) ??
      show("assumed", snapshot.assumed.filter(field => !isOther(field)).toSorted(), assumed.toSorted()) ??
      (opened && show("link", opened.household, snapshot.household)) ??
      (opened && show("link's starting values", opened.assumed.toSorted(), snapshot.assumed.toSorted())) ??
      (opened && usScenarioHash(snapshot.household) === "" ? "no link" : undefined) ??
      show("revisions", drafts.revision, snapshot.revision) ??
      show("reply", state.reply?.maineCare?.total, model.limits?.total)
    );
  }
}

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
  wages: ["25000", "2,300", "50000.6", "1,5", "abc"],
  ages: ["5", "11", "12", "13", "14", "11.5", "130"],
  food: ["0", "12", "13"],
  months: ["5", "12", "12", "13"],
  yesNo: ["yes", "no", "no"],
  days: ["5", "10", "20", "300", "355", "360", "0"],
  fee: ["1", "8", "8", "8.25"],
  money: ["0", "500", "2300", "3300", "3300", "12000", "1,500"],
};
const textsFor = (name: string) =>
  texts[name] ??
  (/age$|yearEnd/i.test(name)
    ? texts.ages
    : /ssn|support|credit|certificate|relief|renter/.test(name)
      ? texts.yesNo
      : name === "noDays"
        ? ["none"]
        : texts.money);

/** The next step, from what is on the page. */
function choose(pair: Pair, random: () => number, count: number): Step {
  const { model } = pair;
  const { saved } = model;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const pending = [...model.open.keys()].filter(group => !m.isAccepted(model, group));
  const people = [
    ...new Set([...saved.adults, ...saved.children, ...saved.care, ...pending.filter(g => /^[aco]\d/.test(g))]),
  ];
  const rows = [...new Set([...saved.rows.values()].flat().concat(pending.filter(group => group.includes("@"))))];
  const boxes = [
    ...people.flatMap(person => [
      ...m.kinds[person[0] as "a"].map(name => `${person}.${name}`),
      ...(m.isClaimed(model, person) ? ["careAge", "careCost", "careAge", "careCost"].map(n => `${person}.${n}`) : []),
    ]),
    ...rows.flatMap(row => [`${row}.days`, `${row}.fee`, `${row}.days`]),
    ...Object.keys(answers),
    ...["home.bill", "US-MA.bill", "US-MA.share", "all.star5"],
  ].filter(box => pair.shows(box));
  // Go back to an unfinished entry half of the time.
  const unfinished = boxes.filter(box => model.open.has(m.groupOf(model, box)));
  const box = pick(unfinished.length && random() < 0.5 ? unfinished : boxes);
  const text = random() < 0.12 ? "" : pick(textsFor(box.split(".")[1]));
  const slot = pick(["x", "y"]);
  const steps: [number, () => Step][] = [
    [30, () => ({ do: "enter", box, text })],
    [14, () => ({ do: "type", box, text })],
    [5, () => ({ do: "leave", group: pick([...model.open.keys(), "a1"]) })],
    [2, () => ({ do: "undo", group: pick([...model.open.keys(), "a1"]) })],
    [3, () => ({ do: "clear", box: random() < 0.3 ? `${pick(saved.adults)}.benefits` : box })],
    [2, () => ({ do: "late", box: pick([...pair.boxes.keys(), "a1.age"]), text })],
    [people.length < 6 ? 5 : 0, () => ({ do: "addPerson", name: `${pick(["c", "c", "o"])}${count}` })],
    [4, () => ({ do: "addCare", name: pick(people) })],
    [rows.length < 6 ? 6 : 0, () => ({ do: "addRow", name: `r${count}@${pick(people)}` })],
    [4, () => ({ do: "remove", name: pick([...rows, ...people.filter(person => person[0] !== "a"), "r0@a1"]) })],
    [2, () => ({ do: "removeCare", name: pick(people) })],
    [3, () => ({ do: "move", to: pick(["US-CA", "US-NV", "US-MA", "US-NM"] as const) })],
    [2, () => ({ do: "tenure", to: pick(["owner", "owner", "renter"] as const) })],
    [
      3,
      () => ({
        do: "status",
        to: pick(["single", "head-of-household", "married-filing-jointly", "married-filing-jointly"] as const),
        spouse: `a${count}`,
      }),
    ],
    [2, () => ({ do: "save", name: slot })],
    [1, () => ({ do: "back", name: slot })],
    [1, () => ({ do: "visit", name: slot })],
    [4, () => ({ do: "reload" })],
    [0.5, () => ({ do: "newTab" })],
    [5, () => ({ do: "ask" })],
    [1, () => ({ do: "view", to: pick(["US-ME", "US-NH"]) })],
    [6, () => ({ do: "reply", total: pick([3000, 6000]), quality: pick([500, 2300, 3000]) })],
  ];
  let place = random() * steps.reduce((sum, [weight]) => sum + weight, 0);
  for (const [weight, step] of steps) {
    place -= weight;
    if (place < 0) return step();
  }
  return { do: "reload" };
}

function attempt(pair: Pair, step: Step) {
  try {
    pair.step(step);
    return pair.difference();
  } catch (error) {
    return `threw ${error instanceof Error ? error.stack?.split("\n").slice(0, 4).join("\n") : error}`;
  }
}
/** Where a sequence first goes wrong, and how. */
function replay(store: Store, steps: readonly Step[]) {
  const pair = new Pair(store);
  for (const [i, step] of steps.entries()) {
    const problem = attempt(pair, step);
    if (problem) return { problem, steps: steps.slice(0, i + 1) };
  }
}
/** Leave out every step that isn't needed to go wrong. */
function shorten(store: Store, failing: Step[]) {
  let shortest = failing;
  for (let size = failing.length >> 1; size >= 1; size = size > 1 ? size >> 1 : 0) {
    let isShorter = true;
    while (isShorter) {
      isShorter = false;
      for (let i = 0; i < shortest.length; i += size) {
        const found = replay(store, shortest.toSpliced(i, size));
        if (!found) continue;
        shortest = found.steps;
        isShorter = true;
        i -= size;
      }
    }
  }
  return shortest;
}

const stepsInTab = 150;
/** Take this many random steps. Returns the shortest failing sequence as text, or how often each step was taken. */
export function run(store: Store, seed: number, steps: number) {
  const taken: Record<string, number> = {};
  for (let done = 0; done < steps; done += stepsInTab) {
    const random = numbers(seed + done);
    const pair = new Pair(store);
    const sequence: Step[] = [];
    while (sequence.length < stepsInTab) {
      const step = choose(pair, random, sequence.length + 2);
      sequence.push(step);
      taken[step.do] = (taken[step.do] ?? 0) + 1;
      if (!attempt(pair, step)) continue;
      const shortest = shorten(store, sequence);
      const lines = shortest.map((one, i) => `  ${i + 1}. ${JSON.stringify(one)}`);
      return { taken, failure: `${lines.join("\n")}\n  ${replay(store, shortest)?.problem}`, length: shortest.length };
    }
  }
  return { taken };
}
