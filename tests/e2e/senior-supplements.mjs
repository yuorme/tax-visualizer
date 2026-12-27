import assert from "node:assert/strict";
import { loadYear } from "../../src/data/load.ts";
import { blank, compute } from "../../src/engine/index.ts";
import { money } from "../../src/ui/notes.ts";
import { focusTooltip, settle } from "./page.mjs";
import { inspect } from "./rules.mjs";
import { chart, household, load, open, tip } from "./senior-income.mjs";
import { openCredits } from "./topics.mjs";

const adult = (age, extra = {}) => ({ ...blank(0), age, birthMonth: 6, ...extra });
async function scenario(p, year, people, extra = {}) {
  await load(p, {
    year,
    people,
    adults: people.length,
    retirement: people.map(person => ({ birthYear: year - person.age, birthMonth: person.birthMonth })),
    ...extra,
  });
}
const detailRow = (p, label) =>
  p.locator("#detail-body tr").filter({ has: p.locator("td:first-child", { hasText: label }) });
const province = (year, code) => loadYear(year).provinces.find(x => x.code === code);

/** Comparison row, ledger and chart for a province that pays a cash supplement. */
async function cashSupplement(p, year, code, people, extra = {}) {
  await p.click("#view-provinces");
  await p.selectOption("#home", code);
  const y = loadYear(year);
  const result = compute(y, province(year, code), household(people, 0, extra));
  const supplements = result.breakdown.provincialSupplements;
  assert.ok(supplements?.total > 0, `${year} ${code} pays a supplement`);
  await chart(p, year, people, 0, extra);
  assert.match(
    await p.getAttribute(`#col-${code}`, "aria-label"),
    new RegExp(`after ${money(result.benefits).replace("$", "\\$")} of benefits and credits`),
  );
  await p.locator(`#col-${code} .ben`).dispatchEvent("pointerover", { pointerType: "mouse" });
  assert.ok((await p.textContent("#tip")).includes(`Provincial seniors' supplements ${money(supplements.total)}`));
  await p.keyboard.press("Escape");
  await p.click("#view-detail");
  const row = detailRow(p, "Provincial seniors' supplements");
  assert.equal(await row.locator("td").nth(1).textContent(), `−${money(supplements.total)}`);
  assert.ok(await row.locator('[data-comparison-note="Provincial seniors\' supplements"]').count());
  const ledger = p.locator(".senior-benefit-ledger", { hasText: "Provincial seniors' supplements" });
  for (const payment of supplements.payments.filter(x => x.recipients[0] > 0))
    assert.equal(
      await ledger.locator("tr").filter({ hasText: payment.name }).locator("td").last().textContent(),
      money(payment.recipients[0]),
    );
  assert.equal(
    await ledger.locator("tr").filter({ hasText: "line 14500" }).locator("td").last().textContent(),
    money(supplements.reported[0]),
  );
  const taxable = await tip(p, '[data-comparison-note="taxable income"]');
  if (supplements.reported[0] > 0)
    assert.ok(taxable.includes(`${money(supplements.reported[0])} reportable provincial seniors' supplements`));
  for (const label of ["Household net tax", "Net tax"]) {
    const net = detailRow(p, new RegExp(`^${label}$`));
    if (await net.count())
      assert.equal(
        await net.locator("td").nth(1).textContent(),
        `${result.total < 0 ? "−" : ""}${money(Math.abs(result.total))}`,
      );
  }
  assert.deepEqual(
    await p.locator(".cmp-wrap").evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).length),
    0,
    "comparison table does not scroll sideways",
  );
  assert.deepEqual(
    await p
      .locator("#detail-body .ledger, #detail-body .senior-benefit-ledger")
      .evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)),
    [],
  );
}

export const SENIOR_SUPPLEMENT_STEPS = [
  [
    "supplements: historical schedules reconcile and missing schedules have visible coverage notices",
    async p => {
      for (const year of [2019, 2020, 2021, 2022, 2023, 2024]) {
        const people = [adult(70, { oas: true, gis: true })];
        await scenario(p, year, people);
        await cashSupplement(p, year, "ON", people);
        await cashSupplement(p, year, "BC", people);
        assert.match(await p.textContent("#senior-benefit-gate"), /Yukon/);
        if (year === 2021) {
          assert.doesNotMatch(await p.textContent("#senior-benefit-gate"), /Nunavut \(2021\)/);
          await cashSupplement(p, year, "NU", people);
          assert.equal(
            await detailRow(p, "Provincial seniors' supplements").locator("td").nth(1).textContent(),
            "−$2,400",
          );
        }
        if (year >= 2020 && year <= 2023)
          assert.match(
            await p.textContent("#public-pension-gate"),
            /exclude other temporary senior payments and provincial top-ups/,
          );
        if (year === 2024)
          assert.match(
            await p.textContent("#senior-benefit-gate"),
            /exclude provincial temporary and one-time top-ups/,
          );
      }
      await p.click("#view-history");
      assert.doesNotMatch(await p.textContent("#history-public-pension-gate"), /Nunavut \(2021\)/);
      assert.match(await p.textContent("#history-public-pension-gate"), /2024 results exclude provincial/);
    },
  ],
  [
    "supplements: a cash supplement reconciles in the comparison row, ledger and net tax in both years",
    async p => {
      for (const year of [2025, 2026]) {
        const people = [adult(75, { oas: true, gis: true })];
        await scenario(p, year, people);
        await cashSupplement(p, year, "ON", people);
        await cashSupplement(p, year, "BC", people);
      }
      const couple = [adult(75, { oas: true, gis: true }), adult(70, { oas: true, gis: true, oth: 5000 })];
      await scenario(p, 2026, couple, { spouse: true });
      await cashSupplement(p, 2026, "ON", couple, { spouse: true });
      await cashSupplement(p, 2026, "AB", couple, { spouse: true });
    },
  ],
  [
    "supplements: Yukon and PEI read as not modelled, never as zero, and disclosures name what is left out",
    async p => {
      const people = [adult(75, { oas: true, gis: true })];
      await scenario(p, 2025, people, { resultsView: "detail" });
      await p.selectOption("#home", "ON");
      for (const code of ["YT", "PE"]) {
        await p.selectOption("#dest", code);
        const row = detailRow(p, "Provincial seniors' supplements");
        assert.equal(await row.locator("td").nth(2).textContent(), "not modelled");
        assert.notEqual(await row.locator("td").nth(1).textContent(), "not modelled");
        assert.equal(await row.locator("td.not-modelled").evaluate(el => getComputedStyle(el).display), "table-cell");
        assert.deepEqual(
          await p.locator(".cmp-wrap").evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).length),
          0,
        );
      }
      await p.selectOption("#home", "YT");
      await p.selectOption("#dest", "PE");
      assert.equal(
        await detailRow(p, "Provincial seniors' supplements").locator("td").nth(1).textContent(),
        "not modelled",
      );
      await open(p);
      const size = p.viewportSize();
      await p.setViewportSize({ width: size.width, height: 667 }); // tip() asserts the tooltip fits this height
      const text = await tip(p, '[data-note="seniorSupplements"]');
      for (const pattern of [
        /2019–2026 only/,
        /Ontario/,
        /no inputs/,
        /prior-year income/,
        /Current-year income stands in/,
        /Yukon and PEI are not modelled and show no supplement, not a zero entitlement/,
        /appear under Refundable credits.*\$0 here does not mean no support/,
        /Nova Scotia.s tax refund \(which also needs GIS\)/,
        /higher-income spouse, who reports the whole amount; on equal incomes each reports their own/,
        /BC payments of \$500 or less a year per recipient are not reported/,
      ])
        assert.match(text, pattern);
      const limits = await tip(p, '[data-note="seniorSupplementLimits"]');
      for (const pattern of [
        /Yukon.s Seniors Income Supplement/,
        /Prince Edward Island.s assessed/,
        /Coastal Labrador/,
        /survivors and people in care/,
        /Housing and care programs/,
        /#216/,
        /55 PLUS also pays adults aged 55 to 64 on income alone/,
        /OAS, GIS or Allowance recipient/,
        /estimates/,
      ])
        assert.match(limits, pattern);
      await p.setViewportSize(size);
      assert.match(await tip(p, '[data-note="seniorBenefitTax"]'), /Provincial seniors. supplements are separate/);
      await p.click("#view-history");
      await focusTooltip(p, p.locator("#history-info"));
      assert.match(
        await p.textContent("#tip"),
        /Provincial seniors. supplements \(2019–2026 only\) are included in the figures where a program applies/,
      );
      await p.keyboard.press("Escape");
      await p.locator("#history-info").blur();
    },
  ],
  [
    "supplements: refundable-credit programs stay in Refundable credits and a household without them shows no row",
    async p => {
      const people = [adult(72, { oas: true, gis: true, oth: 30000 })];
      await scenario(p, 2025, people);
      await p.selectOption("#home", "QC");
      await p.selectOption("#dest", "ON");
      const y = loadYear(2025);
      const result = compute(y, province(2025, "QC"), household(people, 0));
      assert.ok(
        result.credits.some(([name]) => /senior/i.test(name)),
        "Quebec senior assistance is a credit",
      );
      assert.ok(result.refund > 0);
      assert.ok(
        (
          await detailRow(p, /^Refundable credits/)
            .locator("td")
            .nth(1)
            .textContent()
        ).includes(money(result.refund)),
      );
      await scenario(p, 2025, [adult(40, { ord: 60000 })]);
      assert.equal(await detailRow(p, "Provincial seniors' supplements").count(), 0);
    },
  ],
];

export const SENIOR_SUPPLEMENT_RESPONSIVE_STEPS = [
  [
    "history: supplement and property-relief omissions appear together and follow the credit switch",
    async (p, scan) => {
      await scenario(p, 2021, [adult(70, { oas: true, gis: true })], { home: "NU", homeValue: 300000 });
      await p.click("#view-history");
      const notice = p.locator("#history-public-pension-gate");
      for (const mode of ["nominal", "real"]) {
        await p.click(`#history-${mode}`);
        await settle(p);
        const lastYear = await p.locator("#history-rows tr").last().getAttribute("data-year");
        assert.equal(await notice.isVisible(), true);
        assert.match(await notice.textContent(), /Yukon/);
        assert.doesNotMatch(await notice.textContent(), /Nunavut \(2021\)/);
        assert.match(
          await notice.textContent(),
          new RegExp(`Nunavut's property-tax relief is not modelled for 2019–${lastYear}; results exclude it`),
        );
        assert.equal(await notice.getAttribute("role"), "status");
        assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
      }
      await openCredits(p);
      await p.click('label[for="cred-toggle"]');
      await settle(p);
      assert.equal(await p.isChecked("#cred-toggle"), false);
      assert.match(await notice.textContent(), /Yukon/);
      assert.doesNotMatch(await notice.textContent(), /Nunavut \(2021\)/);
      assert.doesNotMatch(await notice.textContent(), /property-tax relief/);
      await p.click('label[for="cred-toggle"]');
      await p.selectOption("#home", "NL");
      await settle(p);
      assert.doesNotMatch(await notice.textContent(), /property-tax relief is not modelled/);
      await p.selectOption("#home", "NU");
      await settle(p);
      assert.match(await notice.textContent(), /Nunavut's property-tax relief is not modelled/);
      assert.equal(await notice.isVisible(), true);
      await scan("history omission");
    },
    { contrast: ["history omission"] },
  ],
  [
    "history: PEI's omitted assessed seniors program is visible in both income modes",
    async p => {
      await scenario(p, 2021, [adult(70, { oas: true, gis: true })], { home: "PE" });
      await p.click("#view-history");
      for (const mode of ["nominal", "real"]) {
        await p.click(`#history-${mode}`);
        await settle(p);
        const notice = p.locator("#history-public-pension-gate");
        assert.equal(await notice.isVisible(), true);
        assert.match(await notice.textContent(), /Prince Edward Island \(2019–2024\)/);
        assert.match(
          await notice.textContent(),
          /PEI's assessed Seniors Independence Initiative is outside this model's scope/,
        );
        assert.equal(await notice.getAttribute("role"), "status");
        assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
      }
    },
  ],
  [
    "layout: provincial seniors' supplements row, ledger and tooltips fit",
    async (p, scan) => {
      const people = [adult(75, { oas: true, gis: true })];
      await scenario(p, 2025, people);
      await cashSupplement(p, 2025, "ON", people);
      await p.selectOption("#dest", "YT");
      assert.equal(
        await detailRow(p, "Provincial seniors' supplements").locator("td").nth(2).textContent(),
        "not modelled",
      );
      assert.equal(
        await detailRow(p, "Provincial seniors' supplements")
          .locator("td.not-modelled")
          .evaluate(el => getComputedStyle(el).display),
        "table-cell",
      );
      assert.equal(
        await p.locator(".cmp-wrap").evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).length),
        0,
      );
      assert.equal(await detailRow(p, "Provincial seniors' supplements").locator("td.not-modelled").isVisible(), true);
      await scan("unmodelled ledger cell");
      await open(p);
      const size = p.viewportSize();
      await p.setViewportSize({ width: size.width, height: 667 });
      assert.match(await tip(p, '[data-note="seniorSupplementLimits"]'), /Housing and care programs/);
      assert.match(await tip(p, '[data-note="seniorSupplements"]'), /Refundable credits/);
      await p.setViewportSize(size);
      assert.match(
        await tip(p, '[data-comparison-note="Provincial seniors\' supplements"]'),
        /Yukon and PEI are not modelled and show no supplement/,
      );
      assert.ok((await inspect(p)).scrollWidth <= p.viewportSize().width);
      // An info button's 8px hit area must stay inside the scrolling ledger however the caption wraps: narrower text
      // (other platforms' fonts) once pushed it past the edge, so sweep the caption width.
      const couple = [adult(76, { oas: true, gis: true }), adult(62, { allowance: true })];
      await scenario(p, 2025, couple, { resultsView: "detail" });
      await p.click('#people [data-i="1"]');
      for (const spacing of [0, -0.3, -0.6, -0.9, -1.2]) {
        await p.addStyleTag({ content: `.public-pension-ledger caption{letter-spacing:${spacing}px}` });
        assert.deepEqual(
          await p
            .locator("#detail-body .ledger")
            .evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)),
          [],
          `caption letter-spacing ${spacing}px`,
        );
      }
      await load(p);
    },
    { contrast: ["unmodelled ledger cell"] },
  ],
];
