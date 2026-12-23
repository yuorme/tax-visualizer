import assert from "node:assert/strict";

// Playwright fill stops at input. Finish the edit as a user would before reading results.
export async function complete(control, value) {
  await control.fill(String(value));
  await control.blur();
}

// Runs in the page. One step is one completed edit, found by the label a user reads. The reply is what they then see.
function act({ label, value, click }) {
  const named = text =>
    Array.from(document.querySelectorAll("#us-view label")).find(l => l.textContent.trim() === text);
  const text = id => document.getElementById(id)?.value;
  if (click) {
    const target =
      document.querySelector(`#us-view button[aria-label="${click}"]`) ??
      Array.from(document.querySelectorAll("#us-view button")).find(b => b.textContent === click) ??
      document.querySelector(`#us-region-picker [value="${click}"]`);
    target.click();
  } else if (label) {
    const el = label.startsWith("#") ? document.querySelector(label) : document.getElementById(named(label).htmlFor);
    if (el.disabled) throw new Error(`Cannot edit ${label}`);
    el.focus();
    if (el.type === "checkbox") el.click();
    else {
      el.value = value;
      for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
    }
  }
  const draft = JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft"));
  return {
    draft,
    stored: JSON.parse(localStorage.getItem("taxcmp-us")).scenario,
    blocked: document.getElementById("copy-link").disabled,
    error: document.getElementById("us-form-error")?.textContent,
    cards: Array.from(document.querySelectorAll(".us-care-person[data-care-index]"), (_, i) => {
      const person = document.getElementById(`us-topic-care-person-${i + 1}`);
      return {
        id: person.value,
        name: person.selectedOptions[0].text,
        age: text(`us-topic-care-age-${i + 1}`),
        expenses: text(`us-topic-care-expenses-${i + 1}`),
        incapable: document.getElementById(`us-topic-care-incapable-${i + 1}`).checked,
      };
    }),
    excluded: text("us-topic-care-excluded"),
    statements: Array.from(document.querySelectorAll('[id^="us-topic-nm"]:is(input)'), el => [
      document.querySelector(`label[for="${el.id}"]`).textContent,
      el.value,
    ]).filter(([name]) => /days|fee|December/.test(name)),
  };
}

/**
 * Random care edits against an independent model. The model keeps one record per person, so its claims and drafts
 * cannot change owner. After each step it predicts every field, whether sharing is blocked, and the link.
 */
export async function careModel(page, start, { seed, steps }) {
  let state = seed;
  function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const below = n => Math.floor(random() * n);
  const pick = list => list[below(list.length)];

  // A field holds its last valid value, plus the text that was rejected after it.
  const entered = value => ({ value, text: undefined });
  const shown = field => field.text ?? (field.value === undefined ? "" : String(field.value));
  let people = 0;
  const newPerson = (age, relationship = "child", monthsInHome = 12) => ({
    key: ++people,
    age: entered(age),
    relationship,
    monthsInHome,
  });
  const statement = (days, fee) => ({ days: entered(days), fee: entered(fee) });

  await start();
  const first = await page.evaluate(act, {});
  const { filingUnit } = first.draft;
  const children = filingUnit.dependents.map(d => newPerson(d.age, d.relationship, d.monthsInHome));
  let ids = new Map(); // Everyone outside the household, by the ID the editor gave them
  function known(id) {
    const i = filingUnit.dependents.findIndex(d => d.id === id);
    if (i >= 0) return children[i].key;
    const found = [...ids].find(([, other]) => other === id);
    if (found) return found[0];
    ids.set(++people, id);
    return people;
  }
  let now = {
    home: first.draft.home,
    region: "west",
    wages: entered(filingUnit.adults[0].grossAnnualWages),
    count: entered(children.length),
    children,
    spouse: undefined, // { wages, age, joined }
    claims: filingUnit.dependentCare.persons.map(p => ({
      person: known(p.personId),
      saved: true,
      age: entered(p.ageAtCare),
      expenses: entered(p.netExpenses),
      incapable: !!p.incapableOfSelfCare,
    })),
    excluded: entered(undefined),
    nm: Object.fromEntries(
      Object.entries(filingUnit.nmPitRc.qualifyingCare).map(([id, rows]) => [
        known(id),
        { december: entered(undefined), rows: rows.map(r => statement(r.days, r.dailyFee)), blank: statement() },
      ]),
    ),
    signed: true,
  };
  let published = structuredClone({ ...now, ids });

  const roster = m => {
    const unfinished = m.children.findIndex(c => c.age.value === undefined);
    return unfinished < 0 ? m.children : m.children.slice(0, unfinished);
  };
  const joint = m => !!m.spouse?.joined;
  const nmVisible = m => m.region === "west";
  const adults = m =>
    joint(m)
      ? [
          { key: "earner 1", age: 40 },
          { key: "earner 2", age: m.spouse.age.value },
        ]
      : [];
  const yearEndAge = (m, key) =>
    roster(m).find(c => c.key === key)?.age.value ?? adults(m).find(a => a.key === key)?.age;
  function statements(m, key) {
    m.nm[key] ??= { december: entered(undefined), rows: [], blank: statement() };
    return m.nm[key];
  }
  // Everyone New Mexico can list: the household's children, then others with a complete claim or statement.
  const recipients = m => [
    ...new Set([
      ...roster(m).map(c => c.key),
      ...m.claims.filter(c => c.saved && ids.has(c.person)).map(c => c.person),
      ...[...ids.keys()].filter(key => m.nm[key]?.rows.length || m.nm[key]?.december.value !== undefined),
    ]),
  ];
  const nmName = (m, key) => {
    const i = roster(m).findIndex(c => c.key === key);
    return i < 0 ? `Other child ${ids.get(key)}` : `Dependent ${i + 1}`;
  };

  const whole = text => /^\d+$/.test(text);
  function ageAgrees(m, claim, text) {
    if (!whole(text)) return false;
    const year = yearEndAge(m, claim.person) ?? m.nm[claim.person]?.december.value;
    return year === undefined ? Number(text) <= 120 : Number(text) === year || Number(text) === year - 1;
  }
  const amount = text => /^\d+$/.test(text);
  // Rejected text is tried again after every step, because another edit may have made it valid.
  function settle(m) {
    m.claims = m.claims.filter(c => ids.has(c.person) || yearEndAge(m, c.person) !== undefined);
    for (const claim of m.claims) {
      const { age, expenses } = claim;
      // An outside child's two ages can be corrected in either order. Keep the old pair
      // until the new December age agrees with a saved or newly entered service age.
      const december = m.nm[claim.person]?.december;
      if (december?.text !== undefined && whole(december.text)) {
        const year = Number(december.text);
        const agrees = a => whole(a) && (Number(a) === year || Number(a) === year - 1);
        if (agrees(age.value) || agrees(age.text)) Object.assign(december, entered(year));
      }
      if (age.text !== undefined && ageAgrees(m, claim, age.text)) Object.assign(age, entered(Number(age.text)));
      if (age.value !== undefined && !ageAgrees(m, claim, String(age.value))) age.value = yearEndAge(m, claim.person);
      if (expenses.text !== undefined && amount(expenses.text)) Object.assign(expenses, entered(Number(expenses.text)));
      claim.saved ||= age.text === undefined && expenses.text === undefined;
    }
    const listed = new Set(recipients(m).map(String));
    for (const key of Object.keys(m.nm)) if (!listed.has(key)) delete m.nm[key];
    if (nmVisible(m)) return;
    for (const { december, rows, blank } of Object.values(m.nm)) {
      december.text = undefined;
      for (const row of [...rows, blank]) row.days.text = row.fee.text = undefined;
    }
  }
  const complete = row => {
    const days = shown(row.days),
      fee = shown(row.fee);
    return whole(days) && Number(days) > 0 && /^(\d+(\.\d{0,2})?)$/.test(fee);
  };
  function tryStatement(record, row) {
    if (row.days.text === undefined && row.fee.text === undefined) return;
    if (!shown(row.days) && !shown(row.fee)) {
      record.rows = record.rows.filter(r => r !== row);
      row.days = entered(undefined);
      row.fee = entered(undefined);
    } else if (complete(row)) {
      const others = record.rows.filter(r => r !== row).reduce((sum, r) => sum + r.days.value, 0);
      if (others + Number(shown(row.days)) > 365) return;
      row.days = entered(Number(shown(row.days)));
      row.fee = entered(Number(shown(row.fee)));
      if (row === record.blank) {
        record.rows.push(row);
        record.blank = statement();
      }
    } else return;
    now.signed = true;
  }
  const rejected = m =>
    [
      m.wages,
      m.count,
      m.excluded,
      ...m.children.map(c => c.age),
      ...m.claims.flatMap(c => [c.age, c.expenses]),
      ...Object.values(m.nm).flatMap(({ december, rows, blank }) => [
        december,
        ...[...rows, blank].flatMap(r => [r.days, r.fee]),
      ]),
    ].some(field => field.text !== undefined) ||
    roster(m).length < m.children.length ||
    (!!m.spouse && !m.spouse.joined);
  // A reload keeps every completed entry and drops the rest.
  function completed(m) {
    const next = structuredClone(m);
    next.children = roster(next);
    next.count = entered(next.children.length);
    if (!joint(next)) next.spouse = undefined;
    next.claims = next.claims.filter(c => c.saved);
    for (const field of [next.wages, next.excluded, ...next.children.map(c => c.age)]) field.text = undefined;
    for (const c of next.claims) c.age.text = c.expenses.text = undefined;
    for (const { december, rows, blank } of Object.values(next.nm)) {
      december.text = undefined;
      for (const row of [...rows, blank]) row.days.text = row.fee.text = undefined;
    }
    return next;
  }
  function forget(m, key) {
    if (ids.has(key)) delete m.nm[key];
  }

  function link(m) {
    return {
      home: m.home,
      status: joint(m) ? "married-filing-jointly" : "head-of-household",
      adults: [m.wages.value, ...(joint(m) ? [m.spouse.wages.value] : [])],
      children: m.children.map(c => [c.age.value, c.relationship, c.monthsInHome]),
      claims: m.claims.map(c => [c.person, c.age.value, c.expenses.value, c.incapable]),
      excluded: m.excluded.value,
      signed: m.signed,
      statements: recipients(m)
        .map(key => [key, (m.nm[key]?.rows ?? []).map(r => [r.days.value, r.fee.value]), m.nm[key]?.december.value])
        .filter(([, rows, december]) => rows.length || december !== undefined),
    };
  }
  function readLink(m, { home, filingUnit: unit }) {
    const owner = id => {
      const i = unit.dependents.findIndex(d => d.id === id);
      if (i >= 0) return m.children[i]?.key;
      const adult = unit.adults.findIndex(a => a.id === id);
      return adult >= 0 ? `earner ${adult + 1}` : ([...m.ids].findLast(([, other]) => other === id)?.[0] ?? id);
    };
    const { qualifyingCare, custodialYearEndAges = {} } = unit.nmPitRc ?? {};
    const nm = new Map([...Object.keys({ ...qualifyingCare, ...custodialYearEndAges }).map(id => [owner(id), id])]);
    return {
      home,
      status: unit.filingStatus,
      adults: unit.adults.map(a => a.grossAnnualWages),
      children: unit.dependents.map(d => [d.age, d.relationship, d.monthsInHome]),
      claims: (unit.dependentCare?.persons ?? []).map(p => [
        owner(p.personId),
        p.ageAtCare,
        p.netExpenses,
        !!p.incapableOfSelfCare,
      ]),
      excluded: unit.dependentCare?.excludedDependentCareBenefits,
      signed: qualifyingCare !== undefined,
      statements: [
        ...recipients(m).filter(key => nm.has(key)),
        ...[...nm.keys()].filter(key => !recipients(m).includes(key)),
      ].map(key => [
        key,
        (qualifyingCare?.[nm.get(key)] ?? []).map(r => [r.days, r.dailyFee]),
        custodialYearEndAges[nm.get(key)],
      ]),
    };
  }
  function screen(m) {
    return {
      blocked: rejected(m),
      cards: m.claims.map(c => {
        const i = roster(m).findIndex(child => child.key === c.person);
        const age = yearEndAge(m, c.person);
        const name = ids.has(c.person)
          ? "Other qualifying person"
          : `${i < 0 ? `E${c.person.slice(1)}` : `Dependent ${i + 1}`} (age ${age})`;
        return { name, age: shown(c.age), expenses: shown(c.expenses), incapable: c.incapable };
      }),
      excluded: shown(m.excluded),
      statements: !nmVisible(m)
        ? []
        : recipients(m).flatMap(key => {
            const name = nmName(m, key);
            const { december = entered(undefined), rows = [], blank = statement() } = m.nm[key] ?? {};
            return [
              ...(ids.has(key) ? [[`${name} · December age`, shown(december)]] : []),
              ...[...rows, blank].flatMap((row, i) => [
                [`${name} · Qualifying days ${i + 1}`, shown(row.days)],
                [`${name} · Net daily fee (USD) ${i + 1}`, shown(row.fee)],
              ]),
            ];
          }),
    };
  }

  const edit = (field, text, valid) =>
    Object.assign(field, valid ? entered(text === "" ? undefined : Number(text)) : { text: String(text) });
  // Each entry returns the page action and changes the model the same way.
  const moves = {
    count() {
      const n = pick([0, 1, 2, 2, 3, 3, 9]);
      edit(now.count, n, n <= 6);
      if (n <= 6) {
        now.children.length = Math.min(now.children.length, n);
        while (now.children.length < n) now.children.push(newPerson(undefined));
      }
      return { label: "#us-count", value: String(n) };
    },
    childAge() {
      const i = below(now.children.length);
      const child = now.children[i];
      if (!child) return;
      const text = pick(["2", "8", "9", "12", "14", ""]);
      edit(child.age, text, text !== "");
      return { label: `#us-dependent-age-${i + 1}`, value: text };
    },
    childDetails() {
      const i = below(now.children.length);
      const child = now.children[i];
      if (!child) return;
      if (random() < 0.5) {
        child.relationship = pick(["child", "stepchild", "sibling"]);
        return { label: `#us-relationship-${i + 1}`, value: child.relationship };
      }
      child.monthsInHome = pick([5, 7, 12]);
      return { label: `#us-months-${i + 1}`, value: String(child.monthsInHome) };
    },
    status() {
      const status = pick(["married-filing-jointly", "head-of-household"]);
      if (status === "head-of-household") now.spouse = undefined;
      else now.spouse ??= { wages: entered(undefined), age: entered(undefined), joined: false };
      return { label: "#us-filing", value: status };
    },
    spouse() {
      if (!now.spouse) return;
      const field = pick(["wages", "age"]);
      const value = field === "wages" ? pick([20000, 40000]) : 40;
      now.spouse[field] = entered(value);
      now.spouse.joined ||= now.spouse.wages.value !== undefined && now.spouse.age.value !== undefined;
      return { label: `#us-${field}-2`, value: String(value) };
    },
    wages() {
      const text = pick(["25000", "60000", "oops"]);
      edit(now.wages, text, text !== "oops");
      return { label: "#us-wages-1", value: text };
    },
    region() {
      now.region = nmVisible(now) ? "midwest" : "west";
      return { click: now.region };
    },
    move() {
      now.home = now.home === "US-NV" ? "US-OH" : "US-NV";
      now.region = now.home === "US-NV" ? "west" : "midwest";
      return { label: "#us-home", value: now.home };
    },
    add() {
      if (now.claims.length > 4) return;
      const child = roster(now).find(c => !now.claims.some(claim => claim.person === c.key));
      const person = child?.key ?? ++people;
      if (!child) ids.set(person, undefined);
      now.claims.push({
        person,
        saved: false,
        age: child ? entered(child.age.value) : { value: undefined, text: "" },
        expenses: entered(0),
        incapable: false,
      });
      return { click: "Add care person" };
    },
    remove() {
      const i = below(now.claims.length);
      if (!now.claims.length) return;
      const [claim] = now.claims.splice(i, 1);
      forget(now, claim.person);
      return { click: `Remove care person ${i + 1}` };
    },
    // Choosing someone else reorders who the rows describe.
    reassign() {
      const i = below(now.claims.length);
      const claim = now.claims[i];
      if (!claim) return;
      const free = [
        ...roster(now).map((c, n) => [c.key, `Dependent ${n + 1} (age ${c.age.value})`]),
        ...adults(now).map((a, n) => [a.key, `Earner ${n + 1} (age ${a.age})`]),
      ].filter(([key]) => !now.claims.some(c => c.person === key));
      const [person, option] = pick([...free, [++people, "Other qualifying person"]]);
      if (option.startsWith("Other")) {
        if (ids.has(claim.person)) return;
        ids.set(person, undefined);
      }
      forget(now, claim.person);
      const age = yearEndAge(now, person);
      now.claims[i] = {
        person,
        saved: false,
        age: age === undefined ? { value: undefined, text: "" } : entered(age),
        expenses: claim.expenses.text === undefined ? entered(claim.expenses.value) : { text: claim.expenses.text },
        incapable: false,
      };
      return { label: `#us-topic-care-person-${i + 1}`, option };
    },
    careAge() {
      const i = below(now.claims.length);
      const claim = now.claims[i];
      if (!claim) return;
      const text = pick(["2", "8", "9", "11", "12", "40", "x", ""]);
      claim.age.text = text;
      return { label: `#us-topic-care-age-${i + 1}`, value: text };
    },
    expenses() {
      const i = below(now.claims.length);
      const claim = now.claims[i];
      if (!claim) return;
      const text = pick(["0", "1000", "3000", "5000", "abc", ""]);
      claim.expenses.text = text;
      return { label: `#us-topic-care-expenses-${i + 1}`, value: text };
    },
    incapable() {
      const i = below(now.claims.length);
      const claim = now.claims[i];
      if (!claim) return;
      claim.incapable = !claim.incapable;
      return { label: `#us-topic-care-incapable-${i + 1}` };
    },
    excluded() {
      const text = pick(["0", "1200", "abc", ""]);
      edit(now.excluded, text, text !== "abc");
      return { label: "#us-topic-care-excluded", value: text };
    },
    clearCare() {
      if (!now.claims.length) return;
      for (const claim of now.claims) forget(now, claim.person);
      now.claims = [];
      now.excluded = entered(undefined);
      return { click: "Clear dependent care" };
    },
    statement() {
      const listed = nmVisible(now) ? recipients(now) : [];
      if (!listed.length) return;
      const key = pick(listed);
      const record = statements(now, key);
      const rows = [...record.rows, record.blank];
      const i = below(rows.length);
      const field = pick(["days", "days", "fee"]);
      const text = field === "days" ? pick(["20", "100", "360", "365", "0", ""]) : pick(["1", "2.5", "8", "1.234", ""]);
      if (text === "" && !shown(rows[i].days) && !shown(rows[i].fee)) return;
      rows[i][field].text = text;
      for (const row of [rows[i], ...rows.filter(r => r !== rows[i])]) tryStatement(record, row);
      const name = field === "days" ? "Qualifying days" : "Net daily fee (USD)";
      return { label: `${nmName(now, key)} · ${name} ${i + 1}`, value: text };
    },
    clearStatement() {
      const listed = nmVisible(now) ? recipients(now).filter(key => now.nm[key]?.rows.length) : [];
      if (!listed.length) return;
      const key = pick(listed);
      const record = now.nm[key];
      const i = below(record.rows.length);
      const row = record.rows[i];
      row.days.text = row.fee.text = "";
      for (const next of [row, ...record.rows.filter(r => r !== row), record.blank]) tryStatement(record, next);
      return { click: `Clear ${`${nmName(now, key)} · Qualifying days ${i + 1}`.toLowerCase()}` };
    },
    december() {
      const listed = nmVisible(now) ? recipients(now).filter(key => ids.has(key)) : [];
      if (!listed.length) return;
      const key = pick(listed);
      const care = now.claims.find(c => c.person === key)?.age.value ?? 9;
      const text = pick([String(care), String(care + 1), "8", "11", "12", "abc", ""]);
      if (text === "" && !shown(statements(now, key).december)) return;
      edit(
        statements(now, key).december,
        text,
        text === "" || (!now.claims.some(c => c.person === key) && whole(text)),
      );
      return { label: `${nmName(now, key)} · December age`, value: text };
    },
    decline() {
      if (!nmVisible(now)) return;
      const value = pick(["none", ""]);
      for (const record of Object.values(now.nm)) Object.assign(record, { rows: [], blank: statement() });
      now.signed = value === "none";
      return { label: "New Mexico PIT-CG statements", value };
    },
  };
  // Rejections, removals and unfinished people matter most. A visit to another chart drops New Mexico text, so keep it short.
  const often = { statement: 6, count: 3, childAge: 3, remove: 2, add: 2, expenses: 2, status: 2, spouse: 3 };
  const weighted = Object.keys(moves).flatMap(name => Array(often[name] ?? 1).fill(name));
  const choose = () => (!nmVisible(now) && random() < 0.4 ? "region" : pick(weighted));
  const trace = [];

  async function reopen(how) {
    const url = page.url();
    if (how === "reload") await page.reload();
    else await page.goto("about:blank");
    if (how === "Back") await page.goBack();
    if (how === "link") await page.goto(url);
    await page.locator("#us-estimate .us-total").waitFor();
  }
  for (let step = 1; step <= steps; step++) {
    let action;
    let seen;
    if (step % 20 === 0) {
      const how = pick(["reload", "Back", "link"]);
      action = { reopen: how };
      trace.push(action);
      await reopen(how);
      if (how === "link") ({ ids, ...now } = structuredClone(published));
      else now = completed(now);
      settle(now);
      seen = await page.evaluate(act, {});
    } else {
      while (!action) action = moves[choose()]();
      trace.push(action);
      settle(now);
      if (action.option) {
        const select = page.locator(action.label);
        await select.selectOption({ label: action.option });
        action = {};
      }
      seen = await page.evaluate(act, action);
      now.claims.forEach((claim, i) => {
        if (ids.has(claim.person) && ids.get(claim.person) === undefined) ids.set(claim.person, seen.cards[i]?.id);
      });
    }
    try {
      const { draft, stored, error, ...view } = seen;
      if (error) trace.push(error);
      for (const [i, card] of view.cards.entries()) {
        const person = now.claims[i]?.person;
        if (ids.has(person)) assert.equal(card.id, ids.get(person));
        delete card.id;
      }
      view.statements = view.statements.map(([name, value]) => [name, value]);
      assert.deepEqual(view, screen(now));
      if (!view.blocked) published = structuredClone({ ...now, ids });
      assert.deepEqual(readLink(published, draft), link(published));
      assert.deepEqual(stored, { ...draft, country: "US", year: 2026 });
    } catch (cause) {
      const last = trace.slice(-14).map(a => JSON.stringify(a));
      throw new Error(`Care model seed ${seed}, step ${step}\n${last.join("\n")}`, { cause });
    }
  }
}
