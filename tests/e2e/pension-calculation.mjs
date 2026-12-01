import assert from "node:assert/strict";
import { loadYear } from "../../src/data/load.ts";
import { blank, compute } from "../../src/engine/index.ts";
import { settle } from "./page.mjs";
import { household, load } from "./senior-income.mjs";
import { chartOption } from "./topics.mjs";

export const PENSION_CALCULATION_STEPS = [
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
