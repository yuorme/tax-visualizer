// Run after the build. Open the downloadable artifact with the network disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { settle } from "../../e2e/page.mjs";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const { country, year, ...draft } = JSON.parse(readFileSync(new URL("../p3/scenario.json", import.meta.url), "utf8"));
const usHash = `#${new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) })}`;
const savedCanada = {
  v: 3,
  year: 2024,
  home: "QC",
  dest: "ON",
  people: [{ ord: 54321 }],
  historyOpen: true,
  historyMode: "nominal",
};
const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => {
        if (/^https?:/.test(request.url())) errors.push(request.url());
      });
      const noOverflow = async () =>
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${width} ${colorScheme}`,
        );
      const toggle = page.locator("#switch-country");
      await page.goto(file);
      await page.evaluate(saved => {
        localStorage.setItem("taxcmp", JSON.stringify(saved));
        history.replaceState(null, "", "#notes");
      }, savedCanada);
      await page.reload();
      await settle(page);
      assert.equal(await page.inputValue("#income"), "54,321");
      assert.equal(await page.getAttribute("#view-history", "aria-pressed"), "true");
      assert.equal(await page.getAttribute("#history-nominal", "aria-pressed"), "true");
      const caHash = new URL(page.url()).hash;
      assert.match(caHash, /^#s=1&year=2024&/);
      assert.ok(!caHash.includes("country="));
      await noOverflow();

      await toggle.click();
      assert.equal(await page.inputValue("#us-home"), "US-CA");
      const oversizedOnWrite = new URL(page.url()).hash.replace("adult-1", "!".repeat(20_000));
      assert.equal(await page.textContent("#us-home option:checked"), "California");
      assert.equal(await page.locator("#us-home option").count(), 51);
      await page.locator('#us-region-plot [data-region="west"] .is-home[data-state="US-CA"]').waitFor();
      assert.equal(await page.textContent("#us-title"), "Tax across the US, 2026");
      assert.match(await page.textContent("#us-home-total"), /^\$[\d,]+$/);
      const info = page.getByRole("button", { name: "About these estimates" });
      const explanation = page.getByText(
        "We assume you live and work in one state all year, with one private-sector job per worker. We estimate state tax paid before refundable credits, as with ordinary withholding. Arkansas uses tax after credits. In DC you can enter the actual payment. Your household is saved on this device. Unfinished entries stay in this tab until you close it or open another household.",
        { exact: true },
      );
      assert.equal(await explanation.isVisible(), false);
      await info.focus();
      assert.equal(await info.getAttribute("aria-describedby"), "tip");
      assert.equal(await explanation.isVisible(), true);
      await info.press("Escape");
      assert.equal(await explanation.isVisible(), false);
      await page.selectOption("#us-home", { label: "Washington, DC" });
      for (const anchor of ["#notes", "#unrelated-anchor", ""]) {
        await page.evaluate(anchor => {
          location.hash = anchor;
        }, anchor);
        await page.locator("#canada-view").waitFor({ state: "visible" });
        await settle(page);
        assert.equal(new URL(page.url()).hash, caHash);
        await page.reload();
        await settle(page);
        assert.equal(await page.inputValue("#home"), "QC");
        assert.equal(await page.inputValue("#income"), "54,321");
        assert.equal(new URL(page.url()).hash, caHash);
        await toggle.click();
        assert.equal(await page.inputValue("#us-home"), "US-DC");
      }
      await toggle.click();
      await settle(page);
      assert.equal(new URL(page.url()).hash, caHash);

      // Pasting a shared address in the current document must also switch countries.
      await Promise.all([
        page.waitForEvent("load"),
        page.evaluate(hash => {
          location.hash = hash;
          // A Canadian render before hashchange must leave the incoming US address intact.
          document.getElementById("tax-year").dispatchEvent(new Event("change"));
        }, usHash),
      ]);
      assert.equal(await page.inputValue("#us-home"), "US-TX");
      await page.locator('#us-region-plot [data-region="south-central"] .is-home[data-state="US-TX"]').waitFor();
      assert.equal(await page.textContent("#us-title"), "Tax across the US, 2026");
      assert.match(await page.textContent("#us-home-total"), /^\$[\d,]+$/);
      assert.ok(!(await page.locator("#canada-view").isVisible()));
      await noOverflow();
      await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
      await page.click("#copy-link");
      const copied = await page.inputValue("#share-url");
      assert.equal(copied, page.url());
      const params = new URLSearchParams(new URL(copied).hash.slice(1));
      assert.deepEqual(JSON.parse(params.get("draft")), draft);

      await page.selectOption("#us-home", "US-NY");
      const edited = new URL(page.url()).hash;
      const saved = JSON.parse(new URLSearchParams(edited.slice(1)).get("draft"));
      assert.deepEqual(saved.household, draft.household);
      assert.deepEqual(saved.filingUnit, draft.filingUnit);
      assert.equal(saved.homeOverrides, undefined);
      await page.locator('#us-region-plot [data-region="northeast"] .is-home[data-state="US-NY"]').waitFor();
      assert.equal(await page.textContent("#us-title"), "Tax across the US, 2026");
      const nyTotal = await page.textContent("#us-results:not([data-busy]) #us-home-total");
      assert.match(nyTotal, /^\$[\d,]+$/);
      assert.equal(await page.textContent("#us-needs"), "");
      assert.equal(await page.textContent('#us-amounts [data-state="US-NY"] b'), nyTotal);
      assert.match(await page.textContent('#us-assumed-list section[data-state="New York"]'), /Property tax bill/);
      await toggle.focus();
      await toggle.press("Enter");
      await settle(page);
      assert.equal(new URL(page.url()).hash, caHash);
      assert.equal(await page.inputValue("#home"), "QC");
      await page.reload();
      await settle(page);
      await toggle.click();
      // The US script loads after the click.
      await page.locator("#us-home").waitFor();
      assert.equal(new URL(page.url()).hash, edited);
      await page.reload();
      assert.equal(await page.inputValue("#us-home"), "US-NY");
      await page.selectOption("#us-home", "US-TX");
      assert.equal(
        JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).homeOverrides,
        undefined,
      );

      for (const hash of ["#s=1&country=XX&home=%22BC%22", "#s=99&country=US&year=2024", oversizedOnWrite]) {
        await Promise.all([
          page.waitForEvent("load"),
          page.evaluate(hash => {
            location.hash = hash;
          }, hash),
        ]);
        // Only the US script can refuse the oversized household, and then the page opens again.
        await page.locator("#canada-view").waitFor({ state: "visible" });
        await settle(page);
        assert.equal(await page.inputValue("#income"), "75,000");
        assert.equal(await page.inputValue("#home"), "ON");
        assert.equal(new URL(page.url()).hash, "#s=1&year=2026");
        await toggle.click();
        assert.equal(await page.inputValue("#us-home"), "US-TX");
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log("Both drafts restored offline at 375, 430 and 1280 px in light and dark.");
} finally {
  await browser.close();
}
