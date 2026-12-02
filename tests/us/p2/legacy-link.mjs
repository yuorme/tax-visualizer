// Run after npm run build. Exercise the downloadable artifact and the actual Canadian editor.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { settle } from "../../e2e/page.mjs";

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const requests = [];
  page.on("request", request => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.addInitScript(() =>
    localStorage.setItem("taxcmp", JSON.stringify({ v: 3, year: 2026, home: "AB", people: [{ ord: 99999 }] })),
  );

  const file = new URL("../../../dist/index.html", import.meta.url);
  file.hash =
    "s=1&year=2024&historyOpen=true&people=%5B%7B%22ord%22%3A28000%7D%5D&home=%22QC%22&dest=%22ON%22&metric=%22usd%22";
  await page.goto(file.href);
  await settle(page);
  assert.equal(await page.inputValue("#tax-year"), "2024");
  assert.equal(await page.inputValue("#income"), "28,000");
  assert.equal(await page.inputValue("#home"), "QC");
  assert.equal(await page.inputValue("#dest"), "ON");
  assert.equal(await page.getAttribute("#view-history", "aria-pressed"), "true");
  assert.equal(await page.getAttribute("#m-usd", "aria-pressed"), "true");
  assert.ok((await page.locator("#history-rows tr").count()) > 1);

  await page.click("#view-provinces");
  await settle(page);
  const link = page.url();
  assert.equal(
    new URL(link).hash,
    "#s=1&year=2024&people=%5B%7B%22ord%22%3A28000%7D%5D&home=%22QC%22&dest=%22ON%22&metric=%22usd%22",
  );
  const bars = page.locator("#cols > li");
  const readBars = () => bars.evaluateAll(items => items.map(li => [li.id, li.getAttribute("aria-label")]));
  const before = await readBars();
  assert.equal(before.length, 13);
  assert.equal(await page.locator("#col-QC .code sup").textContent(), "†");
  await page.reload();
  await settle(page);
  assert.equal(page.url(), link);
  assert.deepEqual(await readBars(), before);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log("Offline legacy Canadian link restored; canonical fragment and 13 bars survived reload.");
} finally {
  await browser.close();
}
