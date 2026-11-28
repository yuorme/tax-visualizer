// Build first, then run: node tests/e2e/results-benchmark.mjs [html] [results.json]
// The optional result dump contains the entire worker reply for every measured edit and initial fixture.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { profiles } from "./results-profiles.mjs";

const [htmlPath = "dist/index.html", resultsPath] = process.argv.slice(2);
const html = fs.readFileSync(htmlPath, "utf8");
const browser = await chromium.launch();
const results = {};
try {
  for (const { name, state, selector, values } of profiles) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.route("**/*", route =>
      route.request().url() === "https://benchmark.test/"
        ? route.fulfill({ contentType: "text/html", body: html })
        : route.abort(),
    );
    await page.addInitScript(
      ({ state, selector }) => {
        localStorage.setItem("taxcmp", JSON.stringify(state));
        const Original = window.Worker;
        window.results = [];
        window.Worker = class extends Original {
          constructor(...args) {
            super(...args);
            this.addEventListener("message", e => window.results.push(e.data));
          }
        };
        document.addEventListener(
          "input",
          event => {
            if (!event.target.matches(selector)) return;
            const start = performance.now();
            const trusted = event.isTrusted;
            window.resultTiming = new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                observer.disconnect();
                reject(new Error("Results did not finish within 30 seconds"));
              }, 30_000);
              const observer = new MutationObserver(() => {
                if (document.body.dataset.calculating !== "false") return;
                observer.disconnect();
                clearTimeout(timer);
                resolve({ ms: performance.now() - start, trusted });
              });
              observer.observe(document.body, { attributes: true, attributeFilter: ["data-calculating"] });
            });
          },
          true,
        );
      },
      { state, selector },
    );
    await page.goto("https://benchmark.test/");
    await page.waitForFunction(() => document.body.dataset.calculating === "false");
    const initial = await page.evaluate(() => window.results.at(-1));
    assert.equal(initial.answer.results.length, 13);
    const timings = [];
    for (const value of values) {
      await page.fill(selector, String(value));
      const timing = await page.evaluate(() => window.resultTiming);
      assert.ok(timing.trusted);
      timings.push(timing.ms);
    }
    const replies = await page.evaluate(() => window.results);
    assert.equal(replies.length, timings.length + 1);
    assert.ok(replies.every(reply => reply.answer.results.length === 13));
    results[name] = replies;
    const median = timings.toSorted((a, b) => a - b)[Math.floor(timings.length / 2)];
    console.log(
      JSON.stringify({
        name,
        cores: await page.evaluate(() => navigator.hardwareConcurrency),
        medianMs: +median.toFixed(1),
        samplesMs: timings.map(ms => +ms.toFixed(1)),
      }),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
if (resultsPath) fs.writeFileSync(resultsPath, JSON.stringify(results));
