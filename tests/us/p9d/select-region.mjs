import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { finishEdits } from "../../e2e/helpers/finish-edits.mjs";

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
  // The last finished chart stays, and the region waits.
  await page.locator("#us-unfinished").waitFor();
  assert.equal(await plot.getByRole("button").count(), 13);
  assert.ok(await page.getByRole("radio", { name: "Northeast" }).isDisabled());
  await page.click("#us-undo");
  await checkGroup("West");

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

// Restore each West senior draft, change its claims, and verify that the regional view survives a reload.
async function checkWestSeniorDrafts(page) {
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const draft = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).filingUnit;
  for (const [home, pension, type, claim] of [
    ["US-CA", "caPension", "military", "caSeniorHead"],
    ["US-OR", "orPension", "federal", "orSevereDisability"],
    ["US-HI", "hiExemptPension", 7000, "hiDisability"],
  ]) {
    const scenario = {
      home,
      residenceAndWork: "full-year-same-jurisdiction",
      employment: "ordinary-covered-private-sector",
      tenure: "renter",
      housingSubsidyStatus: "unsubsidized",
      household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 800, qualifyingRentMonths: 12 },
      filingUnit: {
        filingStatus: "single",
        eligibleForFilingStatus: true,
        dependents: [],
        adults: [
          {
            id: "adult-1",
            age: 70,
            ...(home !== "US-CA" && { legallyBlind: true }),
            [claim]: false,
            eligibleSsn: true,
            grossAnnualWages: 60000,
            annualHealthPremium: 0,
            annualQualifyingPension: 10000,
            [pension]: home === "US-HI" ? 0 : "ordinary",
          },
        ],
      },
    };
    await page.goto("about:blank");
    await page.goto(
      `${file}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario) })}`,
    );
    await page.locator("#us-estimate .us-total").waitFor();
    await page.selectOption("#us-topic", "Retirement");
    await page.selectOption("#us-level", "Advanced");

    const initial = await page.locator("#us-estimate .us-total").textContent();
    if (home === "US-HI") {
      const field = page.locator(`#us-topic-${pension}-1`);
      await field.fill(String(type));
      await field.blur();
    } else await page.selectOption(`#us-topic-${pension}-1`, type);
    await page.waitForFunction(
      ([key, value]) =>
        JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === value,
      [pension, type],
    );
    const enter = async (key, value, id = `${key}-1`) => {
      const field = page.locator(`#us-topic-${id}`);
      await field.fill(String(value));
      await field.blur();
      await page.waitForFunction(name => location.hash.includes(name), key);
    };
    if (home === "US-OR") {
      await enter("orPriorService", 173);
      await enter("orTotalService", 423);
      await enter("orRetirementHouseholdIncome", 70000, "orRetirementHouseholdIncome");
      assert.equal(draft().adults[0].orTotalService, 423);
      assert.equal(draft().orRetirementHouseholdIncome, 70000);
    }
    await fits();
    await page.selectOption("#us-topic", "Household");
    await page.selectOption("#us-level", "Advanced");
    await page.selectOption(`#us-topic-${claim}-1`, "true");
    await page.waitForFunction(
      key => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === true,
      claim,
    );
    if (home === "US-CA") {
      await page.selectOption("#us-topic-caRenterEligible", "false");
      await page.waitForFunction(
        () =>
          JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.caRenterEligible === false,
      );
    }
    if (home === "US-OR") {
      await enter("orMedical", 0);
      assert.equal(draft().adults[0].orMedical, 0);
    }
    if (home === "US-HI") await enter("hiPresenceMonths", 8, "hiAdultPresenceMonths-1");
    await page.reload();
    await page.locator("#us-estimate .us-total").waitFor();
    assert.equal(await page.inputValue("#us-home"), home);
    await page.locator("#us-region-plot .us-bar-code").first().waitFor();
    assert.deepEqual(await page.locator("#us-region-plot .us-bar-code").allTextContents(), groups.West.split(" "));
    assert.equal(draft().adults[0][claim], true);
    if (home === "US-HI") assert.equal(draft().adults[0].hiPresenceMonths, 8);
    if (home === "US-HI") assert.notEqual(await page.locator("#us-estimate .us-total").textContent(), initial);
    if (home === "US-CA") {
      assert.equal(draft().caRenterEligible, false);
      await page.selectOption("#us-topic", "Household");
      await page.selectOption("#us-filing", "married-filing-jointly");
      await page.fill("#us-wages-2", "5000");
      await page.fill("#us-age-2", "65");
      await page.selectOption("#us-topic-caRenterEligible", "one-spouse");
      assert.equal(draft().caRenterEligible, "one-spouse");
      await page.selectOption("#us-filing", "single");
      assert.equal(draft().caRenterEligible, undefined);
      assert.equal(await page.inputValue("#us-topic-caRenterEligible"), "");
      await page.selectOption("#us-topic", "Home");
      await page.selectOption("#us-level", "Advanced");
      await page.selectOption("#us-topic-tenure", "owner");
      await enter("monthlyQualifyingRent", 1000, "monthlyQualifyingRent");
      await page.selectOption("#us-topic", "Household");
      await page.selectOption("#us-topic-caRenterEligible", "true");
      await page.reload();
      await page.locator("#us-estimate .us-total").waitFor();
      assert.equal(draft().caRenterEligible, true);
      assert.equal(
        JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).household.monthlyQualifyingRent,
        1000,
      );
    }
    assert.equal(draft().adults[0][pension], type);
    await fits();
  }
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
      finishEdits(page);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", r => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      await exercise(page, width, theme);
      await checkWestSeniorDrafts(page);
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
