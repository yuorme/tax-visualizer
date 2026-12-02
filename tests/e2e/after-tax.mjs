import assert from "node:assert/strict";
import { loadYear } from "../../src/data/load.ts";
import { blank, computeAll } from "../../src/engine/index.ts";
import { settle } from "./page.mjs";
import { COLUMN_COUNT, COLUMNS } from "./rules.mjs";
import { load } from "./senior-income.mjs";
import { tap } from "./tooltip-touch.mjs";
import { chartOption, showBreakdown } from "./topics.mjs";

const money = n => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-CA")}`;
const compact = new Intl.NumberFormat("en-CA", { notation: "compact", maximumFractionDigits: 0 });

export const afterTaxStep = [
  "Nationwide: after-tax income bars, scores, sorting and shared link",
  async (p, scan) => {
    const year = loadYear(2025);
    const rows = computeAll(year, {
      people: [blank(28000)],
      active: 0,
      adults: 1,
      kids: 1,
      under6: 1,
      useBpa: true,
      useCredits: true,
      whRate: year.federal.investment.foreignWithholding.usTreaty,
      homeValue: 0,
      rent: 1200,
      monthlySpending: 2000,
      driving: { km: 0, lPer100km: 9 },
    });
    const byCode = Object.fromEntries(rows.map(({ p, r }) => [p.code, r]));
    const on = byCode.ON;
    const qc = byCode.QC;
    assert.ok(on.total < 0, "Ontario benefits and credits exceed tax in this scenario");
    await load(p, { people: [{ ord: 28000 }], kids: 1, under6: 1, tenure: "rent", rent: 1200, spend: 2000 });
    const codes = () => p.locator(COLUMNS).evaluateAll(cols => cols.map(col => col.id.slice(4)));

    await showBreakdown(p);
    await chartOption(p, "#m-usd");
    const taxOrder = await codes();
    assert.equal(await p.textContent("#sort-rate"), "Lowest first");
    assert.equal(await p.textContent("#home-score"), money(on.total));
    assert.equal(await p.locator("#cols .stack:visible").count(), COLUMN_COUNT);

    await chartOption(p, "#m-after-tax");
    await settle(p);
    const options = p.getByRole("group", { name: "Show as" }).getByRole("button");
    assert.deepEqual(await options.allTextContents(), ["% of income", "$ tax", "$ after tax"]);
    assert.deepEqual(await options.evaluateAll(buttons => buttons.map(b => b.getAttribute("aria-pressed"))), [
      "false",
      "false",
      "true",
    ]);
    const menu = await p.locator(".key-body").boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= p.viewportSize().width, "the menu fits in the viewport");
    for (const button of await options.all()) {
      const box = await button.boundingBox();
      assert.ok(box.x >= menu.x && box.x + box.width <= menu.x + menu.width, "metric button fits in the menu");
    }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width);
    assert.equal(await p.locator("#breakdown-option").isVisible(), false);
    assert.equal(await p.locator("#after-tax-breakdown-note").isVisible(), true);
    assert.equal(await p.locator("#province-view .legend").isVisible(), false);
    assert.equal(await p.locator("#cols .stack:visible, #cols .ben:visible, #cols .cm:visible").count(), 0);
    assert.equal(await p.locator("#cols .net-bar:visible").count(), COLUMN_COUNT);
    assert.equal(await p.textContent("#sort-rate"), "Best first");
    assert.equal(await p.textContent("#plot-caption"), "Annual after-tax income · 2025 · Best first");
    const bestFirst = rows.toSorted((a, b) => b.r.breakdown.left - a.r.breakdown.left || a.p.order - b.p.order);
    assert.deepEqual(
      await codes(),
      bestFirst.map(({ p }) => p.code),
    );
    assert.deepEqual(await codes(), taxOrder, "most income left comes first just as lowest tax does here");
    assert.equal(await p.locator("#col-ON").getAttribute("class"), "col is-home");
    assert.equal(await p.locator("#col-QC").getAttribute("class"), "col is-dest");
    assert.equal(await p.textContent("#home-score"), money(on.breakdown.left));
    assert.equal(await p.textContent("#dest-score"), money(qc.breakdown.left));
    assert.equal(await p.textContent("#pin-scores"), `ON ${money(on.breakdown.left)} · QC ${money(qc.breakdown.left)}`);
    assert.equal(await p.locator("#pin-scores").isVisible(), p.viewportSize().width < 860);

    const labels = await p.locator(`${COLUMNS} .cv`).evaluateAll(elements =>
      elements.map(el => {
        const text = document.createRange();
        text.selectNodeContents(el);
        const { left, right, top, bottom } = text.getBoundingClientRect();
        const bar = el.nextElementSibling.getBoundingClientRect();
        return { value: el.textContent, left, right, top, bottom, barTop: bar.top, barHeight: bar.height };
      }),
    );
    assert.equal(labels.length, COLUMN_COUNT);
    for (const [i, label] of labels.entries()) {
      const value = bestFirst[i].r.breakdown.left;
      assert.ok([compact.format(value), `$${compact.format(value)}`].includes(label.value));
      assert.ok(label.bottom > label.top && label.bottom <= label.barTop, "each label is visible above its bar");
      assert.ok(label.barHeight > 1, "each bar has a positive height");
      const scaledHeight = (labels[0].barHeight * value) / bestFirst[0].r.breakdown.left;
      assert.ok(Math.abs(label.barHeight - scaledHeight) < 0.1, "the bar is scaled to after-tax income");
      const previous = labels[i - 1];
      if (previous)
        assert.ok(label.left >= previous.right || label.top >= previous.bottom, "adjacent value labels fit");
    }
    await scan("after-tax chart options");

    await chartOption(p, "#sort-geo");
    assert.deepEqual(
      await codes(),
      rows.toSorted((a, b) => a.p.order - b.p.order).map(({ p }) => p.code),
    );
    await chartOption(p, "#sort-rate");
    await p.click("#chart-key > summary");
    const bar = p.locator("#col-ON .net-bar");
    if (p.viewportSize().width < 860) {
      const session = await p.context().newCDPSession(p);
      try {
        await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
        await tap(session, bar);
      } finally {
        await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
        await session.detach();
      }
    } else await bar.hover();
    const tip = `Ontario · Total income ${money(on.cash)} · Net tax ${money(on.total)} · After-tax income ${money(on.breakdown.left)}`;
    assert.equal(await p.locator("#tip").isVisible(), true);
    assert.equal(await p.textContent("#tip"), tip);
    assert.equal(await p.locator("#col-ON .code").getAttribute("aria-label"), `ON · ${tip}`);

    await chartOption(p, "#m-pct");
    assert.equal(await p.textContent("#sort-rate"), "Lowest first");
    assert.equal(await p.locator("#show-composition").isChecked(), true);
    assert.equal(await p.locator("#province-view .legend").isVisible(), true);
    assert.equal(await p.locator("#after-tax-breakdown-note").isVisible(), false);
    await chartOption(p, "#m-after-tax");
    const hash = new URL(p.url()).hash.slice(1);
    assert.equal(JSON.parse(new URLSearchParams(hash).get("metric")), "after-tax");
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await settle(p);
    assert.equal(await p.getAttribute("#m-after-tax", "aria-pressed"), "true");
    assert.equal(await p.textContent("#home-score"), money(on.breakdown.left));
    assert.deepEqual(
      await codes(),
      bestFirst.map(({ p }) => p.code),
    );
  },
  { contrast: ["after-tax chart options"] },
];

export const negativeAfterTaxSteps = [1000, 150000].map(spend => [
  `Nationwide: negative after-tax ticks and labels fit with $${spend.toLocaleString("en-CA")} monthly spending`,
  async p => {
    await load(p, { people: [{ ord: 0 }], spend, metric: "after-tax" });
    const ticks = await p.locator("#cc-y span:not(.key)").evaluateAll(elements =>
      elements.map(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const axis = el.parentElement.getBoundingClientRect();
        return { value: el.textContent, lines: range.getClientRects().length, fits: text.left >= axis.left - 0.5 };
      }),
    );
    if (spend === 1000) {
      const values = ticks.map(tick => tick.value);
      assert.ok(values.includes("−$500") && values.includes("−$1.5K"), "the scenario produces both signed ticks");
    }
    const problems = [];
    for (const tick of ticks) {
      if (tick.lines !== 1) problems.push(`${tick.value} wraps across ${tick.lines} lines`);
      if (!tick.fits) problems.push(`${tick.value} extends outside the axis`);
    }

    const labels = await p.locator(`${COLUMNS} .cv`).evaluateAll(elements =>
      elements.map(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const { left, right, top, bottom } = range.getBoundingClientRect();
        const bar = el.nextElementSibling.getBoundingClientRect();
        const code = el.closest(".col").querySelector(".code").getBoundingClientRect();
        return { value: el.textContent, left, right, top, bottom, barEnd: bar.bottom, codeTop: code.top };
      }),
    );
    assert.equal(labels.length, COLUMN_COUNT);
    assert.ok(
      labels.every(label => label.bottom > label.top),
      "all value labels are visible",
    );
    const negative = labels.filter(label => label.value.startsWith("−"));
    assert.ok(negative.length > 0, "the scenario produces negative after-tax income");
    if (negative.some(label => label.top < label.barEnd || label.bottom > label.codeTop))
      problems.push("negative value labels must fit between their bar ends and province codes");
    const collisions = labels.slice(1).filter((label, i) => {
      const prev = labels[i];
      return label.left < prev.right && label.right > prev.left && label.top < prev.bottom && label.bottom > prev.top;
    });
    if (collisions.length) problems.push(`${collisions.length} adjacent pairs of negative value labels overlap`);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width);
    return problems;
  },
]);
