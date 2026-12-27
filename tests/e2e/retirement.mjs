// Retirement-age employee CPP/QPP inputs in the built page. Each result is recomputed through the engine with an
// explicit Person, so a page that lost a field, used a fixed age or sent `age: null` shows up as a different number
// or as a script error, which the harness records on every state.
import assert from "node:assert/strict";
import { loadYear } from "../../scripts/test-fixtures/browser-year.ts";
import { listYears, loadCpi } from "../../src/data/load.ts";
import { historyComparison } from "../../src/engine/history.ts";
import { blank, compute } from "../../src/engine/index.ts";
import { money, rate } from "../../src/ui/notes.ts";
import { focusTooltip, homeHistoryRows as historyRows, settle } from "./page.mjs";
import { inspect } from "./rules.mjs";
import { openTopic } from "./topics.mjs";

const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem("taxcmp")));
const NEWEST = Math.max(...listYears());
// Inventory and unrelated smoke commands import these steps without running them.
let cachedYears;
function supportedYears() {
  cachedYears ??= listYears()
    .sort((a, b) => a - b)
    .filter(y => loadYear(y).federal.payroll.employeeRetirement);
  return cachedYears.slice();
}

async function load(p, state = {}) {
  await p.evaluate(
    state => {
      localStorage.setItem(
        "taxcmp",
        JSON.stringify({
          v: 3,
          year: Math.max(...state.__years),
          home: "ON",
          dest: "QC",
          adults: 1,
          people: [{ ord: 100000 }],
          ...state,
        }),
      );
      history.replaceState(null, "", location.pathname);
    },
    { __years: listYears(), ...state },
  );
  await p.reload();
  await settle(p);
}
async function loadLink(p, hash) {
  await p.evaluate(hash => {
    localStorage.clear();
    history.replaceState(null, "", location.pathname + hash);
  }, hash);
  await p.reload();
  await settle(p);
}
/** Retirement at its Advanced level, where the pension, stop and restart dates and pay timing are. */
const open = p => openTopic(p, "retirement", "advanced");
const setBirth = async (p, year, month) => {
  await p.fill("#ret-birth-year", String(year));
  await p.locator("#ret-birth-year").blur();
  await p.selectOption("#ret-birth-month", String(month));
  await settle(p);
};
const setDate = async (p, key, year, month) => {
  await p.selectOption(`#ret-${key}-month`, String(month));
  await p.fill(`#ret-${key}-year`, String(year));
  await p.locator(`#ret-${key}-year`).blur();
  await settle(p);
};
const household = person => ({
  people: [person],
  active: 0,
  spouse: true,
  adults: 1,
  kids: 0,
  under6: 0,
  useBpa: true,
  whRate: 0.15,
  useCredits: true,
  homeValue: 0,
  rent: 0,
  monthlySpending: 2000,
});
/** The chart's column value for one province, as shown. */
const shownRate = (p, code) => p.locator(`#col-${code} .cv`).textContent();
const expectedRate = (year, code, person) => {
  const y = loadYear(year);
  const r = compute(
    y,
    y.provinces.find(x => x.code === code),
    {
      ...household(person),
      driving: y.federal.driving
        ? { km: y.provinces.find(x => x.code === "ON").driving.distance, lPer100km: y.federal.driving.efficiency }
        : undefined,
    },
  );
  return `${(r.avg * 100).toFixed(1)}%`;
};
/** Issue #270's worker: 66 at the end of 2025, $60,000 paid evenly, a May 2025 RR-50-V and entitlement from June. */
const EXAMPLE_KM = 15000;
const EXAMPLE = { year: 2025, home: "QC", dest: "ON", people: [{ ord: 60000 }], km: EXAMPLE_KM };
const EXAMPLE_ENTRY = {
  birthYear: 1959,
  birthMonth: 1,
  qppStop: { year: 2025, month: 5 },
  qppPayableFrom: { year: 2025, month: 6 },
};
const examplePerson = (year = 2025) => ({
  ...blank(60000),
  age: year - 1959,
  birthMonth: 1,
  employeePayroll: { qppElection: { stop: EXAMPLE_ENTRY.qppStop, pensionPayableFrom: EXAMPLE_ENTRY.qppPayableFrom } },
});
const exampleInput = (person, year = loadYear(2025)) => ({
  ...household(person),
  driving: { km: EXAMPLE_KM, lPer100km: year.federal.driving.efficiency },
});
let example;
function exampleResult() {
  if (example) return example;
  const y = loadYear(2025);
  const { avg, me } = compute(
    y,
    y.provinces.find(x => x.code === "QC"),
    exampleInput(examplePerson(), y),
  );
  example = Object.freeze({ avg, qpp: Math.round(me.pay.base + me.pay.enh) });
  return example;
}
/** The home province's QPP, base plus enhanced, from the Payroll table of the results. */
async function shownQpp(p) {
  const text = (await p.textContent("#detail-body")).replace(/\s+/g, " ");
  const found = /QPP base \([^)]*\) ?\$([\d,]+) ?QPP enhanced ?\$([\d,]+)/.exec(text);
  assert.ok(found, "the Payroll table lists QPP base and enhanced");
  return Number(found[1].replace(/,/g, "")) + Number(found[2].replace(/,/g, ""));
}
async function historyTip(p) {
  await focusTooltip(p, p.locator("#history-info"));
  const text = await p.textContent("#tip");
  const box = await p.locator("#tip").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= p.viewportSize().width, "history tooltip fits the viewport");
  await p.keyboard.press("Escape");
  await p.locator("#history-info").blur();
  return text;
}

export const RETIREMENT_STEPS = [
  [
    "retirement: the topic starts empty, and opening it at either level changes nothing",
    async p => {
      await load(p);
      const before = await shownRate(p, "ON");
      const results = await p.textContent("#detail-body");
      assert.equal(await p.textContent("#tab-retirement-sum"), "Age & pensions");
      await openTopic(p, "retirement");
      assert.equal(await p.getAttribute("#basic-level", "aria-pressed"), "true", "a new scenario starts at Basic");
      assert.equal(await p.textContent("#retirement-sum"), "not set");
      await open(p);
      assert.equal(await p.locator("#ret-more").isVisible(), false, "later fields wait for a birth date");
      assert.equal(await p.locator("#retirement-clear").isVisible(), false);
      assert.equal(await shownRate(p, "ON"), before);
      assert.equal(await p.textContent("#detail-body"), results);
      assert.deepEqual((await saved(p)).retirement, []);
      assert.ok(!new URLSearchParams((await p.evaluate(() => location.hash)).slice(1)).has("retirement"));
      assert.equal(await p.locator("#retirement-gate").isVisible(), false);
    },
  ],
  [
    "retirement: half a birth date changes nothing; the whole date applies that year's age",
    async p => {
      const before = await shownRate(p, "ON");
      await p.fill("#ret-birth-year", "1955");
      await p.locator("#ret-birth-year").blur();
      await settle(p);
      assert.equal(await shownRate(p, "ON"), before, "a birth year alone stays on ordinary payroll");
      assert.equal(await p.textContent("#retirement-sum"), "incomplete");
      assert.equal(await p.textContent("#tab-retirement-sum"), "Birth month needed");
      assert.match(await p.textContent("#retirement-status"), /both the birth year and month/);
      await p.selectOption("#ret-birth-month", "6");
      await settle(p);
      const person = { ...blank(100000), age: NEWEST - 1955, birthMonth: 6 };
      assert.equal(await shownRate(p, "ON"), expectedRate(NEWEST, "ON", person));
      assert.equal(await shownRate(p, "QC"), expectedRate(NEWEST, "QC", person));
      assert.notEqual(await shownRate(p, "ON"), before, "past the CPP stopping age");
      assert.equal(await p.textContent("#retirement-sum"), `age ${NEWEST - 1955} in ${NEWEST}`);
      assert.match(await p.textContent("#retirement-status"), /CPP applies to 0 of 12 months/);
      assert.equal(await p.textContent("#tab-retirement-sum"), "Age set");
      await openTopic(p, "income");
      await p.fill("#oth", "12,000");
      await p.locator("#oth").blur();
      await settle(p);
      assert.equal(await p.textContent("#tab-income-sum"), "$12k");
      assert.equal(await p.textContent("#tab-retirement-sum"), "Age set", "other income stays in its own topic");
      await p.fill("#oth", "0");
      await p.locator("#oth").blur();
      await open(p);
      assert.equal(await p.locator("#ret-more").isVisible(), true);
      await p.selectOption("#ret-birth-month", "");
      await settle(p);
      assert.equal(await shownRate(p, "ON"), before, "clearing the month returns to ordinary payroll");
      await p.fill("#ret-birth-year", "");
      await p.locator("#ret-birth-year").blur();
      await settle(p);
      assert.equal(
        await p.textContent("#retirement-sum"),
        "not set",
        "emptying the section is the same as never using it",
      );
      assert.deepEqual((await saved(p)).retirement, []);
    },
  ],
  [
    "retirement: elections, a restart and an ineligible date reach the engine with their calendar dates",
    async p => {
      await load(p);
      await open(p);
      await setBirth(p, 1960, 6);
      assert.equal(await p.locator("#ret-cppRestart-field").isVisible(), false, "no restart before a stop");
      await setDate(p, "cppStop", 2025, 6);
      assert.match(await p.textContent("#retirement-status"), /no effect/, "no pension yet: the stop is ineligible");
      await setDate(p, "pensionSince", 2025, 1);
      const stopped = {
        retirementPensionSince: { year: 2025, month: 1 },
        cppElection: { stop: { year: 2025, month: 6 } },
      };
      let person = { ...blank(100000), age: NEWEST - 1960, birthMonth: 6, employeePayroll: stopped };
      assert.equal(await shownRate(p, "ON"), expectedRate(NEWEST, "ON", person));
      assert.match(await p.textContent("#retirement-status"), /stop election is valid/);
      assert.equal(await p.locator("#ret-cppRestart-field").isVisible(), true);
      await setDate(p, "cppRestart", 2025, 11);
      assert.match(await p.textContent("#retirement-status"), /stop stays in force/, "same-year restart");
      await setDate(p, "cppRestart", NEWEST, 3);
      person = {
        ...person,
        employeePayroll: {
          ...stopped,
          cppElection: { ...stopped.cppElection, restart: { year: NEWEST, month: 3 } },
        },
      };
      assert.equal(await shownRate(p, "ON"), expectedRate(NEWEST, "ON", person));
      assert.match(await p.textContent("#retirement-status"), /CPP applies to 9 of 12 months/);
      await p.selectOption("#home", "QC");
      await settle(p);
      assert.match(await p.textContent("#retirement-status"), /QPP applies to 12 of 12 months/, "plans stay separate");
      await p.selectOption("#home", "ON");
      await settle(p);
      await p.click("#view-detail");
      const tip = p.getByRole("button", { name: "About retirement-age payroll", exact: true }).first();
      assert.match(await tip.getAttribute("data-tip"), /CPP applies to 9 of 12 months/);
    },
  ],
  [
    "retirement: pay timing divides income, and a zero total falls back to even pay",
    async p => {
      await load(p);
      await open(p);
      await setBirth(p, 1960, 6);
      await setDate(p, "pensionSince", 2025, 1);
      await setDate(p, "cppStop", NEWEST, 6);
      const even = await shownRate(p, "ON");
      assert.equal(await p.locator("#ret-months").isVisible(), false);
      await p.click('[data-ret-pay="month"]');
      await settle(p);
      assert.equal(await p.locator("#ret-months").isVisible(), true);
      assert.equal(await shownRate(p, "ON"), even, "equal monthly amounts match even pay");
      assert.equal(await p.locator("#ret-pay-status").isVisible(), false);
      for (let i = 6; i < 12; i++) await p.fill(`#ret-weight-${i}`, "0");
      await settle(p);
      const employeePayroll = {
        retirementPensionSince: { year: 2025, month: 1 },
        cppElection: { stop: { year: NEWEST, month: 6 } },
        monthlyEarningsWeights: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
      };
      assert.equal(
        await shownRate(p, "ON"),
        expectedRate(NEWEST, "ON", { ...blank(100000), age: NEWEST - 1960, birthMonth: 6, employeePayroll }),
      );
      assert.match(await p.textContent("#retirement-status"), /on \$100,000 of employment income/);
      assert.equal(await p.textContent("#income-label"), "Employment income");
      assert.equal(await p.inputValue("#income"), "100,000", "timing never changes the annual total");
      await p.fill("#ret-weight-0", "abc");
      await p.locator("#ret-weight-0").blur();
      assert.equal(await p.inputValue("#ret-weight-0"), "1", "unreadable text keeps the last good value");
      for (let i = 0; i < 6; i++) await p.fill(`#ret-weight-${i}`, "0");
      await p.locator("#ret-weight-5").blur();
      await settle(p);
      assert.equal(await p.locator("#ret-pay-status").isVisible(), true);
      assert.equal(await shownRate(p, "ON"), even);
      await p.click('[data-ret-pay="even"]');
      await settle(p);
      assert.equal((await saved(p)).retirement[0].weights, null);
    },
  ],
  [
    "retirement: each person keeps their own inputs, and removing a partner removes theirs",
    async p => {
      await load(p);
      await open(p);
      await setBirth(p, 1955, 6);
      await p.click("#add-partner");
      await settle(p);
      assert.equal(await p.inputValue("#ret-birth-year"), "", "the partner starts blank");
      await setBirth(p, 1962, 3);
      assert.equal(await p.textContent("#retirement-sum"), `age ${NEWEST - 1962} in ${NEWEST}`);
      await p.click('#people .person[data-i="0"]');
      await settle(p);
      assert.equal(await p.inputValue("#ret-birth-year"), "1955");
      assert.equal(await p.inputValue("#ret-birth-month"), "6");
      assert.deepEqual(
        (await saved(p)).retirement.map(r => r.birthYear),
        [1955, 1962],
      );
      await p.click("#remove-partner");
      await settle(p);
      assert.equal((await saved(p)).retirement.length, 1);
      await p.click("#retirement-clear");
      await settle(p);
      assert.deepEqual((await saved(p)).retirement, []);
      assert.equal(await p.textContent("#retirement-sum"), "not set");
    },
  ],
  [
    "retirement: historical selected years apply retirement payroll and retain birth inputs",
    async p => {
      for (const year of supportedYears().filter(year => year < 2025)) {
        await load(p, { year, retirement: [{ birthYear: year - 70, birthMonth: 6 }] });
        await open(p);
        assert.equal(await p.locator("#retirement-gate").isVisible(), false);
        assert.equal(await p.textContent("#retirement-sum"), `age 70 in ${year}`);
        assert.match(await p.textContent("#retirement-status"), /CPP applies to 6 of 12 months/);
        assert.equal(await shownRate(p, "ON"), expectedRate(year, "ON", { ...blank(100000), age: 70, birthMonth: 6 }));
        assert.equal((await saved(p)).retirement[0].birthYear, year - 70);
      }
    },
  ],
  [
    "retirement: an age at the contribution start stays on ordinary payroll with a notice",
    async p => {
      const start = loadYear(NEWEST).federal.payroll.employeeRetirement.cpp.params.contributionStartAge;
      await load(p);
      const ordinary = await shownRate(p, "ON");
      await load(p, { retirement: [{ birthYear: NEWEST - start, birthMonth: 6 }] });
      assert.equal(await shownRate(p, "ON"), ordinary);
      assert.match(await p.textContent("#retirement-gate"), new RegExp(`you \\(age ${start}\\) in ${NEWEST}`));
      await load(p, { retirement: [{ birthYear: NEWEST + 5, birthMonth: 6 }] });
      assert.equal(await shownRate(p, "ON"), ordinary);
      assert.equal(await p.locator("#retirement-gate").isVisible(), true);
    },
  ],
  [
    "retirement: history includes historical payroll years and gives each row its own age",
    async p => {
      await load(p, { retirement: [{ birthYear: 1955, birthMonth: 6 }], historyOpen: true, historyMode: "nominal" });
      assert.equal(await p.locator("#history-view").isVisible(), true);
      assert.equal(await p.locator("#retirement-gate").isVisible(), false);
      const supported = supportedYears();
      const expected = supported.map(year => {
        const y = loadYear(year);
        const person = { ...blank(100000), age: year - 1955, birthMonth: 6 };
        const input = {
          ...household(person),
          driving: {
            km: loadYear(NEWEST).provinces.find(x => x.code === "ON").driving.distance,
            lPer100km: loadYear(NEWEST).federal.driving.efficiency,
          },
        };
        const r = historyComparison([y], loadCpi(), input, ["ON"], "nominal").rows[0].provinces[0];
        return [String(year), money(r.income), money(r.tax), rate(r.rate)];
      });
      assert.deepEqual(await historyRows(p), expected);
      assert.doesNotMatch(await p.textContent("#history-basis"), /retirement-age payroll years only/);
      const tip = await historyTip(p);
      assert.doesNotMatch(tip, /retirement-age CPP\/QPP is modelled only/);
      assert.match(tip, /each person's age in that year/);
      assert.doesNotMatch(tip, /childcare.*modelled only from/, "historical childcare now covers every row");
      assert.match(tip, /Age and pension credits are modelled for 2019–2026 only/);
      await p.click("#history-real");
      await settle(p);
      const real = await historyRows(p);
      assert.deepEqual(
        real.map(row => row[0]),
        supported.filter(year => loadCpi().values[year] != null).map(String),
      );
      const realTip = await historyTip(p);
      assert.doesNotMatch(realTip, /ages, rates/, "the fixed-age wording goes with these inputs");
      assert.match(realTip, /each person's age in that year/);
    },
  ],
  [
    "retirement: a history row at the contribution start age is left out; none left still renders",
    async p => {
      const start = loadYear(NEWEST).federal.payroll.employeeRetirement.cpp.params.contributionStartAge;
      const birthYear = NEWEST - start - 1; // old enough for the newest year, too young the year before
      await load(p, { retirement: [{ birthYear, birthMonth: 6 }], historyOpen: true, historyMode: "nominal" });
      assert.deepEqual(
        (await historyRows(p)).map(row => row[0]),
        [String(NEWEST)],
      );
      assert.ok((await historyTip(p)).includes(`${supportedYears()[0]}–${NEWEST - 1} left out`));
      await p.click("#history-real");
      await settle(p);
      assert.ok(await p.locator("#history-empty").isVisible());
      assert.match(await p.textContent("#history-empty"), /No year in this view covers/);
      assert.equal(await p.locator("#history-chart .col").count(), 0);
      assert.equal(await p.locator("#history-chart .cc").isVisible(), false);
      assert.equal(await p.textContent("#history-title"), "Ontario and Quebec over time");
      await p.click("#view-provinces");
      await settle(p);
      assert.equal(await p.locator("#province-view").isVisible(), true);
    },
  ],
  [
    "retirement: a QPP stop qualified by entitlement the next month (#270) and its payable date's own round trip",
    async p => {
      await load(p, EXAMPLE);
      await open(p);
      await setBirth(p, 1959, 1);
      assert.equal(await p.locator("#ret-qppPayableFrom-field").isVisible(), false, "no payable date before a stop");
      await setDate(p, "qppStop", 2025, 5);
      assert.equal(await p.locator("#ret-qppPayableFrom-field").isVisible(), true);
      assert.match(await p.textContent("#retirement-status"), /no effect/, "no pension date: the stop is ineligible");
      assert.equal(await shownQpp(p), 3616);
      await setDate(p, "qppPayableFrom", 2025, 6);
      assert.match(await p.textContent("#retirement-status"), /QPP applies to 5 of 12 months.*stop election is valid/);
      const { qpp, avg } = exampleResult();
      assert.equal(await shownQpp(p), qpp);
      assert.equal(qpp, 1376, "issue #270's figure, independent of the page");
      assert.equal(await shownRate(p, "QC"), `${(avg * 100).toFixed(1)}%`);
      assert.deepEqual(
        (await saved(p)).retirement[0],
        {
          ...EXAMPLE_ENTRY,
          pensionSince: { year: null, month: null },
          cppStop: { year: null, month: null },
          cppRestart: { year: null, month: null },
          qppRestart: { year: null, month: null },
          weights: null,
        },
        "no receipt date is invented",
      );
      // A June first payment is a separate fact: it alone wouldn't qualify a May form, and it changes nothing here.
      await setDate(p, "pensionSince", 2025, 6);
      assert.equal(await shownQpp(p), qpp);
      await p.selectOption("#ret-qppPayableFrom-month", "");
      await settle(p);
      assert.equal(await shownQpp(p), 3616, "half a payable date never reaches the engine");
      assert.deepEqual((await saved(p)).retirement[0].qppPayableFrom, { year: 2025, month: null });
      assert.deepEqual((await saved(p)).retirement[0].pensionSince, { year: 2025, month: 6 });
      await p.selectOption("#ret-qppPayableFrom-month", "6");
      await settle(p);
      const entered = (await saved(p)).retirement;
      const hash = await p.evaluate(() => location.hash);
      await loadLink(p, hash);
      assert.deepEqual((await saved(p)).retirement, entered, "shared link keeps both dates");
      await open(p);
      for (const [id, value] of [
        ["#ret-qppPayableFrom-year", "2025"],
        ["#ret-qppPayableFrom-month", "6"],
        ["#ret-pensionSince-year", "2025"],
        ["#ret-pensionSince-month", "6"],
      ])
        assert.equal(await p.inputValue(id), value, id);
      assert.equal(await shownQpp(p), qpp);
      await p.selectOption("#ret-qppStop-month", "");
      await settle(p);
      assert.equal(await p.locator("#ret-qppPayableFrom-field").isVisible(), false, "it goes with the stop");
      assert.equal(await p.textContent("#advanced-note-title"), "Also set:");
      await p.getByRole("button", { name: "Show CPP or QPP retirement pension payable from", exact: true }).click();
      assert.equal(await p.locator("#ret-qppPayableFrom-field").isVisible(), false, "Show keeps the date hidden");
      assert.equal(await p.locator(":focus").getAttribute("id"), "ret-qppStop-month");
      assert.deepEqual((await saved(p)).retirement[0].qppPayableFrom, { year: 2025, month: 6 }, "but is kept");
      await p.selectOption("#ret-qppStop-month", "5");
      await settle(p);
      assert.equal(await p.locator("#ret-qppPayableFrom-field").isVisible(), true);
      assert.equal(await p.inputValue("#ret-qppPayableFrom-month"), "6");
      assert.equal(await shownQpp(p), qpp);
    },
  ],
  [
    "retirement: history rows apply the payable-from date on its calendar month",
    async p => {
      await load(p, { ...EXAMPLE, retirement: [EXAMPLE_ENTRY], historyOpen: true, historyMode: "nominal" });
      const rows = await historyRows(p);
      const expected = (year, person) => {
        const input = exampleInput(person);
        const r = historyComparison([loadYear(year)], loadCpi(), input, ["QC"], "nominal").rows[0].provinces[0];
        return [String(year), money(r.income), money(r.tax), rate(r.rate)];
      };
      const row = year => rows.find(row => row[0] === String(year));
      for (const year of [2025, NEWEST]) assert.deepEqual(row(year), expected(year, examplePerson(year)), `${year}`);
      // Without the payable date the stop is ineligible, so a row that matched it would have dropped the field.
      const unstopped = { ...examplePerson(2025), employeePayroll: { qppElection: { stop: EXAMPLE_ENTRY.qppStop } } };
      assert.notDeepEqual(row(2025), expected(2025, unstopped));
    },
  ],
  [
    "retirement: storage and links restore every field, legacy links restore receipt, and damaged links fall back",
    async p => {
      await load(p);
      await open(p);
      await setBirth(p, 1956, 12);
      await setDate(p, "pensionSince", 2021, 7);
      await setDate(p, "cppStop", 2025, 6);
      await setDate(p, "cppRestart", NEWEST, 2);
      await setDate(p, "qppStop", NEWEST, 3);
      await setDate(p, "qppRestart", NEWEST + 1, 1);
      await setDate(p, "qppPayableFrom", NEWEST, 4);
      await p.click('[data-ret-pay="month"]');
      await p.fill("#ret-weight-11", "0.5");
      await p.locator("#ret-weight-11").blur();
      await settle(p);
      const entered = (await saved(p)).retirement;
      const result = await shownRate(p, "ON");
      const hash = await p.evaluate(() => {
        const hash = location.hash;
        history.replaceState(null, "", location.pathname);
        return hash;
      });
      assert.ok(new URLSearchParams(hash.slice(1)).has("retirement"));
      await p.reload();
      await settle(p);
      assert.deepEqual((await saved(p)).retirement, entered, "local storage");
      assert.equal(await shownRate(p, "ON"), result);
      await loadLink(p, hash);
      assert.deepEqual((await saved(p)).retirement, entered, "shared link");
      assert.equal(await shownRate(p, "ON"), result);
      await open(p);
      assert.equal(await p.inputValue("#ret-cppStop-year"), "2025");
      assert.equal(await p.inputValue("#ret-cppStop-month"), "6");
      assert.equal(await p.inputValue("#ret-weight-11"), "0.5");
      assert.equal(await p.inputValue("#ret-qppPayableFrom-year"), String(NEWEST));
      assert.equal(await p.inputValue("#ret-qppPayableFrom-month"), "4");
      assert.equal(await p.inputValue("#ret-pensionSince-month"), "7", "the receipt date keeps its own month");

      const legacy = new URLSearchParams({
        s: "1",
        year: String(EXAMPLE.year),
        home: JSON.stringify(EXAMPLE.home),
        dest: JSON.stringify(EXAMPLE.dest),
        people: JSON.stringify(EXAMPLE.people),
        retirement: JSON.stringify([
          { birthYear: 1959, birthMonth: 1, pensionSince: { year: 2025, month: 4 }, qppStop: EXAMPLE_ENTRY.qppStop },
        ]),
      });
      await loadLink(p, `#${legacy}`);
      await open(p);
      assert.equal(await p.inputValue("#ret-pensionSince-year"), "2025");
      assert.equal(await p.inputValue("#ret-pensionSince-month"), "4");
      assert.equal(await p.inputValue("#ret-qppStop-year"), "2025");
      assert.equal(await p.inputValue("#ret-qppStop-month"), "5");
      assert.equal(await p.inputValue("#ret-qppPayableFrom-year"), "");
      assert.equal(await p.inputValue("#ret-qppPayableFrom-month"), "");
      assert.equal(await shownQpp(p), exampleResult().qpp, "the earlier receipt still qualifies the stop");

      await load(p);
      const ordinary = await shownRate(p, "ON");
      const damaged = JSON.stringify([
        { birthYear: "x", birthMonth: 6, age: null, cppStop: { year: 1e308, month: 40 }, weights: [Number.MAX_VALUE] },
      ]);
      for (const value of [damaged, "{bad", "null", "[null,null]"]) {
        await p.evaluate(
          ({ value, year }) => {
            localStorage.clear();
            const hash = new URLSearchParams({ s: "1", year: String(year), retirement: value });
            history.replaceState(
              null,
              "",
              `${location.pathname}#${hash}&people=${encodeURIComponent('[{"ord":100000}]')}`,
            );
          },
          { value, year: NEWEST },
        );
        await p.reload();
        await settle(p);
        assert.equal(await shownRate(p, "ON"), ordinary, value);
        // The damaged entry keeps only its valid birth month, which the topic names as incomplete.
        const summary = value === damaged ? "Birth year needed" : "Age & pensions";
        assert.equal(await p.textContent("#tab-retirement-sum"), summary, value);
      }
      await load(p, { retirement: "junk" });
      assert.deepEqual((await saved(p)).retirement, []);
    },
  ],
];

export const RETIREMENT_RESPONSIVE_STEPS = [
  [
    "layout: retirement-age inputs fit with every field showing",
    async (p, scan) => {
      await load(p, { dest: "QC" });
      await open(p);
      await setBirth(p, 1956, 12);
      await setDate(p, "pensionSince", 2021, 7);
      await setDate(p, "cppStop", 2025, 6);
      await setDate(p, "qppStop", NEWEST, 3);
      await p.click('[data-ret-pay="month"]');
      await settle(p);
      for (const id of [
        "#ret-cppRestart-year",
        "#ret-qppRestart-month",
        "#ret-qppPayableFrom-month",
        "#ret-qppPayableFrom-year",
        "#ret-weight-11",
        "#retirement-clear",
      ])
        assert.equal(await p.locator(id).isVisible(), true, id);
      const width = p.viewportSize().width;
      const boxes = await p
        .locator("#retirement-details :is(input, select, .lbl, .info, button)")
        .evaluateAll(list =>
          list.filter(el => el.checkVisibility()).map(el => [el.id, el.getBoundingClientRect().right]),
        );
      for (const [id, right] of boxes) assert.ok(right <= width, `${id} ends at ${right}, past ${width}`);
      const clipped = await p
        .locator("#retirement-details input")
        .evaluateAll(list =>
          list.filter(el => el.checkVisibility() && el.scrollWidth > el.clientWidth + 1).map(el => el.id),
        );
      assert.deepEqual(clipped, []);
      assert.equal((await inspect(p)).scrollWidth <= width, true);
      const tip = p.getByRole("button", { name: "About QPP stop and restart forms", exact: true });
      await focusTooltip(p, tip);
      assert.equal(await p.locator("#tip").isVisible(), true);
      const box = await p.locator("#tip").boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, "tooltip fits width");
      assert.ok(box.y >= 0 && box.y + box.height <= p.viewportSize().height, "tooltip fits height");
      await p.keyboard.press("Escape");
      await tip.blur();
      await scan("retirement elections");
    },
    { contrast: ["retirement elections"] },
  ],
  [
    "layout: the pension payable-from date shows only with a QPP stop, and #270's example shows $1,376 of QPP",
    async (p, scan) => {
      await load(p, { ...EXAMPLE, retirement: [{ ...EXAMPLE_ENTRY, qppStop: { year: null, month: 5 } }] });
      await open(p);
      const field = p.locator("#ret-qppPayableFrom-field");
      assert.equal(await field.isVisible(), false, "half a stop date: no payable date");
      await p.getByRole("button", { name: "Show CPP or QPP retirement pension payable from", exact: true }).click();
      assert.equal(await p.locator(":focus").getAttribute("id"), "ret-qppStop-year");
      assert.equal(await field.isVisible(), false);
      assert.equal(await shownQpp(p), 3616);
      await setDate(p, "qppStop", 2025, 5);
      assert.equal(await field.isVisible(), true);
      assert.equal(await p.inputValue("#ret-qppPayableFrom-month"), "6", "a hidden payable date is kept");
      assert.equal(await shownQpp(p), 1376);
      const width = p.viewportSize().width;
      const right = await field.evaluate(el =>
        Math.max(...[...el.querySelectorAll("*")].map(child => child.getBoundingClientRect().right)),
      );
      assert.ok(right <= width, `the payable date ends at ${right}, past ${width}`);
      assert.equal((await inspect(p)).scrollWidth <= width, true);
      const tip = p.getByRole("button", { name: "About the pension payable-from month", exact: true });
      await focusTooltip(p, tip);
      const text = await p.textContent("#tip");
      assert.match(text, /not the month the first payment arrives/);
      assert.match(text, /the following month/);
      const box = await p.locator("#tip").boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, "tooltip fits width");
      assert.ok(box.y >= 0 && box.y + box.height <= p.viewportSize().height, "tooltip fits height");
      await scan("QPP payable-from date and tooltip");
      await p.keyboard.press("Escape");
      await tip.blur();
    },
    { contrast: ["QPP payable-from date and tooltip"] },
  ],
  [
    "layout: the contribution-entry notice fits beside the results",
    async p => {
      await load(p, { retirement: [{ birthYear: NEWEST - 18, birthMonth: 6 }] });
      assert.equal(await p.locator("#retirement-gate").isVisible(), true);
      assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
    },
  ],
  [
    "layout: retirement history shows its supported rows and tooltip",
    async p => {
      await load(p, { retirement: [{ birthYear: 1955, birthMonth: 6 }], historyOpen: true, historyMode: "nominal" });
      assert.equal(await p.locator("#history-rows tr").count(), supportedYears().length);
      await historyTip(p);
      assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
      await load(p);
    },
  ],
];

// Both mobile themes scan the elections and the payable-from field. Group the two dark states in one checkpoint.
const [electionsName, elections, electionsScans] = RETIREMENT_RESPONSIVE_STEPS[0];
const [, payableFrom, payableFromScans] = RETIREMENT_RESPONSIVE_STEPS[1];
export const DARK_RETIREMENT_STEP = [
  electionsName,
  async (p, scan) => {
    await elections(p, scan);
    await payableFrom(p, scan);
  },
  { contrast: [...electionsScans.contrast, ...payableFromScans.contrast] },
];
