// Run after npm run build, from the repository root. No HTTP server or deployment.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright";
import { california, defaults, federal, newYork, states } from "./parameters.ts";

async function timeEdit(page, selector, chartSelector, value) {
  return page.evaluate(
    async ({ selector, chartSelector, value }) => {
      const input = document.querySelector(selector);
      const chart = document.querySelector(chartSelector);
      const initial = chart.innerHTML;
      const start = performance.now();
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      do {
        if (performance.now() - start > 10000) throw new Error("Chart did not update");
        await new Promise(requestAnimationFrame);
      } while (chart.innerHTML === initial || document.body.dataset.calculating === "true");
      await new Promise(requestAnimationFrame);
      return performance.now() - start;
    },
    { selector, chartSelector, value },
  );
}

const scratch = mkdtempSync(join(tmpdir(), "us-p1-"));
const baseline = readFileSync("dist/index.html", "utf8");
const { outputFiles } = await build({
  entryPoints: ["scripts/us/pilot/probe.ts"],
  write: false,
  bundle: true,
  minify: true,
  format: "iife",
});
const style = "#p1{padding:8px}#p1 .p1-bars{display:flex;gap:4px}#p1 button{flex:1;border:0 solid #6593bb}";
const payload = `<style>${style}</style><script>${outputFiles[0].text}</script>`;
// Function replacement preserves literal dollar signs in the bundle.
const combined = baseline.replace("</body>", () => `${payload}</body>`);
const paths = {};
for (const [name, data] of Object.entries({
  defaults: { defaults, states },
  schedules: { federal, california, newYork },
})) {
  const json = JSON.stringify(data);
  console.log(name, Buffer.byteLength(json), gzipSync(json, { level: 9 }).length);
}
for (const [name, html] of Object.entries({ baseline, combined })) {
  paths[name] = join(scratch, `${name}.html`);
  writeFileSync(paths[name], html);
  console.log(name, Buffer.byteLength(html), gzipSync(html, { level: 9 }).length);
}
const browser = await chromium.launch();
const trials = [];
try {
  console.log("Chromium", browser.version());
  for (const width of [375, 430])
    for (const theme of ["light", "dark"]) {
      for (let run = 0; run < 3; run++)
        for (const name of ["baseline", "combined"]) {
          const context = await browser.newContext({
            viewport: { width, height: 812 },
            isMobile: true,
            hasTouch: true,
            colorScheme: theme,
            reducedMotion: "reduce",
            offline: true,
          });
          const page = await context.newPage();
          const session = await context.newCDPSession(page);
          await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
          const http = [];
          page.on("request", req => {
            if (/^https?:/.test(req.url())) http.push(req.url());
          });
          // Capture the first painted completed chart from navigationStart inside the page.
          await page.addInitScript(() => {
            function watch() {
              if (document.querySelector("#cols li") && document.body.dataset.calculating !== "true")
                requestAnimationFrame(() => {
                  window.p1Ready = performance.now();
                });
              else requestAnimationFrame(watch);
            }
            requestAnimationFrame(watch);
          });
          await page.goto(pathToFileURL(paths[name]).href);
          await page.waitForFunction(() => window.p1Ready);
          const startup = await page.evaluate(() => window.p1Ready);
          const canEdit = await timeEdit(page, "#income", "#cols", "87500");
          let usEdit;
          if (name === "combined") {
            const pay = page.locator("#p1 input");
            await pay.focus();
            assert.equal(await page.locator("#p1 output").textContent(), "TX federal income tax -3");
            usEdit = await timeEdit(page, "#p1 input", ".p1-bars", "9500");
            assert.equal(await page.locator("#p1 output").textContent(), "TX federal income tax -1");
            assert.equal(await page.locator('#p1 [data-state="TX"]').textContent(), "TX 7235.41");
            const ca = page.locator('#p1 [data-state="CA"]');
            await ca.tap();
            assert.equal(await page.locator("#p1 output").textContent(), "CA federal income tax -1");
            await ca.focus();
            await page.keyboard.press("Tab");
            await page.keyboard.press("Enter");
            assert.equal(await page.locator("#p1 output").textContent(), "NY federal income tax -1");
          }
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
          assert.deepEqual(http, []);
          trials.push({ name, width, theme, startup, canEdit, usEdit });
          await context.close();
        }
    }
} finally {
  await browser.close();
}
console.table(trials);
for (const name of ["baseline", "combined"])
  for (const metric of ["startup", "canEdit", "usEdit"]) {
    const xs = trials
      .filter(t => t.name === name && t[metric] !== undefined)
      .map(t => t[metric])
      .sort((a, b) => a - b);
    if (xs.length)
      console.log(name, metric, "ms median/range", (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2, xs[0], xs.at(-1));
  }
