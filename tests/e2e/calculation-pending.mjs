import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { load } from "./senior-income.mjs";

const surfaces = ["#chart-title", ".cc-scroll", "#cmp-eyebrow", "#detail-body"];
const summaries = [
  "#other-sum",
  "#invest-sum",
  "#cred-sum",
  "#cred-list",
  "#prop-sum",
  "#fuel-sum",
  "#retirement-status",
  "#retirement-sum",
  "#tab-income-sum",
  "#tab-home-sum",
  "#tab-credits-sum",
  "#tab-driving-sum",
  "#ded-total",
  "#max-rrsp",
];

const geometry = page =>
  page.evaluate(
    selectors => ({
      height: document.documentElement.scrollHeight,
      scroll: scrollY,
      boxes: selectors.map(selector => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return { top: box.top + scrollY, height: box.height, width: box.width };
      }),
    }),
    surfaces,
  );

async function holdAndChange(page, income) {
  await page.evaluate(income => {
    window.holdCalculationReplies = true;
    const el = document.querySelector("#income");
    el.value = String(income);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, income);
  await page.waitForFunction(() => document.body.dataset.calculating === "true");
}

async function release(page) {
  await page.evaluate(() => {
    window.holdCalculationReplies = false;
    for (const { worker, data } of window.heldCalculationReplies.splice(0))
      worker.dispatchEvent(new MessageEvent("message", { data }));
  });
  await settle(page);
}

async function pendingAt(page, selector) {
  await page.evaluate(selector => document.querySelector(selector).scrollIntoView({ block: "center" }), selector);
  const state = await page.evaluate(selector => {
    const status = document.querySelector("#calculation-status");
    const box = status.getBoundingClientRect();
    return {
      visibility: getComputedStyle(document.querySelector(selector)).visibility,
      message: status.textContent,
      statusInView: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
      sideways: document.documentElement.scrollWidth > innerWidth,
    };
  }, selector);
  assert.equal(state.visibility, "hidden", `${selector} must hide stale results while calculating`);
  assert.equal(state.message, "Calculating…");
  assert.ok(state.statusInView, `pending message remains visible when scrolled to ${selector}`);
  assert.equal(state.sideways, false);
}

export const CALCULATION_PENDING_STEPS = [
  [
    "layout: pending results stay hidden at every scroll position without moving the page",
    async page => {
      // Keep the real worker response at the message boundary so pending checks cannot race its completion.
      await page.addInitScript(() => {
        const Original = window.Worker;
        window.heldCalculationReplies = [];
        window.Worker = class extends Original {
          constructor(...args) {
            super(...args);
            this.addEventListener("message", event => {
              if (!window.holdCalculationReplies) return;
              event.stopImmediatePropagation();
              window.heldCalculationReplies.push({ worker: this, data: event.data });
            });
          }
        };
      });
      await load(page, {
        year: 2026,
        home: "ON",
        adults: 2,
        spouse: true,
        retirement: [
          { birthYear: 1958, birthMonth: 1 },
          { birthYear: 1958, birthMonth: 1 },
        ],
        people: [
          { ord: 100, oth: 80000, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
          { ord: 0, oth: 0 },
        ],
      });
      assert.match(await page.textContent("#cmp-eyebrow"), /82,100/);
      await page.evaluate(() =>
        [...document.querySelectorAll("#detail-body tr")].at(-1).scrollIntoView({ block: "end" }),
      );
      const before = await geometry(page);
      await holdAndChange(page, 400);
      assert.deepEqual(await geometry(page), before, "hiding stale province results preserves all page geometry");
      for (const selector of [...surfaces, ...summaries]) {
        assert.equal(
          await page.$eval(selector, el => getComputedStyle(el).visibility),
          "hidden",
          `${selector} is pending`,
        );
      }
      for (const selector of surfaces) await pendingAt(page, selector);
      // Check the bottom of the long ledger too, where a section-header message alone would be offscreen.
      await pendingAt(page, "#detail-body .ledger:last-child tr:last-child");
      await release(page);
      assert.match(await page.textContent("#cmp-eyebrow"), /82,400/);
      for (const selector of surfaces) assert.equal(await page.locator(selector).isVisible(), true);

      await page.click("#view-history");
      await settle(page);
      assert.ok(await page.locator("#history-rows tr[data-year]").count());
      const historyHeight = await page.$eval("#history-view", el => el.getBoundingClientRect().height);
      await holdAndChange(page, 500);
      assert.equal(await page.$eval("#history-view", el => el.getBoundingClientRect().height), historyHeight);
      await pendingAt(page, ".history-table");
      await release(page);
      assert.equal(await page.locator(".history-table").isVisible(), true);
      await load(page);
    },
  ],
];
