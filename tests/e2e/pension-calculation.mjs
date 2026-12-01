import assert from "node:assert/strict";
import { loadYear } from "../../src/data/load.ts";
import { blank, compute } from "../../src/engine/index.ts";
import { settle } from "./page.mjs";
import { household, load } from "./senior-income.mjs";
import { chartOption, openTopic } from "./topics.mjs";

export const PENSION_CALCULATION_STEPS = [
  [
    "the current pension chart is visible while Saved comparisons are pending",
    async page => {
      // Hold actual comparison requests before they run. A combined chart-and-badges request would also be held.
      await page.addInitScript(() => {
        window.heldBadgeJobs = [];
        window.Worker = class extends Worker {
          postMessage(request, ...rest) {
            if (window.holdBadges && Object.keys(request.job?.withoutValue ?? {}).length) {
              window.heldBadgeJobs.push({ worker: this, release: () => super.postMessage(request, ...rest) });
            } else super.postMessage(request, ...rest);
          }
          terminate() {
            this.terminated = true;
            super.terminate();
          }
        };
      });
      await load(page, {
        year: 2026,
        adults: 2,
        spouse: true,
        propertyTaxBill: 3500,
        eff: 12,
        km: 0,
        whRate: 0.3,
        people: [{ ord: 40000, fd: 3000, retirementIncome: [{ type: "rppLifetime", amount: 10000 }] }, { ord: 0 }],
      });
      await openTopic(page, "driving", "basic");
      await page.evaluate(() => {
        window.holdBadges = true;
      });
      const chart = page.locator("#col-ON");
      let previous = await chart.getAttribute("aria-label");
      for (const [i, salary] of ["50000", "60000"].entries()) {
        await page.fill("#income", salary);
        await page.waitForFunction(n => window.heldBadgeJobs.length === n, i + 1);
        assert.equal(
          await page.getAttribute("#province-view", "aria-busy"),
          "false",
          "chart published ahead of comparisons",
        );
        assert.equal(await chart.isVisible(), true);
        const current = await chart.getAttribute("aria-label");
        assert.notEqual(current, previous, "the visible chart includes the salary edit");
        previous = current;
        assert.equal(await page.getAttribute("#advanced-values", "aria-busy"), "true");
      }
      assert.equal(
        await page.evaluate(() => window.heldBadgeJobs[0].worker.terminated),
        true,
        "new salary cancels old comparisons",
      );
      await page.evaluate(() => {
        window.holdBadges = false;
        window.heldBadgeJobs.at(-1).release();
      });
      await settle(page);
      assert.equal(
        await page.locator("#advanced-values .saved-tag").isVisible(),
        true,
        "zero driving leaves the efficiency override Saved",
      );
    },
  ],
  [
    "pension calculation stays responsive, cancels stale work and caches display changes",
    async page => {
      // Observe actual worker cancellation, including documents loaded by the saved-state fixture.
      await page.addInitScript(() => {
        const Original = window.Worker;
        window.workerCounts = { starts: 0, terminations: 0 };
        window.Worker = class extends Original {
          constructor(...args) {
            super(...args);
            window.workerCounts.starts++;
          }
          terminate() {
            window.workerCounts.terminations++;
            super.terminate();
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
          { ord: 0, oth: 80000, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
          { ord: 0, oth: 0 },
        ],
      });
      const cdp = await page.context().newCDPSession(page);
      await page.evaluate(() => {
        let start = 0;
        document.addEventListener(
          "input",
          event => {
            if (event.target.id === "income") start = performance.now();
          },
          true,
        );
        document.addEventListener("input", event => {
          if (event.target.id !== "income") return;
          const eventStart = start;
          const eventMs = performance.now() - eventStart;
          window.pensionInputFrame = new Promise(resolve =>
            requestAnimationFrame(() =>
              resolve({
                eventMs,
                frameMs: performance.now() - eventStart,
                trusted: event.isTrusted,
              }),
            ),
          );
        });
      });
      try {
        for (const rate of [1, 4]) {
          await cdp.send("Emulation.setCPUThrottlingRate", { rate });
          await page.fill("#income", String(rate * 100));
          const timing = await page.evaluate(() => window.pensionInputFrame);
          console.log(`pension input ${rate}x: ${JSON.stringify(timing)}`);
          assert.ok(timing.trusted, "measure a Chromium input event, not a direct engine invocation");
          assert.ok(
            timing.eventMs < 500 && timing.frameMs < 500,
            `input handler and next frame stay responsive at ${rate}x page CPU (workers are not throttled)`,
          );
          await settle(page);
        }
        // Both events happen while the first expensive job is in flight: termination must interrupt it.
        await page.evaluate(() => {
          const el = document.querySelector("#income");
          for (const value of [200, 7777]) {
            el.value = String(value);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
        await settle(page);
        assert.ok(await page.evaluate(() => window.workerCounts.terminations > 0), "stale work is terminated");
        const y = loadYear(2026),
          p = y.provinces.find(p => p.code === "ON");
        const expected = compute(
          y,
          p,
          household(
            [
              {
                ...blank(7777),
                oth: 80000,
                age: 68,
                birthMonth: 1,
                retirementIncome: [{ type: "rppLifetime", amount: 2000 }],
              },
              { ...blank(0), age: 68, birthMonth: 1 },
            ],
            0,
            { useCredits: true },
          ),
        );
        const suffix = page.viewportSize().width < 500 ? "" : "%";
        assert.equal(
          await page.textContent("#col-ON .cv"),
          `${(expected.avg * 100).toFixed(1)}${suffix}`,
          "only newest input is published",
        );
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp")).people[0].ord), 7777);
        const cachedCycle = await page.evaluate(() => {
          const before = { ...window.workerCounts };
          const el = document.querySelector("#income");
          for (const value of [12345, 7777]) {
            el.value = String(value);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
          return { before, after: { ...window.workerCounts } };
        });
        assert.equal(
          cachedCycle.after.terminations,
          cachedCycle.before.terminations + 1,
          "7777 → 12345 → cached 7777 terminates the obsolete job immediately",
        );
        assert.equal(cachedCycle.after.starts, cachedCycle.before.starts, "returning to cache starts no worker");
        await settle(page);
        assert.equal(await page.textContent("#col-ON .cv"), `${(expected.avg * 100).toFixed(1)}${suffix}`);
        const before = await page.evaluate(() => window.workerCounts);
        await chartOption(page, "#sort-geo");
        await settle(page);
        assert.deepEqual(
          await page.evaluate(() => window.workerCounts),
          before,
          "display changes reuse completed results",
        );
      } finally {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        await cdp.detach();
      }
      await load(page);
    },
  ],
];
