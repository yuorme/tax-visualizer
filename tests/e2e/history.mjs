import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
import { loadYear } from "../../scripts/test-fixtures/browser-year.ts";
import { listYears, loadCpi } from "../../src/data/load.ts";
import { historyComparison } from "../../src/engine/history.ts";
import { blank, childcareOf, compute } from "../../src/engine/index.ts";
import { money, rate } from "../../src/ui/notes.ts";
import { toHousehold } from "../golden/adapter.ts";
import { focusTooltip, settle } from "./page.mjs";
import { household, load } from "./senior-income.mjs";
import { tap } from "./tooltip-touch.mjs";
import { chartOption, openTopic, reveal } from "./topics.mjs";

// The UI module includes constructor parameter properties, which Node's native type stripping cannot load.
const { ChildcareModel } = await tsImport("../../src/ui/childcare.ts", import.meta.url);
const signedMoney = amount => (amount < 0 ? `−${money(-amount)}` : money(amount));

function expectedDifference([home, dest], metric) {
  if (metric === "pct") {
    const points = Number(((dest.rate - home.rate) * 100).toFixed(2));
    return `${points > 0 ? "+" : ""}${points} percentage points`;
  }
  const difference = metric === "usd" ? dest.tax - home.tax : dest.income - dest.tax - (home.income - home.tax);
  return Math.abs(difference) < 0.5 ? "$0" : `${difference > 0 ? "+" : ""}${signedMoney(difference)}`;
}

/** Read the rendered text, including rotated negatives, before focusing or scrolling to the last year. */
async function expectHistoryFits(page) {
  const problems = await page.locator("#history-chart .plot-viewport").evaluate(viewport => {
    const bounds = viewport.getBoundingClientRect();
    const problems = [];
    if (viewport.scrollWidth !== viewport.clientWidth)
      problems.push(`plot is ${viewport.scrollWidth}px in a ${viewport.clientWidth}px viewport`);
    const labels = [...viewport.querySelectorAll(".cv, .code, #chart-years span")].map(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return { name: `${el.closest(".col")?.id ?? "year"} ${el.textContent}`, box: range.getBoundingClientRect() };
    });
    for (const [i, { name, box }] of labels.entries()) {
      if (
        !box.width ||
        !box.height ||
        box.left < bounds.left - 0.5 ||
        box.right > bounds.right + 0.5 ||
        box.top < bounds.top - 0.5 ||
        box.bottom > bounds.bottom + 0.5
      )
        problems.push(`${name} is clipped`);
      for (const other of labels.slice(i + 1)) {
        const { left, right, top, bottom } = other.box;
        if (box.left < right && left < box.right && box.top < bottom && top < box.bottom)
          problems.push(`${name} overlaps ${other.name}`);
      }
    }
    return problems;
  });
  assert.deepEqual(problems, [], "all years and province labels fit on first view");
}

export const historyChartStep = [
  "history: home and destination pairs, differences and accessible figures in all modes and bases",
  async p => {
    const source = loadCpi();
    const years = listYears()
      .map(loadYear)
      .sort((a, b) => a.year - b.year);
    const fields = ["fed", "prov", "payroll", "wh", "sales", "property", "fuel", "carbon"];
    for (const retired of [false, true]) {
      const person = retired ? { ...blank(0), oas: true, gis: true, cppQpp: 5000 } : { ...blank(55000), fd: 1200 };
      await load(p, {
        resultsView: "history",
        people: [person],
        retirement: retired ? [{ birthYear: 1955, birthMonth: 6 }] : [],
        spend: 2000,
        km: 10000,
        eff: 9,
        tenure: "own",
        homeValue: 100000,
      });
      assert.equal(await p.getAttribute("#history-source", "href"), source.sources[0].url);
      assert.equal(await p.getByRole("table", { name: /Ontario and Quebec over time/ }).count(), 1);
      if (retired) assert.ok(await p.locator("#history-public-pension-gate").isVisible());
      for (const mode of ["real", "nominal"]) {
        await p.click(`#history-${mode}`);
        const rows = years.flatMap(
          y =>
            historyComparison(
              [y],
              source,
              {
                ...household([{ ...person, ...(retired ? { age: y.year - 1955, birthMonth: 6 } : {}) }]),
                homeValue: 100000,
                monthlySpending: 2000,
                driving: { km: 10000, lPer100km: 9 },
              },
              ["ON", "QC"],
              mode,
            ).rows,
        );
        for (const metric of ["pct", "usd", "after-tax"]) {
          await chartOption(p, `#m-${metric}`);
          assert.equal(await p.getAttribute(`#m-${metric}`, "aria-pressed"), "true");
          assert.equal(await p.locator("#chart-sort").isVisible(), false);
          await p.click("#chart-key > summary");
          const cols = p.locator("#history-chart .col");
          const labels = cols.locator(".code");
          const results = rows.flatMap(({ year, provinces }) => provinces.map(r => ({ year, r, provinces })));
          assert.deepEqual(
            await p.locator("#chart-years span").allTextContents(),
            rows.map(row => String(row.year)),
          );
          assert.deepEqual(
            await labels.allTextContents(),
            results.map(({ r }) => r.code),
          );
          assert.deepEqual(
            await cols.evaluateAll(els => els.map(el => [el.id, el.className])),
            results.map(({ year, r }) => [`col-${year}-${r.code}`, r.code === "ON" ? "col is-home" : "col is-dest"]),
          );
          const after = metric === "after-tax";
          assert.equal(await p.textContent("#plot-caption"), after ? "Annual after-tax income" : "Tax components");
          assert.equal(await p.locator("#history-chart .legend").isVisible(), !after);
          assert.equal(await cols.locator(".stack:visible").count(), after ? 0 : results.length);
          assert.equal(await cols.locator(".net-bar:visible").count(), after ? results.length : 0);
          // The benefits band transitions between the old and new scales.
          await p
            .locator("#history-chart")
            .evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
          await expectHistoryFits(p);
          const bars = await cols.evaluateAll(els =>
            els.map(el => {
              const height = sel => el.querySelector(sel).getBoundingClientRect().height;
              const ben = el.querySelector(".ben");
              return {
                summary: el.getAttribute("aria-label"),
                height: height(".net-bar"),
                stack: height(".stack"),
                band: height(".ben"),
                striped: getComputedStyle(ben).backgroundImage.includes("repeating-linear-gradient"),
                parts: [...el.querySelectorAll(".stack i")].map(seg => Number.parseFloat(seg.style.height) / 100),
              };
            }),
          );
          const values = results.map(({ r }) => {
            const gross = fields.reduce((sum, key) => sum + r.breakdown[key], 0);
            return after ? r.income - r.tax : metric === "usd" ? gross : gross / r.income;
          });
          const tallest = values.indexOf(Math.max(...values));
          if (retired)
            assert.ok(
              rows.some(row => row.provinces[0].tax < 0),
              "benefits take net tax below zero",
            );
          for (const [i, { year, r, provinces }] of results.entries()) {
            const bar = bars[i];
            const label = await labels.nth(i).getAttribute("aria-label");
            assert.ok(label.includes(`${r.name} · ${year}`) && label.includes(signedMoney(r.tax)));
            const delta = expectedDifference(provinces, metric);
            assert.ok(label.includes(`Difference (QC − ON): ${delta}`));
            for (const other of provinces) {
              const value =
                metric === "pct" ? rate(other.rate) : signedMoney(after ? other.income - other.tax : other.tax);
              assert.ok(label.includes(`${other.code} ${value}`));
            }
            for (const [key, name] of [
              ["fed", "Federal income tax"],
              ["wh", "Foreign tax withheld"],
            ])
              assert.equal(
                bar.summary.includes(`${name} ${signedMoney(r.breakdown[key])}`),
                Math.abs(r.breakdown[key]) >= 0.5,
              );
            const height = after ? "height" : "stack";
            const expectedHeight = (bars[tallest][height] * values[i]) / values[tallest];
            assert.ok(
              Math.abs(bar[height] - expectedHeight) < 0.1,
              `${year} ${r.code} ${mode} ${metric}: expected ${expectedHeight}px bar, saw ${bar[height]}px`,
            );
            if (after) assert.ok(label.includes(`After-tax income ${signedMoney(r.income - r.tax)}`));
            else {
              const gross = r.tax - r.breakdown.benefits;
              for (const [j, key] of fields.entries())
                assert.ok(Math.abs(bar.parts[j] - r.breakdown[key] / gross) < 0.00001, `${key} share of stack`);
              if (-r.breakdown.benefits >= 0.5) {
                assert.ok(bar.striped && bar.band > 0);
                // The two borders give very small benefit amounts a minimum painted height.
                const bandHeight = Math.max(4, (bar.stack * -r.breakdown.benefits) / gross);
                assert.ok(
                  Math.abs(bar.band - bandHeight) < 0.15,
                  `${year} ${mode} ${metric}: expected ${bandHeight}px benefits band, saw ${bar.band}px`,
                );
              }
            }
          }
          assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width);
          const ticksFit = await p.locator("#cc-y span").evaluateAll(ticks =>
            ticks.every(tick => {
              const text = document.createRange();
              text.selectNodeContents(tick);
              return (
                text.getClientRects().length === 1 &&
                text.getBoundingClientRect().left >= tick.parentElement.getBoundingClientRect().left - 0.5
              );
            }),
          );
          assert.ok(ticksFit, "signed ticks fit on one line inside the axis");
          const { year, provinces } = rows.at(-1);
          const last = provinces[retired ? 0 : 1];
          const target = p
            .locator(`#col-${year}-${last.code}`)
            .locator(after ? ".net-bar" : retired ? ".ben" : ".stack .f");
          await target.scrollIntoViewIfNeeded();
          if (p.viewportSize().width < 860) {
            const session = await p.context().newCDPSession(p);
            try {
              await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
              await tap(session, target);
            } finally {
              await session.send("Emulation.setTouchEmulationEnabled", { enabled: false });
              await session.detach();
            }
          } else await target.hover();
          const tip = p.locator("#tip");
          assert.ok(await tip.isVisible());
          const detail = after
            ? `After-tax income ${signedMoney(last.income - last.tax)}`
            : retired
              ? "Benefits and credits"
              : "Federal income tax";
          assert.ok((await tip.textContent()).includes(detail));
          assert.ok((await tip.textContent()).includes(`${last.name} · ${year}`));
          assert.ok(
            (await tip.textContent()).includes(`Difference (QC − ON): ${expectedDifference(provinces, metric)}`),
          );
          const difference = tip.locator(".difference");
          assert.equal(await difference.textContent(), expectedDifference(provinces, metric));
          assert.equal(
            await difference.evaluate(el => el.getClientRects().length),
            1,
            "the signed difference stays on one line",
          );
          if (!after)
            assert.ok((await tip.textContent()).includes(signedMoney(last.breakdown[retired ? "benefits" : "fed"])));
          await labels.first().focus();
          await p.keyboard.press("End");
          assert.equal(await labels.last().evaluate(el => el === document.activeElement), true);
          const visible = await labels.last().evaluate(el => {
            const viewport = el.closest(".plot-viewport").getBoundingClientRect();
            const button = el.getBoundingClientRect();
            return button.left >= viewport.left && button.right <= viewport.right + 0.5;
          });
          assert.ok(visible, "keyboard navigation reveals the last province inside the plot");
          await p.keyboard.press("Escape");
        }
      }
    }
    // A large tax bill needs a compact dollar label even when the percentage would fit.
    await load(p, { resultsView: "history", historyMode: "nominal", metric: "usd", people: [{ ord: 99_999_999 }] });
    await expectHistoryFits(p);
  },
];

export async function checkHistoryCoverageNotes(p) {
  const provincialNotes = [
    ["Quebec's Health Services Fund contribution", []],
    ["Manitoba's family tax benefit", []],
    ["The provincial childcare tax credit", []],
  ];
  const codes = loadYear(Math.max(...listYears())).provinces.map(province => province.code);
  for (const mode of ["real", "nominal"]) {
    await p.click(`#history-${mode}`);
    for (const province of codes) {
      await reveal(p, "#home");
      await p.selectOption("#home", province);
      await settle(p);
      assert.ok(
        !(await p.locator("#history-view").textContent()).includes("modelled only from"),
        "coverage explanations stay in the tooltip",
      );
      await focusTooltip(p, p.locator("#history-info"));
      assert.equal(await p.locator("#tip").isVisible(), true);
      const tip = await p.textContent("#tip");
      for (const [name, affected] of provincialNotes) {
        assert.equal(
          tip.includes(`${name} is modelled only from 2025`),
          affected.includes(province),
          `${province} ${mode}: province-specific coverage for ${name}`,
        );
      }
      assert.doesNotMatch(tip, /The federal childcare expense deduction is modelled only from/);
      assert.doesNotMatch(tip, /Quebec's Health Services Fund contribution is modelled only from/);
      // #236: ordinary gasoline tax now covers every installed year, so it has no partial-coverage warning.
      assert.doesNotMatch(tip, /Gasoline fuel tax \(excluding carbon pricing\) is modelled only from/);
      assert.ok(!tip.includes("carbon pricing is modelled only from 2025"));
      assert.doesNotMatch(tip, /year-to-year changes can also reflect model coverage/);
      const box = await p.locator("#tip").boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= p.viewportSize().width, "tooltip fits the viewport");
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await p.keyboard.press("Escape");
      await p.locator("#history-info").blur();
    }
  }
  return [];
}

async function checkRows(page, mode, overrides = {}) {
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp")));
  const year = loadYear(state.year);
  const home = year.provinces.find(p => p.code === state.home);
  const input = toHousehold({
    ...state,
    frug: state.spendingAdjustment ?? state.frug ?? 0,
    homeValue: state.tenure === "own" ? state.homeValue : 0,
    rent: state.tenure === "rent" ? state.rent : 0,
    km: state.km ?? home.driving?.distance ?? 0,
    efficiency: state.eff ?? year.federal.driving?.efficiency ?? 0,
  });
  const care = new ChildcareModel();
  care.restore(state.childcare);
  const people = compute(year, home, input).list.map(p => p.x);
  care.configure(
    people.map(p => p.ord + (p.oth ?? 0)),
    state.kids,
  );
  const ages = care.benefitAgeProfile();
  if (ages) {
    const counts = childcareOf(year.federal, { ...input, childcare: ages }, people).childCounts;
    if (counts) Object.assign(input, counts);
  }
  input.childcare = care.claimInput();
  const result = historyComparison(
    listYears().map(loadYear),
    loadCpi(),
    { ...input, ...overrides },
    [state.home, state.dest],
    mode,
  );
  const expected = result.rows.map(({ year, provinces }) => [
    String(year),
    ...provinces.flatMap(r => [money(r.income), signedMoney(r.tax), rate(r.rate), signedMoney(r.income - r.tax)]),
    expectedDifference(provinces, state.metric),
  ]);
  const actual = await page
    .locator("#history-rows tr")
    .evaluateAll(rows => rows.map(r => [...r.cells].map(c => c.textContent)));
  return JSON.stringify(actual) === JSON.stringify(expected) ? [] : ["historical table differs from engine results"];
}

export const HISTORY_STEPS = [
  [
    "history: opens in real mode with published CPI years",
    async p => {
      await p.getByRole("button", { name: "Over time", exact: true }).click();
      const problems = await checkRows(p, "real");
      if (!(await p.locator("#history-view").isVisible())) problems.push("history view did not open");
      if (await p.locator("#province-view").isVisible()) problems.push("province chart still visible in history view");
      if ((await p.locator("#detail").isVisible()) || (await p.locator("#notes").isVisible()))
        problems.push("single-year details still visible in history view");
      if (!(await p.locator("#tax-year").isDisabled()))
        problems.push("single-year selector is active during history comparison");
      if (
        !(await p.textContent("#history-basis")).includes(
          String(Math.max(...Object.keys(loadCpi().values).map(Number))),
        )
      )
        problems.push("real dollar basis is not labelled");
      return problems;
    },
  ],
  [
    "history: other income follows real and nominal inputs without employee payroll",
    async p => {
      await openTopic(p, "income");
      await reveal(p, "#oth");
      await p.fill("#oth", "12,000");
      await p.locator("#oth").blur();
      const problems = await checkRows(p, "real");
      const incomes = () => p.locator("#history-rows tr").evaluateAll(rows => rows.map(r => r.cells[1].textContent));
      assert.ok((await incomes()).every(income => income === "$87,000"));
      await p.click("#history-nominal");
      problems.push(...(await checkRows(p, "nominal")));
      assert.ok((await incomes()).every(income => income === "$87,000"));
      return problems;
    },
  ],
  [
    "history: nominal includes every year and follows household inputs",
    async p => {
      await p.click("#history-nominal");
      await reveal(p, "#income");
      await p.fill("#income", "120,000");
      await p.dispatchEvent("#income", "input");
      await reveal(p, "#home");
      await p.selectOption("#home", "QC");
      const problems = await checkRows(p, "nominal");
      if (!(await p.textContent("#history-title")).includes("Quebec"))
        problems.push("history did not follow home province");
      if ((await p.locator("#history-rows tr").count()) !== listYears().length)
        problems.push("nominal history omits a year");
      return problems;
    },
  ],
  ["history: partial program coverage follows province in both dollar modes", checkHistoryCoverageNotes],
  [
    "history: childcare follows age and earnings edits immediately",
    async p => {
      await reveal(p, "#oth");
      await p.fill("#oth", "0");
      await p.locator("#oth").blur();
      await reveal(p, "#home");
      await p.selectOption("#home", "ON");
      await p.locator("#kids").evaluate(el => {
        el.value = "1";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await reveal(p, "#childcare-monthly");
      await p.fill("#childcare-monthly", "500");
      await p.locator("#childcare-monthly").blur();
      if (!(await p.$eval("#childcare-details", el => el.open)))
        await p.locator("#childcare-details > summary").click();
      await reveal(p, "#care-age-0");
      await p.fill("#care-age-0", "4");
      await p.locator("#care-age-0").blur();
      await reveal(p, "#care-expenses-0");
      await p.fill("#care-expenses-0", "6000");
      await p.locator("#care-expenses-0").blur();
      const problems = await checkRows(p, "nominal");
      await reveal(p, "#income");
      await p.fill("#income", "3,000");
      await p.dispatchEvent("#income", "input");
      problems.push(...(await checkRows(p, "nominal")));
      // $3,000 employment permits $2,000 childcare; adding $3,000 other income raises the default to $4,000.
      await reveal(p, "#oth");
      await p.fill("#oth", "3,000");
      await p.locator("#oth").blur();
      problems.push(...(await checkRows(p, "nominal")));
      await reveal(p, "#care-age-0");
      await p.fill("#care-age-0", "20");
      await p.locator("#care-age-0").blur();
      problems.push(...(await checkRows(p, "nominal")));
      await p.click("#history-real");
      problems.push(...(await checkRows(p, "real")));
      await p.click("#history-nominal");
      return problems;
    },
  ],
  [
    "history: survives reload and returns to Nationwide",
    async p => {
      await p.reload();
      await settle(p);
      const problems = await checkRows(p, "nominal");
      if (!(await p.locator("#history-view").isVisible())) problems.push("history view was not restored");
      await p.getByRole("button", { name: "Nationwide", exact: true }).click();
      if (!(await p.locator("#province-view").isVisible()) || (await p.locator("#detail").isVisible()))
        problems.push("Nationwide view did not return");
      assert.ok(await p.getByRole("heading", { name: "Tax across Canada", exact: true }).isVisible());
      if (await p.locator("#tax-year").isDisabled()) problems.push("single-year selector stayed disabled");
      return problems;
    },
  ],
  [
    "history: childcare claims and edited dependant ages reach both dollar modes immediately",
    async p => {
      await p.evaluate(() =>
        localStorage.setItem(
          "taxcmp",
          JSON.stringify({
            v: 3,
            year: 2026,
            home: "ON",
            dest: "AB",
            adults: 1,
            kids: 1,
            under6: 1,
            spouse: false,
            people: [{ ord: 30000 }],
            spendingAdjustment: -20,
            childcare: {
              monthly: 500,
              mode: "automatic",
              children: [{ age: 4, expenses: 6000 }],
              earningsOverridden: [false, false],
            },
          }),
        ),
      );
      await p.evaluate(() => history.replaceState(null, "", location.pathname + location.search));
      await p.reload();
      await settle(p);
      await p.click("#view-history");
      const problems = [];
      for (const [mode, monthly] of [
        ["real", 500],
        ["nominal", 500],
        ["real", 0],
        ["nominal", 0],
      ]) {
        await p.click(`#history-${mode}`);
        await reveal(p, "#childcare-monthly");
        await p.fill("#childcare-monthly", String(monthly));
        for (const age of [4, 20]) {
          if (!(await p.$eval("#childcare-details", el => el.open)))
            await p.locator("#childcare-details > summary").click();
          await reveal(p, "#care-age-0");
          await p.fill("#care-age-0", String(age));
          problems.push(
            ...(
              await checkRows(p, mode, {
                kids: age < 18 ? 1 : 0,
                under6: age < 6 ? 1 : 0,
                childcare:
                  monthly > 0
                    ? {
                        mode: "automatic",
                        children: [{ age, expenses: 6000 }],
                        declaredAnnualExpenses: 6000,
                        earnedIncome: [30000],
                      }
                    : undefined,
              })
            ).map(problem => `age ${age}, ${mode}, monthly ${monthly}: ${problem}`),
          );
        }
      }
      return problems;
    },
  ],
];
