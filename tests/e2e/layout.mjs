// The workspace layout (#347), at every width and theme: results beside or pinned above the editor, one topic open
// at a Basic or Advanced level, advanced values named wherever they're hidden, and a keyboard path through the chart.
import assert from "node:assert/strict";
import { settle } from "./page.mjs";
import { axeViolations } from "./rules.mjs";
import { advancedNotice, openCredits, openTopic, setLevel, topicState } from "./topics.mjs";

const DESKTOP = 860; // the workspace puts results beside the editor from this width (styles.css, app.ts)
const saved = p => p.evaluate(() => localStorage.getItem("taxcmp"));
const type = async (p, selector, value) => {
  await p.fill(selector, value);
  await p.locator(selector).blur();
  await settle(p);
};
/** A fresh visit with no saved scenario. */
async function fresh(p) {
  await p.evaluate(() => {
    localStorage.clear();
    history.replaceState(null, "", location.pathname);
  });
  await p.reload();
  await settle(p);
}
const box = (p, selector) =>
  p.$eval(selector, el => {
    const { top, bottom, left, right } = el.getBoundingClientRect();
    return { top, bottom, left, right };
  });

export const LAYOUT_STEPS = [
  [
    "layout: a new visit opens Other income at Basic, with no accessibility violations",
    async p => {
      await fresh(p);
      assert.deepEqual(await topicState(p), { open: ["income"], panels: ["panel-income"], level: "basic" });
      assert.equal(await p.locator("main").count(), 1, "one main landmark");
      const headings = await p.$$eval("h1, h2, h3, h4", list =>
        list.filter(h => h.checkVisibility()).map(h => Number(h.tagName[1])),
      );
      for (const [i, level] of headings.entries())
        if (i > 0) assert.ok(level <= headings[i - 1] + 1, `heading levels skip: ${headings.join(" ")}`);
      const names = await p.$$eval("#home option, #compare-dest option", options => options.map(o => o.textContent));
      assert.ok(names.includes("Ontario") && names.includes("Newfoundland and Labrador"), "full province names");
      if (p.viewportSize().width === 375) assert.deepEqual(await axeViolations(p), []);
    },
  ],
  [
    "layout: the breakdown leads beside the desktop editor; phones lead with net bars and open it in place",
    async p => {
      const desktop = p.viewportSize().width >= DESKTOP;
      assert.equal(await p.isChecked("#show-composition"), desktop);
      assert.equal(await p.locator(".legend").isVisible(), desktop);
      assert.equal(await p.locator("#col-ON .stack").isVisible(), desktop);
      assert.equal(await p.locator("#col-ON .net-bar").isVisible(), !desktop);
      if (!desktop) {
        const top = () =>
          p.$eval("#results", el => {
            scrollTo(0, 0);
            return el.getBoundingClientRect().top;
          });
        const before = await top();
        await p.check("#show-composition");
        await settle(p);
        assert.equal(await p.locator(".legend").isVisible(), true, "one tap opens the breakdown");
        assert.equal(await p.locator("#col-ON .stack").isVisible(), true);
        assert.equal(await top(), before, "the breakdown opens in place");
        await p.uncheck("#show-composition");
        await settle(p);
      }
    },
  ],
  [
    "layout: the chart is one Tab stop, and arrow keys move between provinces in displayed order",
    async p => {
      const buttons = p.locator("#cols button.code");
      assert.equal(await buttons.count(), 13);
      assert.equal(await p.locator('#cols button.code[tabindex="0"]').count(), 1);
      const order = await buttons.evaluateAll(list => list.map(b => b.closest(".col").id));
      await p.locator('#cols button.code[tabindex="0"]').focus();
      const focused = () => p.evaluate(() => document.activeElement.closest(".col")?.id ?? null);
      const start = order.indexOf(await focused());
      await p.keyboard.press("ArrowRight");
      assert.equal(await focused(), order[(start + 1) % 13]);
      assert.equal(await p.locator("#tip").isVisible(), true, "focus shows the province's figures");
      assert.match(await p.textContent("#tip"), /net tax · .* of income · .* marginal/);
      await p.keyboard.press("End");
      assert.equal(await focused(), order[12]);
      await p.keyboard.press("Home");
      assert.equal(await focused(), order[0]);
      assert.equal(await p.locator('#cols button.code[tabindex="0"]').count(), 1, "still a single Tab stop");
      await p.keyboard.press("Tab");
      assert.equal(await focused(), null, "Tab leaves the chart");
      await p.keyboard.press("Escape");
      await p.evaluate(() => document.activeElement.blur());
    },
  ],
  [
    "layout: on phones the chart stays in view above the field being edited, and is released on short screens",
    async p => {
      const { width, height } = p.viewportSize();
      if (width >= DESKTOP) {
        // Desktop: the results pane stays beside the editor while it scrolls.
        await openTopic(p, "driving", "advanced");
        await p.focus("#eff");
        const plot = await box(p, "#cols");
        assert.ok(plot.top >= 0 && plot.bottom <= height, "the chart is in view beside the editor");
        assert.ok(plot.left > (await box(p, "#eff")).right, "the chart is beside the editor");
        return;
      }
      await openTopic(p, "driving", "advanced");
      await p.evaluate(() => scrollTo(0, 0));
      await p.focus("#eff");
      await settle(p);
      const plot = await box(p, "#cols");
      const field = await box(p, "#eff");
      assert.ok(plot.top >= 0 && plot.bottom <= height, `the chart is in view (${plot.top}–${plot.bottom})`);
      assert.ok(field.top >= plot.bottom, "the pinned chart doesn't cover the field being edited");
      assert.ok(field.bottom <= height, "the field is in view");
      await p.setViewportSize({ width, height: 460 });
      await settle(p);
      assert.equal(await p.$eval("#results", el => getComputedStyle(el).position), "static");
      await p.setViewportSize({ width, height });
      await settle(p);
      assert.equal(await p.$eval("#results", el => getComputedStyle(el).position), "sticky");
      await p.evaluate(() => scrollTo(0, 0));
    },
  ],
  [
    "layout: the level is kept for this visit only, and switching it never changes a value",
    async p => {
      await fresh(p);
      await openTopic(p, "home", "advanced");
      await openTopic(p, "income");
      assert.equal((await topicState(p)).level, "basic", "each topic has its own level");
      await openTopic(p, "home");
      assert.equal((await topicState(p)).level, "advanced", "the level is remembered within the visit");
      const before = await saved(p);
      await setLevel(p, "basic");
      await setLevel(p, "advanced");
      assert.equal(await saved(p), before, "switching level changes nothing saved");
      assert.doesNotMatch(before, /advanced|basic|level/i, "the level isn't stored");
      assert.doesNotMatch(p.url(), /advanced|basic|level/i, "the level isn't in the link");
      await p.reload();
      await settle(p);
      assert.deepEqual(await topicState(p), { open: ["home"], panels: ["panel-home"], level: "basic" });
    },
  ],
  [
    "layout: hidden advanced values are named for both adults, and Show opens the level, adult and field",
    async p => {
      await fresh(p);
      await p.click("#add-partner");
      await settle(p);
      await openTopic(p, "income", "advanced");
      await type(p, "#fd", "5,000");
      await p.click('#people .person[data-i="0"]');
      await settle(p);
      const results = await p.textContent("#detail-body");
      await setLevel(p, "basic");
      assert.equal(await p.textContent("#detail-body"), results, "Basic still counts the hidden value");
      assert.deepEqual(await advancedNotice(p), {
        title: "Set in Advanced:",
        values: [{ label: "Partner · foreign dividends", saved: false, show: true }],
      });
      assert.equal(await p.locator("#tab-income .custom-marker").isVisible(), true);
      await p.click('#advanced-values button[data-show="0"]');
      await settle(p);
      assert.equal((await topicState(p)).level, "advanced");
      assert.equal(await p.getAttribute('#people .person[data-i="1"]', "aria-pressed"), "true", "Show picks Partner");
      assert.equal(await p.evaluate(() => document.activeElement.id), "fd", "Show focuses the field");
      assert.equal(await p.inputValue("#fd"), "5,000");
      assert.equal(await advancedNotice(p), null, "nothing is hidden now");
      // A value that doesn't change the result yet is still named, marked Saved.
      await openTopic(p, "driving", "advanced");
      await type(p, "#eff", "12");
      await type(p, "#km", "0");
      await setLevel(p, "basic");
      assert.deepEqual(await advancedNotice(p), {
        title: "Set in Advanced:",
        values: [{ label: "Fuel efficiency", saved: true, show: true }],
      });
      await p.click('#advanced-values button[data-show="0"]');
      await settle(p);
      assert.equal(await p.evaluate(() => document.activeElement.id), "eff");
      await p.click("#km-reset");
      await p.click("#eff-reset");
      await settle(p);
      // Personal amounts and refundable credits switched off are stated beside the result.
      await openCredits(p);
      await p.click('label[for="bpa-toggle"]');
      await settle(p);
      assert.equal(await p.textContent("#credit-notice"), "Personal amounts off");
      assert.equal(await p.locator("#credit-notice").isVisible(), true);
      assert.match(await p.textContent("#tab-family-sum"), /Personal amounts off$/);
      await p.click('label[for="bpa-toggle"]');
      await settle(p);
      assert.equal(await p.locator("#credit-notice").isVisible(), false);
      if (p.viewportSize().width === 375) {
        await openTopic(p, "home", "advanced");
        await type(p, "#property-tax-bill", "4,000");
        await setLevel(p, "basic");
        assert.deepEqual(await axeViolations(p), [], "a notice with a Show action is accessible");
      }
      await fresh(p);
    },
  ],
];
