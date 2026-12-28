import assert from "node:assert/strict";
import { chromium } from "playwright";
import { addChild, card, childDetails, finishEdits, removeChild, settled } from "../../e2e/helpers/finish-edits.mjs";
import { PAGE_URL, serveBuild } from "../../e2e/page.mjs";

const browser = await chromium.launch();
const root = "#us-topic-orWfhdcHouseholdMember-";
const key = "orWfhdcHouseholdMember";
async function run() {
  const context = await browser.newContext({ offline: true, reducedMotion: "reduce" });
  const { blocked } = await serveBuild(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let away = false;
  async function display(width, colorScheme) {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme });
  }
  await page.addInitScript(() => {
    const workers = new Set();
    const send = Worker.prototype.postMessage;
    const terminate = Worker.prototype.terminate;
    window.peakCalculators = 0;
    Worker.prototype.terminate = function () {
      workers.delete(this);
      return terminate.call(this);
    };
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.job?.scenario) {
        workers.add(this);
        window.peakCalculators = Math.max(window.peakCalculators, workers.size);
        if (window.holdCalculation) {
          window.resumeCalculation = () => send.call(this, message, ...args);
          return;
        }
      }
      return send.call(this, message, ...args);
    };
  });
  page.setDefaultTimeout(15000);
  const resetButton = n => box(n).locator("..").getByRole("button", { name: /Reset/ });
  const reset = n => resetButton(n).click();
  const savedAnswer = async (n, value) => {
    assert.equal(await box(n).inputValue(), String(value));
    assert.ok(await resetButton(n).isVisible());
    assert.equal(draft().filingUnit.dependents[n - 1][key], value);
  };
  const calculator = async () => assert.equal(await page.evaluate(() => window.peakCalculators), 1);
  finishEdits(page);
  const box = n => page.locator(root + n);
  const draft = () =>
    JSON.parse(new URL(page.url()).hash ? new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft") : "null");
  const choose = async (selector, value) => {
    await page.selectOption(selector, value);
    await settled(page);
  };
  const total = async expected => {
    await settled(page);
    assert.equal(await page.textContent(away ? "#us-away-total" : "#us-home-total"), expected);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const focus = async n => {
    await page.locator("#us-needs button").filter({ hasText: "Answer it" }).press("Enter");
    await box(n).waitFor();
    assert.equal(await box(n).evaluate(el => el === document.activeElement), true);
  };
  try {
    await display(375, "light");
    await page.goto(`${PAGE_URL}#s=1&country=US&year=2026`);
    await settled(page);
    await choose("#us-home", "US-OR");
    await choose("#us-destination", "US-TX");
    await page.fill("#us-wages-1", "21640");
    await card(page, "home");
    await choose("#us-topic-tenure", "renter");
    await page.fill("#us-topic-monthlyQualifyingRent", "0");
    await card(page, "deductions");
    await page.fill("#us-topic-premium-1", "0");
    await card(page, "spending");
    await page.fill("#us-topic-annualMiles", "0");
    await page.fill("#us-topic-annualTaxableSpending", "0");
    async function add(n, age) {
      await addChild(page).click();
      await page.fill(`#us-dependent-age-${n}`, String(age));
      if (n > 1) {
        await childDetails(page, n);
        await page.uncheck(`#us-childTaxCreditQualifyingChild-${n}`);
        await settled(page);
      }
    }
    await add(1, 7);
    await choose("#us-filing", "head-of-household");
    await add(2, 14);
    await page.click("#us-topic-care-add");
    await page.fill("#us-topic-care-expenses-1", "1000");
    await card(page, "household");
    // Build the family once. Exercise the choices in both columns and reload No
    // in each. Keep the longer edit sequence on the comparison.
    let savedLink;
    for (away of [false, true]) {
      await total("No total yet");
      await focus(2);
      assert.equal(await box(1).count(), 0);
      const tip = await box(2).locator("..").locator(".info").getAttribute("data-tip");
      for (const words of ["live together", "primary custody", "more nights", "adjusted gross income"])
        assert.ok(tip.includes(words));
      assert.equal(await box(2).locator("option").first().textContent(), "Not answered");
      assert.match(await page.locator(`label[for="${root.slice(1)}2"]`).textContent(), /Child 2.*Oregon/);
      for (const [value, expected] of [
        ["true", "−$8,378"],
        ["false", "−$8,478"],
        ["", "No total yet"],
      ]) {
        if (value) await choose(root + 2, value);
        else await reset(2);
        await total(expected);
        const answer = value === "" ? undefined : value === "true";
        assert.equal(draft().filingUnit.dependents[1][key], answer);
        assert.equal(
          await page.evaluate(
            k => JSON.parse(localStorage.getItem("taxcmp-us")).scenario.filingUnit.dependents[1][k],
            key,
          ),
          answer,
        );
        if (away && value !== "false") continue;
        const url = page.url();
        if (!away && value === "true") savedLink = new URL(url);
        await calculator();
        await page.reload();
        await total(expected);
        await card(page, "children", false);
        await box(2).waitFor();
        assert.equal(await box(2).inputValue(), value);
        if (value === "false") {
          await removeChild(page, 2).click();
          await settled(page);
          assert.equal(draft().filingUnit.dependents.length, 1);
          assert.equal(await box(2).count(), 0);
          await page.click("#us-undo-cleared");
          await total(expected);
          await card(page, "children", false);
          assert.equal(await box(2).inputValue(), value);
          await page.evaluate(() => localStorage.clear());
          await page.goto("about:blank");
          await page.goto(url);
          await total(expected);
          await card(page, "children", false);
          assert.equal(await box(2).inputValue(), value);
        }
      }
      await card(page, "household");
      await page.fill("#us-wages-1", "120000");
      await total("$29,822");
      await card(page, "children", false);
      assert.equal(await box(2).count(), 0);
      await card(page, "household");
      if (!away) {
        await display(1280, "light");
        await total("$29,822");
        await choose("#us-home", "US-TX");
        await choose("#us-destination", "US-OR");
        await display(1280, "dark");
      }
      await page.fill("#us-wages-1", "21640");
    }
    await display(375, "dark");
    await focus(2);
    await page.fill("#us-dependent-age-2", "10");
    assert.equal(await box(2).count(), 0);
    await page.fill("#us-dependent-age-2", "14");
    await total("No total yet");
    await add(3, 15);
    await box(3).waitFor();
    await childDetails(page, 2);
    // Hold the request so a fast machine cannot hide stale focus or a cache hit.
    await page.evaluate(() => {
      window.holdCalculation = true;
    });
    await page.check("#us-childTaxCreditQualifyingChild-2");
    await page.locator("#us-needs button").filter({ hasText: "Answer it" }).press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), root.slice(1, -1));
    await page.evaluate(() => {
      window.holdCalculation = false;
      window.resumeCalculation();
    });
    await total("No total yet");
    assert.equal(await box(2).count(), 0);
    assert.ok(await box(3).evaluate(el => document.activeElement === el));
    await page.uncheck("#us-childTaxCreditQualifyingChild-2");
    await settled(page);
    await choose(root + 2, "true");
    await focus(3);
    await choose(root + 3, "false");
    await removeChild(page, 2).click();
    await total("−$8,478");
    assert.equal(await box(2).inputValue(), "false");
    assert.equal(await box(3).count(), 0);
    await add(3, 14);
    assert.equal(await box(3).inputValue(), "");
    await box(3).evaluate(el => {
      for (const value of ["true", "false", "true", "false"]) {
        el.value = value;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await settled(page);
    assert.equal(draft().filingUnit.dependents[2][key], false);
    assert.equal(await box(3).inputValue(), "false");
    await page.fill("#us-dependent-age-2", "10");
    await savedAnswer(2, false);
    await page.fill("#us-dependent-age-2", "15");
    await page.fill("#us-topic-care-expenses-1", "0");
    for (const n of [2, 3]) await savedAnswer(n, false);
    await choose("#us-destination", "US-FL");
    for (const n of [2, 3]) assert.equal(await box(n).count(), 0);
    await calculator();
    await choose("#us-destination", "US-OR");
    for (const n of [2, 3]) await savedAnswer(n, false);
    await page.fill("#us-topic-care-expenses-1", "10000");
    for (const n of [2, 3]) {
      await childDetails(page, n);
      await page.check(`#us-childTaxCreditQualifyingChild-${n}`);
      await settled(page);
    }
    await card(page, "household");
    await page.fill("#us-wages-1", "90000");
    await total("$13,462");
    await calculator();
    await display(1280, "light");
    await page.reload();
    await total("$13,462");
    await card(page, "children", false);
    for (const n of [2, 3]) await savedAnswer(n, false);
    const twoNo = page.url();
    await reset(2);
    await total("$13,462");
    await reset(3);
    await total("$13,062");
    await calculator();
    async function medicalBills(url) {
      await page.goto("about:blank");
      await page.goto(url);
      await settled(page);
      await card(page, "deductions");
      await page.fill("#us-topic-annualUnreimbursedMedical", "19000");
      await card(page, "children");
      await page.check("#us-topic-care-incapable-1");
      await settled(page);
    }
    await medicalBills(twoNo);
    await total("$12,798");
    await page.reload();
    await total("$12,798");
    await card(page, "children", false);
    for (const n of [2, 3]) {
      await savedAnswer(n, false);
      await reset(n);
      await total(n === 2 ? "$12,798" : "$12,398");
    }
    away = false;
    await display(375, "dark");
    await medicalBills(savedLink.href);
    await page.fill("#us-topic-care-expenses-1", "10000");
    await card(page, "household");
    await page.fill("#us-wages-1", "65000");
    await card(page, "children", false);
    for (const value of ["true", "false"]) {
      if (value === "false") await choose(root + 2, value);
      const expected = value === "true" ? "$7,439" : "$9,939";
      await total(expected);
      await page.reload();
      await total(expected);
      await card(page, "children", false);
      await savedAnswer(2, value === "true");
    }
    await childDetails(page, 2);
    await page.check("#us-childTaxCreditQualifyingChild-2");
    await total("$7,590");
    await page.reload();
    await total("$7,590");
    await card(page, "children", false);
    await savedAnswer(2, false);
    await reset(2);
    await total("$5,090");
    assert.equal(await box(2).count(), 0);
    // A shared link can include a January age the page cannot edit.
    const params = new URLSearchParams(savedLink.hash.slice(1));
    const saved = JSON.parse(params.get("draft"));
    saved.filingUnit.adults[0].grossAnnualWages = 120000;
    saved.filingUnit.dependentCare.persons[0].orAgeOnJanuary1 = 6;
    params.set("draft", JSON.stringify(saved));
    savedLink.hash = params.toString();
    await display(1280, "light");
    await page.goto("about:blank");
    await page.goto(savedLink.href);
    await total("$29,822");
    await card(page, "children", false);
    await page.fill("#us-dependent-age-1", "8");
    await total("$29,822");
    await page.reload();
    await total("$29,822");
    const unit = draft().filingUnit;
    assert.equal(unit.dependents[0].age, 8);
    assert.equal(unit.dependents[1][key], true);
    assert.equal(unit.dependentCare.persons[0].ageAtCare, 7);
    await card(page, "children", false);
    await savedAnswer(2, true);

    // A No still gives a number. All Yes reaches the inconsistent January age.
    for (away of [false, true]) {
      await display(430, away ? "dark" : "light");
      const ids = away ? [2, 3] : [2];
      const expected = away ? "$18,003" : "$10,767";
      saved.filingUnit.adults[0].grossAnnualWages = away ? 90000 : 65000;
      saved.filingUnit.dependentCare.persons[0].netExpenses = 10000;
      const teen = saved.filingUnit.dependents[1];
      teen[key] = false;
      if (away) saved.filingUnit.dependents.push({ ...teen, id: "dependent-3", age: 15 });
      params.set("draft", JSON.stringify(saved));
      savedLink.hash = params.toString();
      await page.goto("about:blank");
      await page.goto(savedLink.href);
      await settled(page);
      if (away) {
        await choose("#us-home", "US-TX");
        await choose("#us-destination", "US-OR");
      }
      await card(page, "children", false);
      await page.fill("#us-dependent-age-1", "8");
      await total(expected);
      for (const n of ids) {
        await savedAnswer(n, false);
        await choose(root + n, "true");
      }
      await total("No total yet");
      await page.reload();
      await total("No total yet");
      await card(page, "children", false);
      for (const n of ids) {
        await savedAnswer(n, true);
        await choose(root + n, "false");
      }
      await total(expected);
      for (const n of ids) await reset(n);
      await total("No total yet");
      await focus(2);
      for (const n of ids) assert.equal(await box(n).inputValue(), "");
      await choose(root + 2, "false");
      await total(expected);
      await savedAnswer(2, false);
      assert.equal(draft().filingUnit.dependentCare.persons[0].orAgeOnJanuary1, 6);
    }
    assert.deepEqual(blocked, []);
    assert.deepEqual(errors, []);
    console.log("PASS Oregon home and comparison, 375, 430 and 1280, light and dark");
  } finally {
    await context.close();
  }
}
try {
  await run();
} finally {
  await browser.close();
}
