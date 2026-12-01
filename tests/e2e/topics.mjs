// Browser helpers for the scenario topics under pay and deductions. Exactly one topic is open (#tabbar's buttons
// carry aria-expanded), and each topic with advanced inputs has a Basic/Advanced switch (#level) that only changes
// what is shown. Tests open the topic that owns a field, at the level that shows it, before typing into it.
//
//   await openTopic(p, "home", "advanced"); // Home, with the property bill and relief fields
//   await openTopic(p, "income");           // Other income, at whatever level it was left
//   await openCredits(p);                   // Household, with the Tax credits disclosure open

/** The topics in #tabbar, in order. */
export const TOPICS = ["income", "retirement", "family", "home", "driving"];

/**
 * Opens a topic (one of TOPICS) and, when `level` is "basic" or "advanced", switches it to that level.
 * @param {import("playwright").Page} p
 * @param {"income" | "retirement" | "family" | "home" | "driving"} topic
 * @param {"basic" | "advanced"} [level]
 */
export async function openTopic(p, topic, level) {
  if (!TOPICS.includes(topic)) throw new Error(`unknown topic ${topic}`);
  const button = p.locator(`#tab-${topic}`);
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  if (level) await setLevel(p, level);
}

/** Switches the open topic to a level, unless it's there already. */
export async function setLevel(p, level) {
  if (level !== "basic" && level !== "advanced") throw new Error(`unknown level ${level}`);
  const button = p.locator(`#${level}-level`);
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
}

/** Opens the topic whose panel holds `selector`, at Advanced when the field is an advanced one (a field outside the
 *  topics, such as pay, needs nothing). For flows that move between topics field by field. */
export async function reveal(p, selector) {
  const where = await p.$eval(selector, el => ({
    topic: el.closest(".tab-panel")?.id.replace(/^panel-/, "") ?? null,
    advanced: !!el.closest(".advanced-fields"),
  }));
  if (where.topic) await openTopic(p, where.topic, where.advanced ? "advanced" : undefined);
}

/** The open topic and its level, as the page shows them. */
export const topicState = p =>
  p.evaluate(() => ({
    open: [...document.querySelectorAll("#tabbar [aria-expanded='true']")].map(b => b.dataset.tab),
    panels: [...document.querySelectorAll(".tab-panel")].filter(el => !el.hidden).map(el => el.id),
    level: document.getElementById("level-tools").hidden
      ? null
      : document.getElementById("advanced-level").getAttribute("aria-pressed") === "true"
        ? "advanced"
        : "basic",
  }));

/** Opens Household and its Tax credits disclosure (basic personal amounts and refundable credits). */
export async function openCredits(p) {
  await openTopic(p, "family");
  if (!(await p.$eval("#credit-settings", el => el.open))) await p.click("#credit-settings > summary");
}

/** Shows the chart's tax breakdown (stacked components, legend and marginal rates): the default beside the desktop
 *  editor, one tap away on phones, where the pinned chart leads with net bars. */
export async function showBreakdown(p) {
  if (!(await p.isChecked("#show-composition"))) await p.check("#show-composition");
}

/** Presses one of the Chart options buttons (#m-pct, #m-usd, #sort-rate, #sort-geo, #chart-history), opening the
 *  options first if needed; pressing one leaves the options open, as a click does. The legacy page, which smoke.mjs
 *  walks through the same steps, shows these buttons without a menu. */
export async function chartOption(p, selector) {
  const menu = await p.$("#chart-key");
  if (menu && !(await menu.evaluate(el => el.open))) await p.click("#chart-key > summary");
  await p.click(selector);
}

/** The open topic's notice of advanced values it isn't showing: its title, and each value's name, whether it is
 *  marked Saved (doesn't change the result yet) and whether it has a Show action. null when there is no notice. */
export async function advancedNotice(p) {
  await p.waitForFunction(() => document.getElementById("advanced-values").getAttribute("aria-busy") !== "true");
  return p.evaluate(() => {
    const note = document.getElementById("advanced-note");
    if (note.hidden) return null;
    return {
      title: document.getElementById("advanced-note-title").textContent,
      values: [...document.querySelectorAll("#advanced-values li")].map(li => ({
        label: li.firstChild.textContent,
        saved: !!li.querySelector(".saved-tag"),
        show: !!li.querySelector("button[data-show]"),
      })),
    };
  });
}
