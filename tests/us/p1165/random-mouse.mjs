// Standalone offline browser check after npm run build. Each seed plays a short random sequence of mouse edits on a new
// household, nearly always with one box left open: number arrows, lists, checkboxes, Clear, Remove, Show, double clicks
// and quick clicks. A small model says what each edit does to the person, statement or bill that was pressed. After every
// step the page, the device save and the link must match it with at most one write, and after a reload they still must.
// While something is refused only its group is open, so a press elsewhere works only if it finishes the box that is open.
// Arguments: first seed, sequences, and another build's path. CI plays seeds 1-24, which takes under a minute. After
// changing how boxes finish, play more by hand: node tests/us/p1165/random-mouse.mjs 1 320 (about 8 minutes).
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { addChild, card, more, removeChild } from "../../e2e/helpers/finish-edits.mjs";
import { BUILT_HTML, openPage, PAGE_URL, readBuild } from "../../e2e/page.mjs";

const [first = "1", sequences = "24", path] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;

const flags = [
  "eitcQualifyingChild",
  "childTaxCreditQualifyingChild",
  "otherDependentCreditEligible",
  "eligibleSsn",
  "fullTimeStudent",
  "permanentlyDisabled",
];
const maxKids = 6;

function randomFrom(seed) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (low, high) => low + Math.floor(random() * (high - low + 1));
  return { random, int, pick: list => list[int(0, list.length - 1)], chance: p => random() < p };
}

/** The household, with every person and care statement under a key of its own. */
function start({ int, pick, chance }) {
  const kind = pick(["care", "care", "care", "home", "couple"]);
  const kids = Array.from({ length: kind === "care" ? int(2, 4) : int(1, 2) }, (_, i) => ({
    id: `dependent-${i + 1}`,
    age: int(3, 11),
    months: 12,
    relationship: "child",
    eligibleSsn: true,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    fullTimeStudent: false,
    permanentlyDisabled: false,
  }));
  const h = {
    filing: kind === "couple" ? "married-filing-jointly" : "head-of-household",
    adults: Array.from({ length: kind === "couple" ? 2 : 1 }, () => ({
      wages: 1000 * int(30, 90),
      age: int(30, 60),
      ssn: true,
    })),
    kids,
    care: [],
    days: {},
    fields: {},
  };
  let key = 0;
  if (kind === "care") {
    const order = kids.map(kid => [int(0, 99), kid]).sort(([a], [b]) => a - b);
    h.care = order.slice(0, int(1, kids.length)).map(([, kid]) => ({
      id: kid.id,
      age: kid.age,
      expenses: 100 * int(5, 40),
      incapable: false,
    }));
    for (const { id } of kids)
      if (chance(0.6))
        h.days[id] = Array.from({ length: int(1, 3) }, () => ({ key: `s${++key}`, days: int(1, 90), fee: int(1, 12) }));
  } else if (kind === "home") h.fields = { homeValue: 400000, nmComparisonPropertyBill: 3300 };
  else h.fields = { "premium-1": 1200, "premium-2": 2400 };
  const basic = kind === "care" && chance(0.15);
  return { kind, basic, h };
}
const fieldIds = {
  care: [],
  home: ["homeValue", "annualMortgageInterest", "nmComparisonPropertyBill", "annualPropertyBill"],
  couple: ["premium-1", "premium-2", "annualTaxableSpending"],
};
const topicOf = { care: "Dependent care", home: "Home", couple: "Household" };

function address({ kind, basic, h }) {
  const household = { annualTaxableSpending: 0, annualMiles: 0 };
  if (h.fields.homeValue) household.homeValue = h.fields.homeValue;
  const care = h.care.map(p => ({ personId: p.id, ageAtCare: p.age, netExpenses: p.expenses }));
  const claims = Object.entries(h.days).map(([id, rows]) => [id, rows.map(r => ({ days: r.days, dailyFee: r.fee }))]);
  const draft = {
    home: "US-NV",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household,
    nmComparisonPropertyBill: h.fields.nmComparisonPropertyBill,
    filingUnit: {
      filingStatus: h.filing,
      eligibleForFilingStatus: true,
      adults: h.adults.map(({ wages, age, ssn }, i) => ({
        id: `adult-${i + 1}`,
        age,
        eligibleSsn: ssn,
        grossAnnualWages: wages,
        annualHealthPremium: h.fields[`premium-${i + 1}`] ?? 0,
      })),
      dependents: h.kids.map(({ months, ...kid }) => ({ ...kid, monthsInHome: months })),
      ...(care.length && { dependentCare: { persons: care } }),
      ...(claims.length && { nmPitRc: { qualifyingCare: Object.fromEntries(claims) } }),
    },
  };
  const topic = topicOf[kind];
  const topics = { topic, advanced: basic ? [] : [topic], units: "us", region: "west", destination: "US-NM" };
  const fragment = {
    s: "1",
    country: "US",
    year: "2026",
    draft: JSON.stringify(draft),
    topics: JSON.stringify(topics),
  };
  return `${PAGE_URL}#${new URLSearchParams(fragment)}`;
}

/** The household in the words of the model, read from a link or a device save. */
function modelOf(s, kind) {
  const unit = s.filingUnit;
  return {
    filing: unit.filingStatus,
    adults: unit.adults.map(a => ({ wages: a.grossAnnualWages, age: a.age, ssn: a.eligibleSsn })),
    kids: unit.dependents.map(({ id, monthsInHome, ...kid }) => ({
      id,
      age: kid.age,
      months: monthsInHome,
      relationship: kid.relationship,
      ...Object.fromEntries(flags.map(flag => [flag, kid[flag]])),
    })),
    care: (unit.dependentCare?.persons ?? []).map(p => ({
      id: p.personId,
      age: p.ageAtCare,
      expenses: p.netExpenses,
      incapable: !!p.incapableOfSelfCare,
    })),
    days: unit.dependents.map(({ id }) => (unit.nmPitRc?.qualifyingCare?.[id] ?? []).map(r => [r.days, r.dailyFee])),
    fields: fieldIds[kind].map(id => {
      const [name, n] = id.split("-");
      if (n) return unit.adults[n - 1]?.annualHealthPremium;
      if (name === "annualPropertyBill") return s.homeOverrides?.[name];
      return name in s ? s[name] : s.household[name];
    }),
  };
}
// Schedule 8812 lines 4 and 6 and Publication 596 Rule 8. This model adds only
// children, siblings and descendants. Linked and clicked answers take priority.
function expectedCredits(kid, adults) {
  const covered =
    Number.isInteger(kid.age) &&
    kid.relationship === "child" &&
    kid.eligibleSsn &&
    !kid.permanentlyDisabled &&
    (kid.age === 0 || kid.months >= 7);
  const young = kid.age <= 18 || (kid.fullTimeStudent && kid.age <= 23);
  return {
    childTaxCreditQualifyingChild: covered && kid.age <= 16,
    otherDependentCreditEligible: covered && kid.age >= 17,
    eitcQualifyingChild: covered && young && adults.some(a => a.age > kid.age),
    ...kid,
  };
}

const plain = ({ filing, adults, kids, care, days, fields }, kind) => ({
  filing,
  adults,
  kids: kids.map(kid => expectedCredits(kid, adults)),
  care,
  days: kids.map(({ id }) => (days[id] ?? []).map(r => [r.days, r.fee])),
  fields: fieldIds[kind].map(id => fields[id]),
});
const sorted = value =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );

class Model {
  constructor({ kind, basic, h }) {
    Object.assign(this, { kind, basic, accepted: h, waiting: [], refused: false, open: null, blanks: 0 });
    this.groups = new Set();
    this.accepted.fields.annualTaxableSpending = kind === "couple" ? 0 : undefined;
  }
  /** The accepted household with the finished entries that couldn't be accepted yet. */
  get shown() {
    const next = structuredClone(this.accepted);
    for (const change of this.waiting) change(next);
    return next;
  }
  apply(change, group) {
    this.waiting.push(change);
    this.groups.add(group);
    const next = this.shown;
    for (const [id, rows] of Object.entries(next.days)) next.days[id] = rows.filter(r => r.days !== "" || r.fee !== "");
    const number = (value, max = 1e9) => Number.isSafeInteger(value) && value >= 0 && value <= max;
    this.refused = !(
      next.adults.every(a => number(a.wages) && number(a.age, 120)) &&
      next.kids.length <= maxKids &&
      next.kids.every(kid => number(kid.age, 120) && number(kid.months, 12)) &&
      new Set(next.care.map(p => p.id)).size === next.care.length &&
      next.care.every(p => {
        const { age } = next.kids.find(kid => kid.id === p.id);
        // Only the visitor changes either age.
        return number(p.expenses) && p.age <= age && p.age >= age - 1;
      }) &&
      Object.values(next.days).every(rows => rows.every(r => r.days > 0 && r.fee !== ""))
    );
    if (this.refused) return;
    next.fresh = [];
    this.accepted = next;
    this.waiting = [];
    this.groups.clear();
  }
  finish() {
    const box = this.open;
    this.open = null;
    if (box) this.apply(box.change(box.text), box.group);
  }
  undo() {
    this.open = null;
    this.waiting = [];
    this.groups.clear();
    this.refused = false;
  }
  locks(control) {
    return this.refused && !this.groups.has(control.group);
  }
}

const number = text =>
  /^\d+$/.test(text.replace(/^(\d{1,3}),(\d{3})$/, "$1$2")) ? Number(text.replace(",", "")) : Number.NaN;
const kidIn = (h, id) => h.kids.find(kid => kid.id === id);
function setCount(h, count) {
  h.fresh ??= [];
  for (const { id } of h.kids.splice(count)) {
    h.care = h.care.filter(p => p.id !== id);
    delete h.days[id];
    if (h.fresh.includes(id)) h.fresh = h.fresh.filter(other => other !== id);
    else retire(h, id);
  }
  while (h.kids.length < count) {
    const id = `dependent-${Math.max(h.kids.length, h.retired ?? 0, ...h.kids.map(kid => kid.id.split("-")[1])) + 1}`;
    h.fresh.push(id);
    h.kids.push({
      id,
      age: undefined,
      months: 12,
      relationship: "child",
      eligibleSsn: true,
      fullTimeStudent: false,
      permanentlyDisabled: false,
    });
  }
}
/** Nobody gets the id of someone who has left. */
function retire(h, id) {
  h.retired = Math.max(h.retired ?? 0, Number(id.split("-")[1]));
}
function setKidAge(h, id, age) {
  const kid = kidIn(h, id);
  if (kid) kid.age = age;
}
function setStatement(h, id, key, part, value) {
  if (!kidIn(h, id)) return;
  h.days[id] ??= [];
  let row = h.days[id].find(r => r.key === key);
  if (!row) {
    row = { key, days: "", fee: "" };
    h.days[id].push(row);
  }
  row[part] = value;
}

/**
 * Every control on the page, found where it is now but described by what it belongs to: `change` turns a value into an
 * edit of that person, statement or bill, and `there` says whether it is still on the page.
 */
function controls(m, locked = m.refused) {
  const all = everyControl(m, locked);
  const { kids, care } = m.shown;
  for (const control of all) {
    const at = control.id ?? control.beside ?? "";
    const [, part, n, row] = /^us-(.*?)-(\d+)(?:-(\d+))?$/.exec(at) ?? [];
    const kid = kids[n - 1];
    const known = m.accepted.kids.some(({ id }) => id === kid?.id);
    if (control.statement) control.group = control.statement[0];
    else if (control.remove) control.group = care[control.remove - 1].id;
    else if (/^topic-care-/.test(part)) control.group = care[n - 1].id;
    else if (row) control.group = kid.id;
    else if (/^us-filing$/.test(at)) control.group = "people";
    else if (!at || /^(wages|age|ssn|topic-.*)$/.test(part ?? "topic-")) control.group = at || "none";
    else control.group = !known ? "people" : part === "dependent-age" ? kid.id : at;
  }
  return all;
}
function everyControl(m, locked) {
  const list = [];
  const shown = m.shown;
  const text = (id, now, change, there, values, max) =>
    list.push({ kind: max === undefined ? "text" : "number", id, now, change, there, values, max });
  const digits = (n, spread) => [n + 1, n + spread, 2 * n + 3].map(String);
  const always = () => true;
  shown.adults.forEach((adult, i) => {
    const there = h => !!h.adults[i];
    text(
      `us-wages-${i + 1}`,
      adult.wages,
      value => h => h.adults[i] && Object.assign(h.adults[i], { wages: number(value) }),
      there,
      ["52,000", "41000", "87500", "0"],
    );
    text(
      `us-age-${i + 1}`,
      adult.age,
      value => h => h.adults[i] && Object.assign(h.adults[i], { age: number(value) }),
      there,
      ["21", "25", "33", "58"],
      120,
    );
    list.push({
      kind: "check",
      id: `us-ssn-${i + 1}`,
      now: adult.ssn,
      there,
      change: value => h => h.adults[i] && Object.assign(h.adults[i], { ssn: value }),
    });
  });
  shown.kids.forEach((kid, i) => {
    const n = i + 1;
    const there = h => !!kidIn(h, kid.id);
    const set = part => value => h => kidIn(h, kid.id) && Object.assign(kidIn(h, kid.id), { [part]: value });
    text(
      `us-dependent-age-${n}`,
      kid.age,
      value => h => setKidAge(h, kid.id, number(value)),
      there,
      ["0", "3", "4", "9", "12", "23"],
      120,
    );
    text(`us-months-${n}`, kid.months, value => set("months")(number(value)), there, ["5", "6", "7", "11"], 12);
    for (const flag of flags)
      list.push({
        kind: "check",
        id: `us-${flag}-${n}`,
        now: expectedCredits(kid, shown.adults)[flag],
        change: set(flag),
        there,
      });
    list.push({
      kind: "list",
      id: `us-relationship-${n}`,
      now: kid.relationship,
      change: set("relationship"),
      there,
      options: () => ["child", "sibling", "descendant"],
    });
  });
  list.push({
    kind: "list",
    id: "us-filing",
    now: shown.filing,
    there: always,
    options: h => (h.adults.length > 1 ? ["married-filing-jointly", "head-of-household"] : [h.filing]),
    change: value => h => {
      h.filing = value;
      if (value !== "head-of-household" || h.adults.length < 2) return;
      h.adults.length = 1;
      retire(h, "adult-2");
      h.fields["premium-2"] = undefined;
    },
  });
  if (locked || m.basic) return list;
  shown.care.forEach((person, i) => {
    const n = i + 1;
    const { id } = person;
    const mine = h => h.care.find(p => p.id === id);
    const there = h => !!mine(h);
    const set = change => h => mine(h) && change(mine(h), h);
    const { age } = kidIn(shown, id);
    text(
      `us-topic-care-expenses-${n}`,
      person.expenses,
      value => set(p => Object.assign(p, { expenses: number(value) })),
      there,
      digits(person.expenses, 40),
    );
    text(`us-topic-care-age-${n}`, person.age, value => set(p => Object.assign(p, { age: number(value) })), there, [
      String(age),
      String(age - 1),
    ]);
    list.push({
      kind: "check",
      id: `us-topic-care-incapable-${n}`,
      now: person.incapable,
      there,
      change: value => set(p => Object.assign(p, { incapable: value })),
    });
    list.push({
      kind: "list",
      id: `us-topic-care-person-${n}`,
      now: id,
      there,
      options: h => h.kids.map(kid => kid.id).filter(other => other === id || !h.care.some(p => p.id === other)),
      change: value =>
        set((p, h) => value !== id && Object.assign(p, { id: value, age: kidIn(h, value).age, incapable: false })),
    });
    list.push({
      kind: "button",
      remove: n,
      there,
      change: h => Object.assign(h, { care: h.care.filter(p => p.id !== id) }),
    });
  });
  if (m.kind === "care") {
    const unused = h => h.kids.find(kid => !h.care.some(p => p.id === kid.id));
    if (unused(shown))
      list.push({
        kind: "button",
        name: "Add care costs",
        there: always,
        change: h => h.care.push({ id: unused(h).id, age: unused(h).age, expenses: 0, incapable: false }),
      });
    if (shown.care.length)
      list.push({
        kind: "button",
        id: "us-topic-care-clear",
        there: h => h.care.length > 0,
        change: h => Object.assign(h, { care: [] }),
      });
    shown.kids.forEach((kid, i) => {
      // One blank row follows the accepted statements.
      const blank = { key: `blank-${m.blanks}-${kid.id}`, days: "", fee: "" };
      const rows = [...(shown.days[kid.id] ?? []), blank].slice(0, (m.accepted.days[kid.id]?.length ?? 0) + 1);
      rows.forEach((row, j) => {
        const there = h => !!kidIn(h, kid.id);
        for (const [part, name] of [
          ["days", "nmDays"],
          ["fee", "nmFee"],
        ]) {
          const id = `us-topic-${name}-${i + 1}-${j + 1}`;
          const change = value => h => setStatement(h, kid.id, row.key, part, value === "" ? "" : Number(value));
          list.push({
            kind: "text",
            id,
            now: row[part],
            change,
            there,
            values: ["2", "7", "12"],
            half: row.days === "",
          });
        }
        if (row.days === "") return;

        const mine = h => h.days[kid.id]?.some(r => r.key === row.key);
        const change = h => Object.assign(h.days, { [kid.id]: (h.days[kid.id] ?? []).filter(r => r.key !== row.key) });
        list.push({
          kind: "button",
          beside: `us-topic-nmDays-${i + 1}-${j + 1}`,
          there: mine,
          change,
          statement: [kid.id, row.key, i + 1, j + 1],
        });
      });
    });
  }
  for (const id of fieldIds[m.kind]) {
    const n = Number(id.split("-")[1] ?? 1);
    const there = h => !!h.adults[n - 1];
    if (!there(shown)) continue;
    const change = value => h =>
      there(h) && Object.assign(h.fields, { [id]: value === "" ? undefined : Number(value) });
    list.push({
      kind: "text",
      id: `us-topic-${id}`,
      now: shown.fields[id],
      change,
      there,
      values: ["5000", "61250", "700"],
    });
    if (shown.fields[id] !== undefined)
      list.push({
        kind: "button",
        beside: `us-topic-${id}`,
        there: h => there(h) && h.fields[id] !== undefined,
        change: change(""),
      });
  }
  return list;
}

async function play(page, seed, log) {
  const r = randomFrom(seed);
  const m = new Model(start(r));
  let destination = "US-NM";
  const url = address({ kind: m.kind, basic: m.basic, h: m.accepted });
  await page.goto("about:blank");
  await page.goto(url);
  await page.locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code").first().waitFor();
  await page.evaluate(() => {
    for (const details of document.querySelectorAll("#us-dependents details")) details.open = true;
  });
  const locate = ({ id, name, beside, remove }) =>
    remove
      ? page.locator(".us-care-head button").nth(remove - 1)
      : id
        ? page.locator(`#${id}`)
        : name
          ? page.getByRole("button", { name, exact: true })
          : page.locator(".us-topic-row", { has: page.locator(`#${beside}`) }).locator(".linkbtn");
  // A reply can move the page between looking a control up and pressing it. Someone watching the page would wait too.
  const settled = () =>
    page.waitForFunction(() => document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)"));
  const cardFor = ({ id, beside }) => {
    const key = id ?? beside ?? "";
    if (/^us-(age-1|ssn-)/.test(key)) return "household";
    if (/^us-(wages|filing|age-2|home|destination|region-plot|undo|cards)/.test(key)) return;
    if (/topic-(premium|annualMortgage)/.test(key)) return "deductions";
    if (/topic-annualTaxable/.test(key)) return "spending";
    if (/topic-(annualProperty|nmComparison|homeValue)/.test(key)) return "home";
    return "children";
  };
  const place = async (control, block = r.pick(["center", "nearest"])) => {
    await settled();
    const target = cardFor(control);
    if (target && !(await locate(control).isVisible()) && !m.refused) {
      if (m.open && !(await page.locator(`#us-cards [data-card="${target}"][aria-expanded=true]`).count())) {
        await page
          .locator("#us-pay-card .us-label")
          .first()
          .click({ position: { x: 1, y: 1 } });
        m.finish();
        await check("finish before changing card", 1);
      }
      if (!m.refused) await card(page, target);
      await settled();
    }
    return locate(control).evaluate((el, block) => {
      const details = el.closest("details");
      if (details) details.open = true;
      el.scrollIntoView({ block });
      // Chromium scrolls the page while a button is held within 20 px of the window's edge. A slow drag there would
      // select something else (seed 5 on a busy machine), so every press stays at least 40 px away.
      const { top, bottom } = el.getBoundingClientRect();
      window.scrollBy(0, Math.min(0, top - 40) + Math.max(0, bottom + 40 - innerHeight));
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }, block);
  };

  async function check(did, writes) {
    const now = await page.evaluate(() => {
      const value = el => (el.type === "checkbox" ? el.checked : el.value);
      const boxes = document.querySelectorAll("[form=us-form][name], #us-topics :is(input, select)");
      const { writes } = window;
      window.writes = { save: 0, link: 0 };
      return {
        selected: document.querySelector("#us-cards [aria-expanded=true]")?.dataset.card,
        writes,
        saved: JSON.parse(localStorage.getItem("taxcmp-us")).scenario,
        link: JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")),
        error: document.getElementById("us-form-error")?.textContent,
        page: Object.fromEntries(Array.from(boxes, el => [el.id, value(el)])),
      };
    });
    const want = sorted(plain(m.accepted, m.kind));
    for (const where of ["saved", "link"])
      assert.equal(
        sorted(modelOf(now[where], m.kind)),
        want,
        `${did}: the ${where === "link" ? "link" : "device save"}`,
      );
    assert.equal(now.error !== undefined, m.refused, `${did}: ${now.error ?? "no error"}`);
    if (writes !== undefined)
      assert.ok(
        now.writes.save <= writes && now.writes.link <= writes,
        `${did}: ${now.writes.save} saves, ${now.writes.link} link updates`,
      );
    const all = controls(m);
    const ids = all.flatMap(c => (c.id ? [c.id] : []));
    // Children has one unused row per child only while New Mexico is in the comparison.
    if (m.kind !== "care" && now.selected === "children")
      for (const [i] of m.shown.kids.entries()) {
        for (const part of ["Days", "Fee"]) {
          const id = `us-topic-nm${part}-${i + 1}-1`;
          assert.equal(now.page[id], destination === "US-NM" ? "" : undefined, `${did}: ${id} for ${destination}`);
          ids.push(id);
        }
      }
    for (const { id, now: value } of all) {
      if (!id || id === m.open?.id || (id.startsWith("us-topic-") && value === undefined)) continue;
      if (id.startsWith("us-topic-") && cardFor({ id }) !== now.selected) continue;
      const text = value === undefined || Number.isNaN(value) ? "" : value;
      const got = typeof now.page[id] === "string" ? now.page[id].replace(/,/g, "") : now.page[id];
      if (!Number.isNaN(value))
        assert.equal(got, typeof text === "boolean" ? text : String(text), `${did}: ${id} on the page`);
    }
    if (m.open) assert.equal(now.page[m.open.id], m.open.text, `${did}: the open box ${m.open.id}`);
    const extra = Object.keys(now.page).filter(
      id => /care-|nmDays|nmFee|^us-(age|dependent-age)/.test(id) && !ids.includes(id),
    );
    if (!m.refused && !m.basic)
      assert.deepEqual(
        extra.filter(id => id !== "us-topic-care-excluded"),
        [],
        `${did}: extra boxes`,
      );
  }

  /** A press lands on its control, and only then the box it left counts. */
  function land(control) {
    if (m.open?.id !== control.id || !control.id) m.finish();
    if (!m.refused) m.blanks++;
    return !m.locks(control) && control.there(m.shown);
  }
  const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
  async function type(control, value, { how = r.pick(["keys", "drag", "triple"]) } = {}) {
    log.push(`type ${JSON.stringify(value)} in ${control.id} (${how})`);
    const box = await place(control);
    const [x, y] = middle(box);
    if (how === "drag") {
      await page.mouse.move(box.x + Math.min(120, box.width - 24), y);
      await page.mouse.down();
      await page.mouse.move(box.x + 1, y, { steps: 3 });
      await page.mouse.up();
    } else await page.mouse.click(Math.min(x, box.x + 60), y, { clickCount: how === "triple" ? 3 : 1 });
    if (how === "keys") await page.keyboard.press("ControlOrMeta+a");
    const there = land(control);
    if (!there) return check(log.at(-1), 1);
    if (value === "") await page.keyboard.press("Backspace");
    else await page.keyboard.type(value);
    // The box may have a new number now that another one counted.
    const id = await page.evaluate(() => document.activeElement.id);
    m.open = { ...control, id, text: value };
    const again = controls(m, false).find(c => c.id === id);
    assert.ok(again && String(again.change("7")) === String(control.change("7")), `${log.at(-1)}: went to ${id}`);
    const [a, b] = [structuredClone(m.accepted), structuredClone(m.accepted)];
    again.change("7")(a);
    control.change("7")(b);
    const keyless = h => JSON.stringify(h).replace(/"key":"[^"]*"/g, "");
    assert.equal(keyless(a), keyless(b), `${log.at(-1)}: went to ${id}`);
    await check(log.at(-1), 1);
  }
  async function arrow(control) {
    const up = r.chance(0.5);
    const times = r.pick([1, 1, 2, 3]);
    log.push(`${control.id} arrow ${up ? "up" : "down"} × ${times}`);
    const locked = m.locks(control);
    const box = await place(control);
    const { clear } = await locate(control).evaluate(el => {
      const css = getComputedStyle(el);
      return { clear: Number.parseFloat(css.paddingRight) + Number.parseFloat(css.borderRightWidth) };
    });
    const at = [box.x + box.width - clear - 5, box.y + box.height / 2 + (up ? -5 : 5)];
    await page.mouse.click(...at, { clickCount: times });
    const from = m.open?.id === control.id ? Number(m.open.text) : control.now;
    if (land(control)) {
      // The press that unlocks a number box only puts the visitor in it.
      const moves = locked ? times - 1 : times;
      const to = Math.max(0, Math.min(control.max, from + (up ? moves : -moves)));
      if (to !== from || m.open?.id === control.id) m.open = { ...control, text: String(to) };
    }
    await check(log.at(-1), 1);
  }
  async function press(control, times = 1, writes = times) {
    // A new statement has no Reset button until its second box counts.
    if (control.statement && !control.there(m.accepted)) {
      assert.ok(m.open && !(await locate(control).isVisible()));
      await page.keyboard.press("Enter");
      m.finish();
      await check("Enter before Reset", 1);
      assert.ok(await locate(control).isVisible());
    }
    log.push(`${times > 1 ? "double click" : "click"} ${control.id ?? control.name ?? `Clear ${control.beside}`}`);
    const box = await place(control);
    await page.mouse.click(...middle(box), { clickCount: times });
    const there = land(control);
    if (control.kind === "check") {
      // Even a double click that leaves the original value makes a credit answer explicit.
      if (there) m.apply(control.change(times === 1 ? !control.now : control.now), control.group);
    } else if (there) m.apply(control.change, control.group);
    if (!m.refused) m.blanks++;
    if (writes) await check(log.at(-1), writes);
  }
  async function choose(control) {
    log.push(`open ${control.id}`);
    const box = await place(control);
    await page.mouse.click(...middle(box));
    const there = land(control);
    if (!there) return check(log.at(-1), 1);
    await check(log.at(-1), 1);
    const value = r.pick(control.options(m.accepted));
    log.push(`choose ${value} in it`);
    const chosen = await page.evaluate(() => document.activeElement.id);
    assert.ok(
      chosen && (await page.locator(`#${chosen}`).evaluate(el => el.matches("select:open"))),
      `${log.at(-2)}: no open list`,
    );
    await page.locator(`#${chosen}`).selectOption(value);
    // A headless list has no other way to close.
    await page.evaluate(() => {
      const list = document.activeElement;
      list.blur();
      list.focus();
    });
    m.apply(control.change(value), control.group);
    await check(log.at(-1), 1);
  }
  async function undo() {
    log.push("Undo");
    await page.mouse.click(...middle(await place({ id: "us-undo" })));
    m.undo();
    await check("Undo", 0);
  }

  await page.evaluate(() => {
    window.writes = { save: 0, link: 0 };
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key === "taxcmp-us") window.writes.save++;
      setItem.call(this, key, value);
    };
    const { replaceState } = history;
    history.replaceState = (...args) => {
      window.writes.link++;
      replaceState.apply(history, args);
    };
  });

  /** With a statement's box open and the household refused until it counts, press something else. */
  async function pressAnother(days, fee) {
    const rest = controls(m, false).filter(
      c => !c.half && c.id !== days && c.id !== fee && !c.name?.endsWith(`days ${days.split("-").at(-1)}`),
    );
    const statements = rest.filter(c => c.statement || /nmDays|nmFee/.test(c.id ?? ""));
    const lists = rest.filter(c => c.kind === "list");
    const some = r.pick([statements, statements, lists, rest]);
    const other = r.pick(some.length ? some : rest);
    if (other.kind === "list") await choose(other);
    else if (other.kind === "button" || other.kind === "check") await press(other, r.pick([1, 2]));
    else if (other.kind === "number") await arrow(other);
    else await type(other, r.pick(other.values));
  }

  const steps = r.int(3, 6);
  for (let step = 0; step < steps; step++) {
    const all = controls(m);
    const boxes = all.filter(c => (c.kind === "text" && !c.half) || c.kind === "number");
    if (m.refused) {
      // Only what is missing or wrong can be corrected next, or a control that has nothing to do with it.
      const wrong = boxes.find(c => c.id !== m.open?.id && !Number.isSafeInteger(c.now));
      const { kids, care } = m.shown;
      const aged = care.findIndex(p => ![0, 1].includes(kids.find(kid => kid.id === p.id)?.age - p.age));
      if (r.chance(0.25)) await undo();
      else if (!wrong && !m.open && aged >= 0) {
        // The two ages are finished together.
        const age = controls(m, false).find(c => c.id === `us-topic-care-age-${aged + 1}`);
        await type(age, age.values[0]);
      } else if (wrong) await type(wrong, r.pick(wrong.values));
      else if (m.open) {
        await page.keyboard.press("Enter");
        log.push("Enter");
        m.finish();
        await check("Enter", 1);
      } else break;
      continue;
    }
    const clear = r.chance(0.3) ? all.find(c => c.statement) : undefined;
    if (m.basic) {
      const n = r.int(1, m.accepted.care.length || 1);
      const person = m.accepted.care[n - 1];
      if (step === 0) {
        await more(page);
        await type(
          all.find(c => c.id === "us-wages-1"),
          "45300",
        );
        continue;
      }
      await page.locator(`label[for="us-topic-care-expenses-${n}"]`).click();
      m.finish();
      const at = m.accepted.care.findIndex(p => p.id === person.id);
      if (at < 0) break;
      m.basic = false;
      await check(log.at(-1), 1);
      const focused = await page.evaluate(() => document.activeElement.id);
      assert.equal(focused, `us-topic-care-expenses-${at + 1}`, log.at(-1));
      continue;
    }
    if (clear && !m.open && m.accepted.days[clear.statement[0]].length > 1) {
      // Blank a statement, so that the ones below it move up when the second box counts.
      const [, , n, row] = clear.statement;
      const [days, fee] = ["nmDays", "nmFee"].map(name => `us-topic-${name}-${n}-${row}`);
      log.push(`blank ${days}, Tab, blank ${fee}`);
      await page.locator(`#${days}`).fill("");
      await page.keyboard.press("Tab");
      await page.locator(`#${fee}`).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Backspace");
      const now = controls(m);
      const first = now.find(c => c.id === days);
      m.apply(first.change(""), first.group);
      // While it is half blank the whole household is refused, but its rows keep their places.
      m.open = { ...now.find(c => c.id === fee), text: "" };
      await page.evaluate(() => {
        window.writes = { save: 0, link: 0 };
      });
      await pressAnother(days, fee);
      continue;
    }
    const blanks = all.filter(c => c.half && c.id?.includes("nmDays"));
    if (blanks.length && r.chance(0.2)) {
      // A new statement counts once its second box does.
      const days = r.pick(blanks);
      const fee = all.find(c => c.id === days.id.replace("nmDays", "nmFee"));
      await type(days, r.pick(days.values));
      if (m.open?.id !== days.id) continue;
      await type(fee, r.pick(fee.values));
      if (r.chance(0.7)) await pressAnother(days.id, fee.id);
      continue;
    }
    const kind = r.pick([
      "type",
      "type",
      "people",
      "arrow",
      "arrow",
      "check",
      "list",
      "button",
      "button",
      "quick",
      "wait",
    ]);
    const of = k => all.filter(c => c.kind === k);
    if (kind === "type") {
      const box = r.pick(boxes);
      await type(box, box.id === "us-wages-1" && r.chance(0.15) ? "52,00" : r.pick(box.values));
    } else if (kind === "people") {
      const size = m.shown.kids.length;
      const join = !size || (size < maxKids && r.chance(0.5));
      log.push(join ? "add child" : `remove child ${size}`);
      const button = join ? addChild(page) : removeChild(page, size);
      await button.click();
      m.finish();
      if (!m.refused) {
        const next = size + (join ? 1 : -1);
        if (join) {
          assert.equal(await page.locator(`#us-dependent-age-${next}`).inputValue(), "");
          await page.locator(`#us-dependent-age-${next}`).fill("5");
          await page.keyboard.press("Tab");
        }
        m.apply(h => {
          setCount(h, next);
          if (join) h.kids.at(-1).age = 5;
        }, "people");
      }
      await check(log.at(-1), 2);
    } else if (kind === "arrow" && of("number").length) await arrow(r.pick(of("number")));
    else if (kind === "check") {
      await press(r.pick(of("check")), r.pick([1, 1, 2]));
    } else if (kind === "list" && of("list").length)
      await choose(
        r.pick(
          r.chance(0.7) && all.some(c => c.id?.includes("care-person"))
            ? of("list").filter(c => c.id.includes("care-person"))
            : of("list"),
        ),
      );
    else if (kind === "button" && of("button").length) {
      await press(r.pick(of("button")), r.pick([1, 1, 2]));
    } else if (kind === "quick") {
      // Two clicks without waiting for the page in between.
      await press(r.pick(of("check")), 1, 0);
      await press(r.pick(controls(m).filter(c => c.kind === "check")), 1, 2);
    } else if (kind === "wait") {
      await page.waitForTimeout(r.pick([20, 60, 300]));
      log.push("wait");
      await check("wait");
    }
  }
  if (!m.refused && r.chance(0.3)) {
    // These change what the page shows. After a move the old home's bill no longer applies.
    const [name, value] = r.pick([["region"], ["destination", "US-NY"], ["home", "US-TX"]]);
    log.push(`${name} ${value ?? "Northeast"}`);
    const control = name === "region" ? { id: "us-region-plot [data-state=US-NY]" } : { id: `us-${name}` };
    const box = await place(control);
    await page.mouse.click(...middle(box));
    m.finish();
    m.basic = true;
    if (!m.refused) {
      if (value) {
        await check(log.at(-1), 1);
        await page.locator("select:focus").selectOption(value);
      }
      if (name === "home") m.apply(h => Object.assign(h.fields, { annualPropertyBill: undefined }));
      else {
        destination = "US-NY";
        assert.equal(await page.inputValue("#us-destination"), destination, "immediate comparison");
        // The chart marks the comparison when the worker returns its totals.
        await settled();
      }
      const now = await locate(control).evaluate(el =>
        el.closest("#us-region-plot") ? el.classList.contains("is-dest") : el.value,
      );
      assert.equal(now, value ?? true, `${log.at(-1)} on the page`);
    }
    await check(log.at(-1), 1);
  }
  const total = async () => {
    await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
    return page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
  };
  if (m.open) {
    log.push("click the heading");
    await page.locator("#us-pay-card .us-pay-grid").scrollIntoViewIfNeeded();
    await page
      .locator("#us-pay-card .us-pay-grid")
      .evaluate(el => el.getBoundingClientRect().toJSON())
      .then(({ x, y }) => page.mouse.click(x + 5, y + 5));
    m.finish();
    await check("click the heading", 1);
  }
  const before = await total();
  log.push("reload");
  await page.reload();
  const after = await total();
  assert.equal(after, before, "the total after a reload");
  // What was refused is still there, and can still be undone.
  await check("reload");
  if (!m.refused) return;
  await undo();
  assert.equal(await total(), before, "the total after Undo");
}

const failed = [];
const browser = await chromium.launch();
try {
  await Promise.all(
    [375, 1280].map(async width => {
      const { page, errors, close } = await openPage(browser, { width, height: 800, html });
      page.setDefaultTimeout(10_000);
      for (let seed = Number(first) + (width === 1280 ? 1 : 0); seed < Number(first) + Number(sequences); seed += 2) {
        const log = [];
        try {
          await play(page, seed, log);
          assert.deepEqual(errors.splice(0), []);
        } catch (error) {
          errors.length = 0;
          failed.push(
            `Seed ${seed} (${width} px): ${error.message.split("\n").slice(0, 6).join("\n    ")}\n    ${log.join("; ")}`,
          );
        }
      }
      await close();
    }),
  );
} finally {
  await browser.close();
}
for (const failure of failed) console.error(`FAILED ${failure}`);
assert.equal(failed.length, 0, `${failed.length} of ${sequences} random mouse sequences failed`);
console.log(`${sequences} random mouse sequences matched the model, their links and a reload at 375 and 1280 px.`);
