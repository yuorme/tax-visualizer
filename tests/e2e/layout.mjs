// The workspace layout (#347): desktop and 375px light cover the workspace, topic levels, notices and keyboard paths.
// The 430px light run also checks the pinned chart, and both 375px themes scan the fresh page and the Show notice.
import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { load } from "./senior-income.mjs";
import { advancedNotice, openCredits, openTopic, setLevel, topicState } from "./topics.mjs";

const DESKTOP = 860; // the workspace puts results beside the editor from this width (styles.css, app.ts)
const saved = p => p.evaluate(() => localStorage.getItem("taxcmp"));
const type = async (p, selector, value) => {
  await p.fill(selector, value);
  await p.locator(selector).blur();
  await settle(p);
};
/** A fresh visit with no saved scenario. */
async function fresh(p) {
  await p.evaluate(() => {
    localStorage.clear();
    history.replaceState(null, "", location.pathname);
  });
  await p.reload();
  await settle(p);
}
const box = (p, selector) =>
  p.$eval(selector, el => {
    const { top, bottom, left, right } = el.getBoundingClientRect();
    return { top, bottom, left, right };
  });

async function showSaved(p, name, id) {
  const state = await saved(p);
  const results = await p.textContent("#detail-body");
  await p.getByRole("button", { name: `Show ${name}`, exact: true }).click();
  await settle(p);
  assert.equal((await topicState(p)).level, "advanced");
  assert.equal(await p.evaluate(() => document.activeElement.id), id);
  assert.equal(await saved(p), state, "Show preserves the scenario");
  assert.equal(await p.textContent("#detail-body"), results, "Show preserves results");
}

async function scanShowNotice(p, scan) {
  await openTopic(p, "home", "advanced");
  await type(p, "#property-tax-bill", "4,000");
  await setLevel(p, "basic");
  assert.equal(await p.locator("#advanced-values button[data-show]").isVisible(), true);
  await scan("notice with Show");
}

const showNoticeAxe = { axe: ["notice with Show"] };
export const SHOW_NOTICE_AXE_STEP = [
  "layout: the Advanced notice with a Show action is accessible",
  async (p, scan) => {
    await fresh(p);
    await scanShowNotice(p, scan);
    await fresh(p);
  },
  showNoticeAxe,
];

export const LAYOUT_STEPS = [
  [
    "layout: Portfolio entry counts when bracket tax and personal credits offset",
    async p => {
      await load(p, {
        year: 2026,
        useCredits: false,
        resultsView: "detail",
        people: [{ ord: 0, ed: 500 }],
        portfolios: [{ view: "portfolio", value: 10000, yieldPct: 5, canadian: 0, foreign: 0, bonds: 100 }],
      });
      await openTopic(p, "income", "basic");
      const federal = p.locator(".bracket-ledger").first();
      const amounts = async () => [
        await federal.locator("tr.top td").nth(2).textContent(),
        await federal
          .getByRole("row", { name: /^Bracket tax/ })
          .locator("td")
          .last()
          .textContent(),
        await federal
          .getByRole("row", { name: /^Less personal amount/ })
          .locator("td")
          .last()
          .textContent(),
        await federal.locator("tfoot tr:last-child td:last-child").textContent(),
      ];
      assert.deepEqual(await amounts(), ["$500", "$70", "−$70", "$0"]);
      const entry = (await advancedNotice(p)).values.find(v => v.label === "Portfolio entry");
      assert.equal(entry?.saved, false, "the calculated federal ledger changes even with zero net tax");
      await setLevel(p, "advanced");
      await p.click("#invest-view-manual");
      await settle(p);
      assert.deepEqual(await amounts(), ["$690", "$97", "−$97", "$0"]);
    },
  ],
  [
    "layout: partner stock allocation notices preserve geographic names",
    async p => {
      await load(p, {
        adults: 2,
        people: [{ ord: 0 }, { ord: 0 }],
        portfolios: [null, { view: "manual", canadian: 0, foreign: 0 }],
      });
      await openTopic(p, "income", "basic");
      assert.deepEqual(
        (await advancedNotice(p)).values.map(v => v.label),
        ["Partner · Canadian stocks", "Partner · U.S. & intl. stocks"],
      );
    },
  ],
  [
    "layout: shared manual scenarios retain their portfolio settings in Advanced",
    async p => {
      await fresh(p);
      await openTopic(p, "income", "advanced");
      await p.click("#invest-view-portfolio");
      await type(p, "#pf-value", "100000");
      await type(p, "#pf-yield", "7");
      await p.click("#invest-view-manual");
      await setLevel(p, "basic");
      const values = [
        { label: "Portfolio value", saved: true, show: true },
        { label: "Average yield", saved: true, show: true },
      ];
      assert.deepEqual((await advancedNotice(p))?.values, values);
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      await settle(p);
      assert.equal((await topicState(p)).level, "advanced", "recipient opens at Advanced");
      assert.deepEqual((await advancedNotice(p))?.values, values);
      await showSaved(p, "Average yield", "pf-yield");
      assert.equal(await p.inputValue("#pf-yield"), "7");
      await showSaved(p, "Portfolio value", "pf-value");
      assert.equal(await p.inputValue("#pf-value"), "100,000", "the next Show works with one click");
      assert.equal(await p.getAttribute("#invest-view-manual", "aria-pressed"), "true");
    },
  ],
  [
    "layout: Manual can inspect and edit the other income retained in Portfolio",
    async p => {
      await fresh(p);
      await openTopic(p, "income", "advanced");
      await type(p, "#oth", "1500");
      await p.click("#invest-view-portfolio");
      await type(p, "#oth", "11223");
      await p.click("#invest-view-manual");
      await setLevel(p, "basic");
      const label = "Other income, excluding portfolio interest";
      assert.deepEqual((await advancedNotice(p))?.values, [{ label, saved: true, show: true }]);
      await showSaved(p, label, "pf-other");
      assert.equal(await p.inputValue("#pf-other"), "11,223");
      const result = await p.textContent("#detail-body");
      await type(p, "#pf-other", "11224");
      assert.equal(await p.getAttribute("#invest-view-manual", "aria-pressed"), "true");
      assert.equal(await p.inputValue("#oth"), "1,500");
      assert.equal(await p.textContent("#detail-body"), result);
      await p.click("#invest-view-portfolio");
      assert.equal(await p.inputValue("#oth"), "11,224");
    },
  ],
  [
    "layout: Survivor Allowance counts when a comparison province awards relief",
    async p => {
      await load(p, {
        year: 2026,
        home: "NL",
        people: [{ ord: 0 }],
        homeValue: 300000,
        retirement: [{ birthYear: 1964, birthMonth: 6 }],
      });
      await openTopic(p, "home", "advanced");
      await p.check("#survivor-allowance");
      await p.selectOption("#home", "AB");
      await setLevel(p, "basic");
      const label = "Receives Allowance for the Survivor";
      assert.deepEqual((await advancedNotice(p))?.values, [{ label, saved: false, show: true }]);
      assert.match(await p.getAttribute("#col-NL", "aria-label"), /total \$1,349\b/);
      await p.selectOption("#dest", "NL");
      await showSaved(p, label, "survivor-allowance");
      await p.uncheck("#survivor-allowance");
      await settle(p);
      assert.match(await p.getAttribute("#col-NL", "aria-label"), /total \$2,031\b/);
    },
  ],
  [
    "layout: Show exposes a saved manual dividend or owner bill without changing modes",
    async p => {
      await fresh(p);
      await openTopic(p, "income", "advanced");
      await type(p, "#fd", "2500");
      await p.click("#invest-view-portfolio");
      await setLevel(p, "basic");
      await showSaved(p, "Foreign dividends", "fd");
      assert.equal(await p.inputValue("#fd"), "2,500");
      assert.equal(await p.getAttribute("#invest-view-portfolio", "aria-pressed"), "true");
      await openTopic(p, "home", "advanced");
      await type(p, "#property-tax-bill", "3500");
      await p.click('[data-tenure="rent"]');
      await setLevel(p, "basic");
      await showSaved(p, "Your annual property tax", "property-tax-bill");
      assert.equal(await p.inputValue("#property-tax-bill"), "3,500");
      assert.equal(await p.getAttribute('[data-tenure="rent"]', "aria-pressed"), "true");
      assert.equal(await p.isVisible("#hv"), false, "other owner fields stay hidden");
    },
  ],
  [
    "layout: the stop date counts only when complete and covered by payroll",
    async p => {
      await fresh(p);
      await openTopic(p, "retirement", "advanced");
      await type(p, "#ret-birth-year", "1960");
      await p.selectOption("#ret-birth-month", "1");
      await type(p, "#ret-cppStop-year", "2025");
      const stop = p.getByRole("listitem").filter({ hasText: "CPP stop form delivered" });
      const payroll = p
        .locator("#detail-body h4")
        .filter({ hasText: /^Payroll/ })
        .first()
        .locator("+ table tfoot .r");
      const fullPayroll = await payroll.textContent();
      await setLevel(p, "basic");
      assert.equal(await stop.locator(".saved-tag").isVisible(), true, "year alone is a draft");
      await setLevel(p, "advanced");
      await p.selectOption("#ret-cppStop-month", "6");
      await setLevel(p, "basic");
      await settle(p);
      assert.equal(await stop.isVisible(), true);
      assert.match(await p.textContent("#retirement-status"), /no effect/);
      assert.equal(await stop.locator(".saved-tag").isVisible(), true, "no pension start makes the stop ineligible");
      assert.equal(await payroll.textContent(), fullPayroll);
      await type(p, "#ret-pensionSince-year", "2025");
      await p.selectOption("#ret-pensionSince-month", "1");
      await settle(p);
      assert.match(await p.textContent("#retirement-status"), /stop election is valid/);
      assert.equal(await stop.locator(".saved-tag").isVisible(), false);
      assert.notEqual(await payroll.textContent(), fullPayroll, "a valid stop changes the actual payroll");
      await type(p, "#ret-birth-year", "2015");
      assert.equal(await stop.locator(".saved-tag").isVisible(), true, "ordinary youth payroll ignores the date");
    },
  ],
  [
    "layout: Basic includes pension start and municipal rate; renter relief is Advanced",
    async p => {
      await fresh(p);
      await openTopic(p, "retirement", "basic");
      await type(p, "#ret-birth-year", "1960");
      await p.selectOption("#ret-birth-month", "1");
      assert.equal(await p.isVisible("#ret-pensionSince-month"), true);
      assert.equal(await p.isVisible("#ret-cppStop-month"), false);
      await openTopic(p, "home", "basic");
      assert.equal(await p.isVisible("#pr-rate"), true);
      assert.equal(await p.isVisible("#property-tax-bill"), false);
      await p.selectOption("#tax-year", "2024");
      await p.selectOption("#home", "ON");
      await p.click('[data-tenure="rent"]');
      await settle(p);
      assert.equal(await p.isVisible("#survivor-allowance"), false);
      await setLevel(p, "advanced");
      assert.equal(await p.isVisible("#survivor-allowance"), true);
    },
  ],
  [
    "layout: desktop history stays in view beside December pay",
    async p => {
      const original = p.viewportSize();
      if (original.width < DESKTOP) return;
      await p.setViewportSize({ width: 1280, height: 800 });
      try {
        await fresh(p);
        await p.click("#view-history");
        await openTopic(p, "retirement", "advanced");
        await type(p, "#ret-birth-year", "1960");
        await p.selectOption("#ret-birth-month", "1");
        await p.click('[data-ret-pay="month"]');
        await p.focus("#ret-weight-11");
        await settle(p);
        const pane = await box(p, "#results");
        const field = await box(p, "#ret-weight-11");
        assert.ok(field.top >= 0 && field.bottom <= 800 && field.right < pane.left, "December pay is beside history");
        assert.ok(pane.top >= 0 && pane.bottom <= 800, `history pane at ${pane.top} to ${pane.bottom}`);
      } finally {
        await p.setViewportSize(original);
      }
    },
  ],
  [
    "layout: a new visit opens Other income at Basic, with no accessibility violations",
    async (p, scan) => {
      await fresh(p);
      assert.deepEqual(await topicState(p), { open: ["income"], panels: ["panel-income"], level: "basic" });
      assert.equal(await p.locator("main").count(), 1, "one main landmark");
      const headings = await p.$$eval("h1, h2, h3, h4", list =>
        list.filter(h => h.checkVisibility()).map(h => Number(h.tagName[1])),
      );
      for (const [i, level] of headings.entries())
        if (i > 0) assert.ok(level <= headings[i - 1] + 1, `heading levels skip: ${headings.join(" ")}`);
      const names = await p.$$eval("#home option, #dest option", options => options.map(o => o.textContent));
      assert.ok(names.includes("Ontario") && names.includes("Newfoundland and Labrador"), "full province names");
      await scan("fresh Basic page");
    },
    { axe: ["fresh Basic page"] },
  ],
  [
    "layout: the breakdown leads beside the desktop editor; phones lead with net bars and open it in place",
    async p => {
      const desktop = p.viewportSize().width >= DESKTOP;
      assert.equal(await p.isChecked("#show-composition"), desktop);
      assert.equal(await p.locator(".legend").isVisible(), desktop);
      assert.equal(await p.locator("#col-ON .stack").isVisible(), desktop);
      assert.equal(await p.locator("#col-ON .net-bar").isVisible(), !desktop);
      if (!desktop) {
        const top = () =>
          p.$eval("#results", el => {
            scrollTo(0, 0);
            return el.getBoundingClientRect().top;
          });
        const before = await top();
        await p.check("#show-composition");
        await settle(p);
        assert.equal(await p.locator(".legend").isVisible(), true, "one tap opens the breakdown");
        assert.equal(await p.locator("#col-ON .stack").isVisible(), true);
        assert.equal(await top(), before, "the breakdown opens in place");
        await p.uncheck("#show-composition");
        await settle(p);
      }
    },
  ],
  [
    "layout: the chart is one Tab stop, and arrow keys move between provinces in displayed order",
    async p => {
      const buttons = p.locator("#cols button.code");
      assert.equal(await buttons.count(), 13);
      assert.equal(await p.locator('#cols button.code[tabindex="0"]').count(), 1);
      const order = await buttons.evaluateAll(list => list.map(b => b.closest(".col").id));
      await p.locator('#cols button.code[tabindex="0"]').focus();
      const focused = () => p.evaluate(() => document.activeElement.closest(".col")?.id ?? null);
      const start = order.indexOf(await focused());
      await p.keyboard.press("ArrowRight");
      assert.equal(await focused(), order[(start + 1) % 13]);
      assert.equal(await p.locator("#tip").isVisible(), true, "focus shows the province's figures");
      assert.match(await p.textContent("#tip"), /net tax · .* of income · .* marginal/);
      await p.keyboard.press("End");
      assert.equal(await focused(), order[12]);
      await p.keyboard.press("Home");
      assert.equal(await focused(), order[0]);
      assert.equal(await p.locator('#cols button.code[tabindex="0"]').count(), 1, "still a single Tab stop");
      await p.keyboard.press("Tab");
      assert.equal(await focused(), null, "Tab leaves the chart");
      await p.keyboard.press("Escape");
      await p.evaluate(() => document.activeElement.blur());
    },
  ],
  [
    "layout: on phones the chart stays in view above the field being edited, and is released on short screens",
    async p => {
      await p.click("#view-provinces");
      const { width, height } = p.viewportSize();
      if (width >= DESKTOP) {
        // Desktop: the results pane stays beside the editor while it scrolls.
        await openTopic(p, "driving", "advanced");
        await p.focus("#eff");
        const plot = await box(p, "#cols");
        assert.ok(plot.top >= 0 && plot.bottom <= height, "the chart is in view beside the editor");
        assert.ok(plot.left > (await box(p, "#eff")).right, "the chart is beside the editor");
        return;
      }
      await openTopic(p, "driving", "advanced");
      await p.evaluate(() => scrollTo(0, 0));
      await p.focus("#eff");
      await settle(p);
      const plot = await box(p, "#cols");
      const field = await box(p, "#eff");
      assert.ok(plot.top >= 0 && plot.bottom <= height, `the chart is in view (${plot.top}–${plot.bottom})`);
      assert.ok(field.top >= plot.bottom, "the pinned chart doesn't cover the field being edited");
      assert.ok(field.bottom <= height, "the field is in view");
      await p.setViewportSize({ width, height: 460 });
      await settle(p);
      assert.equal(await p.$eval("#results", el => getComputedStyle(el).position), "static");
      await p.setViewportSize({ width, height });
      await settle(p);
      assert.equal(await p.$eval("#results", el => getComputedStyle(el).position), "sticky");
      await p.evaluate(() => scrollTo(0, 0));
    },
  ],
  [
    "layout: the level is kept for this visit only, and switching it never changes a value",
    async p => {
      await fresh(p);
      await openTopic(p, "home", "advanced");
      await openTopic(p, "income");
      assert.equal((await topicState(p)).level, "basic", "each topic has its own level");
      await openTopic(p, "home");
      assert.equal((await topicState(p)).level, "advanced", "the level is remembered within the visit");
      const before = await saved(p);
      await setLevel(p, "basic");
      await setLevel(p, "advanced");
      assert.equal(await saved(p), before, "switching level changes nothing saved");
      assert.doesNotMatch(before, /advanced|basic|level/i, "the level isn't stored");
      assert.doesNotMatch(p.url(), /advanced|basic|level/i, "the level isn't in the link");
      await p.reload();
      await settle(p);
      assert.deepEqual(await topicState(p), { open: ["home"], panels: ["panel-home"], level: "basic" });
    },
  ],
  [
    "layout: hidden advanced values are named for both adults, and Show opens the level, adult and field",
    async (p, scan) => {
      await fresh(p);
      await p.click("#add-partner");
      await settle(p);
      await openTopic(p, "income", "advanced");
      await type(p, "#fd", "5,000");
      await p.click('#people .person[data-i="0"]');
      await settle(p);
      const results = await p.textContent("#detail-body");
      await setLevel(p, "basic");
      assert.equal(await p.textContent("#detail-body"), results, "Basic still counts the hidden value");
      assert.deepEqual(await advancedNotice(p), {
        title: "Set in Advanced:",
        values: [{ label: "Partner · foreign dividends", saved: false, show: true }],
      });
      assert.equal(await p.locator("#advanced-note").isVisible(), true, "the notice is visible beside the results");
      assert.equal(await p.locator("#tab-income .custom-marker").isVisible(), true);
      await p.click('#advanced-values button[data-show="0"]');
      await settle(p);
      assert.equal((await topicState(p)).level, "advanced");
      assert.equal(await p.getAttribute('#people .person[data-i="1"]', "aria-pressed"), "true", "Show picks Partner");
      assert.equal(await p.evaluate(() => document.activeElement.id), "fd", "Show focuses the field");
      assert.equal(await p.inputValue("#fd"), "5,000");
      assert.equal(await advancedNotice(p), null, "nothing is hidden now");
      if (p.viewportSize().width >= DESKTOP) {
        await fresh(p);
        return;
      }
      // A value that doesn't change the result yet is still named, marked Saved.
      await openTopic(p, "driving", "advanced");
      await type(p, "#eff", "12");
      await type(p, "#km", "0");
      await setLevel(p, "basic");
      assert.deepEqual(await advancedNotice(p), {
        title: "Set in Advanced:",
        values: [{ label: "Fuel efficiency", saved: true, show: true }],
      });
      await p.click('#advanced-values button[data-show="0"]');
      await settle(p);
      assert.equal(await p.evaluate(() => document.activeElement.id), "eff");
      await p.click("#km-reset");
      await p.click("#eff-reset");
      await settle(p);
      // Personal amounts and refundable credits switched off are stated beside the result.
      await openCredits(p);
      await p.click('label[for="bpa-toggle"]');
      await settle(p);
      assert.equal(await p.textContent("#credit-notice"), "Personal amounts off");
      assert.equal(await p.locator("#credit-notice").isVisible(), true);
      assert.match(await p.textContent("#tab-family-sum"), /Personal amounts off$/);
      await p.click('label[for="bpa-toggle"]');
      await settle(p);
      assert.equal(await p.locator("#credit-notice").isVisible(), false);
      await scanShowNotice(p, scan);
      await fresh(p);
    },
    showNoticeAxe,
  ],
];
