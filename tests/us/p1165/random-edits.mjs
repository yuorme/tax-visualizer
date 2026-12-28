// Standalone offline browser check after npm run build. Random typing, leaving, Enter, Undo and switches are compared with
// a small model of the editor after every action: finished text counts all together or not at all, and while it doesn't,
// only its own group of boxes is open. Arguments: seed, actions,
// and another build's path.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { BUILT_HTML, openPage, PAGE_URL, readBuild } from "../../e2e/page.mjs";

const [seed = "1165", actions = "5000", path] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;
const child = (id, age) => ({
  id,
  age,
  relationship: "child",
  eligibleSsn: true,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
  monthsInHome: 12,
  fullTimeStudent: false,
  permanentlyDisabled: false,
});
// The comparison bill leaves the page with its region. The care statements stay.
const start = {
  home: "US-NV",
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  tenure: "owner",
  household: { annualTaxableSpending: 0, annualMiles: 0 },
  nmComparisonPropertyBill: 3300,
  filingUnit: {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 40000, annualHealthPremium: 0 }],
    dependents: [child("dependent-1", 5), child("dependent-2", 8)],
    nmPitRc: { qualifyingCare: { "dependent-1": [{ days: 200, dailyFee: 8 }] } },
  },
};
const view = { topic: "Home", advanced: ["Home", "Dependent care"], units: "us", region: "west", destination: "US-NM" };
const hash = new URLSearchParams({
  s: "1",
  country: "US",
  year: "2026",
  draft: JSON.stringify(start),
  topics: JSON.stringify(view),
});

/** Runs before page scripts: controlled timer clock, worker reply gate, and link/device write recorder. */
function installHarness() {
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  let controlling = false;
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  window.setTimeout = (fn, delay = 0, ...args) => {
    if (!controlling) return realSetTimeout(fn, delay, ...args);
    const id = nextId++;
    timers.set(id, { at: now + Math.max(0, Number(delay) || 0), fn, args });
    return id;
  };
  window.clearTimeout = id => {
    if (!timers.delete(id)) realClearTimeout(id);
  };

  const writes = [];
  const origReplace = history.replaceState.bind(history);
  history.replaceState = (state, title, url) => {
    const out = origReplace(state, title, url);
    if (typeof url === "string" && url.includes("draft=")) writes.push({ where: "link", hash: location.hash });
    return out;
  };
  window.addEventListener("hashchange", () => {
    if (location.hash.includes("draft=")) writes.push({ where: "link", hash: location.hash });
  });
  const origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    const out = origSetItem.call(this, key, value);
    if (this === localStorage && key === "taxcmp-us") writes.push({ where: "device save", value: String(value) });
    return out;
  };

  const scenarioKey = (s, dest) =>
    JSON.stringify([
      dest ?? null,
      s.filingUnit.adults[0].grossAnnualWages,
      s.filingUnit.adults[0].age,
      s.filingUnit.adults[0].eligibleSsn,
      s.nmComparisonPropertyBill ?? null,
      s.filingUnit.nmPitRc?.qualifyingCare ?? null,
    ]);
  const nmBills = new Map();
  let holding = false;
  const pendingReplies = [];
  const waiters = [];
  function deliverEntry({ worker, job, ev }) {
    let billText = "";
    if (job?.scenario && ev?.data?.answer) {
      const dest = ev.data.answer.destination;
      const tax = dest?.status === "available" ? dest.inputs?.annualOwnerTax : undefined;
      billText = tax?.status === "available" ? Math.round(tax.value).toLocaleString("en-US") : "";
      nmBills.set(scenarioKey(job.scenario, job.destination), billText);
    }
    worker._fire(ev);
    return { job, billText };
  }
  const OrigWorker = window.Worker;
  window.Worker = class extends OrigWorker {
    #handler = null;
    #terminated = false;
    #lastJob = null;
    postMessage(msg, ...rest) {
      if (msg?.job) this.#lastJob = msg.job;
      return super.postMessage(msg, ...rest);
    }
    terminate() {
      this.#terminated = true;
      for (let i = pendingReplies.length - 1; i >= 0; i--)
        if (pendingReplies[i].worker === this) pendingReplies.splice(i, 1);
      return super.terminate();
    }
    set onmessage(fn) {
      this.#handler = fn;
      super.onmessage = ev => {
        if (this.#terminated) return;
        const entry = { worker: this, job: this.#lastJob, ev };
        if (!holding) deliverEntry(entry);
        else {
          pendingReplies.push(entry);
          while (waiters.length) waiters.shift()();
        }
      };
    }
    get onmessage() {
      return this.#handler;
    }
    _fire(ev) {
      if (!this.#terminated && this.#handler) this.#handler.call(this, ev);
    }
  };

  window.__harness = {
    start() {
      controlling = true;
      holding = true;
    },
    stop() {
      controlling = false;
      holding = false;
      timers.clear();
    },
    advance(ms) {
      const target = now + ms;
      while (true) {
        let earliestId = null;
        let earliest = null;
        for (const [id, entry] of timers) {
          if (entry.at <= target && (!earliest || entry.at < earliest.at)) {
            earliest = entry;
            earliestId = id;
          }
        }
        if (!earliest) break;
        timers.delete(earliestId);
        now = earliest.at;
        if (typeof earliest.fn === "function") earliest.fn(...earliest.args);
      }
      now = target;
    },
    async deliver() {
      while (!pendingReplies.length) {
        if (!document.getElementById("us-results")?.hasAttribute("data-busy")) return null;
        await new Promise(resolve => {
          waiters.push(resolve);
          realSetTimeout(resolve, 20);
        });
      }
      const out = deliverEntry(pendingReplies.shift());
      await new Promise(resolve => realSetTimeout(resolve, 0));
      return out;
    },
    tick: () => new Promise(resolve => realSetTimeout(resolve, 0)),
    takeWrites: () => writes.splice(0, writes.length),
    nmBill: (s, dest) => nmBills.get(scenarioKey(s, dest)),
  };
}

/** Runs in the page. Focus, blur and insertText raise the browser's own events, several hundred times a second. */
async function play({ seed, actions }) {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = list => list[Math.floor(random() * list.length)];
  const byId = id => document.getElementById(id);
  const wage = "us-wages-1";
  const age = "us-age-1";
  const bill = "us-topic-nmComparisonPropertyBill";
  const texts = {
    [wage]: [
      ["40000", "52,000", "0", "61000.4", "7"],
      ["52,00", "", "abc"],
    ],
    [age]: [
      ["40", "41", "0", "7"],
      ["121", ""],
    ],
    [bill]: [
      ["2300", "", "0", "17.25", "3300"],
      ["2,30", "x"],
    ],
    days: [
      ["1", "10", "165", "5", "", ""],
      ["166", "360", "0", "x"],
    ],
    fee: [["8", "9.25", "0", "", ""], ["1,0"]],
  };

  // The model: the accepted household, and finished text that isn't in it yet.
  const accepted = {
    wages: 40000,
    age: 40,
    bill: 3300,
    care: [[{ days: 200, dailyFee: 8 }], []],
  };
  const form = { [wage]: "40,000", [age]: "40" };
  const waiting = new Map();
  let topic = "Home";
  let region = "west";
  let refused = false;
  /** The groups edited since the household was accepted. The others lock while something is refused. */
  const edited = new Set();
  const groupOf = id => /^us-topic-nm(?:Days|Fee)-(\d)/.exec(id)?.[1] ?? id;
  const locked = id => refused && !edited.has(groupOf(id));
  let open = null; // { id, text, arrived }
  let pausePending = false;
  let busyOrder = false;
  const billPrefill = new WeakMap();
  const billWasPrefilled = new WeakMap();
  const harness = window.__harness;
  const results = byId("us-results");
  harness.start();

  const money = text =>
    /^(\d{1,3}(,\d{3})+|\d+)(\.\d*)?$/.test(text) ? Math.round(Number(text.replaceAll(",", ""))) : null;
  const cents = text => (/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text) ? Number(text) : null);
  const validAge = () => /^\d+$/.test(form[age]) && Number(form[age]) <= 120;
  function rows(n) {
    return Array.from({ length: accepted.care[n].length + 1 }, (_, i) => [
      `us-topic-nmDays-${n + 1}-${i + 1}`,
      `us-topic-nmFee-${n + 1}-${i + 1}`,
    ]);
  }
  /** The whole household with the waiting text, or null when any part of it is invalid. */
  function candidate() {
    const next = structuredClone(accepted);
    next.wages = money(form[wage]);
    next.age = validAge() ? Number(form[age]) : null;
    if (next.wages === null || next.age === null) return null;
    if (waiting.has(bill)) {
      next.bill = waiting.get(bill) === "" ? undefined : cents(waiting.get(bill));
      if (next.bill === null) return null;
    }
    for (const n of [0, 1]) {
      const care = [];
      for (const [i, [daysId, feeId]] of rows(n).entries()) {
        const old = accepted.care[n][i];
        const days = waiting.get(daysId) ?? String(old?.days ?? "");
        const fee = waiting.get(feeId) ?? String(old?.dailyFee ?? "");
        if (!days && !fee) continue;
        if (!/^\d+$/.test(days) || Number(days) === 0 || cents(fee) === null) return null;
        care.push({ days: Number(days), dailyFee: cents(fee) });
      }
      if (care.reduce((sum, row) => sum + row.days, 0) > 365) return null;
      next.care[n] = care;
    }
    return next;
  }
  function decide() {
    const next = candidate();
    refused = !next;
    if (!next) return;
    Object.assign(accepted, next);
    waiting.clear();
    edited.clear();
  }
  function finish() {
    pausePending = false;
    if (!open) return;
    const { id, text, arrived } = open;
    open = null;
    if (id === bill && byId(bill)) billWasPrefilled.set(byId(bill), false);
    if (arrived === "" && text === "") return;
    edited.add(groupOf(id));
    if (id in form) form[id] = text;
    else waiting.set(id, text);
    decide();
    if (id === wage && money(text) !== null) form[wage] = money(text).toLocaleString("en-US");
  }
  function acceptPause() {
    pausePending = false;
    if (!open || open.id !== wage || refused) return;
    const trimmed = open.text.trim();
    const amount = trimmed ? money(open.text) : null;
    if (amount === null) return;
    if (accepted.wages !== amount) {
      accepted.wages = amount;
      form[wage] = amount.toLocaleString("en-US");
    }
    open.arrived = trimmed;
  }
  async function deliverAndTrack() {
    const out = await harness.deliver();
    if (out?.job?.destination === "US-NM" && out.job.scenario.nmComparisonPropertyBill === undefined) {
      const el = byId(bill);
      if (el && open?.id !== bill && !waiting.has(bill)) {
        billPrefill.set(el, out.billText);
        billWasPrefilled.set(el, true);
      }
    }
  }

  const cards = { Home: "home", "Dependent care": "children", Household: "household" };
  const button = name => document.querySelector(`#us-cards [data-card="${cards[name]}"]`);
  const codeFor = name => (name === "west" ? "US-NM" : "US-NY");
  const bar = name => document.querySelector(`#us-region-plot [data-state="${codeFor(name)}"]`);
  function checkScenario(did, where, s) {
    const fail = (what, got, want) => {
      throw new Error(`${did}: ${what} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    };
    const same = (what, got, want) => JSON.stringify(got) === JSON.stringify(want) || fail(what, got, want);
    const [adult] = s.filingUnit.adults;
    same(`${where} wages`, adult.grossAnnualWages, accepted.wages);
    same(`${where} age`, adult.age, accepted.age);
    same(`${where} bill`, s.nmComparisonPropertyBill, accepted.bill);
    const claim = s.filingUnit.nmPitRc?.qualifyingCare;
    for (const n of [0, 1]) same(`${where} care ${n + 1}`, claim?.[`dependent-${n + 1}`] ?? [], accepted.care[n]);
    if (claim && !Object.keys(claim).length) fail(`${where} care answer`, "No", "not answered");
  }
  function checkWrites(did) {
    for (const entry of harness.takeWrites()) {
      const s =
        entry.where === "link"
          ? JSON.parse(new URLSearchParams(entry.hash.slice(1)).get("draft"))
          : JSON.parse(entry.value).scenario;
      checkScenario(did, `${entry.where} write`, s);
    }
  }
  function check(did) {
    const fail = (what, got, want) => {
      throw new Error(`${did}: ${what} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    };
    const same = (what, got, want) => JSON.stringify(got) === JSON.stringify(want) || fail(what, got, want);
    const linked = JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft"));
    const { country, year, ...saved } = JSON.parse(localStorage.getItem("taxcmp-us")).scenario;
    for (const [where, s] of Object.entries({ link: linked, "device save": saved })) checkScenario(did, where, s);
    same("the error", byId("us-form-error") !== null, refused);
    same("copying", byId("copy-link").disabled, false);
    same("Undo", byId("us-undo") !== null, refused);
    same("the card", button(topic).getAttribute("aria-expanded"), "true");
    same("the comparison", byId("us-destination").value, codeFor(region));
    for (const id of [
      "us-destination",
      "us-home",
      "us-filing",
      "us-ssn-1",
      wage,
      age,
      ...topicBoxes().map(([key]) => key),
    ])
      same(`the lock on ${id}`, byId(id).disabled, locked(id));
    same("the region lock", bar("west").disabled, refused);
    for (const [id, text] of Object.entries(form)) if (open?.id !== id) same(id, byId(id).value, text);
    for (const [id, old] of topicBoxes()) {
      const el = byId(id);
      if (open?.id === id) {
        if (id === bill && el) billWasPrefilled.set(el, false);
        continue;
      }
      if (id === bill && accepted.bill === undefined && !waiting.has(bill)) {
        let expected;
        if (!results.hasAttribute("data-busy")) {
          expected = harness.nmBill(linked, "US-NM");
          if (expected === undefined) fail(id, el?.value, "known NM worker estimate");
          billPrefill.set(el, expected);
          billWasPrefilled.set(el, true);
        } else {
          expected = billWasPrefilled.get(el) ? (billPrefill.get(el) ?? "") : "";
        }
        same(id, el?.value, expected);
      } else {
        if (id === bill && el) billWasPrefilled.set(el, false);
        same(id, el?.value, waiting.get(id) ?? old);
      }
    }
    if (open) same(`open ${open.id}`, byId(open.id).value.trim(), open.text);
  }
  function topicBoxes() {
    if (region !== "west" || topic === "Household") return [];
    if (topic === "Home") return [[bill, accepted.bill?.toLocaleString("en-US") ?? ""]];
    return [0, 1].flatMap(n =>
      rows(n).flatMap(([daysId, feeId], i) => [
        [daysId, String(accepted.care[n][i]?.days ?? "")],
        [feeId, String(accepted.care[n][i]?.dailyFee ?? "")],
      ]),
    );
  }

  const counts = {};
  let accepts = 0;
  let refusals = 0;
  const log = [];
  for (let i = 0; i < actions; i++) {
    const kind = pick([
      "type",
      "type",
      "type",
      "type",
      "leave",
      "enter",
      "region",
      "topic",
      "checkbox",
      "undo",
      "wait",
    ]);
    counts[kind] = (counts[kind] ?? 0) + 1;
    let did = kind;
    const before = JSON.stringify(accepted);
    if (kind === "type") {
      const id = pick([wage, ...(topic === "Household" ? [age] : []), ...topicBoxes().map(([key]) => key)]);
      // Mostly valid text, so that a refusal soon ends.
      const text = pick((texts[id] ?? texts[id.includes("Days") ? "days" : "fee"])[random() < 0.85 ? 0 : 1]);
      const box = byId(id);
      if (!box.disabled && open?.id !== id) finish();
      box.focus();
      // The box may be locked, or finishing the last one may have given this row to another statement.
      if (document.activeElement === byId(id)) {
        const arrived = open?.arrived ?? byId(id).value;
        const old = byId(id).value;
        did = `type ${JSON.stringify(text)} in ${id}`;
        if (id === wage) harness.takeWrites();
        byId(id).select();
        if (text) document.execCommand("insertText", false, text);
        else if (old) document.execCommand("delete");
        if (text || old || open) {
          open = { id, text: byId(id).value, arrived };
          pausePending = id === wage;
          if (pausePending) checkWrites(did);
        }
      }
    } else if (kind === "leave") {
      document.activeElement.blur();
      finish();
    } else if (kind === "enter") {
      const enter = { key: "Enter", bubbles: true, cancelable: true };
      const box = document.activeElement;
      box.dispatchEvent(new KeyboardEvent("keydown", enter));
      const kept = open;
      finish();
      if (kept) open = null;
      if (kept && document.activeElement !== byId(kept.id) && byId(kept.id)) throw new Error("Enter lost the focus");
      document.activeElement.blur();
    } else if (kind === "region") {
      const target = pick(["west", "northeast"]);
      did = `region ${target}`;
      const radio = bar(target);
      if (!radio.disabled) finish();
      radio.focus();
      if (target !== region && !radio.disabled) {
        radio.click();
        region = target;
        decide();
      }
    } else if (kind === "topic") {
      const target = pick(["Home", "Dependent care", "Household"]);
      did = `topic ${target}`;
      const select = button(target);
      select.focus();
      document.activeElement.blur();
      finish();
      if (!select.disabled) {
        if (topic !== target) select.click();
        byId("us-rare").open = true;
        topic = target;
        decide();
      }
    } else if (kind === "checkbox") {
      if (topic !== "Household") {
        document.activeElement.blur();
        finish();
        if (refused) {
          check(did);
          continue;
        }
        button("Household").click();
        topic = "Household";
      }
      const box = byId("us-ssn-1");
      if (!box.disabled) finish();
      box.focus();
      box.click();
      decide();
    } else if (kind === "undo") {
      const undo = byId("us-undo");
      if (undo) {
        undo.click();
        pausePending = false;
        open = null;
        waiting.clear();
        edited.clear();
        form[wage] = accepted.wages.toLocaleString("en-US");
        form[age] = String(accepted.age);
        decide();
      }
    } else {
      // Control the pause timer and worker reply around wage waits; test both orders when busy.
      const long = random() < 0.1;
      await harness.tick();
      if (pausePending) {
        checkWrites("wait before pause");
        check("wait before pause");
        if (long) {
          const busy = results.hasAttribute("data-busy");
          if (busy) busyOrder = !busyOrder;
          const calcFirst = busy && busyOrder;
          if (calcFirst) {
            await deliverAndTrack();
            checkWrites("wait after calc before pause");
            check("wait after calc before pause");
          }
          harness.advance(299);
          await harness.tick();
          checkWrites("wait at 299ms");
          check("wait at 299ms");
          harness.advance(1);
          await harness.tick();
          if (busy && !calcFirst) {
            checkWrites("wait after pause while busy");
            check("wait after pause while busy");
            await deliverAndTrack();
          }
          const rejected = !open || refused || !open.text.trim() || money(open.text) === null;
          acceptPause();
          if (rejected) checkWrites("wait after invalid or refused pause");
          else harness.takeWrites();
        }
      } else if (long && results.hasAttribute("data-busy")) {
        await deliverAndTrack();
      }
    }
    log.push(did);
    if (JSON.stringify(accepted) !== before) accepts++;
    if (refused) refusals++;
    try {
      check(did);
    } catch (error) {
      throw new Error(`Action ${i + 1}: ${error.message}\nLast actions:\n${log.slice(-8).join("\n")}`);
    }
  }
  harness.stop();
  return { counts, accepts, refusals };
}

const browser = await chromium.launch();
try {
  const { page, errors, close } = await openPage(browser, { width: 1280, html });
  await page.addInitScript(installHarness);
  await page.goto("about:blank");
  await page.goto(`${PAGE_URL}#${hash}`);
  await page.locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code").first().waitFor();
  const { accepts, refusals } = await page.evaluate(play, { seed: Number(seed), actions: Number(actions) });
  assert.deepEqual(errors, []);
  assert.ok(accepts > Number(actions) / 100 && refusals > Number(actions) / 100, `${accepts} / ${refusals}`);
  console.log(
    `${actions} random edits matched the model (${accepts} changed the household, ${refusals} were refused).`,
  );
  await close();
} finally {
  await browser.close();
}
