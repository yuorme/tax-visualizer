import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "playwright";
import { card, finishEdits, settled, visibleTotal, waitForResult } from "../../e2e/helpers/finish-edits.mjs";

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

const regionColumn = "#us-results:not([data-busy]) #us-region-plot .us-col[aria-label]";
async function firstVisible(page, selector) {
  await waitForResult(page, selector);
  await page.locator(selector).first().waitFor();
}

async function checkLocalDraftUpgrade(page) {
  async function restore(stored) {
    await page.goto("about:blank");
    await page.goto(file);
    await page.evaluate(draft => localStorage.setItem("taxcmp-us", JSON.stringify(draft)), stored);
    await page.click("#switch-country");
    await firstVisible(page, `${regionColumn} .us-col-code`);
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
    const expected = {
      scenario: renter,
      ...(wrapped ? { ...editor, view: { ...editor.view, units: "us" } } : { defaults: [] }),
    };
    for (const interest of [undefined, 0, 40000]) {
      const scenario = structuredClone(renter);
      if (interest !== undefined) scenario.household.annualMortgageInterest = interest;
      const stored = wrapped ? { scenario, ...editor } : scenario;
      assert.deepEqual(await restore(stored), expected);
    }
  }
  const homeowner = { scenario: owner.scenario, ...editor };
  assert.deepEqual(await restore(homeowner), { ...homeowner, view: { ...editor.view, units: "us" } });
}

async function firstVisit(page, width) {
  await page.goto(file + "#s=1&country=US&year=2026");
  const ready = () => visibleTotal(page);
  const draft = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft"));
  const focus = () => page.evaluate(() => document.activeElement.id);
  const keyboard = async el => {
    await el.focus();
    await page.keyboard.press("Enter");
  };
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const axe = async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      violations.map(v => [v.id, v.nodes.map(n => n.target)]),
      [],
    );
  };
  await ready();
  assert.equal(await page.textContent("#us-origin-wages-1"), "Example");
  assert.equal(await page.inputValue("#us-wages-1"), "75,000");
  assert.equal(draft().filingUnit.filingStatus, "single");
  assert.equal(draft().tenure, "owner");
  assert.deepEqual(await page.locator("#us-home-total,#us-away-total").allTextContents(), ["$23,185", "$23,608"]);
  const plot = page.locator("#us-region-plot");
  const bars = plot.getByRole("button");
  assert.equal(await bars.count(), 51);
  // A transparent extension of the link used to steal the top of NY at (243, 245).
  await page.setViewportSize({ width, height: 450 });
  await page.locator("#us-show-amounts").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const stolen = await bars.evaluateAll(columns => {
    const toggle = document.getElementById("us-show-amounts");
    const first = Math.min(...columns.map(column => column.getBoundingClientRect().top));
    return columns.flatMap(column => {
      const { left, right, top } = column.getBoundingClientRect();
      if (top !== first) return [];
      const y = Math.ceil(top);
      if (document.elementFromPoint((left + right) / 2, y) !== column) return [column.dataset.state];
      for (let x = Math.ceil(left); x < right; x++)
        if (toggle.contains(document.elementFromPoint(x, y))) return [column.dataset.state];
      return [];
    });
  });
  assert.deepEqual(stolen, [], `Exact amounts must not intercept a bar at ${width}px`);
  await page.setViewportSize({ width, height: 850 });
  await page.evaluate(() => scrollTo(0, 0));
  if (width === 1280) {
    const toggle = await page.locator("#us-show-amounts").boundingBox();
    const texas = await plot.locator('.is-dest[data-state="US-TX"]').boundingBox();
    assert.ok(texas.y - toggle.y - toggle.height >= 4, "Exact amounts clears the Texas highlight");
  }
  // All ordinary states have totals. DC alone is held back pending publication.
  assert.deepEqual(await plot.locator(".is-none").evaluateAll(els => els.map(el => el.dataset.state)), ["US-DC"]);
  const names = await bars.evaluateAll(els => els.map(el => el.getAttribute("aria-label")));
  for (const name of names)
    assert.match(name, /^(?:[−\d]+k? )?[A-Z]{2} · [A-Z].*: (?:−?\$[\d,]+ a year|no total yet\..+)/);
  await fits();
  await axe();
  if (width < 860) {
    const tabs = page.locator("#us-cards");
    await card(page, "home");
    await tabs.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
    const top = (await tabs.boundingBox()).y;
    assert.ok(Math.abs(top - 92) < 2, "Tabs can scroll just below the pinned totals");
    await card(page, "household", false);
    assert.ok(Math.abs((await tabs.boundingBox()).y - top) < 2, "Short cards keep the tabs in place");
    const editor = await page.locator("#us-editor").boundingBox();
    const panel = await page.locator("#us-panel").boundingBox();
    assert.ok(editor.y + editor.height - panel.y - panel.height < 32, "No empty space inside Household");
    await page.setViewportSize({ width, height: 450 });
    await card(page, "home");
    await page.focus("#us-topic-homeValue");
    await tabs.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
    assert.ok(Math.abs((await tabs.boundingBox()).y) < 2);
    await card(page, "household", false);
    assert.ok(Math.abs((await tabs.boundingBox()).y) < 2, "No jump without the pin on short screens");
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(() => scrollTo(0, 0));
  }
  for (const [id, label] of [
    ["us-age-1", "Age 35"],
    ["us-ssn-1", "Has SSN"],
    ["us-topic-treatment-1", "Premiums before tax"],
  ])
    assert.equal(await page.locator(`#us-assumed-list button[data-control="${id}"]`).textContent(), label);
  assert.match(
    await page.locator('#us-assumed-list button[data-control="us-topic-combinedSalesPercent"]').textContent(),
    /^Sales tax [\d.]+%$/,
  );
  const slider = page.getByRole("slider", { name: "Your pay slider" });
  // Reach the pay card and the slider from the top of the page using Tab alone.
  const tabTo = async locator => {
    for (let i = 0; i < 80; i++) {
      if (await locator.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    assert.fail(`Tab did not reach ${locator}`);
  };
  await tabTo(page.locator("#us-wages-1"));
  await page.keyboard.press("Tab");
  assert.equal(await focus(), "us-slider-1");
  await slider.press("ArrowRight");
  assert.equal(await page.inputValue("#us-wages-1"), "76,000");
  await page.waitForFunction(() => document.querySelector("#us-origin-wages-1").textContent !== "Example");
  await ready();
  assert.equal(draft().filingUnit.adults[0].grossAnnualWages, 76000);
  await page.fill("#us-wages-1", "312345");
  await ready();
  assert.equal(await slider.inputValue(), "250000");
  assert.equal(await slider.getAttribute("aria-valuetext"), "$312,345, past the end of the slider");
  assert.equal(draft().filingUnit.adults[0].grossAnnualWages, 312345);
  await page.fill("#us-wages-1", "75000");
  await ready();

  // A cancelled touch on the slider means the visitor scrolled the page. Both amounts revert.
  const session = await page.context().newCDPSession(page);
  await slider.scrollIntoViewIfNeeded();
  const rect = await slider.boundingBox();
  const point = { x: rect.x + rect.width * 0.7, y: rect.y + rect.height / 2 };
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, y: point.y - 50 }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await session.detach();
  await page.waitForTimeout(350);
  await ready();
  assert.equal(await page.inputValue("#us-wages-1"), "75,000");
  assert.equal(await slider.inputValue(), "75000");
  assert.equal(draft().filingUnit.adults[0].grossAnnualWages, 75000);
  const add = name => page.getByRole("button", { name, exact: true });
  await tabTo(add("+ Child"));
  await page.keyboard.press("Enter");
  assert.equal(await focus(), "us-dependent-age-1");
  assert.equal(await page.textContent("#us-joining"), "Child 1 counts once you enter their age.");
  await keyboard(add("+ Child"));
  assert.equal(await page.locator("#us-dependents fieldset").count(), 1);
  await page.keyboard.type("4");
  await page.keyboard.press("Tab");
  await ready();
  assert.equal(await page.getByRole("button", { name: /Child 1\s*Age 4/ }).count(), 1);
  await tabTo(page.locator("#us-filing"));
  await page.keyboard.press("h");
  assert.equal(await page.inputValue("#us-filing"), "head-of-household");
  await ready();
  const before = await page.textContent("#us-home-total");
  await tabTo(add("+ Spouse"));
  await page.keyboard.press("Enter");
  assert.equal(await focus(), "us-wages-2");
  assert.equal(await page.getByRole("slider", { name: "Spouse’s pay slider" }).count(), 1);
  await page.keyboard.type("60000");
  await page.keyboard.press("Tab");
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("#us-wages-2"), "60,000");
  assert.equal(await page.textContent("#us-home-total"), before);
  assert.equal(await page.textContent("#us-joining"), "Your spouse counts once you enter their age.");
  assert.ok(await page.isEnabled("#us-home"));
  await tabTo(page.locator("#us-age-2"));
  await page.keyboard.type("38");
  await page.keyboard.press("Tab");
  await ready();
  assert.equal(draft().filingUnit.adults.length, 2);
  if (width === 375) {
    await keyboard(add("Start over"));
    await ready();
    await keyboard(add("Undo start over"));
    await ready();
  }
  await page.reload();
  await ready();
  await tabTo(add("Remove spouse"));
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#us-filing"), "head-of-household");
  assert.ok(await add("+ Spouse").evaluate(el => el === document.activeElement));
  await keyboard(add("+ Child"));
  await page.fill("#us-dependent-age-2", "8");
  await ready();
  await keyboard(add("Remove child 1"));
  assert.ok(await add("+ Child").evaluate(el => el === document.activeElement));
  assert.deepEqual(
    draft().filingUnit.dependents.map(d => d.age),
    [8],
  );
  await keyboard(page.getByRole("button", { name: /Child 1 Age 8/ }));
  assert.equal(await focus(), "us-dependent-age-1");
  await ready();
  const prior = await page.textContent("#us-home-total");
  await page.fill("#us-dependent-age-1", "300");
  assert.match(await page.textContent("#us-stale"), /^Not updated yet\./);
  assert.equal(await page.textContent("#us-home-total"), prior);
  await axe();
  assert.ok(await add("Remove child 1").isDisabled());
  await keyboard(page.locator("#us-undo"));
  assert.equal(await page.inputValue("#us-dependent-age-1"), "8");
  await ready();
  assert.equal(await page.textContent("#us-stale"), "");
  await keyboard(add("Remove child 1"));
  await page.selectOption("#us-filing", "single");
  await ready();
  await keyboard(page.locator("#us-show-amounts"));
  const lines = page.locator("#us-amounts button");
  assert.deepEqual(
    await lines.evaluateAll(els => els.map(el => el.dataset.state)),
    await plot.locator("button").evaluateAll(els => els.map(el => el.dataset.state)),
  );
  assert.equal(await lines.count(), 51);
  const amounts = await lines.evaluateAll(rows =>
    rows.map(row => Array.from(row.querySelectorAll("b"), b => b.textContent)),
  );
  for (const [i, name] of names.entries()) assert.deepEqual(amounts[i], [name.match(/−?\$[\d,]+/)?.[0] ?? "No total"]);
  await fits();
  await axe();
  await page.keyboard.press("Tab");
  assert.ok(await page.locator("#us-amounts .is-home").evaluate(el => el === document.activeElement));
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await ready();
  assert.equal(await page.inputValue("#us-destination"), await lines.nth(1).getAttribute("data-state"));
  await keyboard(add("Back to the bars"));
  await keyboard(add("Breakdown"));
  assert.deepEqual(
    await page.locator(".us-breakdown .sum td").evaluateAll(tds => tds.slice(0, 2).map(td => td.textContent)),
    await page.locator("#us-home-total,#us-away-total").allTextContents(),
  );
  await fits();
  await axe();
  await keyboard(add("All states"));
  if (width < 860) {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const pin = page.locator("#us-pin");
    await pin.waitFor();
    assert.equal(await page.getByRole("button", { name: /\$.*\$.*Back to the chart$/ }).count(), 1);
    assert.equal((await pin.boundingBox()).y, 0);
    assert.deepEqual(
      await pin.locator("b").allTextContents(),
      await page.locator("#us-home-total,#us-away-total").allTextContents(),
    );
    await keyboard(add("California and Canada"));
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    assert.ok(await pin.isHidden());
    await keyboard(add("All states"));
    await page.setViewportSize({ width, height: 450 });
    assert.ok(await pin.isHidden());
    await fits();
    await page.setViewportSize({ width, height: 850 });
    await keyboard(pin);
    await pin.waitFor({ state: "hidden" });
  }
  await keyboard(add("Start over"));
  await ready();
  assert.deepEqual(await page.locator("#us-home-total,#us-away-total").allTextContents(), ["$23,185", "$23,608"]);
  await keyboard(add("Undo start over"));
  await ready();
  assert.equal(await page.inputValue("#us-destination"), await lines.nth(1).getAttribute("data-state"));
  await card(page, "home");
  const tenure = page.locator('#us-assumed-list button[data-control="us-topic-tenure"]');
  assert.equal(await tenure.count(), 1);
  await page.selectOption("#us-topic-tenure", "owner");
  await ready();
  assert.equal(await tenure.count(), 0);
  await keyboard(add("Reset own or rent"));
  await ready();
  assert.equal(await focus(), "us-topic-tenure");
  assert.equal(await tenure.count(), 1);
  if (width === 375) {
    for (const amount of ["1000000", "10000000"]) {
      await page.fill("#us-wages-1", amount);
      await ready();
      assert.ok(await page.locator("#us-wages-1").evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.ok(
        await plot.locator(".us-col-value").evaluateAll(els =>
          els.every(el => {
            const rect = el.getBoundingClientRect(),
              col = el.closest("button").getBoundingClientRect();
            return rect.left >= col.left && rect.right <= col.right;
          }),
        ),
        "Long chart amounts fit",
      );
      await fits();
      await keyboard(add("Breakdown"));
      await fits();
      await keyboard(add("All states"));
    }
    await page.locator("#us-wages-1").typeOnly("5,");
    await axe();
    await page.keyboard.press("Tab");
    await axe();
    await keyboard(page.locator("#us-undo"));
    await ready();
    for (let n = 1; n <= 5; n++) {
      await page.setViewportSize({ width, height: n <= 2 ? 450 : 812 });
      await keyboard(add("+ Child"));
      assert.equal(await focus(), `us-dependent-age-${n}`);
      assert.ok(
        await page.evaluate(() => {
          const rect = document.activeElement.getBoundingClientRect();
          return (
            rect.top >= document.getElementById("us-pin").getBoundingClientRect().bottom && rect.bottom <= innerHeight
          );
        }),
        `Child ${n} age in view`,
      );
      await page.fill(`#us-dependent-age-${n}`, String(n));
      await ready();
    }
    await page.setViewportSize({ width, height: 850 });
  }
}

async function restartEntries(page) {
  await page.goto(file + "#s=1&country=US&year=2026");
  const snapshot = async () => {
    await settled(page);
    return page.evaluate(() => ({
      link: Array.from(new URLSearchParams(location.hash.slice(1)), ([key, value]) => [
        key,
        key === "draft" || key === "topics" ? JSON.parse(value) : value,
      ]),
      draft: JSON.parse(localStorage.getItem("taxcmp-us")),
      benefits: JSON.parse(localStorage.getItem("taxcmp-us-benefits"))?.benefits,
      linked: JSON.parse(localStorage.getItem("taxcmp-us-benefits"))?.link === location.hash,
      joining: document.getElementById("us-joining").textContent,
      notices: Array.from(document.querySelectorAll(".us-half"), el => el.textContent),
      totals: Array.from(document.querySelectorAll("#us-home-total,#us-away-total"), el => el.textContent),
    }));
  };
  async function roundTrip(entries) {
    const before = await snapshot();
    const url = page.url();
    assert.ok(before.linked);
    await page.click("#us-restart");
    await settled(page);
    assert.equal(await page.textContent("#us-restart"), "Undo start over");
    assert.equal(await page.locator(".us-half").count(), 0);
    await page.click("#us-restart");
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      assert.deepEqual(await snapshot(), before);
      if (!reload) assert.equal(page.url(), url);
      for (const [id, value] of Object.entries(entries)) assert.equal(await page.inputValue(`#us-${id}`), value);
    }
  }
  await settled(page);
  await card(page, "retirement", false);
  const taxable = "topic-socialSecurityTaxable-1";
  await page.fill(`#us-${taxable}`, "3200");
  assert.match(await page.textContent(".us-half"), /\$3,200/);
  await roundTrip({ [taxable]: "3,200" });
  await page.getByRole("button", { name: "+ Spouse", exact: true }).click();
  await page.fill("#us-wages-2", "48000");
  await roundTrip({ "wages-2": "48,000", "age-2": "" });
  await page.fill("#us-age-2", "37");
  await card(page, "retirement", false);
  await page.fill("#us-topic-socialSecurityTaxable-2", "4100");
  assert.equal(await page.locator(".us-half").count(), 2);
  await roundTrip({ [taxable]: "3,200", "topic-socialSecurityTaxable-2": "4,100" });
  await page.getByRole("button", { name: "+ Child", exact: true }).click();
  await roundTrip({ "dependent-age-1": "" });
  // A refused edit locks Start over. Leaving a valid box by clicking Start over finishes it first.
  const age = page.locator("#us-dependent-age-1");
  await age.fill("300");
  assert.ok(await page.isDisabled("#us-restart"));
  await page.reload();
  await settled(page);
  assert.equal(await age.inputValue(), "300");
  assert.ok(await page.isDisabled("#us-restart"));
  await page.click("#us-undo");
  await age.typeOnly("5");
  await page.click("#us-restart");
  await settled(page);
  await page.click("#us-restart");
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    const { draft, notices } = await snapshot();
    assert.equal(draft.scenario.filingUnit.dependents[0].age, 5);
    assert.equal(notices.length, 2);
  }
}

// Keep a missing answer reproducible even after the calculator fills today's gaps (#1238).
async function missingAnswers(page) {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      const receive = this.onmessage;
      this.onmessage = event => {
        for (const state of event.data.answer.states) {
          const paths = { "US-CA": ["annualPropertyBill"], "US-TX": ["unknownAnswer", "gallons"] }[state.jurisdiction];
          if (paths)
            Object.assign(state, {
              status: "blank",
              netTax: null,
              canOrder: false,
              questions: paths.map(path => ({ path, reason: "Enter an answer." })),
            });
        }
        receive.call(this, event);
      };
      return send.call(this, message, ...args);
    };
  });
  await page.goto(file + "#s=1&country=US&year=2026");
  await settled(page);
  const needs = page.locator("#us-needs");
  const reason = "Texas has no total for this household yet.";
  assert.equal(await needs.locator("p").last().textContent(), reason);
  assert.equal(await page.getAttribute('#us-region-plot [data-state="US-TX"]', "data-tip"), reason);
  assert.ok((await page.textContent("#us-breakdown-view")).includes(reason));
  assert.equal(await needs.locator("button").count(), 1);
  await needs.getByRole("button", { name: "Answer it" }).click();
  assert.ok(await page.locator("#us-topic-annualPropertyBill").evaluate(el => el === document.activeElement));
}

async function comparedDefaults(page) {
  await page.goto(file + "#s=1&country=US&year=2026");
  await settled(page);
  await card(page, "spending");
  await page.fill("#us-topic-combinedSalesPercent", "0");
  for (const code of Object.values(groups).join(" ").split(" ")) {
    if (code === "DC") continue;
    if (code === "CA") {
      await page.selectOption("#us-home", "US-TX");
      await settled(page);
    }
    await page.selectOption("#us-destination", `US-${code}`);
    await settled(page);
    const name = await page.locator("#us-destination option:checked").textContent();
    const section = page.locator(`#us-assumed-list section[data-state="${name}"]`);
    const expected = [];
    for (const [id, label] of [
      ["sales", "Sales tax"],
      ["county-income", code === "OH" ? "School district income tax" : "County income tax"],
      [
        "city-income",
        code === "CO" ? "Occupational privilege tax" : code === "WV" ? "City service fee" : "City income tax",
      ],
    ]) {
      const text = await page.textContent(`#us-local-away [data-line="${id}"]`);
      const amount = text.match(/^−?\$[\d,]+/)[0];
      if ((code === "OH" && id === "county-income") || (code === "CO" && id === "city-income")) {
        assert.equal(amount, code === "OH" ? "$148" : "$9");
        assert.equal(
          await page.locator(`#us-local-away dt:has(+ [data-line="${id}"])`).evaluate(el => el.firstChild.textContent),
          label,
        );
      }
      if (amount === "$0") continue;
      const value = id === "sales" ? text.match(/[\d.]+%/)[0] : amount;
      expected.push(`${label} (home only) ${value}`);
    }
    const rows = await section.locator("li > div").allTextContents();
    assert.deepEqual(
      rows.filter(text =>
        /^(Sales tax|County income tax|City income tax|City service fee|School district income tax|Occupational privilege tax) /.test(
          text,
        ),
      ),
      expected,
      code,
    );
    if (expected.length) assert.ok((await section.textContent()).includes(`with ${name} as your home state`));
  }
}

function observePay(page) {
  return page.addInitScript(() => {
    window.payReplies = new Map();
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      const adults = message.job?.scenario?.filingUnit.adults;
      if (adults)
        this.addEventListener(
          "message",
          ({ data }) => {
            const tax = data.answer.home.tax;
            window.payReplies.set(adults.map(a => a.grossAnnualWages).join(), Math.round(tax.netYearlyTax));
          },
          { once: true },
        );
      return send.call(this, message, ...args);
    };
  });
}

// A burst can outrun a worker reply. Compare against the actions, never against the last rendered box.
// End every tenth burst with a real reload, without waiting for the slider's timer or a calculation.
async function randomPay(page, seed) {
  const pick = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const ready = () => visibleTotal(page);
  await page.goto(file + "#s=1&country=US&year=2026");
  await ready();
  const pay = [75000];
  const add = page.getByRole("button", { name: "+ Spouse", exact: true });
  const remove = page.getByRole("button", { name: "Remove spouse", exact: true });
  const slider = n => page.locator(`#us-slider-${n}`);
  const box = n => page.locator(`#us-wages-${n}`);
  const check = async (sequence, totals) => {
    const actual = await page.evaluate(() => {
      const amounts = s => s.filingUnit.adults.map(a => a.grossAnnualWages);
      const link = amounts(JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")));
      const read = selector =>
        Array.from(document.querySelectorAll(selector), el => Number(el.value.replaceAll(",", "")));
      return {
        link,
        saved: amounts(JSON.parse(localStorage.getItem("taxcmp-us")).scenario),
        boxes: read("#us-pay input[data-money]"),
        sliders: read("#us-pay input[type=range]"),
        calculated: window.payReplies.get(link.join()),
        total: Number(document.getElementById("us-home-total").textContent.replace(/[$,]/g, "")),
      };
    });
    const { calculated, total, ...shown } = actual;
    assert.deepEqual(
      shown,
      { link: pay, saved: pay, boxes: pay, sliders: pay.map(v => Math.min(250000, v)) },
      `Pay sequence ${sequence}`,
    );
    if (totals) assert.equal(total, calculated, `Total for ${pay}`);
  };
  for (let i = 1; i <= 100; i++) {
    if (pay.length === 1) {
      await add.evaluate(el => el.click());
      await page.locator("#us-age-2").typeOnly("38");
      await page.keyboard.press("Tab");
      await box(2).typeOnly("50000");
      await page.keyboard.press("Tab");
      pay.push(50000);
    }
    const n = 1 + pick(2),
      other = 3 - n;
    const entry = 30000 + 1000 * pick(300);
    await box(n).typeOnly(String(entry));
    await page.keyboard.press("Tab");
    pay[n - 1] = entry;
    await check(i, false);
    for (const j of [other, n]) {
      const key = pick(2) ? "End" : "Home";
      await slider(j).press(key);
      // End is a no-op when an exact amount already puts the thumb at the upper stop.
      pay[j - 1] = key === "End" ? Math.max(pay[j - 1], 250000) : 0;
    }
    if (i % 10 === 0) {
      await slider(n).press(pay[n - 1] ? "ArrowLeft" : "ArrowRight");
      pay[n - 1] = pay[n - 1] ? 249000 : 1000;
      await page.reload();
      await ready();
    } else {
      if (pick(3) === 0) {
        await box(n).typeOnly("5,");
        await page.keyboard.press("Tab");
        await page.locator("#us-undo").evaluate(el => el.click());
      }
      if (pick(3) === 0) {
        await remove.evaluate(el => el.click());
        pay.pop();
      }
    }
    await check(i, i % 10 === 0);
  }
}

async function seniorAssumptions(page) {
  const senior = structuredClone(owner.scenario);
  senior.home = "US-NJ";
  senior.household = {};
  delete senior.homeOverrides;
  senior.filingUnit.adults = [
    { id: "owner", age: 70, grossAnnualWages: 0, annualQualifyingPension: 30000, eligibleSsn: true },
  ];
  await page.goto("about:blank");
  await page.goto(address(senior) + "&" + new URLSearchParams({ topics: JSON.stringify({ destination: "US-OK" }) }));
  await visibleTotal(page);
  await card(page, "home");
  assert.match(
    await page.textContent("#us-topic-homeValue-origin"),
    /Replaced by a typical senior’s home in New Jersey/,
  );
  const title = page.locator("#us-assumed-title");
  const count = Number((await title.textContent()).match(/\d+/)[0]);
  assert.ok(count > 8);
  await title.press("Enter");
  const list = page.locator("#us-assumed-list");
  assert.deepEqual(await list.locator("h3").allTextContents(), ["New Jersey", "Oklahoma", "Every state"]);
  const all = list.locator("li, .us-zero > *, .us-facts button");
  assert.equal(await all.count(), count);
  assert.ok((await list.locator("details:not([open])").count()) > 0);
  for (const section of await list.locator("section").all()) {
    for (const value of await section.locator("li b").allTextContents()) assert.doesNotMatch(value, /^(?:No|\$0)$/);
    const fold = section.locator("details");
    if (!(await fold.count())) continue;
    assert.equal(await fold.locator(".us-zero > :visible").count(), 0);
    const summary = fold.locator("summary");
    assert.ok((await summary.textContent()).includes(`${await fold.locator(".us-zero > *").count()} more`));
    await summary.press("Enter");
  }
  for (const answer of await all.all()) assert.ok(await answer.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(
    (await new AxeBuilder({ page }).analyze()).violations.map(v => [v.id, v.nodes.map(n => n.target)]),
    [],
  );
  await page.selectOption("#us-home", "US-TX");
  await page.selectOption("#us-destination", "US-CA");
  await page.fill("#us-topic-annualPropertyBill", "1234");
  assert.match(await page.textContent("#us-basis"), /Typical senior’s home in California\./);
  assert.match(await list.textContent(), /In California, the bill is for a typical senior’s home/);
  assert.doesNotMatch(await list.textContent(), /in each state|in Texas and California/i);
}

async function exercise(page, width, theme) {
  const plot = page.locator("#us-region-plot");

  const ready = () => firstVisible(page, regionColumn);
  const home = page.locator("#us-home");
  const away = page.locator("#us-destination");
  const open = async scenario => {
    await page.goto("about:blank");
    await page.goto(address(scenario));
    await ready();
  };
  async function checkGroup(name) {
    await ready();
    const row = plot.locator(".us-region", { has: page.getByText(name, { exact: true }) });
    assert.ok(await row.isVisible());
    assert.deepEqual((await row.locator(".us-col-code").allTextContents()).sort(), groups[name].split(" "));
    const amounts = await row.locator("button").evaluateAll(buttons =>
      buttons.map(el => {
        const label = el.getAttribute("aria-label");
        if (label.includes("no total yet")) return Infinity;
        const [, sign, n] = /:(?: )?(−?)\$([\d,]+) a year/.exec(label);
        return (sign ? -1 : 1) * Number(n.replaceAll(",", ""));
      }),
    );
    assert.deepEqual(
      amounts,
      [...amounts].sort((a, b) => a - b),
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
    assert.ok(
      await plot.locator("button").evaluateAll(buttons =>
        buttons.every(button => {
          const column = button.getBoundingClientRect();
          return [".us-col-code", ".us-col-value"].every(selector => {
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
  async function checkRing(locator) {
    assert.ok(
      await locator.evaluate(el => {
        const style = getComputedStyle(el);
        return el.matches(":focus-visible") && style.outlineStyle === "solid" && parseFloat(style.outlineWidth) >= 2;
      }),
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
  const totals = () => page.locator("#us-home-total, #us-away-total").allTextContents();
  assert.deepEqual(await totals(), ["$29,660", "$28,446"]);
  await page.focus("#us-show-amounts");
  for (const name of ["Midwest", "South Atlantic", "South Central", "West", "Northeast"]) {
    await checkGroup(name);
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
  await checkRing(plot.locator("button").last());
  await page.keyboard.press("ArrowRight");
  await checkRing(plot.locator("button").first());
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#tip").isHidden());
  const dc = plot.getByRole("button", { name: /District of Columbia/ });
  await dc.tap();
  await ready();
  assert.equal(await away.inputValue(), "US-DC");
  assert.match(await page.textContent("#us-needs"), /checking our DC numbers/);
  assert.match(await dc.getAttribute("data-tip"), /checking our DC numbers/);
  assert.equal(await away.locator("option:checked").textContent(), "Washington, DC");
  assert.ok(await page.locator("#tip").isHidden());
  assert.equal(await dc.locator(".us-stack").isVisible(), false);
  assert.equal(await dc.locator(".us-col-value").textContent(), "");
  assert.match(
    await dc.locator(".us-col-plot").evaluate(el => getComputedStyle(el, "::before").backgroundImage),
    /repeating-linear-gradient/,
  );
  const ca = plot.getByRole("button", { name: /California.*\$28,446/ });
  await ca.tap();
  await ready();
  assert.equal(await away.inputValue(), "US-CA");
  assert.match(await ca.getAttribute("data-tip"), /California.*\$28,446 a year/);
  assert.ok(await page.locator("#tip").isHidden());
  assert.match(await ca.getAttribute("aria-label"), /California.*compared.*\$28,446/);
  assert.deepEqual(await totals(), ["$29,660", "$28,446"]);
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
  assert.equal(await plot.getByRole("button").count(), 51);
  assert.equal(await plot.locator("button:disabled").count(), 51);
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
  const tx = plot.getByRole("button", { name: /Texas.*−\$2 a year$/ });
  assert.equal(await tx.locator(".us-col-value").textContent(), "−2");
  assert.equal(await page.locator('#us-amounts [data-state="US-TX"] b').textContent(), "−$2");
  if (width < 860) {
    // The bottom of any positive net bar is zero. A refund must start there and extend downwards.
    await tx.evaluate(el =>
      Promise.all(
        el
          .closest("#us-region-plot")
          .getAnimations({ subtree: true })
          .map(a => a.finished),
      ),
    );
    const zero = await plot
      .locator('[data-region="south-central"] .us-col:not(.is-negative,.is-none) .us-net')
      .first()
      .evaluate(el => el.getBoundingClientRect().bottom);
    const bar = await tx.locator(".us-net").boundingBox();
    assert.ok(
      bar && Math.abs(bar.y - zero) < 1 && bar.y + bar.height > zero,
      `Refund ${JSON.stringify(bar)} below zero at ${zero}`,
    );
  }
  assert.ok(
    await tx.evaluate(button => {
      const bar = button.querySelector(".us-net");
      const band = button.querySelector(".us-ben");
      const stack = button.querySelector(".us-stack");
      return (
        button.classList.contains("is-negative") &&
        parseFloat(bar.style.height) > 0 &&
        parseFloat(band.style.bottom) < parseFloat(stack.style.bottom) &&
        !band.hidden
      );
    }),
    "Negative tax extends below zero on the net bar and the stack",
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
    await visibleTotal(page);
    await card(page, "retirement");

    const initial = await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
    if (home === "US-HI") {
      const field = page.locator(`#us-topic-${pension}-1`);
      await field.fill(String(type));
    } else await page.selectOption(`#us-topic-${pension}-1`, type);
    await page.waitForFunction(
      ([key, value]) =>
        JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === value,
      [pension, type],
    );
    const enter = async (key, value, id = `${key}-1`) => {
      const field = page.locator(`#us-topic-${id}`);
      await field.fill(String(value));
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
    await card(page, "household");
    await page.selectOption(`#us-topic-${claim}-1`, "true");
    await page.waitForFunction(
      key => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === true,
      claim,
    );
    if (home === "US-CA") {
      await card(page, "home");
      await page.selectOption("#us-topic-caRenterEligible", "false");
      await page.waitForFunction(
        () =>
          JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.caRenterEligible === false,
      );
    }
    if (home === "US-OR") {
      await card(page, "deductions");
      await enter("orMedical", 0);
      assert.equal(draft().adults[0].orMedical, 0);
    }
    if (home === "US-HI") await enter("hiPresenceMonths", 8, "hiAdultPresenceMonths-1");
    await page.reload();
    await visibleTotal(page);
    assert.equal(await page.inputValue("#us-home"), home);
    await firstVisible(page, `${regionColumn} .us-col-code`);
    assert.deepEqual(
      (await page.locator('[data-region="west"] .us-col-code').allTextContents()).sort(),
      groups.West.split(" "),
    );
    assert.equal(draft().adults[0][claim], true);
    if (home === "US-HI") assert.equal(draft().adults[0].hiPresenceMonths, 8);
    if (home === "US-HI")
      assert.notEqual(
        await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent(),
        initial,
      );
    if (home === "US-CA") {
      assert.equal(draft().caRenterEligible, false);
      await card(page, "household");
      await page.selectOption("#us-filing", "married-filing-jointly");
      await page.fill("#us-wages-2", "5000");
      await page.fill("#us-age-2", "65");
      await card(page, "home");
      await page.selectOption("#us-topic-caRenterEligible", "one-spouse");
      assert.equal(draft().caRenterEligible, "one-spouse");
      await page.selectOption("#us-filing", "single");
      assert.equal(draft().caRenterEligible, undefined);
      assert.equal(await page.inputValue("#us-topic-caRenterEligible"), "");
      await card(page, "home");
      await page.selectOption("#us-topic-tenure", "owner");
      await enter("monthlyQualifyingRent", 1000, "monthlyQualifyingRent");
      await card(page, "household");
      await card(page, "home");
      await page.selectOption("#us-topic-caRenterEligible", "true");
      await page.reload();
      await visibleTotal(page);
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
  for (const check of [restartEntries, missingAnswers, comparedDefaults]) {
    const page = await browser.newPage({ offline: true });
    finishEdits(page);
    await check(page);
    await page.close();
  }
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
      await firstVisit(page, width);
      await exercise(page, width, theme);
      await checkWestSeniorDrafts(page);
      await seniorAssumptions(page);
      if (width === 375 && theme === "light") {
        await observePay(page);
        for (const seed of [1211, 1212, 1213]) {
          await page.goto("about:blank");
          await randomPay(page, seed);
        }
      }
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
