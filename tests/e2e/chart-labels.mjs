import assert from "node:assert/strict";
import { COLUMN_COUNT, COLUMNS, inspect } from "./rules.mjs";
import { load } from "./senior-income.mjs";
import { showBreakdown } from "./topics.mjs";

export const CHART_LABEL_STEPS = [
  [
    "single GIS senior",
    { people: [{ ord: 0, oas: true, gis: true }], retirement: [{ birthYear: 1949, birthMonth: 6 }] },
  ],
  ["low-income household with a child", { people: [{ ord: 28000 }], kids: 1, rent: 1200, tenure: "rent", spend: 2000 }],
].map(([name, state], i) => [
  `chart labels: ${name}`,
  async (p, scan) => {
    await load(p, state);
    // Every column's value shows with the breakdown (phones label only home and destination on their net bars).
    await showBreakdown(p);
    const { labels: codes } = await inspect(p);
    for (const code of codes) assert.match(code, /^[A-Z]{2}$/);
    const labels = await p.locator(`${COLUMNS} .cv`).evaluateAll(elements =>
      elements.map(el => {
        // Measure the rendered text, including its sideways orientation.
        const text = document.createRange();
        text.selectNodeContents(el);
        const { left, right, top, bottom } = text.getBoundingClientRect();
        const visible = el.checkVisibility({ visibilityProperty: true });
        return { value: el.textContent, visible, left, right, top, bottom };
      }),
    );
    assert.equal(labels.length, COLUMN_COUNT);
    assert.ok(
      labels.some(({ value }) => Number.parseFloat(value) < 0),
      "the scenario produces negative chart rates",
    );
    for (const label of labels)
      assert.ok(label.visible && label.right > label.left && label.bottom > label.top, "chart value is visible");
    const collisions = labels.slice(1).filter(({ left, right, top, bottom }, i) => {
      const prev = labels[i];
      return left < prev.right && right > prev.left && top < prev.bottom && bottom > prev.top;
    });
    if (i === 0) {
      assert.equal(await p.locator("#col-ON .stack").isVisible(), true, "the stacked breakdown is visible");
      const flags = p.locator("#cols .code .province-flag:visible");
      assert.equal(await flags.count(), p.viewportSize().width >= 860 ? COLUMN_COUNT : 0);
      await scan("stacked negative chart");
    }
    if (p.viewportSize().width < 860) await p.uncheck("#show-composition");
    return collisions.length
      ? [`${collisions.length} of ${COLUMN_COUNT - 1} adjacent pairs of chart value labels overlap`]
      : [];
  },
  i === 0 ? { contrast: ["stacked negative chart"] } : {},
]);
