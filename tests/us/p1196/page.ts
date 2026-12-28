import assert from "node:assert/strict";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import {
  type Action,
  apply,
  type Box,
  boxOf,
  linkOf,
  read,
  readLink,
  type State,
  saves,
  start,
} from "../../../src/us/ui/answers/store.ts";

type Unit = UsScenario["filingUnit"];
export const adult = (id: string, answers: Partial<Unit["adults"][number]> = {}): Unit["adults"][number] => ({
  id,
  age: 40,
  eligibleSsn: true,
  grossAnnualWages: 25_000,
  ...answers,
});
export const child = (id: string, age: number, answers: Partial<Unit["dependents"][number]> = {}) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome: 12,
  relationship: "child" as const,
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
  ...answers,
});

type Parts = Omit<Partial<UsScenario>, "filingUnit"> & { filingUnit?: Partial<Unit> };
export function household({ filingUnit, ...rest }: Parts = {}): UsScenario {
  const adults = filingUnit?.adults ?? [adult("adult-1")];
  return {
    country: "US",
    year: 2026,
    home: "US-NV",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    ...rest,
    filingUnit: {
      filingStatus: adults.length === 2 ? "married-filing-jointly" : "head-of-household",
      eligibleForFilingStatus: true,
      dependents: [],
      ...filingUnit,
      adults,
    },
  };
}

export const person = (id: string, key: string) =>
  `filingUnit/${id.startsWith("adult") ? "adults" : "dependents"}/${id}/${key}`;
export const care = (id: string, key = "") => `filingUnit/dependentCare/persons/${id}${key && `/${key}`}`;
export const nmRows = (id: string) => `filingUnit/nmPitRc/qualifyingCare/${id}`;

let loads = 0;
/** One browser tab: the store, with what the page around it does on typing, leaving and reloading. */
export class Page {
  state: State;
  constructor(from: UsScenario | { hash?: string; device?: string; tab?: string }) {
    const stored = "country" in from ? { hash: linkOf({ household: from, assumed: [] }) } : from;
    this.state = start(stored, `load${++loads}`);
  }
  get unit() {
    return this.state.snapshot.household.filingUnit;
  }
  get household() {
    return this.state.snapshot.household;
  }
  get open() {
    return this.state.drafts.open;
  }
  get errors() {
    return Object.values(this.open).map(({ error }) => error);
  }
  do(action: Action) {
    this.state = apply(this.state, action);
    return this;
  }
  box(field: string): Box {
    const box = boxOf(this.state, field);
    if (!box) throw new Error(`${field} has no box`);
    return box;
  }
  /** Type without leaving the box, one key at a time. */
  type(field: string, text: string) {
    const box = this.box(field);
    for (let end = text ? 1 : 0; end <= text.length; end++) this.do({ type: "type", box, text: text.slice(0, end) });
    return this;
  }
  leave(field: string) {
    return this.do({ type: "leave", box: this.box(field) });
  }
  enter(field: string, text: string) {
    return this.type(field, text).leave(field);
  }
  /** A late event from a box that may have gone. */
  late(box: Box, text: string) {
    return this.do({ type: "type", box, text }).do({ type: "leave", box });
  }
  clear(field: string) {
    return this.do({ type: "clear", box: this.box(field) });
  }
  undo(field: string) {
    return this.do({ type: "undo", box: this.box(field) });
  }
  remove(field: string) {
    return this.do({ type: "remove", box: this.box(field) });
  }
  /** Add somebody and return the id. */
  add(what: "dependent" | "care") {
    this.do({ type: "add", what });
    return `${what === "care" ? "care-person" : what}-${this.state.drafts.nextId - 1}`;
  }
  addSpouse() {
    this.do({ type: "setStatus", status: "married-filing-jointly" });
    return `adult-${this.state.drafts.nextId - 1}`;
  }
  /** Add a row to a list and return its field. */
  addRow(list: string) {
    this.do({ type: "add", what: "row", box: this.box(list) });
    return `${list}/row-${this.state.drafts.nextId - 1}`;
  }
  rows(list: string) {
    return this.state.snapshot.rows[list].map(id => `${list}/${id}`);
  }
  read(field: string) {
    return read(this.state, field);
  }
  get link() {
    return linkOf(this.state.snapshot);
  }
  /** Reload the tab: only what was saved and the address survive. */
  reload(hash = this.link, device = saves(this.state).device) {
    this.state = start({ hash, device, tab: saves(this.state).tab }, `load${++loads}`);
    return this;
  }
  /** A copy of what this tab saves. */
  saved(): Pick<State, "snapshot" | "drafts"> {
    return JSON.parse(saves(this.state).tab);
  }
  openLink(hash: string) {
    const link = readLink(hash);
    if (!link) throw new Error("Not a US link");
    return this.do({ type: "open", link });
  }
}

/** The household must end as `before` with these changes, valid, and reopen from its link and both saves. */
export function ends(page: Page, before: UsScenario, edit: (after: UsScenario) => void = () => {}) {
  const after = structuredClone(before);
  edit(after);
  assert.deepEqual(page.household, after);
  assert.deepEqual(new Page({ hash: page.link }).household, after);
  const open = structuredClone(page.open);
  page.reload();
  assert.deepEqual(page.household, after);
  assert.deepEqual(page.open, open);
}
