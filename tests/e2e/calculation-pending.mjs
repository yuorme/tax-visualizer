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
  "#tab-retirement-sum",
  "#tab-family-sum",
  "#tab-home-sum",
  "#tab-driving-sum",
  "#home-score",
  "#dest-score",
  "#pin-scores",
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

async function deductionName(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#deductions summary" });
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    return nodes[0]?.name?.value;
  } finally {
    await cdp.detach();
  }
}

export const CALCULATION_PENDING_STEPS = [
  [
    "layout: pending and failed results stay hidden at every scroll position without moving the page",
    async (page, scan) => {
      // Keep the real worker response at the message boundary so pending checks cannot race its completion.
      await page.addInitScript(() => {
        const Original = window.Worker;
        window.heldCalculationReplies = [];
        window.Worker = class extends Original {
          constructor(...args) {
            super(...args);
            window.calculationWorker = this;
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
          { ord: 100, oth: 80000, rrsp: 1234, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
          { ord: 0, oth: 0 },
        ],
      });
      assert.match(await page.textContent("#cmp-eyebrow"), /82,100/);
      await page.locator(".cc-scroll").scrollIntoViewIfNeeded();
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
      for (const selector of ["#chart-title", ".cc-scroll"]) await pendingAt(page, selector);
      await scan("pending results");
      await release(page);
      assert.match(await page.textContent("#cmp-eyebrow"), /82,400/);
      for (const selector of ["#chart-title", ".cc-scroll"])
        assert.equal(await page.locator(selector).isVisible(), true);

      await page.click("#view-history");
      await settle(page);
      assert.ok(await page.locator("#history-rows tr[data-year]").count());
      const historyHeight = await page.$eval("#history-view", el => el.getBoundingClientRect().height);
      await holdAndChange(page, 500);
      assert.equal(await page.$eval("#history-view", el => el.getBoundingClientRect().height), historyHeight);
      await pendingAt(page, "#history-chart .cc");
      await release(page);
      assert.equal(await page.locator("#history-chart .cc").isVisible(), true);

      await page.click("#view-detail");
      await settle(page);
      await holdAndChange(page, 102);
      await pendingAt(page, "#cmp-eyebrow");
      await pendingAt(page, "#detail-body .ledger:last-child tr:last-child");
      await release(page);
      assert.match(await page.textContent("#cmp-eyebrow"), /82,102/);
      for (const selector of ["#cmp-eyebrow", "#detail-body"])
        assert.equal(await page.locator(selector).isVisible(), true);
      await page.evaluate(() =>
        document.querySelector("#detail-body .ledger:last-child tr:last-child").scrollIntoView({ block: "center" }),
      );
      const beforeFailure = await geometry(page);
      assert.match(await deductionName(page), /1,234/);
      await page.evaluate(() => {
        window.holdCalculationReplies = true;
        for (const id of ["income", "rrsp"]) {
          const input = document.getElementById(id);
          input.value = "7777";
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
      assert.match(await deductionName(page), /7,777/);
      await page.evaluate(() =>
        window.calculationWorker.dispatchEvent(new ErrorEvent("error", { message: "Forced worker failure" })),
      );
      await page.waitForFunction(
        () => document.querySelector("#calculation-status").textContent === "Calculation unavailable",
      );
      const failed = await page.evaluate(() => {
        const status = document.querySelector("#calculation-status");
        const box = status.getBoundingClientRect();
        return {
          inView: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth,
          busy: document.querySelector("#detail").getAttribute("aria-busy"),
          input: JSON.parse(localStorage.getItem("taxcmp")).people[0].ord,
        };
      });
      assert.deepEqual(failed, { inView: true, busy: "false", input: 7777 });
      assert.deepEqual(await geometry(page), beforeFailure, "failure keeps the ledger's layout and scroll position");
      for (const selector of [...surfaces, ...summaries]) {
        assert.equal(await page.locator(selector).isVisible(), false, `${selector} must hide failed results`);
      }
      assert.doesNotMatch(await page.locator("body").ariaSnapshot(), /82,102/);
      const deductionDisclosure = await deductionName(page);
      assert.match(deductionDisclosure, /7,777/);
      assert.doesNotMatch(deductionDisclosure, /1,234/);
      await scan("failed calculation");
      await holdAndChange(page, 7778);
      // Reject this revision, then start another render before its error handler can run.
      await page.evaluate(() => {
        window.calculationWorker.dispatchEvent(new ErrorEvent("error", { message: "Obsolete failure" }));
        const input = document.querySelector("#income");
        input.value = "7777";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await pendingAt(page, "#detail-body .ledger:last-child tr:last-child");
      await release(page);
      assert.match(await page.textContent("#cmp-eyebrow"), /89,777/);
      await load(page);
    },
    { contrast: ["pending results", "failed calculation"] },
  ],
];
