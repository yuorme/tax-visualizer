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
      await this.page().locator("#us-results[data-busy]").waitFor({ state: "detached" });
    };
  }
  page.fill = (selector, ...args) => page.locator(selector).fill(...args);
}

/** A finished calculation keeps the preceding totals on screen until the worker replies. */
export const homeTotal = "#us-results:not([data-busy]) #us-home-total:not(:empty)";
export const awayTotal = "#us-results:not([data-busy]) #us-away-total:not(:empty)";
export const settled = page => page.locator(homeTotal).waitFor({ state: "attached" });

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
  for (const summary of await page.locator("#us-assumed-list details:not([open]) > summary").all())
    await summary.click();
}
