import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const [owner, family] = JSON.parse(readFileSync(new URL("../p8b/households.json", import.meta.url), "utf8"));
// Independent expected USPS labels in the five groups in docs/us-scoping.md.
const groups = {
  Northeast: "CT MA ME NH NJ NY PA RI VT",
  Midwest: "IA IL IN KS MI MN MO ND NE OH SD WI",
  "South Atlantic": "DC DE FL GA MD NC SC VA WV",
  "South Central": "AL AR KY LA MS OK TN TX",
  West: "AK AZ CA CO HI ID MT NM NV OR UT WA WY",
};
const screenshots = new URL("./screenshots/", import.meta.url);
const capture = process.argv.includes("--screenshots");
if (capture) mkdirSync(screenshots, { recursive: true });

function address({ country, year, ...draft }) {
  return `${file}#${new URLSearchParams({ s: "1", country, year, draft: JSON.stringify(draft) })}`;
}

async function checkLocalDraftUpgrade(page) {
  async function restore(stored) {
    await page.goto("about:blank");
    await page.goto(file);
    await page.evaluate(draft => localStorage.setItem("taxcmp-us", JSON.stringify(draft)), stored);
    await page.click("#switch-country");
    await page.locator("#us-region-plot .us-bar-code").first().waitFor();
    return page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us")));
  }

  const renter = structuredClone(family.scenario);
  renter.home = "US-NY";
  renter.filingUnit.adults[0].grossAnnualWages = 101000;
  renter.homeOverrides = { home: renter.home, year: renter.year, cityEffectivePercentOfGross: 1 };
  // P9a stored the scenario itself. Later editors wrapped it with the user's defaults and view.
  const editor = {
    defaults: ["ssn-1"],
    view: { topic: "Home", advanced: ["Home"], units: "metric", destination: "US-CA" },
  };
  for (const wrapped of [true, false]) {
    const expected = { scenario: renter, ...(wrapped ? editor : { defaults: [] }) };
    for (const interest of [undefined, 0, 40000]) {
      const scenario = structuredClone(renter);
      if (interest !== undefined) scenario.household.annualMortgageInterest = interest;
      const stored = wrapped ? { scenario, ...editor } : scenario;
      assert.deepEqual(await restore(stored), expected);
    }
  }
  const homeowner = { scenario: owner.scenario, ...editor };
  assert.deepEqual(await restore(homeowner), homeowner);
}

async function exercise(page, width, theme) {
  const plot = page.locator("#us-region-plot");
  const radio = name => page.getByRole("radio", { name, exact: true });
  const ready = () => plot.locator(".us-bar-code").first().waitFor();
  const home = page.locator("#us-home");
  const away = page.locator("#us-destination");
  const open = async scenario => {
    await page.goto("about:blank");
    await page.goto(address(scenario));
    await ready();
  };
  async function checkGroup(name) {
    await ready();
    assert.ok(await radio(name).isChecked());
    assert.deepEqual(await plot.locator(".us-bar-code").allTextContents(), groups[name].split(" "));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
    assert.ok(
      await plot.locator("button").evaluateAll(buttons =>
        buttons.every(button => {
          const column = button.getBoundingClientRect();
          return [".us-bar-code", ".us-bar-value"].every(selector => {
            const label = button.querySelector(selector).getBoundingClientRect();
            return (
              label.left >= column.left - 1 &&
              label.right <= column.right + 1 &&
              label.top >= column.top - 1 &&
              label.bottom <= column.bottom + 1
            );
          });
        }),
      ),
      "Chart labels fit their columns",
    );
  }
  async function checkRing(locator, radio = false) {
    assert.ok(
      await locator.evaluate((el, onLabel) => {
        const target = onLabel ? el.parentElement : el;
        const style = getComputedStyle(target);
        return el.matches(":focus-visible") && style.outlineStyle === "solid" && parseFloat(style.outlineWidth) >= 2;
      }, radio),
      "Keyboard focus has a visible ring",
    );
  }
  await open(owner.scenario);
  await checkGroup("Northeast");
  assert.equal(await home.locator("option").count(), 51);
  assert.equal(await away.locator("option").count(), 52);
  await away.selectOption("US-CA");
  await ready();
  const draft = () => new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft");
  const before = draft();
  const totals = () => page.locator(".us-total").allTextContents();
  assert.deepEqual(await totals(), ["$29,660", "$28,446"]);
  await radio("Northeast").focus();
  for (const name of ["Midwest", "South Atlantic", "South Central", "West", "Northeast"]) {
    await page.keyboard.press("ArrowRight");
    await checkGroup(name);
    await checkRing(radio(name), true);
    assert.equal(draft(), before);
    assert.equal(await home.inputValue(), "US-NY");
    assert.equal(await away.inputValue(), "US-CA");
    assert.deepEqual(await totals(), ["$29,660", "$28,446"]);
  }
  await page.keyboard.press("Tab");
  const ny = plot.getByRole("button", { name: /New York.*home.*\$29,660/ });
  await checkRing(ny);
  assert.match(await page.locator("#tip").textContent(), /New York.*\$29,660/);
  await page.keyboard.press("End");
  assert.ok(await plot.getByRole("button", { name: /Vermont/ }).evaluate(el => el === document.activeElement));
  await page.keyboard.press("ArrowRight");
  await checkRing(plot.getByRole("button", { name: /Connecticut/ }));
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#tip").isHidden());
  for (const name of ["South Atlantic", "South Central", "West"]) {
    await radio(name).tap();
    await checkGroup(name);
    if (name === "South Atlantic") {
      const dc = plot.getByRole("button", { name: /District of Columbia/ });
      await dc.tap();
      assert.match(await page.locator("#tip").textContent(), /District of Columbia/);
      if (!existsSync(new URL("../../../data/us/2026/south-atlantic/DC.yaml", import.meta.url))) {
        assert.match(await page.locator("#tip").textContent(), /No jurisdiction data/);
        assert.equal(await dc.locator(".us-tax-bar").count(), 0);
        assert.equal(await dc.locator(".us-bar-value").textContent(), "—");
      }
    }
  }
  const ca = plot.getByRole("button", { name: /California.*destination.*\$28,446/ });
  await ca.tap();
  assert.match(await page.locator("#tip").textContent(), /California.*\$28,446/);
  await page.keyboard.press("Escape");
  await page.reload();
  await checkGroup("West");
  assert.equal(draft(), before);
  if (capture) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: fileURLToPath(new URL(`west-${width}-${theme}.png`, screenshots)) });
  }
  await page.click("#switch-country");
  await page.click("#switch-country");
  await checkGroup("West");
  await page.fill("#us-wages-1", "invalid");
  assert.equal(await plot.getByRole("button").count(), 0);
  assert.match(await page.locator("#us-chart-status").textContent(), /Complete the household/);

  // P9b's low-wage single adult in Texas gets a small net refund. Net tax must extend below zero.
  const low = structuredClone(family.scenario);
  low.filingUnit = {
    filingStatus: "single",
    eligibleForFilingStatus: true,
    dependents: [],
    adults: [{ id: "worker", age: 25, eligibleSsn: true, grossAnnualWages: 5000, annualHealthPremium: 0 }],
  };
  low.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  await open(low);
  await checkGroup("South Central");
  const tx = plot.getByRole("button", { name: /Texas.*-\$2$/ });
  assert.equal(await tx.locator(".us-bar-value").textContent(), "−2");
  assert.ok(
    await tx.evaluate(button => {
      const track = button.querySelector(".us-bar-track");
      const bar = button.querySelector(".us-tax-bar").getBoundingClientRect();
      const zero = track.getBoundingClientRect().bottom - parseFloat(getComputedStyle(track, "::before").bottom);
      return Math.abs(bar.top - zero) < 1 && bar.bottom > zero;
    }),
    "Negative bar extends below the zero line",
  );
}

const browser = await chromium.launch();
try {
  const upgradePage = await browser.newPage({ offline: true });
  await checkLocalDraftUpgrade(upgradePage);
  await upgradePage.close();
  for (const width of [375, 430, 1280]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        colorScheme: theme,
        offline: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", r => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      await exercise(page, width, theme);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log(
    "US regional chart passed keyboard, touch, coverage, signed amounts and viewport checks at three widths in both themes.",
  );
} finally {
  await browser.close();
}
