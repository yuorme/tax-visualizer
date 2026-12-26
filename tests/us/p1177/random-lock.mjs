// Standalone offline browser check after npm run build. Each seed plays a random order of typing, Tab, Enter, clicks,
// number arrows, taps, collapsing, Undo, Copy, reloads, Back, Canada and a second tab on one household. The model below
// follows section 2 of docs/us-ui-plan.md: an answer counts when its box is left and its whole group is valid, one
// unfinished group locks the rest, a new person is nobody who left, and a reload changes nothing. After every step the
// total, the device save and the link must be those of the last finished household, whose total is looked up by opening
// a link that the model writes itself.
// Arguments: first seed, sequences, another build's path, and the path of a build to look the totals up in. CI plays
// seeds 1-20. After changing the lock, reloads or identities play more by hand: random-lock.mjs 1 320 (12 minutes).
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { addChild, card, removeChild } from "../../e2e/helpers/finish-edits.mjs";
import { BUILT_HTML, openPage, PAGE_URL, readBuild, serveBuild } from "../../e2e/page.mjs";

const [first = "1", sequences = "20", path, reference] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;
const referenceHtml = reference ? readBuild(reference) : html;

function randomFrom(seed) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (low, high) => low + Math.floor(random() * (high - low + 1));
  return { int, pick: list => list[int(0, list.length - 1)], chance: p => random() < p };
}

const joint = "married-filing-jointly";
const flags = ["eitcQualifyingChild", "childTaxCreditQualifyingChild"];
const newAdult = () => ({ wages: "", age: "", ssn: true });
const newKid = () => ({ age: "", months: "12", eligibleSsn: true });
const linkedKid = () => ({ ...newKid(), otherDependentCreditEligible: false });
// Only direct children, no students or disability. Schedule 8812 and Publication 596 Rule 8.
function answers(kid, adults) {
  const age = whole(kid.age, 120) ? Number(kid.age) : NaN;
  const home = age === 0 || (whole(kid.months, 12) && Number(kid.months) >= 7);
  const child = home && age <= 18 && adults.some(a => Number(a.age) > age);
  const ctc = child && kid.eligibleSsn && age <= 16;
  return {
    childTaxCreditQualifyingChild: ctc,
    otherDependentCreditEligible: Number.isInteger(age) && home && !ctc,
    eitcQualifyingChild: child,
    ...kid,
  };
}

const answered = h => h.kids.map(kid => answers(kid, h.adults));

/** Every household's answers are kept as the text of their boxes. */
const kinds = {
  "Social Security": () => ({
    home: "US-NV",
    topic: "Retirement",
    filing: "single",
    adults: [{ id: "adult-1", wages: "54000", age: "68", ssn: true }],
    kids: [],
    benefits: { gross: "30000", taxable: "25500" },
  }),
  certificate: () => ({
    home: "US-NE",
    topic: "Dependent care",
    filing: "head-of-household",
    adults: [{ id: "adult-1", wages: "18000", age: "40", ssn: true }],
    kids: [
      { id: "dependent-1", ...linkedKid(), age: "5", eitcQualifyingChild: true, childTaxCreditQualifyingChild: true },
    ],
    certified: ["dependent-1"],
  }),
  spouse: () => ({
    home: "US-HI",
    topic: "Household",
    filing: joint,
    adults: [
      { id: "adult-1", wages: "50000", age: "35", ssn: true },
      { id: "adult-2", wages: "50000", age: "35", ssn: true, disabled: "true" },
    ],
    kids: [],
  }),
  "Schedule ELC": () => ({
    home: "US-DC",
    topic: "Dependent care",
    filing: "head-of-household",
    adults: [{ id: "adult-1", wages: "40000", age: "35", ssn: true }],
    kids: [
      { id: "dependent-1", ...linkedKid(), age: "2", eitcQualifyingChild: true, childTaxCreditQualifyingChild: true },
    ],
    schedules: {},
  }),
  parcel: () => ({
    home: "US-NH",
    topic: "Home",
    filing: "single",
    adults: [{ id: "adult-1", wages: "20000", age: "40", ssn: true }],
    kids: [],
    share: "100",
  }),
  care: () => ({
    home: "US-TX",
    topic: "Dependent care",
    filing: "head-of-household",
    adults: [{ id: "adult-1", wages: "60000", age: "33", ssn: true }],
    kids: [
      { id: "dependent-1", ...linkedKid(), age: "8", eitcQualifyingChild: true, childTaxCreditQualifyingChild: true },
      { id: "dependent-2", ...linkedKid(), age: "12", eitcQualifyingChild: true, childTaxCreditQualifyingChild: true },
    ],
    care: { "dependent-1": { age: "8", paid: "3000" }, "dependent-2": { age: "12", paid: "2500" } },
  }),
  "rent payers": () => ({
    home: "US-DC",
    topic: "Home",
    filing: joint,
    adults: [
      { id: "adult-1", wages: "24500", age: "70", ssn: true },
      { id: "adult-2", wages: "24900", age: "69", ssn: true },
    ],
    kids: [],
    payers: { eligible: ["adult-1", "adult-2"], share: { id: "adult-1", monthly: "175" } },
  }),
};
/** Links and saves can hold any text as an id. Two of three households have such people. */
const otherIds = [
  {},
  { "adult-1": "1", "adult-2": "single", "dependent-1": "kid a", "dependent-2": "kid b" },
  { "adult-2": "adult-9007199254740991", "dependent-1": "annualTaxableSpending", "dependent-2": "0" },
];
const household = (kind, variant) =>
  JSON.parse(JSON.stringify(kinds[kind]()), (_, value) => {
    const rename = text => otherIds[variant][text] ?? text;
    if (typeof value === "string") return rename(value);
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [rename(key), item]));
  });

function address(h) {
  const care = h.kids.filter(({ id }) => h.care?.[id]);
  const draft = {
    home: h.home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    ...(h.payers && {
      tenure: "renter",
      housingSubsidyStatus: "unsubsidized",
      household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
      homeOverrides: { home: "US-DC", year: 2026, dcScheduleH: claimOf(h.payers) },
    }),
    ...(h.share !== undefined && {
      nhHomesteadRelief: { assessedValueAfterExemptions: 200000, qualifyingHomesteadPercent: Number(h.share) },
    }),
    ...(h.home === "US-NE" && {
      homeOverrides: { home: "US-NE", year: 2026, annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
    }),
    filingUnit: {
      filingStatus: h.filing,
      eligibleForFilingStatus: true,
      adults: h.adults.map(({ id, wages, age, ssn, disabled }, i) => ({
        id,
        age: Number(age),
        eligibleSsn: ssn,
        grossAnnualWages: Number(wages),
        ...(i === 0 && { annualHealthPremium: 0 }),
        ...(disabled && { hiDisability: disabled === "true" }),
        ...(h.benefits &&
          (h.benefits.taxable === ""
            ? { unfiledSocialSecurity: { gross: Number(h.benefits.gross) } }
            : {
                socialSecurityBenefits: {
                  gross: Number(h.benefits.gross),
                  taxable: Number(h.benefits.taxable),
                  ...(h.benefits.edited && { nontaxable: Number(h.benefits.gross) - Number(h.benefits.taxable) }),
                },
              })),
      })),
      dependents: answered(h).map(({ id, age, months, ...kid }) => ({
        id,
        age: Number(age),
        monthsInHome: Number(months),
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        ...kid,
        ...(h.schedules?.[id] && { dcChildCare: scheduleOf(h.schedules[id]) }),
      })),
      ...(h.home === "US-NE" && { neForm7203ReservedAmount: 737 }),
      ...(h.certified && { neForm7203CertifiedChildIds: h.certified }),
      ...(care.length && {
        dependentCare: {
          persons: care.map(({ id }) => ({
            personId: id,
            ageAtCare: Number(h.care[id].age),
            netExpenses: Number(h.care[id].paid),
          })),
        },
      }),
    },
  };
  const topics = { topic: h.topic, advanced: [h.topic], units: "us" };
  return `${PAGE_URL}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(draft), topics: JSON.stringify(topics) })}`;
}
const scheduleOf = ({ birth, subsidy, claimant, mode, month, paid, facility }) => ({
  birthMonth: Number(birth),
  receivedDistrictSubsidy: subsidy === "true",
  claimedByAnotherTaxpayer: claimant === "true",
  ...(mode && {
    payments:
      mode === "none"
        ? []
        : [{ serviceMonth: Number(month), qualifiedDcFacility: facility === "true", amountPaid: Number(paid) }],
  }),
});
const claimOf = ({ claimant, eligible, share }) => ({
  ...(claimant && { claimantId: claimant }),
  ...(eligible && { eligibleClaimantIds: eligible }),
  ...(share && { rentShare: { id: share.id, monthly: Number(share.monthly) } }),
});
/** What a link or device save says, in the same words whoever wrote it. */
function facts(s) {
  const { filingUnit: u } = s;
  return JSON.parse(
    JSON.stringify({
      home: s.home,
      filing: u.filingStatus,
      adults: u.adults.map(a => [
        a.id,
        a.grossAnnualWages,
        a.age,
        a.eligibleSsn,
        a.hiDisability ?? null,
        a.socialSecurityBenefits ?? null,
        a.unfiledSocialSecurity ?? null,
      ]),
      kids: u.dependents.map(d => [
        d.id,
        d.age,
        d.monthsInHome,
        d.eligibleSsn,
        ...flags.map(f => d[f]),
        d.dcChildCare ?? null,
      ]),
      certified: u.neForm7203CertifiedChildIds ?? null,
      care: (u.dependentCare?.persons ?? []).map(p => [p.personId, p.ageAtCare, p.netExpenses]),
      share: s.nhHomesteadRelief?.qualifyingHomesteadPercent ?? null,
      payers: {
        claimant: s.homeOverrides?.dcScheduleH?.claimantId ?? null,
        eligible: s.homeOverrides?.dcScheduleH?.eligibleClaimantIds ?? null,
        share: s.homeOverrides?.dcScheduleH?.rentShare ?? null,
      },
    }),
  );
}
const draftIn = url => JSON.parse(new URLSearchParams(new URL(url).hash.slice(1)).get("draft"));

const whole = (text, max = 1e9) => /^(\d+|\d{1,3}(,\d{3})+)$/.test(text) && Number(text.replaceAll(",", "")) <= max;
const plain = text => (typeof text === "string" ? text.replaceAll(",", "") : text);

class Model {
  constructor(household) {
    this.done = household;
    this.work = structuredClone(household);
    /** Groups that hold something unfinished. */
    this.groups = new Set();
    this.refused = false;
    /** The box that is being typed in. */
    this.typing = undefined;
    /** Everybody who was ever in a finished household. */
    this.used = new Set([...household.adults, ...household.kids].map(p => p.id));
  }
  valid() {
    const { adults, kids, benefits, share, care = {}, schedule, split } = this.work;
    if (schedule || split !== undefined) return false;
    if (
      !adults.every(
        a => ((a.wages === "" && !a.id) || whole(a.wages)) && ((a.age === "" && !a.id) || whole(a.age, 120)),
      )
    )
      return false;
    if (!kids.every(k => ((k.age === "" && !k.id) || whole(k.age, 120)) && whole(k.months, 12))) return false;
    if (benefits) {
      const { gross, taxable } = benefits;
      if (!whole(gross)) return false;
      if (taxable !== "" && (!whole(taxable) || Number(plain(taxable)) > 0.85 * Number(plain(gross)))) return false;
    }
    if (share !== undefined && !whole(share, 100)) return false;
    return kids.every(({ id, age }) => {
      const mine = care[id];
      return (
        !mine ||
        (whole(mine.age, 120) &&
          whole(mine.paid) &&
          Number(age) - Number(mine.age) >= 0 &&
          Number(age) - Number(mine.age) <= 1)
      );
    });
  }
  /** One control is left with a new answer. */
  finish({ id }, value) {
    const control = controls(this).find(c => c.id === id);
    if (!control) return;
    this.groups.add(control.group);
    control.set(value);
    this.refused = !this.valid();
    if (this.refused) return;
    for (const list of ["adults", "kids"])
      for (const person of this.work[list])
        for (const part of ["wages", "age", "months"]) if (part in person) person[part] = plain(person[part]);
    if (this.work.benefits)
      for (const part of ["gross", "taxable"]) this.work.benefits[part] = plain(this.work.benefits[part]);
    const before = this.done;
    this.done = structuredClone(this.work);
    this.done.kids = this.done.kids.filter(k => k.id || k.age !== "");
    if (this.done.adults.some(a => !a.id && (a.age === "" || a.wages === ""))) {
      this.done.adults.pop();
      this.done.filing = before.filing;
    }
    this.groups.clear();
  }
  leave() {
    const box = this.typing;
    this.typing = undefined;
    if (box) this.finish(box.control, box.text);
  }
  /** The controls after the box that is being typed in has been left. */
  left() {
    const after = Object.assign(new Model(this.done), { ...this, work: structuredClone(this.work) });
    after.groups = new Set(this.groups);
    after.leave();
    return controls(after);
  }
  undo() {
    this.typing = undefined;
    this.refused = false;
    this.groups.clear();
    const joining = this.work;
    this.work = structuredClone(this.done);
    for (const list of ["kids", "adults"])
      for (const p of joining[list])
        if (!p.id && !this.work[list].some(other => !other.id))
          this.work[list].push(list === "kids" ? newKid() : newAdult());
  }
  locks = control => this.refused && !this.groups.has(control.group);
  resize(list, size, create) {
    for (const { id } of this.work[list].splice(size)) {
      if (!id) continue;
      const { work } = this;
      delete work.care?.[id];
      delete work.schedules?.[id];
      if (work.certified?.includes(id)) {
        work.certified = work.certified.filter(other => other !== id);
        if (!work.certified.length) delete work.certified;
      }
      // The list of payers and the claimant go on naming whoever left, so that the page asks again.
      if (work.payers?.share?.id === id) delete work.payers.share;
      // Without a child nobody has answered the certificate question, not even with No.
      if (!work.kids.length) delete work.certified;
    }
    while (this.work[list].length < size) this.work[list].push(create());
  }
}

/** Every control that the sequence can use, as the plan groups them. `kind` says how a visitor changes it. */
function controls(m) {
  const { work } = m;
  const list = [];
  const add = (id, kind, group, now, values, set, more) =>
    list.push({ id: `us-${id}`, kind, group, now, values, set, ...more });
  const low = work.home === "US-NH";
  work.adults.forEach((adult, i) => {
    const n = i + 1;
    const mine = part => (adult.id ? `${part} ${adult.id}` : "people");
    const wages = low ? ["15000", "24,000", "2,40", "x"] : ["41000", "52,500", "2,30", "oops", ""];
    add(`wages-${n}`, "text", mine("wages"), adult.wages, wages, v => (adult.wages = v));
    add(`age-${n}`, "number", mine("age"), adult.age, [String(30 + n), "44", ""], v => (adult.age = v), { max: 120 });
    add(`ssn-${n}`, "check", mine("ssn"), adult.ssn, [], v => (adult.ssn = v));
    if (work.home === "US-HI" && adult.id)
      add(
        `topic-hiDisability-${n}`,
        "list",
        mine("disability"),
        adult.disabled ?? "",
        ["true", "false"],
        v => (adult.disabled = v),
      );
  });
  // A new child may wait for an age. The form accepts everyone else in the meantime.
  if (work.kids.length && work.kids.at(-1).id) {
    add("people-remove", "button", "people", undefined, [], () => m.resize("kids", work.kids.length - 1, newKid));
  }
  if (
    !work.kids.length ||
    (work.kids.at(-1).id && work.kids.length < 3 && !["US-DC", "US-NH", "US-NV"].includes(work.home))
  ) {
    add("people-add", "button", "people", undefined, [], () => m.resize("kids", work.kids.length + 1, newKid));
  }
  add("filing", "list", "people", work.filing, ["single", "head-of-household", joint], v => {
    work.filing = v;
    m.resize("adults", v === joint ? 2 : 1, newAdult);
  });
  work.kids.forEach((kid, i) => {
    const n = i + 1;
    const mine = part => (kid.id ? `${part} ${kid.id}` : "people");
    const ages = ["0", "2", "3", "4", "8", "12", "13"];
    add(`dependent-age-${n}`, "number", mine("ages"), kid.age, ages, v => (kid.age = v), { max: 120 });
    add(`months-${n}`, "number", mine("months"), kid.months, ["5", "6", "7", "11", "13"], v => (kid.months = v), {
      max: 12,
      section: n,
    });
    add(`eligibleSsn-${n}`, "check", mine("ssn"), kid.eligibleSsn, [], v => (kid.eligibleSsn = v), { section: n });
    for (const flag of flags)
      add(`${flag}-${n}`, "check", mine(flag), answers(kid, work.adults)[flag], [], v => (kid[flag] = v), {
        section: n,
      });
    if (work.home === "US-NE" && kid.id)
      add(
        `topic-neCertified-${n}`,
        "list",
        mine("certified"),
        work.certified ? (work.certified.includes(kid.id) ? "yes" : "no") : "",
        ["yes", "no"],
        v => {
          const others = (work.certified ?? []).filter(id => id !== kid.id);
          work.certified = v === "yes" ? [...others, kid.id] : others;
        },
      );
  });
  if (work.benefits)
    for (const [part, values] of [
      ["gross", ["30000", "24000", "26000", "x"]],
      ["taxable", ["25500", "20000", "29500", "5000", ""]],
    ])
      add(
        `topic-socialSecurity${part === "gross" ? "Gross" : "Taxable"}-1`,
        "text",
        "benefits",
        work.benefits[part],
        values,
        v => {
          work.benefits[part] = v;
          work.benefits.edited = true;
        },
      );
  if (work.share !== undefined)
    add("topic-nhDp8Share", "text", "parcel", work.share, ["180", "656", "50", "75"], v => (work.share = v));
  work.kids
    .filter(({ id }) => work.care?.[id])
    .forEach(({ id }, i) => {
      const mine = work.care[id];
      add(`topic-care-age-${i + 1}`, "text", `ages ${id}`, mine.age, ["4", "7", "8", "12"], v => (mine.age = v));
      add(
        `topic-care-expenses-${i + 1}`,
        "text",
        `ages ${id}`,
        mine.paid,
        ["1000", "2750", "-3", ""],
        v => (mine.paid = v),
      );
    });
  if (work.payers) {
    // Whoever is choosing sees the finished household's people.
    const { adults, payers } = m.done;
    const known = id => adults.some(a => a.id === id);
    const people = adults.map(a => `adult:${a.id}`);
    const { claimant, eligible, share } = payers;
    add(
      "topic-dcClaimant",
      "list",
      "claimant",
      claimant ? (known(claimant) ? `adult:${claimant}` : "saved") : "",
      ["", ...people],
      v => {
        delete work.payers.claimant;
        if (v) work.payers.claimant = v.slice(6);
      },
    );
    const all = eligible?.length > 1 ? "all" : eligible?.length ? `adult:${eligible[0]}` : "none";
    add(
      "topic-dcEligible",
      "list",
      "payers",
      eligible ? (eligible.every(known) ? all : "saved") : "",
      ["", "none", ...people, ...(adults.length > 1 ? ["all", "all"] : [])],
      v => {
        if (v !== "all") delete work.payers.share;
        delete work.payers.eligible;
        if (v) work.payers.eligible = v === "none" ? [] : v === "all" ? work.adults.map(a => a.id) : [v.slice(6)];
      },
    );
    if (eligible?.length === 2 && adults.length === 2)
      add("topic-dcRentShare", "text", "split", work.split ?? share?.monthly ?? "", ["175", "900", "x", ""], v => {
        delete work.split;
        const { id } = adults[adults.findIndex(a => a.id === share?.id) === 1 ? 1 : 0];
        if (v && !whole(v)) work.split = v;
        else if (v) work.payers.share = { id, monthly: v };
        else delete work.payers.share;
      });
  }
  if (work.home === "US-DC" && work.schedules)
    answered(m.done).forEach(({ id, age, childTaxCreditQualifyingChild }, i) => {
      if (Number(age) > 3 || !childTaxCreditQualifyingChild || !work.kids.some(kid => kid.id === id)) return;
      const blank = { birth: "", subsidy: "", claimant: "", mode: "" };
      const saved = work.schedules[id] ?? blank;
      const text = work.schedule?.id === id ? work.schedule.text : saved;
      const part = (name, at, values, kind = "list") =>
        add(`dc-care-${i + 1}-${at}`, kind, `schedule ${id}`, text[name] ?? "", values, v => {
          const next = { ...text, [name]: v };
          // Its payment row stays in the form when the choice moves on, but only counts for "itemize".
          const same = Object.keys({ ...next, ...saved }).every(key => (next[key] ?? "") === (saved[key] ?? ""));
          work.schedule = same ? undefined : { id, text: next };
        });
      part("birth", "birth", ["2", "9", "11"]);
      part("subsidy", "subsidy", ["true", "false"]);
      part("claimant", "claimant", ["true", "false"]);
      part("mode", "payments", ["none"]);
      const ready = text.birth && text.subsidy && text.claimant;
      add(`dc-care-${i + 1}-form button[type=submit]`, "button", `schedule ${id}`, undefined, [], () => {
        // The browser asks for what is missing before a form is applied.
        if (!ready) return;
        work.schedules[id] = text;
        delete work.schedule;
      });
    });
  return list;
}

async function play(page, seed, log, totalOf) {
  const r = randomFrom(seed);
  const names = Object.keys(kinds);
  const m = new Model(household(names[seed % names.length], Math.floor(seed / names.length) % otherIds.length));
  const start = address(m.done);
  await page.goto("about:blank");
  await page.goto(start);
  const settled = () =>
    page.waitForFunction(() => document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)"));
  await settled();
  /** The household that this device saved last, which another tab can write. */
  let device = m.done;
  /** A reload shows the notice for text that was only being typed. */
  let resumed = false;
  /** When the last press was. */
  let pressed = 0;
  const count = () =>
    page.evaluate(() => {
      window.writes = [0, 0];
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (key, value) {
        if (key === "taxcmp-us") window.writes[0]++;
        setItem.call(this, key, value);
      };
      const { replaceState } = history;
      history.replaceState = (...args) => {
        window.writes[1]++;
        replaceState.apply(history, args);
      };
      navigator.clipboard.writeText = async copied => {
        window.copied = copied;
      };
    });
  await count();

  /** Whoever joined has a number that nobody had before. */
  function meet(s) {
    for (const [mine, theirs] of [
      [m.done.adults, s.filingUnit.adults],
      [m.done.kids, s.filingUnit.dependents],
    ])
      mine.forEach((person, i) => {
        if (person.id || !theirs[i]) return;
        assert.ok(!m.used.has(theirs[i].id), `${log.at(-1)}: ${theirs[i].id} is someone who left`);
        person.id = theirs[i].id;
        m.used.add(person.id);
      });
    if (!m.refused)
      for (const list of ["adults", "kids"])
        m.done[list].forEach((p, i) => {
          m.work[list][i].id = p.id;
        });
  }

  async function check({ writes = 1 } = {}) {
    const did = log.at(-1);
    await settled();
    // Adding a child opens Children. Return to the scenario’s card to check the answers there too.
    if (!m.refused && !m.typing && did?.includes("us-people-add")) {
      await card(
        page,
        { Home: "home", Retirement: "retirement", "Dependent care": "children", Household: "household" }[m.work.topic],
      );
    }
    const now = await page.evaluate(() => {
      const { writes } = window;
      window.writes = [0, 0];
      const bar = document.querySelector("#us-unfinished");
      const undo = document.querySelector("#us-undo");
      const seen = el => !!el?.checkVisibility() && el.getBoundingClientRect().bottom <= innerHeight;
      return {
        writes,
        saved: JSON.parse(localStorage.getItem("taxcmp-us")).scenario,
        url: location.href,
        total: document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent,
        bar: !!bar,
        seen: seen(bar) && seen(undo),
        says: bar?.textContent.trim(),
        error: document.querySelector("#us-form-error")?.textContent,
        wide: document.documentElement.scrollWidth > innerWidth,
        page: Object.fromEntries(
          Array.from(document.querySelectorAll("[form=us-form][name], #us-topics :is(input, select, button)"), el => [
            el.id || (el.type === "submit" ? `${el.form.id} button[type=submit]` : ""),
            [el.type === "checkbox" ? el.checked : el.value, el.matches(":disabled")],
          ]),
        ),
      };
    });
    const link = draftIn(now.url);
    if (!m.refused) meet(link);
    const want = facts(draftIn(address(m.done)));
    assert.deepEqual(facts(link), want, `${did}: the link`);
    if (now.writes[0]) device = m.done;
    assert.ok(
      now.writes.every(n => n <= writes),
      `${did}: ${now.writes} writes`,
    );
    assert.deepEqual(facts(now.saved), facts(draftIn(address(device))), `${did}: the device save`);
    assert.equal(now.total, await totalOf(address(m.done)), `${did}: the total`);
    assert.equal(now.bar, m.refused || (resumed && !!m.typing), `${did}: the notice (${now.says}; ${now.error})`);
    if (now.bar) assert.ok(now.seen, `${did}: the notice and Undo are in sight`);
    assert.equal(now.error !== undefined, m.refused, `${did}: ${now.error}`);
    assert.equal(now.wide, false, `${did}: the page is too wide`);
    for (const c of controls(m)) {
      if (c.id === "us-people-add" || c.id === "us-people-remove") {
        const chip = box(c.id);
        assert.equal(await chip.count(), 1, `${did}: ${c.id} exists`);
        assert.equal(await chip.isDisabled(), m.locks(c), `${did}: ${c.id} lock`);
        continue;
      }
      const [value, locked] = now.page[c.id] ?? assert.fail(`${did}: ${c.id} is missing`);
      const text = m.typing?.control.id === c.id ? m.typing.text : c.now;
      if (text !== undefined) assert.equal(plain(value), plain(text), `${did}: ${c.id}`);
      assert.equal(locked, m.locks(c), `${did}: ${c.id} is ${locked ? "locked" : "open"}`);
    }
  }

  const at = async (locator, where) => {
    await settled();
    return locator.evaluate((el, where) => {
      el.scrollIntoView({ block: "center" });
      const { x, y, width, height } = el.getBoundingClientRect();
      if (where === "start") return [x + Math.min(width / 2, 30), y + height / 2];
      if (!where) return [x + width / 2, y + height / 2];
      const css = getComputedStyle(el);
      const edge = Number.parseFloat(css.paddingRight) + Number.parseFloat(css.borderRightWidth);
      return [x + width - edge - 5, y + height / 2 + (where === "up" ? -5 : 5)];
    }, where);
  };
  /** Press a point with a mouse or a finger, which leaves the box that was being typed in. */
  async function press(locator, { where, touch = false, control } = {}) {
    const point = await at(locator, where);
    if (touch) {
      // Two quick taps in one place are a double tap, even if the page has scrolled in between.
      await page.waitForTimeout(Math.max(0, pressed + 600 - Date.now()));
      await page.touchscreen.tap(...point);
      // The click of a tap follows on its own.
      await page.waitForTimeout(60);
    } else {
      await page.mouse.click(...point);
      // The page saves once the click has landed. The click can come after the mouse is up.
      await page.waitForTimeout(30);
    }
    pressed = Date.now();
    if (control && m.typing?.control.id === control.id) return true;
    resumed = false;
    m.leave();
    return !control || !m.locks(control);
  }
  const box = id =>
    id === "us-people-add"
      ? addChild(page)
      : id === "us-people-remove"
        ? removeChild(page, m.work.kids.length)
        : page.locator(`#${id}`);
  const heading = page.locator("#us-pay-card .us-label").first();
  const summary = n =>
    page
      .locator("#us-dependents details")
      .nth(n - 1)
      .locator("summary");

  async function change(control) {
    const touch = r.chance(0.25);
    const how = touch ? "tap" : "click";
    if (control.section && !(await summary(control.section).evaluate(el => el.parentElement.open))) {
      log.push(`open section ${control.section}`);
      await press(summary(control.section), { touch });
      await check();
      control = controls(m).find(c => c.id === control.id);
      if (!control) return;
    }
    const locked = m.locks(control);
    if (control.kind === "check" || control.kind === "button") {
      log.push(`${how} ${control.id}`);
      if (await press(box(control.id), { touch, control })) {
        // A click chooses the opposite of the visible answer, even when leaving an age changes its default.
        m.finish(control, !control.now);
      }
      return check();
    }
    if (control.kind === "list") {
      const value = r.pick(control.values);
      log.push(`choose ${value} in ${control.id}`);
      // Playwright only chooses from lists that are open for editing. A press on a locked one does nothing.
      if (locked && !m.typing) return check();
      // Nor can anyone choose from a list that leaves with the box that they were typing in, only press it.
      if (!m.left().some(c => c.id === control.id)) {
        await press(box(control.id), { control });
        return check();
      }
      await page.evaluate(
        ([id, value]) => {
          const list = document.getElementById(id);
          list.value = value;
          for (const type of ["input", "change"]) list.dispatchEvent(new Event(type, { bubbles: true }));
        },
        [control.id, value],
      );
      resumed = false;
      m.leave();
      const again = controls(m).find(c => c.id === control.id);
      // A list that was locked when the event was sent isn't one that a visitor could have opened.
      if (again && !m.locks(again)) m.finish(control, value);
      return check();
    }
    const from = m.typing?.control.id === control.id ? m.typing.text : control.now;
    if (control.kind === "number" && whole(from, control.max) && r.chance(0.4)) {
      const up = r.chance(0.5);
      log.push(`arrow ${up ? "up" : "down"} on ${control.id}`);
      if ((await press(box(control.id), { where: up ? "up" : "down", control })) && !locked) {
        const text = String(Math.max(0, Math.min(control.max, Number(from) + (up ? 1 : -1))));
        const again = controls(m).find(c => c.id === control.id);
        if (again && (text !== from || m.typing)) m.typing = { control: again, text };
      }
      return check();
    }
    const text = r.pick(control.values);
    log.push(`${how} ${control.id}, type ${JSON.stringify(text)}`);
    if (await press(box(control.id), { where: "start", touch, control })) {
      const again = controls(m).find(c => c.id === control.id);
      // Its person may have left with the box that was being typed in.
      if (!again) return check();
      const blank = again.now === "" && text === "" && !m.typing;
      await page.waitForFunction(id => document.activeElement?.id === id, control.id);
      await page.keyboard.press("ControlOrMeta+a");
      if (text) await page.keyboard.type(text);
      else await page.keyboard.press("Backspace");
      if (!blank) m.typing = { control: again, text };
      if (r.chance(0.5) && m.typing) {
        await check();
        const key = r.pick(["Tab", "Enter"]);
        log.push(key);
        await page.keyboard.press(key);
        resumed = false;
        m.leave();
      }
    }
    return check();
  }

  const others = {
    async reload() {
      // Text that says what the household has isn't unfinished.
      const kept = m.typing && (resumed || (await box(m.typing.control.id).inputValue()) !== m.typing.came);
      await page.reload();
      await count();
      device = m.done;
      if (!kept) m.typing = undefined;
      resumed = !!m.typing;
      await settled();
      const shown = await page.evaluate(() => document.querySelector('[aria-invalid="true"]')?.checkVisibility());
      assert.notEqual(shown, false, "the refused box can be seen after a reload");
      if (m.typing) {
        const { control } = m.typing;
        assert.equal(await page.evaluate(() => document.activeElement.id), control.id, "the reload goes on in the box");
        m.typing.control = controls(m).find(c => c.id === control.id);
      }
      await check({ writes: Infinity });
    },
    async "the heading"() {
      await press(heading, { touch: r.chance(0.3) });
      await check();
    },
    async Copy() {
      await page.locator("#copy-link").evaluate(el => el.scrollIntoView({ block: "center" }));
      await press(page.locator("#copy-link"));
      await check();
      const copied = await page.evaluate(() => window.copied);
      assert.deepEqual(facts(draftIn(copied)), facts(draftIn(address(m.done))), "the copied link");
      const status = await page.locator("#share-status").textContent();
      const joining = m.done.kids.length !== m.work.kids.length || m.done.adults.length !== m.work.adults.length;
      assert.equal(status, m.refused || joining ? "Link copied without the unfinished entry" : "Link copied");
    },
    async "Back from another household"() {
      const [first] = kinds.spouse().adults;
      const other = address({ ...kinds.spouse(), filing: "single", adults: [{ ...first, wages: "47123" }] });
      await page.goto(other);
      await settled();
      assert.equal(await page.locator("#us-unfinished").count(), 0, "another household has nothing unfinished");
      await page.goBack();
      await settled();
      await count();
      m.undo();
      device = m.done;
      resumed = false;
      await check({ writes: Infinity });
    },
    async "Canada and back"() {
      await page.locator("#switch-country").click();
      resumed = false;
      m.leave();
      assert.equal(await page.locator("#us-unfinished").isVisible(), false);
      await page.locator("#switch-country").click();
      device = m.done;
      await settled();
      await check({ writes: Infinity });
    },
    async "a second tab"() {
      // The original page may pause long enough to price a single amount while the other tab opens.
      // Wait for that pause deliberately so the model can predict exactly which link the other tab gets.
      if (!m.refused && m.typing?.text && /^us-(wages-|topic-nhDp8Share)/.test(m.typing.control.id)) {
        const trial = Object.assign(new Model(m.done), {
          ...m,
          work: structuredClone(m.work),
          groups: new Set(m.groups),
        });
        trial.leave();
        await page.waitForTimeout(400);
        if (!trial.refused) m.leave();
        await check();
      }
      const tab = await page.context().newPage();
      try {
        await tab.goto(page.url());
        await tab.waitForFunction(() =>
          document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)"),
        );
        assert.equal(await tab.locator("#us-unfinished").count(), 0, "unfinished work stays in its tab");
        assert.equal(
          await tab.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent(),
          await totalOf(address(m.done)),
        );
        device = structuredClone(m.done);
        if (r.chance(0.5)) {
          await tab.locator("#us-wages-1").fill("23456");
          await tab.locator("#us-wages-1").press("Tab");
          device.adults[0].wages = "23456";
          assert.deepEqual(facts(draftIn(tab.url())), facts(draftIn(address(device))));
        }
      } finally {
        await tab.close();
      }
      // This tab has written nothing since.
      await page.evaluate(() => {
        window.writes = [0, 0];
      });
      await check();
    },
  };

  const steps = r.int(6, 11);
  for (let step = 0; step < steps; step++) {
    const undo = page.locator("#us-undo");
    if ((m.refused || resumed) && r.chance(0.1)) {
      log.push("Undo");
      await undo.waitFor({ state: "visible" });
      const { x, y, width, height } = await undo.boundingBox();
      if (r.chance(0.3)) await page.touchscreen.tap(x + width / 2, y + height / 2);
      else await page.mouse.click(x + width / 2, y + height / 2);
      m.undo();
      resumed = false;
      await check({ writes: 0 });
      continue;
    }
    const unfinished = m.refused || !!m.typing;
    if (r.chance(unfinished ? 0.4 : 0.15)) {
      const name = r.chance(0.6) ? "reload" : r.pick(Object.keys(others).slice(1));
      log.push(name);
      await others[name]();
      continue;
    }
    const sections = await page.locator("#us-dependents summary:visible").count();
    if (sections && r.chance(0.15)) {
      const n = r.int(1, sections);
      log.push(`toggle section ${n}`);
      await press(summary(n), { touch: r.chance(0.3) });
      await page.waitForTimeout(30);
      await check();
      continue;
    }
    if (
      !m.refused &&
      !m.typing &&
      !controls(m).some(c => c.id.startsWith("us-topic-") || c.id.startsWith("us-dc-")) &&
      r.chance(0.35)
    ) {
      await card(
        page,
        r.pick([
          "household",
          "children",
          { Home: "home", Retirement: "retirement", "Dependent care": "children", Household: "household" }[
            m.work.topic
          ],
        ]),
      );
    }
    const visible = await page.evaluate(() =>
      Array.from(document.querySelectorAll("[id]"))
        .filter(el => el.getClientRects().length)
        .map(el => el.id),
    );
    const all = controls(m).filter(
      c =>
        visible.includes(c.id.split(" ")[0]) ||
        c.id.startsWith("us-people-") ||
        (c.section && visible.includes("us-dependents")),
    );
    // Mostly go on with what is unfinished, and sometimes press what is locked.
    const open = all.filter(c => !m.locks(c));
    const some = m.refused && r.chance(0.8) ? open : all;
    // What this household is about, or anything on the page.
    const about = some.filter(c => /topic-|dc-care|people-|filing|dependent-age/.test(c.id));
    const control = r.pick(about.length && r.chance(0.6) ? about : some);
    // What the box said when the visitor came to it. Pressing it again isn't a new visit.
    const came = m.typing?.control.id === control.id ? m.typing.came : await box(control.id).evaluate(el => el.value);
    await change(control);
    if (m.typing?.control.id === control.id) m.typing.came = came;
  }
}

const failed = [];
const browser = await chromium.launch();
const totals = new Map();
try {
  const lookup = await openPage(browser, { width: 1280, html: referenceHtml });
  let queue = Promise.resolve();
  /** What a visitor sees who opens this household for the first time. */
  const totalOf = url => {
    if (!totals.has(url)) {
      const answer = queue.then(async () => {
        await lookup.page.goto("about:blank");
        await lookup.page.goto(url);
        await lookup.page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
        return lookup.page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
      });
      queue = answer.catch(() => {});
      totals.set(url, answer);
    }
    return totals.get(url);
  };
  await Promise.all(
    [375, 1280].map(async width => {
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        hasTouch: true,
        reducedMotion: "reduce",
      });
      await serveBuild(context, html);
      await context.addInitScript(() => {
        if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { value: {} });
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.setDefaultTimeout(10_000);
      for (let seed = Number(first) + (width === 1280 ? 1 : 0); seed < Number(first) + Number(sequences); seed += 2) {
        const log = [];
        try {
          await play(page, seed, log, totalOf);
          assert.deepEqual(errors.splice(0), []);
        } catch (error) {
          errors.length = 0;
          failed.push(
            `Seed ${seed} (${width} px): ${error.message.split("\n").slice(0, 14).join("\n    ")}\n    ${log.join("; ")}`,
          );
        }
      }
      await context.close();
    }),
  );
  await lookup.close();
} finally {
  await browser.close();
}
for (const failure of failed) console.error(`FAILED ${failure}`);
assert.equal(failed.length, 0, `${failed.length} of ${sequences} random sequences failed`);
console.log(`${sequences} random sequences matched the model and ${totals.size} looked-up totals at 375 and 1280 px.`);
