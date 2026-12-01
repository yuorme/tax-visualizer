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
// The page is served from a fake origin (PAGE_URL) by request interception, so nothing touches the disk or a local
// server, and every other request the page makes is seen here. Requests to ALLOWED_HOSTS go out to the network;
// anything else is aborted and recorded in `blocked` (the single-file check fails on it).
//
// The page uses system fonts only. The helper still waits for document.fonts.ready after loading, and `settle` after
// each interaction, so text is measured once the fonts it needs are ready.
import fs from "node:fs";

export const BUILT_HTML = fs.readFileSync(new URL("../../dist/index.html", import.meta.url), "utf8");
export const PAGE_URL = "https://page.test/";

// External hosts the page may load from: none, the page is self-contained.
export const ALLOWED_HOSTS = [];

/**
 * Opens `html` (the built page by default) in a new browser context with the given viewport width and colour
 * scheme, reduced motion, and empty storage, and waits until its fonts are ready.
 * @param {import("playwright").Browser} browser
 * @param {{ width: number, height?: number, colorScheme?: "light" | "dark", html?: string }} options
 */
export async function openPage(browser, { width, height = 1000, colorScheme = "light", html = BUILT_HTML }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
  const errors = [];
  const blocked = [];
  await context.route("**/*", route => {
    const url = route.request().url();
    if (url === PAGE_URL) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (ALLOWED_HOSTS.includes(new URL(url).hostname)) return route.continue();
    blocked.push(url);
    return route.abort("blockedbyclient");
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  // A new browser context has empty storage; leave subsequent reloads intact to test persistence.
  await page.goto(PAGE_URL);
  await settle(page);
  return { page, errors, blocked, close: () => context.close() };
}

/** Waits for the page to finish re-rendering and for any fonts the new text needs (call after each interaction). */
export async function settle(page) {
  await page.waitForTimeout(50);
  await page.waitForFunction(
    () =>
      document.body.dataset.calculating !== "true" &&
      document.getElementById("advanced-values")?.getAttribute("aria-busy") !== "true",
    undefined,
    { timeout: 120000 },
  );
  await page.evaluate(async () => {
    document.body.getBoundingClientRect(); // force layout, so font loads for new text have started
    await document.fonts.ready;
  });
}
