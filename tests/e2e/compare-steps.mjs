/** Makes a field visible on either page: opens the topic (or tab) holding it, then Advanced if the page has levels.
 *  Topics differ between pages, so `tabs` lists the candidates; the first the page has is used. */
async function reveal(p, selector, ...tabs) {
  if (await p.locator(selector).isVisible()) return;
  for (const tab of tabs) {
    const button = p.locator(`#tab-${tab}`);
    if (!(await button.count()) || !(await button.isVisible())) continue;
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
    break;
  }
  if (!(await p.locator(selector).isVisible()) && (await p.locator("#advanced-level").isVisible()))
    await p.click("#advanced-level");
  await p.locator(selector).evaluate(el => {
    for (let d = el.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
  });
}

/** Older pages infer tenure from the rent and property inputs in separate disclosures. */
async function chooseTenure(p, tenure) {
  const selector = `[data-tenure="${tenure}"]`;
  if (await p.locator(selector).count()) {
    await reveal(p, selector, "home");
    await p.click(selector);
  }
  await reveal(p, tenure === "rent" ? "#rent" : "#hv", "home");
}
/** Presses a chart control, opening Chart options first where the page has them. */
async function chart(p, selector) {
  if (!(await p.locator(selector).isVisible()) && (await p.$("#chart-key"))) await p.click("#chart-key > summary");
  await p.click(selector);
}

export const COMPARE_STEPS = [
  ["default", async () => {}],
  [
    "income 28k, 1 child, rent",
    async p => {
      await p.fill("#income", "28,000");
      await p.dispatchEvent("#income", "input");
      await p.$eval("#kids", el => {
        el.value = 1;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await chooseTenure(p, "rent");
      await p.fill("#rent", "1,200");
      await p.dispatchEvent("#rent", "input");
    },
  ],
  [
    "partner, BC home, $ view",
    async p => {
      await p.click("#add-partner");
      await p.selectOption("#home", "BC");
      await chart(p, "#m-usd");
    },
  ],
  [
    "investments, Quebec destination",
    async p => {
      await reveal(p, "#cg", "income");
      await p.fill("#cg", "20,000");
      await p.dispatchEvent("#cg", "input");
      await reveal(p, "#fd", "income");
      await p.fill("#fd", "8,000");
      await p.dispatchEvent("#fd", "input");
      await p.selectOption("#dest", "QC");
      await chart(p, "#m-pct");
    },
  ],
  [
    "home value, taxable spending, sort",
    async p => {
      await chooseTenure(p, "own");
      await p.fill("#hv", "750,000");
      await p.dispatchEvent("#hv", "input");
      if (await p.locator("#frug").count()) {
        await p.$eval("#frug", el => {
          el.value = "-20";
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
      } else {
        await reveal(p, "#spend", "family");
        const current = Number((await p.inputValue("#spend")).replace(/[^\d]/g, ""));
        await p.fill("#spend", String(current * 0.8));
        await p.locator("#spend").blur();
      }
      await chart(p, "#sort-geo");
    },
  ],
  [
    "property bill and fuel efficiency",
    async p => {
      for (const [selector, topic, value] of [
        ["#property-tax-bill", "home", "4,200"],
        ["#eff", "driving", "12"],
      ]) {
        if (!(await p.locator(selector).count())) continue; // older builds predate these inputs
        await reveal(p, selector, topic);
        await p.fill(selector, value);
        await p.locator(selector).blur();
      }
    },
  ],
  [
    "detailed comparison",
    async p => {
      const detail = p.locator("#view-detail");
      if (await detail.count()) await detail.click();
    },
  ],
];
