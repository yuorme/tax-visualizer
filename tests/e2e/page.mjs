// Shared helper for opening the built page in a browser: used by every e2e check and by reviewers' screenshots.
//
//   import { chromium } from "playwright";
//   import { openPage, settle } from "./tests/e2e/page.mjs";
//   const browser = await chromium.launch();
//   const { page, close } = await openPage(browser, { width: 375, colorScheme: "dark" });
//   await page.click("#add-partner");
//   await settle(page); // after every interaction, before reading the page or taking a screenshot
//   await page.screenshot({ path: "375-dark.png", fullPage: true });
//   await close();
//
// The page and its US script are served from a fake origin (PAGE_URL) by request interception, so nothing touches the
// disk or a local server, and every other request the page makes is seen here. Requests for the US script are listed
// in `usRequests` (a Canadian visit makes none). Requests to ALLOWED_HOSTS go out to the network; anything else is
// aborted and recorded in `blocked` (the smoke test fails on both).
//
// The page uses system fonts only. The helper still waits for document.fonts.ready after loading, and `settle` after
// each interaction, so text is measured once the fonts it needs are ready.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PAGE_URL = "https://page.test/";

/** The US scripts of every build read so far, by address. Each name follows its contents, so builds can't clash. */
const usScripts = new Map();

/** Reads a built index.html. The US script beside it is served with it. A build from before #1218 has none. */
export function readBuild(file) {
  const dir = path.dirname(file);
  for (const name of fs.readdirSync(dir))
    if (/^us-[0-9a-f]+\.js$/.test(name)) usScripts.set(PAGE_URL + name, fs.readFileSync(path.join(dir, name), "utf8"));
  return fs.readFileSync(file, "utf8");
}
export const BUILT_HTML = readBuild(fileURLToPath(new URL("../../dist/index.html", import.meta.url)));

/** The home province's year, income, net tax and effective rate in the paired history table. */
export const homeHistoryRows = page =>
  page.locator("#history-rows tr[data-year]").evaluateAll(rows =>
    rows.map(row =>
      Array.from(row.cells)
        .slice(0, 4)
        .map(cell => cell.textContent),
    ),
  );

// External hosts the page may load from: none, everything comes from its own folder.
export const ALLOWED_HOSTS = [];

/** Serves a build at PAGE_URL in this browser context, and lists its other requests. */
export async function serveBuild(context, html = BUILT_HTML) {
  const blocked = [];
  const usRequests = [];
  await context.route("**/*", route => {
    const url = route.request().url();
    if (url === PAGE_URL) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (usScripts.has(url)) {
      usRequests.push(url);
      return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: usScripts.get(url) });
    }
    if (ALLOWED_HOSTS.includes(new URL(url).hostname)) return route.continue();
    blocked.push(url);
    return route.abort("blockedbyclient");
  });
  return { blocked, usRequests };
}

/**
 * Opens `html` (the built page by default) in a new browser context with the given viewport width and colour
 * scheme, reduced motion, and empty storage, and waits until its fonts are ready.
 * @param {import("playwright").Browser} browser
 * @param {{ width: number, height?: number, colorScheme?: "light" | "dark", html?: string }} options
 */
export async function openPage(browser, { width, height = 1000, colorScheme = "light", html = BUILT_HTML }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
  const errors = [];
  const { blocked, usRequests } = await serveBuild(context, html);
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  // A new browser context has empty storage; leave subsequent reloads intact to test persistence.
  await page.goto(PAGE_URL);
  await settle(page);
  return { page, errors, blocked, usRequests, close: () => context.close() };
}

/** Waits for published results. A credits ledger has its own ready condition, independent of Advanced badges. */
export async function waitForResults(page, { badges = false, creditProvince, timeout = 120_000 } = {}) {
  const started = Date.now();
  try {
    await page.waitForFunction(
      ({ badges, creditProvince }) => {
        if (document.getElementById("calculation-status")?.textContent === "Calculation unavailable")
          throw new Error("Calculation unavailable");
        return (
          document.body.dataset.calculating !== "true" &&
          (!badges || document.getElementById("advanced-values")?.getAttribute("aria-busy") !== "true") &&
          (!creditProvince ||
            (document.getElementById("cred-sum")?.textContent.endsWith(` in ${creditProvince}`) &&
              document.querySelector("#cred-list tr") !== null))
        );
      },
      { badges, creditProvince },
      { timeout },
    );
  } catch (error) {
    const state = await page
      .evaluate(() => ({
        calculating: document.body?.dataset.calculating ?? null,
        badgesBusy: document.getElementById("advanced-values")?.getAttribute("aria-busy") ?? null,
        status: document.getElementById("calculation-status")?.textContent ?? null,
        year: document.getElementById("tax-year")?.value ?? null,
        province: document.getElementById("home")?.value ?? null,
        topic: document.querySelector('#tabbar [aria-expanded="true"]')?.dataset.tab ?? null,
        creditSummary: document.getElementById("cred-sum")?.textContent ?? null,
        creditRows: document.querySelectorAll("#cred-list tr").length,
      }))
      .catch(probe => ({ diagnosticError: probe.message }));
    const consoleErrors = (await page.consoleMessages({ filter: "since-navigation" }).catch(() => []))
      .filter(message => message.type() === "error")
      .map(message => message.text());
    const target = creditProvince
      ? `${creditProvince} credits ledger`
      : badges
        ? "results and Advanced badges"
        : "results";
    throw new Error(
      `Waiting for ${target} failed after ${Date.now() - started}ms: ${JSON.stringify({ ...state, consoleErrors })}`,
      { cause: error },
    );
  }
}

/** Waits for the page to finish re-rendering and for any fonts the new text needs (call after each interaction). */
export async function settle(page) {
  await waitForResults(page, { badges: true });
  await page.evaluate(async () => {
    document.body.getBoundingClientRect(); // force layout, so font loads for new text have started
    await document.fonts.ready;
  });
}

/** Opens a keyboard tooltip after the trigger's scroll has reached the browser's rendering frame. */
export async function focusTooltip(page, trigger) {
  // Scrolling can move another tooltip trigger under the mouse and replace the keyboard tooltip.
  await page.mouse.move(0, 0);
  await settle(page);
  await trigger.scrollIntoViewIfNeeded();
  await trigger.evaluate(async el => {
    // Scroll events run before frame callbacks. Focus without starting a second scroll.
    await new Promise(resolve => requestAnimationFrame(resolve));
    el.blur();
    el.focus({ preventScroll: true });
  });
  assert.equal(await trigger.getAttribute("aria-describedby"), "tip", "the focused trigger owns the tooltip");
}
