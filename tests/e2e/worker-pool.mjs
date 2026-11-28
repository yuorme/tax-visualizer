// Build first, then run: node tests/e2e/worker-pool.mjs
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { chromium } from "playwright";
import { profiles } from "./results-profiles.mjs";

const url = new URL("../../dist/index.html", import.meta.url).href;
const browser = await chromium.launch();
const cdp = await browser.newBrowserCDPSession();
const workers = new Set();
cdp.on("Target.targetCreated", ({ targetInfo }) => workers.add(targetInfo.targetId));
cdp.on("Target.targetDestroyed", ({ targetId }) => workers.delete(targetId));
await cdp.send("Target.setDiscoverTargets", { discover: true, filter: [{ type: "worker" }] });
const settle = page => page.waitForFunction(() => document.body.dataset.calculating === "false");
async function waitForWorkers(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await setTimeout(50);
  }
  assert.ok(predicate(), `unexpected worker targets: ${[...workers]}`);
}

try {
  for (const [cores, expectedWorkers] of [
    [1, 1],
    [2, 2],
    [10, 4],
  ]) {
    const page = await browser.newPage();
    await page.route("https://**/*", route => route.abort());
    await page.addInitScript(
      ({ cores, state }) => {
        Object.defineProperty(navigator, "hardwareConcurrency", { value: cores });
        localStorage.setItem("taxcmp", JSON.stringify(state));
      },
      { cores, state: profiles[0].state },
    );
    await page.goto(url);
    await settle(page);
    await waitForWorkers(() => workers.size === expectedWorkers);
    const original = [...workers];
    await page.fill("#income", "100");
    await settle(page);
    assert.deepEqual([...workers], original, "the same workers serve successive jobs");
    await page.evaluate(() => {
      const input = document.querySelector("#income");
      for (const value of ["200", "300"]) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await settle(page);
    await waitForWorkers(() => workers.size === expectedWorkers && original.every(id => !workers.has(id)));
    assert.match(await page.textContent("#cmp-eyebrow"), /82,300/);
    assert.equal(await page.locator("[id^=col-]").count(), 13);
    await page.close();
    await waitForWorkers(() => workers.size === 0);
    console.log(`${cores} reported cores: ${expectedWorkers} workers, all superseded workers stopped`);
  }
} finally {
  await browser.close();
}
