import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

/**
 * DC's number is withheld from visitors. Keep checking the page worker's exact dollars for the finished
 * household, including on cache hits, as well as checking that the page doesn't publish them.
 */
export function observeDc(page) {
  return page.addInitScript(() => {
    window.dcAnswers = [];
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      const scenario = message?.job?.scenario;
      if (scenario?.home === "US-DC") {
        this.addEventListener(
          "message",
          ({ data }) => {
            const tax = data.answer?.home?.tax;
            if (tax?.status === "complete") window.dcAnswers.push([scenario, tax.netYearlyTax]);
          },
          { once: true },
        );
      }
      return send.call(this, message, ...args);
    };
  });
}

export async function dcTotal(page) {
  await waitForResult(page, homeTotal);
  assert.equal(await page.textContent(homeTotal), "No total yet");
  const draft = JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft"));
  assert.equal(draft.home, "US-DC");
  const answers = await page.evaluate(() => window.dcAnswers);
  const reply = answers.findLast(([{ country, year, ...scenario }]) => isDeepStrictEqual(scenario, draft));
  assert.ok(reply, "The worker completed the DC household in the link");
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
    .format(reply[1])
    .replace("-", "−");
}

/**
 * Playwright's fill() types without leaving the box. The US editor counts text only once the visitor leaves the box
 * or presses Enter (#1165), so these specs leave it after every fill.
 */
export function finishEdits(page) {
  const locator = Object.getPrototypeOf(page.locator("body"));
  if (!locator.typeOnly) {
    locator.typeOnly = locator.fill;
    locator.fill = async function (...args) {
      await this.typeOnly(...args);
      await this.blur();
      const page = this.page();
      await page.waitForFunction(() => !document.querySelector("#us-results[data-busy]"));
      await page.locator("#us-results[data-busy]").waitFor({ state: "detached" });
    };
  }
  page.fill = (selector, ...args) => page.locator(selector).fill(...args);
}

/** A finished calculation keeps the preceding totals on screen until the worker replies. */
export const homeTotal = "#us-results:not([data-busy]) #us-home-total:not(:empty)";
export const awayTotal = "#us-results:not([data-busy]) #us-away-total:not(:empty)";

// Locator retries can sleep for half a second after the worker finishes. Poll the DOM on animation
// frames first, then keep Playwright's strict locator check with the original state.
export const waitForResult = (page, selector) => page.waitForFunction(css => !!document.querySelector(css), selector);
async function waitForTotal(page, selector, state) {
  await waitForResult(page, selector);
  await page.locator(selector).waitFor({ state });
}
export const settled = page => waitForTotal(page, homeTotal, "attached");
export const visibleTotal = (page, selector = homeTotal) => waitForTotal(page, selector, "visible");

export async function more(page, open = true) {
  const fold = page.locator("#us-rare");
  if ((await fold.isVisible()) && (await fold.evaluate(el => el.open)) !== open) await fold.locator("summary").click();
}

export async function card(page, name, expand = true) {
  const button = page.locator(`#us-cards [data-card="${name}"]`);
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  if (expand) await more(page);
}

export const addChild = page => page.getByRole("button", { name: "+ Child", exact: true });
export const removeChild = (page, n) => page.getByRole("button", { name: `Remove child ${n}`, exact: true });
export async function childDetails(page, n = 1) {
  await card(page, "children");
  const fold = page.locator("#us-dependents details").nth(n - 1);
  if (!(await fold.evaluate(el => el.open))) await fold.locator("summary").click();
}

export const cardsByTopic = {
  Household: "household",
  "Dependent care": "children",
  Home: "home",
  Retirement: "retirement",
  Driving: "spending",
};
export async function expand(page, selector) {
  const details = page.locator(selector);
  if (!(await details.evaluate(el => el.open))) await details.locator(":scope > summary").click();
}

export async function breakdown(page) {
  await settled(page);
  if (!(await page.locator("#us-breakdown-view").isVisible())) await page.click('[data-view="breakdown"]');
  for (const id of ["#us-local-home", "#us-local-away"]) if (await page.locator(id).count()) await expand(page, id);
}
export async function assumptions(page) {
  await settled(page);
  await expand(page, "#us-assumed");
  for (const fold of await page.locator("#us-assumed-list details").all())
    if (!(await fold.evaluate(el => el.open))) await fold.locator(":scope > summary").click();
}
