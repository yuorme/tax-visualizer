// Standalone offline browser check after npm run build: text counts when the visitor finishes a box, and only a
// household whose link opens again is accepted. An optional path tests another build: finish-boxes.mjs old/index.html
// A second argument picks the cases whose names contain it.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { addChild, assumptions, card, childDetails, removeChild } from "../../e2e/helpers/finish-edits.mjs";
import { BUILT_HTML, openPage, PAGE_URL, readBuild, serveBuild } from "../../e2e/page.mjs";

const [path, only = ""] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;

// A 70-year-old Nevada owner. New Mexico's senior rebate makes its comparison bill matter.
const nevada = {
  home: "US-NV",
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  tenure: "owner",
  household: { annualTaxableSpending: 0, annualMiles: 0 },
  nmComparisonPropertyBill: 3300,
  filingUnit: {
    filingStatus: "single",
    eligibleForFilingStatus: true,
    dependents: [],
    adults: [{ id: "adult-1", age: 70, eligibleSsn: true, grossAnnualWages: 40000, annualHealthPremium: 0 }],
  },
};
const child = (id, age) => ({
  id,
  age,
  relationship: "child",
  eligibleSsn: true,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
  monthsInHome: 12,
  fullTimeStudent: false,
  permanentlyDisabled: false,
});
const parent = {
  ...nevada,
  home: "US-NM",
  tenure: "renter",
  nmComparisonPropertyBill: undefined,
  household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 800, qualifyingRentMonths: 12 },
  filingUnit: {
    ...nevada.filingUnit,
    filingStatus: "head-of-household",
    adults: [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 30000, annualHealthPremium: 0 }],
    dependents: [child("dependent-1", 5), child("dependent-2", 8)],
    nmPitRc: { qualifyingCare: { "dependent-1": [{ days: 360, dailyFee: 8 }] } },
  },
};
const address = (scenario, view) =>
  `${PAGE_URL}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario), ...(view && { topics: JSON.stringify(view) }) })}`;
const west = topic => ({ topic, advanced: [topic], units: "us", region: "west", destination: "US-NM" });

const passed = [];
const failed = [];
const browser = await chromium.launch();

function tools(page) {
  const draft = () => page.evaluate(() => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")));
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us"))?.scenario);
  const box = id => page.locator(`#us-topic-${id}`);
  const error = page.locator("#us-form-error");
  return {
    page,
    draft,
    saved,
    box,
    error,
    wages: page.locator("#us-wages-1"),
    total: async () => {
      await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
      return page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
    },
    bar: async code => {
      const column = page.locator("#us-region-plot button", { has: page.getByText(code, { exact: true }) });
      await settled(page);
      await column.waitFor();
      return /\$[\d,]+/.exec(await column.getAttribute("aria-label"))[0];
    },
    async open(scenario, view) {
      // Unfinished work comes back with the household it belongs to.
      if (await page.locator("#us-undo").count()) await page.click("#us-undo");
      await page.goto("about:blank");
      await page.goto(address(scenario, view));
      await page
        .locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code")
        .first()
        .waitFor();
    },
    region: name => page.locator(`#us-region-plot [data-state="US-${name === "West" ? "NM" : "NY"}"]`),
    async refusedAt(locator, text) {
      assert.equal(await locator.getAttribute("aria-invalid"), "true", "the box is marked");
      assert.match(await error.textContent(), text);
      assert.ok(
        await locator.evaluate(el => {
          const row = el.closest(".us-topic-row, .us-field, .us-care-field, label");
          return row.contains(document.getElementById("us-form-error"));
        }),
        "the reason is at the box",
      );
      assert.match(await page.locator("#us-unfinished").textContent(), /isn’t finished/);
    },
  };
}

async function retype(locator, text) {
  await locator.click();
  await locator.press("ControlOrMeta+a");
  if (text) await locator.pressSequentially(text);
  else await locator.press("Backspace");
}
/** A click at the control's place on the page, without the waits of locator.click(). */
async function press(page, locator, clickCount = 1) {
  await locator.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await locator.boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2, { clickCount });
}
/** Select a box's text by dragging over it. */
async function drag(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await locator.boundingBox();
  await page.mouse.move(x + width - 4, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 2, y + height / 2, { steps: 5 });
  await page.mouse.up();
}
/** Click the up or down arrow at the right end of a number box. */
async function arrow(page, locator, up, clickCount = 1) {
  await settled(page);
  const { x, y } = await arrowAt(locator, up);
  await page.mouse.click(x, y, { clickCount });
}
async function arrowAt(locator, up) {
  await locator.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await locator.boundingBox();
  const edge = await locator.evaluate(el => Number.parseFloat(getComputedStyle(el).paddingRight));
  return { x: x + width - edge - 6, y: y + height / 2 + (up ? -5 : 5) };
}
/** Count writes to the device save and the address. Returns the counts since the last call. */
async function countWrites(page) {
  await page.evaluate(() => {
    window.writes = [0, 0];
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (key === "taxcmp-us") window.writes[0]++;
      setItem.call(this, key, value);
    };
    const { replaceState } = history;
    history.replaceState = (...args) => {
      window.writes[1]++;
      replaceState.apply(history, args);
    };
  });
  return () => page.evaluate(() => window.writes.splice(0, 2, 0, 0));
}
/** Wait for the reply to the last edit. */
const settled = page =>
  page.waitForFunction(
    () =>
      document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)") &&
      document.querySelector("#us-region-plot button"),
  );

const cases = {
  async "dependent assumptions link the income test and manual credit answers"({ page, open }) {
    await open({ ...nevada, home: "US-AR", nmComparisonPropertyBill: undefined }, west("Household"));
    await addChild(page).click();
    await page.fill("#us-dependent-age-1", "17");
    await childDetails(page);
    await page.selectOption("#us-relationship-1", "sibling");
    const change = async (id, selector = "button") => {
      await assumptions(page);
      await page.locator(`#us-assumed-list ${selector}[data-control="${id}"]`).click();
      assert.equal(await page.evaluate(() => document.activeElement.id), id);
    };
    await change("us-dependent-income-1");
    await page.fill("#us-months-1", "6");
    await page.locator("#us-months-1").blur();
    const label = "Dependent 1 · Credits left off";
    const family = page.locator('#us-assumed-list section[data-state="Every state"]');
    const note = family.getByText(label, { exact: true });
    const info = family.locator("li", { hasText: label }).locator(".info");
    await assumptions(page);
    assert.doesNotMatch(await page.textContent("#us-needs"), /Credits left off/);
    assert.doesNotMatch(await page.textContent("#us-assumed-list"), /Unanswered credits count as No/);
    await info.hover();
    assert.match(await page.textContent("#tip"), /lives with you all year and has no permanent disability/);
    await note.click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-otherDependentCreditEligible-1");
    await change("us-otherDependentCreditEligible-1", ".us-zero button");
    await page.fill("#us-months-1", "12");
    await page.locator("#us-months-1").blur();
    await settled(page);
    assert.equal(await note.count(), 0);
    await page.check("#us-permanentlyDisabled-1");
    await change("us-eitcQualifyingChild-1");
    await assumptions(page);
    await note.focus();
    await page.keyboard.press("Tab");
    assert.ok(await info.evaluate(el => el === document.activeElement));
    assert.match(
      await page.textContent("#tip"),
      /separate home.*short stay.*disability.*Unanswered credits count as No/,
    );
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-otherDependentCreditEligible-1");
    await page.fill("#us-months-1", "13");
    await page.locator("#us-months-1").blur();
    await page.click("#us-undo");
    await settled(page);
    assert.equal(await note.count(), 1);
    await page.reload();
    await assumptions(page);
    await note.click();
    await page.check("#us-otherDependentCreditEligible-1");
    await settled(page);
    assert.equal(await note.count(), 0);
    await page.uncheck("#us-otherDependentCreditEligible-1");
    await settled(page);
    assert.equal(await note.count(), 0, "an explicit No is an answer");
    await page.reload();
    await settled(page);
    assert.equal(await note.count(), 0);
    await addChild(page).click();
    await page.fill("#us-dependent-age-2", "8");
    await childDetails(page, 2);
    await page.fill("#us-months-2", "4");
    await page.locator("#us-months-2").blur();
    await assumptions(page);
    const notes = family.getByText(/Credits left off/);
    assert.deepEqual(await notes.allTextContents(), ["Dependent 2 · Credits left off"]);
    await notes.click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-childTaxCreditQualifyingChild-2");
    await removeChild(page, 1).click();
    await assumptions(page);
    assert.deepEqual(await notes.allTextContents(), [label]);
    await notes.click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-childTaxCreditQualifyingChild-1");
    await removeChild(page, 1).click();
    await settled(page);
    assert.equal(await notes.count(), 0);
  },
  async "untouched entries keep their defaults after adding people and a bill"({ page, open, box }) {
    await open({ ...nevada, nmComparisonPropertyBill: undefined }, west("Home"));
    const checkDefaults = async () => {
      assert.equal(await page.textContent("#us-origin-ssn-2"), "Assumed");
      assert.equal(await page.inputValue("#us-dependent-income-1"), "");
      assert.equal(await page.textContent("#us-origin-dependent-income-1"), "");
      const untouched = page.locator(
        "#us-dependents .us-origin:not(#us-origin-dependent-age-1, #us-origin-dependent-income-1)",
      );
      assert.deepEqual(await untouched.allTextContents(), Array(8).fill("Assumed"));
    };
    await page.selectOption("#us-filing", "married-filing-jointly");
    const enter = async (locator, value) => {
      await locator.fill(value);
      await locator.blur();
    };
    await enter(page.locator("#us-wages-2"), "20000");
    assert.equal(await page.textContent("#us-origin-ssn-2"), "Assumed");
    await enter(page.locator("#us-age-2"), "65");
    await addChild(page).click();
    await enter(page.locator("#us-dependent-age-1"), "9");
    await checkDefaults();
    await card(page, "home");
    await settled(page);
    const entered = () =>
      page.locator("#us-topics .us-origin").evaluateAll(labels =>
        labels
          .filter(el => el.textContent === "User-entered")
          .map(el => el.id)
          .sort(),
      );
    const before = await entered();
    await enter(box("annualPropertyBill"), "4000");
    await settled(page);
    const expected = [...before, "us-topic-annualPropertyBill-origin"].sort();
    assert.deepEqual(await entered(), expected);
    await page.reload();
    await settled(page);
    await checkDefaults();
    assert.deepEqual(await entered(), expected);
  },
  async "a chart reply during a tap keeps the intended credit"({ page: outer }) {
    const { width } = outer.viewportSize();
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true });
    try {
      await serveBuild(context, html);
      const page = await context.newPage();
      const { open, wages, draft, saved, total } = tools(page);
      const texas = structuredClone(parent);
      texas.home = "US-TX";
      delete texas.filingUnit.nmPitRc;
      await open(texas, west("Household"));
      await childDetails(page);
      await card(page, "household");
      // Hold the next job until touchstart so even a fast worker replies during the tap.
      await page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (...args) {
          window.calculate = () => {
            Worker.prototype.postMessage = send;
            send.apply(this, args);
          };
        };
      });
      await retype(wages, "31000");
      await page.focus("#us-age-1");
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("36");
      await card(page, "children");
      const credit = page.locator("#us-childTaxCreditQualifyingChild-1");
      await credit.scrollIntoViewIfNeeded();
      const rect = await credit.boundingBox();
      const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const session = await context.newCDPSession(page);
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await page.evaluate(() => window.calculate());
      await page.waitForTimeout(300);
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await settled(page);
      for (const read of [draft, saved]) {
        const { adults, dependents } = (await read()).filingUnit;
        assert.deepEqual([adults[0].grossAnnualWages, adults[0].age], [31000, 36]);
        assert.equal(dependents[0].eitcQualifyingChild, true);
        assert.equal(dependents[0].childTaxCreditQualifyingChild, false);
      }
      assert.equal(await total(), "−$4,954");
      await page.reload();
      assert.equal(await total(), "−$4,954");
      assert.equal(await credit.isChecked(), false);
    } finally {
      await context.close();
    }
  },
  async "typing counts nothing until the box is left"({ wages, open, draft, total }) {
    await open(nevada);
    const before = await total();
    await wages.click();
    await wages.press("ControlOrMeta+a");
    for (const key of "85000") {
      await wages.press(key);
      assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 40000);
      assert.equal(await total(), before);
    }
    await wages.blur();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 85000);
    assert.equal(await wages.inputValue(), "85,000");
  },
  async "Enter counts and keeps the caret and focus"({ page, wages, open, draft }) {
    await open(nevada);
    await wages.click();
    await wages.press("ControlOrMeta+a");
    await wages.pressSequentially("52000");
    await wages.press("Enter");
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 52000);
    assert.ok(await wages.evaluate(el => el === document.activeElement));
    await wages.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    await wages.press("Backspace");
    await wages.press("1");
    await wages.press("Tab");
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 52001);
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-slider-1");
  },
  async "a bar rejects malformed grouping instead of saving 2"({ page, box, open, region, draft, bar }) {
    await open(nevada, west("Home"));
    assert.equal(await bar("NM"), "$8,691");
    const bill = box("nmComparisonPropertyBill");
    await bill.click();
    await bill.press("ControlOrMeta+a");
    await bill.pressSequentially("2,30");
    await region("Northeast").click();
    // The region is locked until the bill is finished or undone, and the last finished totals stay.
    assert.ok(await region("Northeast").isDisabled());
    assert.ok((await page.inputValue("#us-destination")) === "US-NM");
    assert.equal((await draft()).nmComparisonPropertyBill, 3300);
    assert.equal(await bar("NM"), "$8,691");
    assert.equal(await bill.inputValue(), "2,30");
    await page.click("#us-undo");
    await region("Northeast").click();
    await region("West").click();
    assert.equal(await bar("NM"), "$8,691");
    assert.equal(await bill.inputValue(), "3,300");
  },
  async "a region switch counts a finished amount first"({ box, open, region, draft, bar }) {
    await open(nevada, west("Home"));
    const bill = box("nmComparisonPropertyBill");
    await bill.click();
    await bill.press("ControlOrMeta+a");
    await bill.pressSequentially("2,300");
    await region("Northeast").click();
    assert.ok(
      (await region("Northeast").getAttribute("data-state")) ===
        (await region("Northeast").page().inputValue("#us-destination")),
    );
    assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    await region("West").click();
    assert.equal(await bar("NM"), "$7,691");
  },
  async "topic and level switches finish the box first"({ page, box, open, draft }) {
    await open(nevada, west("Home"));
    const bill = box("nmComparisonPropertyBill");
    for (const [amount, target] of [
      ["2500", "retirement"],
      ["2600", "spending"],
    ]) {
      await card(page, "home");
      await retype(bill, amount);
      const tab = page.locator(`[data-card="${target}"]`);
      await tab.focus();
      assert.equal((await draft()).nmComparisonPropertyBill, Number(amount));
      await tab.press("Enter");
      assert.equal(await tab.getAttribute("aria-expanded"), "true");
      assert.equal((await draft()).nmComparisonPropertyBill, Number(amount));
    }
  },
  async "a click elsewhere counts the box and still lands"({ page, wages, open, draft }) {
    await open(nevada);
    await wages.click();
    await wages.press("ControlOrMeta+a");
    await wages.pressSequentially("41000");
    await page.locator("#us-ssn-1").click();
    const [adult] = (await draft()).filingUnit.adults;
    assert.deepEqual([adult.grossAnnualWages, adult.eligibleSsn], [41000, false]);
  },
  async "Copy counts the open box first, and shares the last finished household when it is refused"({
    page,
    wages,
    open,
    refusedAt,
  }) {
    await open(nevada);
    await page.evaluate(() => {
      navigator.clipboard.writeText = async copied => {
        window.copied = copied;
      };
    });
    const retype = async text => {
      await wages.click();
      await wages.press("ControlOrMeta+a");
      await wages.pressSequentially(text);
      const copy = await page.locator("#copy-link").boundingBox();
      await page.mouse.click(copy.x + copy.width / 2, copy.y + copy.height / 2);
    };
    await retype("41000");
    await page.waitForFunction(() => window.copied);
    const link = new URL(await page.evaluate(() => window.copied));
    const draft = JSON.parse(new URLSearchParams(link.hash.slice(1)).get("draft"));
    assert.equal(draft.filingUnit.adults[0].grossAnnualWages, 41000);
    await page.evaluate(() => {
      window.copied = undefined;
    });
    await retype("42,00");
    await refusedAt(wages, /Enter/);
    await page.waitForFunction(() => window.copied);
    assert.equal(await page.evaluate(() => window.copied), link.href);
  },
  async "typing in an empty box and erasing it answers nothing"({ box, open, draft }) {
    const unanswered = structuredClone(parent);
    delete unanswered.filingUnit.nmPitRc;
    await open(unanswered, west("Dependent care"));
    const before = await draft();
    const days = box("nmDays-1-1");
    await days.click();
    await days.press("5");
    await days.press("Backspace");
    await days.blur();
    assert.deepEqual(await draft(), before);
  },
  async "360 and 10 care days are refused at the box"({ box, open, draft, refusedAt, error }) {
    await open(parent, west("Dependent care"));
    const before = await draft();
    await box("nmDays-1-2").click();
    await box("nmDays-1-2").pressSequentially("10");
    await box("nmFee-1-2").click();
    await box("nmFee-1-2").pressSequentially("9");
    await box("nmFee-1-2").blur();
    await refusedAt(box("nmDays-1-2"), /370 days and 2026 has 365/);
    assert.deepEqual(await draft(), before);
    await box("nmDays-1-2").fill("5");
    await box("nmDays-1-2").blur();
    assert.equal(await error.count(), 0);
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-1"], [
      { days: 360, dailyFee: 8 },
      { days: 5, dailyFee: 9 },
    ]);
  },
  async "refused days never reach the child who takes over the row"({ page, box, open, draft, error }) {
    const shared = structuredClone(parent);
    const survivor = [{ days: 30, dailyFee: 5 }];
    shared.filingUnit.nmPitRc = {
      custodialYearEndAges: { "care-1": 7 },
      qualifyingCare: {
        "dependent-2": [
          { days: 300, dailyFee: 1 },
          { days: 10, dailyFee: 8 },
        ],
        "care-1": survivor,
      },
    };
    await open(shared, west("Dependent care"));
    assert.equal(await box("nmDays-3-1").inputValue(), "30");
    await box("nmDays-2-1").fill("360");
    await box("nmDays-2-1").blur();
    assert.equal(await box("nmDays-2-1").getAttribute("aria-invalid"), "true");
    // Removing the second dependent moves the other child up from row 3 to row 2. It is locked while the days are refused.
    assert.ok(await removeChild(page, 2).isDisabled());
    await page.click("#us-undo");
    await removeChild(page, 2).click();
    assert.equal(await error.count(), 0);
    assert.equal(await box("nmDays-2-1").inputValue(), "30");
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["care-1"], survivor);
  },
  async "a saved claim over 365 days opens and only its own change is refused"({ box, wages, open, draft, refusedAt }) {
    const old = structuredClone(parent);
    old.filingUnit.nmPitRc.qualifyingCare["dependent-1"].push({ days: 10, dailyFee: 9 });
    await open(old, west("Dependent care"));
    await wages.fill("31000");
    await wages.blur();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 31000);
    assert.equal((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-1"].length, 2);
    await box("nmDays-1-2").fill("9");
    await box("nmDays-1-2").blur();
    await refusedAt(box("nmDays-1-2"), /369 days/);
  },
  async "a field limit refuses the box and keeps the household"({ page, open, draft, saved, refusedAt }) {
    await open(parent);
    const before = await draft();
    const months = page.locator("#us-months-1");
    await childDetails(page);
    await months.fill("13");
    await months.blur();
    await refusedAt(months, /0 to 12/);
    assert.deepEqual(await draft(), before);
    assert.deepEqual((await saved()).filingUnit, before.filingUnit);
  },
  async "a limit between two entries is explained at the edited box"({ box, open, draft, refusedAt }) {
    const indiana = structuredClone(nevada);
    indiana.home = "US-IN";
    delete indiana.nmComparisonPropertyBill;
    Object.assign(indiana.filingUnit.adults[0], { annualQualifyingPension: 10000, inPension: "unclassified" });
    await open(indiana, { topic: "Retirement", advanced: ["Retirement"], units: "us" });
    const before = await draft();
    await box("inPension-military-1").fill("12000");
    await box("inPension-military-1").blur();
    await refusedAt(box("inPension-military-1"), /portions cannot exceed taxable retirement income/);
    assert.deepEqual(await draft(), before);
  },
  async "a household too large for its link is refused"({ page, box, open, draft, refusedAt }) {
    const large = structuredClone(parent);
    // Fill the link to just under 50,000 characters.
    const rows = large.filingUnit.nmPitRc.qualifyingCare;
    rows["dependent-1"] = [];
    const view = { topic: "Dependent care", advanced: ["Dependent care"], units: "us" };
    while (address(large, view).length < 49_940) rows["dependent-1"].push({ days: 1, dailyFee: 1 });
    // More than 365 one-day rows can only come from an old link.
    await open(large, view);
    const before = await page.evaluate(() => location.hash);
    assert.ok(before.length <= 50_000 && before.length > 49_800, String(before.length));
    await box("nmDays-2-1").fill("100");
    await box("nmFee-2-1").fill("12.34");
    await box("nmFee-2-1").blur();
    await refusedAt(box("nmFee-2-1"), /too large for its link/);
    assert.equal(await page.evaluate(() => location.hash), before);
    assert.equal((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-2"], undefined);
  },
  async "a reload counts nothing that was still being typed"({ page, wages, open, draft }) {
    await open(nevada);
    await wages.fill("45000");
    await wages.blur();
    await wages.click();
    await wages.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    await wages.pressSequentially("9");
    await page.reload();
    await page
      .locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code")
      .first()
      .waitFor();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 45000);
    assert.equal(await wages.inputValue(), "45,0009");
    await page.locator("#us-ssn-1").click();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 45000);
    assert.equal(await wages.getAttribute("aria-invalid"), "true");
  },
  async "Back opens the earlier household and copying opens the same one"({ page, wages, open, draft, total }) {
    await open(nevada);
    await wages.fill("45000");
    await wages.blur();
    const [text, amount, url] = [await draft(), await total(), page.url()];
    // The page reloads itself for another link.
    await Promise.all([page.waitForEvent("load"), page.goto(address(parent))]);
    await page
      .locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code")
      .first()
      .waitFor();
    await page.goBack();
    await page.waitForFunction(() => document.querySelector("#us-wages-1")?.value === "45,000");
    assert.equal(page.url(), url);
    assert.deepEqual(await draft(), text);
    assert.equal(await total(), amount);
    await page.evaluate(() => {
      navigator.clipboard.writeText = async copied => {
        window.copied = copied;
      };
    });
    await page.click("#copy-link");
    await page.waitForFunction(() => window.copied);
    const link = await page.evaluate(() => window.copied);
    await page.goto("about:blank");
    await page.goto(PAGE_URL + new URL(link).hash);
    assert.equal(await total(), amount);
    assert.deepEqual(await draft(), text);
  },
  // Finishing a box may not change what the visitor is pointing at or selecting (#1169 review).
  async "a prefilled number selected while another box is open is replaced, not joined"(t) {
    const { page, box, wages, open, draft, total } = t;
    const owner = { home: "US-CA", nmComparisonPropertyBill: undefined, household: {} };
    const california = { ...structuredClone(nevada), ...owner };
    california.filingUnit.adults[0] = { id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 100000 };
    const basic = (topic, advanced) => ({
      topic,
      advanced: advanced ? [topic] : [],
      units: "us",
      region: "west",
      destination: "US-NM",
    });
    for (const [topic, first, text, second, typed, read] of [
      ["Home", box("annualPropertyBill"), "9000", box("homeValue"), "500000", s => s.household.homeValue],
      ["Home", wages, "120000", box("annualPropertyBill"), "4000", s => s.homeOverrides.annualPropertyBill],
      ["Driving", box("litresPer100Km"), "30", box("annualMiles"), "5000", s => s.household.annualMiles],
      // The default bill follows the home value, so here the number under the selection changes too.
      ["Home", box("homeValue"), "500000", box("annualPropertyBill"), "4000", s => s.homeOverrides.annualPropertyBill],
    ]) {
      await open(california, basic(topic, true));
      await total();
      await page.waitForFunction(el => el.value !== "", await second.elementHandle());
      await retype(first, text);
      await drag(page, second);
      // Whether or not the reply has landed.
      if (typed === "4000") await total();
      await page.keyboard.type(typed);
      await page.keyboard.press("Tab");
      assert.equal(read(await draft()), Number(typed), `${topic}: ${text}, then ${typed}`);
      assert.equal(await second.inputValue(), Number(typed).toLocaleString("en-US"));
    }
  },
  async "Daily fees identify the recipient separately from the statement"({ page, box, open, draft }) {
    const two = structuredClone(parent);
    two.filingUnit.nmPitRc.qualifyingCare["dependent-2"] = [{ days: 23, dailyFee: 11 }];
    await open(two, { topic: "Dependent care", advanced: ["Dependent care"] });
    for (const [person, statement] of [
      [1, 2],
      [2, 1],
    ]) {
      const fee = box(`nmFee-${person}-${statement}`);
      assert.equal(await fee.evaluate(el => el.labels[0].textContent), `Child ${person}: Net daily fee ${statement}`);
      assert.equal(await fee.evaluate(el => el.nextElementSibling.textContent), "a day");
    }
    const fee = box("nmFee-2-1");
    await fee.fill("12");
    await fee.press("Tab");
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-2"], [{ days: 23, dailyFee: 12 }]);
    await page.getByRole("button", { name: "Reset Child 2: Net daily fee 1", exact: true }).click();
    assert.ok(await fee.evaluate(el => el === document.activeElement));
  },
  async "Clear removes the statement it was beside"({ page, box, open, draft, saved }) {
    const three = structuredClone(parent);
    three.home = "US-NV";
    three.tenure = "owner";
    three.household = { annualTaxableSpending: 0, annualMiles: 0 };
    const [ten, many, five] = [
      { days: 10, dailyFee: 2 },
      { days: 150, dailyFee: 8 },
      { days: 5, dailyFee: 1 },
    ];
    three.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, qualifyingCare: { "dependent-1": [ten, many, five] } };
    const clear = n => page.getByRole("button", { name: `Reset Child 1: Qualifying days ${n}`, exact: true });
    for (const [n, left] of [
      [2, [five]],
      [3, [many]],
    ]) {
      await open(three, west("Dependent care"));
      await box("nmDays-1-1").fill("");
      await box("nmDays-1-1").press("Tab");
      await retype(box("nmFee-1-1"), "");
      await press(page, clear(n));
      for (const s of [await draft(), await saved()])
        assert.deepEqual(s.filingUnit.nmPitRc.qualifyingCare["dependent-1"], left);
      assert.equal(await box("nmDays-1-1").inputValue(), String(left[0].days));
    }
  },
  async "typing goes to the statement that was clicked"({ page, box, open, draft }) {
    const three = structuredClone(parent);
    const rows = three.filingUnit.nmPitRc.qualifyingCare;
    rows["dependent-1"] = [
      { days: 10, dailyFee: 2 },
      { days: 150, dailyFee: 8 },
      { days: 5, dailyFee: 1 },
    ];
    await open(three, west("Dependent care"));
    await box("nmDays-1-1").fill("");
    await box("nmDays-1-1").press("Tab");
    await retype(box("nmFee-1-1"), "");
    await drag(page, box("nmDays-1-2"));
    await page.keyboard.type("120");
    await page.keyboard.press("Tab");
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-1"], [
      { days: 120, dailyFee: 8 },
      { days: 5, dailyFee: 1 },
    ]);
    // A double click selects the same number, although its row moves up between the two.
    const more = structuredClone(three);
    more.filingUnit.nmPitRc.qualifyingCare["dependent-1"].push({ days: 20, dailyFee: 4 });
    await open(more, west("Dependent care"));
    await box("nmDays-1-1").fill("");
    await box("nmDays-1-1").press("Tab");
    await retype(box("nmFee-1-1"), "");
    await press(page, box("nmDays-1-2"), 2);
    await page.keyboard.type("120");
    await page.keyboard.press("Tab");
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-1"], [
      { days: 120, dailyFee: 8 },
      { days: 5, dailyFee: 1 },
      { days: 20, dailyFee: 4 },
    ]);
    await open(three, west("Dependent care"));
    // A blank row isn't any statement, so its box becomes the blank one at the end.
    await box("nmDays-1-1").fill("");
    await box("nmDays-1-1").press("Tab");
    await retype(box("nmFee-1-1"), "");
    await press(page, box("nmDays-1-1"));
    await page.keyboard.type("7");
    await box("nmFee-1-3").fill("3");
    await box("nmFee-1-3").press("Enter");
    assert.deepEqual((await draft()).filingUnit.nmPitRc.qualifyingCare["dependent-1"], [
      { days: 150, dailyFee: 8 },
      { days: 5, dailyFee: 1 },
      { days: 7, dailyFee: 3 },
    ]);
  },
  async "care controls act on the person they were beside"({ page, box, open, draft }) {
    const family = structuredClone(parent);
    family.filingUnit.dependents.push(child("dependent-3", 9));
    delete family.filingUnit.nmPitRc;
    // The last dependent is the first care person, so removing them moves the others up.
    family.filingUnit.dependentCare = {
      persons: [
        { personId: "dependent-3", ageAtCare: 9, netExpenses: 900 },
        { personId: "dependent-1", ageAtCare: 5, netExpenses: 500 },
        { personId: "dependent-2", ageAtCare: 8, netExpenses: 800 },
      ],
    };
    const [, first, second] = family.filingUnit.dependentCare.persons;
    const people = async () => (await draft()).filingUnit.dependentCare.persons;
    const view = { ...west("Dependent care"), region: undefined };
    const remove = n => page.locator(".us-care-head button").nth(n - 1);
    const two = async () => {
      await open(family, view);
      await removeChild(page, 3).click();
      await retype(page.locator("#us-wages-1"), "31000");
    };
    await two();
    await press(page, remove(1));
    assert.deepEqual(await people(), [second]);
    await two();
    assert.equal(await page.getByRole("button", { name: "Remove care for Child 3" }).count(), 0);
    assert.deepEqual(await people(), [first, second]);
    await two();
    await press(page, box("care-incapable-1"));
    assert.deepEqual(await people(), [{ ...first, incapableOfSelfCare: true }, second]);
    await two();
    await drag(page, box("care-expenses-1"));
    await page.keyboard.type("550");
    await page.keyboard.press("Enter");
    assert.deepEqual(await people(), [{ ...first, netExpenses: 550 }, second]);
    // Without the mouse or the focus, as assistive technology may do it.
    await open(family, view);
    await retype(box("care-expenses-1"), "950");
    await box("care-incapable-2").evaluate(el => el.click());
    assert.deepEqual(
      (await people()).map(p => [p.netExpenses, !!p.incapableOfSelfCare]),
      [
        [950, false],
        [500, true],
        [800, false],
      ],
    );
    await open(family, { ...view, advanced: [] });
    await removeChild(page, 3).click();
    await retype(page.locator("#us-wages-1"), "31000");
    await press(page, box("care-expenses-2"));
    assert.equal(await page.evaluate(() => document.activeElement.value), "800");
  },
  async "the reason stays with the earner who is wrong"({ page, box, wages, open, error, refusedAt, draft }) {
    const couple = structuredClone(nevada);
    couple.home = "US-IN";
    delete couple.nmComparisonPropertyBill;
    couple.filingUnit.filingStatus = "married-filing-jointly";
    couple.filingUnit.adults = [1, 2].map(n => ({
      ...nevada.filingUnit.adults[0],
      id: `adult-${n}`,
      annualQualifyingPension: 10000,
      inPension: "unclassified",
    }));
    const military = n => box(`inPension-military-${n}`);
    const enter = async (locator, text) => {
      await locator.fill(text);
      await locator.blur();
    };
    const reason = /portions cannot exceed/;
    for (const [one, two] of [
      [1, 2],
      [2, 1],
    ]) {
      await open(couple, { topic: "Retirement", advanced: ["Retirement"], units: "us" });
      await enter(military(one), "12000");
      await refusedAt(military(one), reason);
      // Nothing else can be the reason, because the other earner's boxes and the wage form are locked.
      for (const other of [page.locator(`#us-age-${one}`), military(two), wages]) assert.ok(await other.isDisabled());
      await enter(military(one), String(one === 1 ? 1000 : 5000));
      assert.equal(await error.count(), 0);
      assert.equal(await military(one).getAttribute("aria-invalid"), null);
      assert.doesNotMatch(await military(one).getAttribute("aria-describedby"), /error/);
      await enter(military(two), "13000");
      await refusedAt(military(two), reason);
      await enter(military(two), String(two === 1 ? 1000 : 5000));
      assert.equal(await error.count(), 0);
      assert.deepEqual(
        (await draft()).filingUnit.adults.map(a => a.inPension.military),
        [1000, 5000],
      );
    }
  },
  async "the first click on a result works while a box is open"({ page, wages, open, total }) {
    await open(nevada);
    const before = await total();
    const assumptions = page.locator("#us-assumed-title");
    const isOpen = () => assumptions.evaluate(el => el.parentElement.open);
    assert.equal(await isOpen(), false);
    for (const [text, want] of [
      ["41000", true],
      ["42000", false],
    ]) {
      await retype(wages, text);
      await press(page, assumptions);
      await settled(page);
      assert.equal(await isOpen(), want);
      assert.ok(await assumptions.evaluate(el => el === document.activeElement), "keeps the focus");
    }
    assert.notEqual(await total(), before);
    await retype(wages, "43000");
    const column = page.locator("#us-region-plot button", { has: page.getByText("AZ", { exact: true }) });
    await press(page, column);
    await settled(page);
    assert.match(await page.locator("#tip:visible").textContent(), /^Arizona \(compared\): /);
    assert.equal(await page.locator("#tip:visible").textContent(), await column.getAttribute("data-tip"));
    // #1227 supplies a typical Manchester home, including the DP-8 answers.
    const gap = structuredClone(nevada);
    gap.home = "US-NH";
    delete gap.nmComparisonPropertyBill;
    gap.filingUnit.adults[0].grossAnnualWages = 15000;
    await open(gap);
    // $1,147.50 payroll + $2,297.60 levy - $141.13 DP-8.
    assert.equal(await total(), "$3,304");
    assert.match(await page.textContent("#us-basis"), /Typical senior’s home/);
    // The Manchester assessment scales with the levy. The DP-8 cap still binds.
    gap.homeOverrides = { home: "US-NH", year: 2026, annualPropertyBill: 4000 };
    await open(gap);
    assert.equal(await total(), "$5,006");
    for (const [field, value] of [
      ["nhDp8Town", "Manchester (estimated ratio 0.648)"],
      ["nhDp8Assessment", "$278,551.53"],
      ["nhDp8Share", "100%"],
    ])
      assert.equal(await page.textContent(`#us-assumed-list [data-control="us-topic-${field}"] b`), value);
    assert.doesNotMatch(await page.textContent("#us-assumed-list"), /No relief without a town/);
    // Investment income needs return amounts that the city calculation cannot infer.
    gap.home = "US-MI";
    delete gap.homeOverrides;
    gap.filingUnit.miCityOtherIncome = "investment";
    await open(gap);
    await total();
    await retype(wages, "15500");
    await page.click('[data-view="breakdown"]');
    const gaps = page.locator("#us-local-home summary");
    await press(page, gaps);
    await settled(page);
    assert.ok(await gaps.evaluate(el => el.parentElement.open));
  },
  async "the first click on a locked list works once the box is right"({ page, box, wages, open, draft }) {
    for (const id of ["us-home", "us-destination", "us-filing"]) {
      const list = page.locator(`#${id}`);
      await open(nevada, west("Home"));
      const bill = box("nmComparisonPropertyBill");
      await retype(bill, "2,30");
      await page.keyboard.press("Tab");
      assert.ok(await list.isDisabled());
      await retype(bill, "2300");
      await press(page, list);
      assert.equal((await draft()).nmComparisonPropertyBill, 2300);
      assert.ok(await list.evaluate(el => el === document.activeElement && el.matches(":open")), `${id} is open`);
      await page.keyboard.press("Escape");
      // Text that is still wrong keeps it locked.
      await retype(bill, "2,40");
      await page.keyboard.press("Tab");
      await retype(bill, "2,50");
      await press(page, list);
      assert.ok(await list.isDisabled());
      assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    }
    await open(nevada);
    await page.evaluate(() => {
      navigator.clipboard.writeText = async copied => {
        window.copied = copied;
      };
    });
    await retype(wages, "42,00");
    await page.keyboard.press("Tab");
    await retype(wages, "42000");
    await press(page, page.locator("#copy-link"));
    await page.waitForFunction(() => window.copied);
    assert.match(await page.evaluate(() => window.copied), /grossAnnualWages%22%3A42000/);
  },
  async "the first tap on a phone works too"() {
    const context = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
    await serveBuild(context, html);
    const page = await context.newPage();
    const { box, wages, open, draft } = tools(page);
    const tap = async locator => {
      await locator.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await locator.boundingBox();
      await page.touchscreen.tap(x + width / 2, y + height / 2);
    };
    const bill = box("nmComparisonPropertyBill");
    for (const id of ["us-home", "us-destination"]) {
      await open(nevada, west("Home"));
      await retype(bill, "2,30");
      await page.keyboard.press("Tab");
      await retype(bill, "2300");
      await tap(page.locator(`#${id}`));
      await page.waitForFunction(id => document.getElementById(id).matches(":open"), id);
      assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    }
    await open(nevada);
    await retype(wages, "41000");
    const assumptions = page.locator("#us-assumed-title");
    await tap(assumptions);
    await settled(page);
    assert.ok(await assumptions.evaluate(el => el.parentElement.open));
    await context.close();
  },
  async "nothing is finished while the mouse is down"({ page, wages, open, draft }) {
    await open(nevada);
    const pay = async () => (await draft()).filingUnit.adults[0].grossAnnualWages;
    await retype(wages, "41000");
    // Selecting leftwards out of the box doesn't leave it, so its text isn't rewritten under the selection.
    const { x, y, width, height } = await wages.boundingBox();
    await page.mouse.move(x + width - 4, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x - 3, y + height / 2, { steps: 4 });
    await page.mouse.up();
    assert.equal(await pay(), 40000);
    await page.keyboard.type("52000");
    const heading = await page.locator("#us-pay-card").boundingBox();
    await page.mouse.move(heading.x + 2, heading.y + 2);
    await page.mouse.down();
    assert.ok(await wages.evaluate(el => el !== document.activeElement));
    assert.equal(await pay(), 40000);
    // The press ends somewhere else.
    await page.mouse.move(heading.x + 2, heading.y - 20);
    await page.mouse.up();
    await page.waitForFunction(() => location.hash.includes("grossAnnualWages%22%3A52000"));
    assert.equal(await wages.inputValue(), "52,000");
    // An info button keeps its click to itself.
    await retype(wages, "53000");
    await press(page, page.getByRole("button", { name: "About these estimates" }));
    await page.waitForFunction(() => location.hash.includes("grossAnnualWages%22%3A53000"));
    assert.ok(await page.locator("#tip").isVisible());
  },
  async "Tab finishes the box before it moves"({ page, box, open, draft }) {
    const two = structuredClone(parent);
    two.filingUnit.nmPitRc.qualifyingCare["dependent-1"] = [
      { days: 10, dailyFee: 2 },
      { days: 150, dailyFee: 8 },
    ];
    await open(two, west("Dependent care"));
    await box("nmDays-1-1").fill("");
    await box("nmDays-1-1").press("Tab");
    await retype(box("nmFee-1-1"), "");
    await box("nmFee-1-1").evaluate(el => {
      el.addEventListener("focusout", () => {
        window.leftAt = location.hash;
      });
    });
    await page.keyboard.press("Tab");
    const left = new URLSearchParams(await page.evaluate(() => window.leftAt.slice(1)));
    const claim = JSON.parse(left.get("draft")).filingUnit.nmPitRc;
    assert.deepEqual(claim.qualifyingCare["dependent-1"], [{ days: 150, dailyFee: 8 }]);
    assert.deepEqual((await draft()).filingUnit.nmPitRc, claim);
    // Reset is before the box. Tab reaches the following statement’s information button.
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute("aria-label")),
      "About Child 1: Qualifying days 2",
    );
    // A first answer adds Reset immediately before the box.
    await open({ ...nevada, nmComparisonPropertyBill: undefined }, west("Home"));
    await retype(box("nmComparisonPropertyBill"), "3300");
    await page.keyboard.press("Shift+Tab");
    assert.match(
      await page.evaluate(() => document.activeElement.getAttribute("aria-label")),
      /^Reset property tax bill in New Mexico/,
    );
  },
  // Finishing one box takes every other value from the accepted household (#1169 review, round 2).
  async "a number still being changed doesn't count with the box before it"({
    page,
    wages,
    open,
    draft,
    saved,
    total,
  }) {
    const worker = structuredClone(nevada);
    delete worker.nmComparisonPropertyBill;
    worker.filingUnit.adults[0].age = 65;
    await open(worker);
    const age = page.locator("#us-age-1");
    await retype(wages, "41000");
    await arrow(page, age, false);
    assert.equal(await age.inputValue(), "64");
    const [adult] = (await draft()).filingUnit.adults;
    assert.deepEqual([adult.grossAnnualWages, adult.age], [41000, 65]);
    await arrow(page, age, true);
    await age.blur();
    assert.equal(await age.inputValue(), "65");
    for (const s of [await draft(), await saved()]) assert.equal(s.filingUnit.adults[0].age, 65);
    assert.equal(await total(), "$7,303");
    await page.reload();
    assert.equal(await total(), "$7,303");
    // The second child stays when an uncounted third child comes and goes.
    await open(parent);
    const before = (await draft()).filingUnit.dependents;
    await retype(wages, "31000");
    await addChild(page).click();
    await removeChild(page, 3).click();
    assert.equal(await page.locator("#us-dependent-age-2").inputValue(), "8");
    assert.deepEqual((await draft()).filingUnit.dependents, before);
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 31000);
  },
  async "a list opens for the person who was pressed"({ page, box, open, draft, total }) {
    const texas = structuredClone(parent);
    texas.home = "US-TX";
    texas.filingUnit.adults[0].grossAnnualWages = 110000;
    texas.filingUnit.dependents = [5, 8, 15, 10].map((age, i) => child(`dependent-${i + 1}`, age));
    delete texas.filingUnit.nmPitRc;
    const claim = (n, ageAtCare, netExpenses) => ({ personId: `dependent-${n}`, ageAtCare, netExpenses });
    texas.filingUnit.dependentCare = { persons: [claim(4, 10, 4000), claim(1, 5, 1000), claim(2, 8, 2000)] };
    await open(texas, { topic: "Dependent care", advanced: ["Dependent care"], units: "us" });
    const list = await box("care-person-2").elementHandle();
    await removeChild(page, 4).click();
    await retype(page.locator("#us-wages-1"), "110000");
    // The browser opens the list where it is on mouse down, so finishing pay may not move it.
    await list.scrollIntoViewIfNeeded();
    const place = () => list.evaluate(el => Math.round(el.getBoundingClientRect().top));
    const before = await place();
    await press(page, list);
    assert.ok(Math.abs((await place()) - before) <= 1, "the list stays under the pointer");
    assert.ok(await list.evaluate(el => el === document.activeElement && el.matches(":open")), "the list is open");
    assert.equal(await list.evaluate(el => el.value), "dependent-1");
    await page.locator("select:focus").selectOption("dependent-3");
    assert.deepEqual((await draft()).filingUnit.dependentCare.persons, [claim(3, 15, 1000), claim(2, 8, 2000)]);
    const amount = await total();
    await page.reload();
    assert.equal(await total(), amount);
  },
  async "a move waits for a refused box and drops nothing"({ page, box, wages, open, draft }) {
    const owner = structuredClone(nevada);
    owner.homeOverrides = { home: "US-NV", year: 2026, annualPropertyBill: 4000 };
    await open(owner, west("Home"));
    const before = await draft();
    await retype(wages, "42,00");
    await page.keyboard.press("Tab");
    assert.ok(await page.locator("#us-home").isDisabled());
    assert.deepEqual(await draft(), before);
    await retype(wages, "40000");
    await page.keyboard.press("Tab");
    assert.deepEqual(await draft(), before);
    assert.equal(await box("annualPropertyBill").inputValue(), "4,000");
  },
  async "a box that goes with its person saves the rest"({ page, open, draft, saved }) {
    await open({ ...structuredClone(parent), home: "US-TX", filingUnit: { ...parent.filingUnit, nmPitRc: undefined } });
    await page
      .locator("#us-dependents details")
      .first()
      .evaluate(el => {
        el.open = true;
      });
    await card(page, "children");
    await removeChild(page, 2).click();
    await retype(page.locator("#us-months-1"), "10");
    await removeChild(page, 1).click();
    assert.equal(await page.locator("#us-dependents > fieldset").count(), 0);
    assert.deepEqual((await draft()).filingUnit.dependents, []);
    assert.deepEqual((await saved()).filingUnit.dependents, []);
  },
  async "a reply waits for the mouse button and joins no typed text"({ page, box, wages, open, draft }) {
    const california = { ...structuredClone(nevada), home: "US-CA", nmComparisonPropertyBill: undefined };
    california.household = { ...nevada.household, homeValue: 500000 };
    await open(california, west("Home"));
    const bars = page.locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code");
    await retype(wages, "41000");
    const age = await page.locator("#us-pay-card").boundingBox();
    await page.mouse.move(age.x + 12, age.y + age.height / 2);
    // Sent together, so that the press starts before the reply is back.
    await Promise.all([page.keyboard.press("Enter"), page.mouse.down()]);
    await page.waitForTimeout(1500);
    assert.equal(await bars.count(), 0, "the page keeps still during a press");
    await page.mouse.up();
    await bars.first().waitFor();
    // Clearing brings back the default, which arrives while the visitor is already in the empty box.
    const value = box("homeValue");
    const clear = await page.getByRole("button", { name: "Reset home value" }).elementHandle();
    await value.evaluate((el, button) => {
      button.click();
      el.focus();
      if (el.value !== "") throw new Error("The default is back already.");
    }, clear);
    await page.waitForFunction(() => document.querySelector("#us-topic-homeValue").value !== "");
    await value.pressSequentially("600000");
    await value.press("Enter");
    assert.equal((await draft()).household.homeValue, 600000);
  },
  async "one click writes once"({ page, box, wages, open, draft }) {
    const family = structuredClone(parent);
    family.filingUnit.dependentCare = { persons: [{ personId: "dependent-2", ageAtCare: 8, netExpenses: 800 }] };
    await open(family, west("Dependent care"));
    const writes = await countWrites(page);
    for (const [i, control] of [
      page.locator("#us-ssn-1"),
      box("care-incapable-1"),
      page.locator(".us-topic-row", { has: box("nmDays-1-1") }).locator(".linkbtn"),
      page.locator(".us-care-head button").first(),
      page.getByRole("button", { name: "Add care costs", exact: true }),
      page.locator("#us-region-plot [data-state=US-NY]"),
    ].entries()) {
      if (i < 2) await card(page, i ? "children" : "household");
      await retype(wages, `${41000 + i}`);
      await press(page, control);
      await settled(page);
      assert.deepEqual(await writes(), [1, 1], `control ${i + 1}`);
      assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 41000 + i);
    }
    const { eligibleSsn } = (await draft()).filingUnit.adults[0];
    assert.equal(eligibleSsn, false);
    // The box counts even when the click after it is refused.
    await retype(wages, "50000");
    await press(page, page.getByRole("button", { name: "Add care costs", exact: true }));
    await writes();
    await retype(wages, "51000");
    await press(page, page.locator("#us-filing"));
    await page.selectOption("#us-filing", "married-filing-jointly");
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 51000);
    assert.deepEqual(await writes(), [1, 1]);
  },
  async "the second click of a double click stays on the same control"({ page, box, open, draft, error }) {
    const family = structuredClone(parent);
    family.filingUnit.dependents.push(child("dependent-3", 9));
    delete family.filingUnit.nmPitRc;
    const persons = [3, 1, 2].map(n => ({
      personId: `dependent-${n}`,
      ageAtCare: [5, 8, 9][n - 1],
      netExpenses: 100 * n,
    }));
    family.filingUnit.dependentCare = { persons };
    const view = { ...west("Dependent care"), region: undefined };
    const people = async () => (await draft()).filingUnit.dependentCare.persons;
    await open(family, view);
    // Removing a person moves the next one's Remove button under the pointer.
    await press(page, page.locator(".us-care-head button").first(), 2);
    assert.deepEqual(await people(), persons.slice(1));
    // A new card pushes the Add button down. One double click still adds one person.
    await press(page, page.getByRole("button", { name: "Add care costs", exact: true }), 2);
    assert.deepEqual(await people(), [...persons.slice(1), { ...persons[0], netExpenses: 0 }]);
    assert.equal(await error.count(), 0);
    await open(family, view);
    await removeChild(page, 3).click();
    await retype(page.locator("#us-wages-1"), "31000");
    await press(page, box("care-incapable-1"), 2);
    // Both clicks reach the same person's box. Ticking and unticking it says No.
    assert.deepEqual(await people(), [{ ...persons[1], incapableOfSelfCare: false }, persons[2]]);
    // Once the wages are right, their reason goes and this locked box moves up. A page that fits its window can't scroll
    // to keep it in place. The first click unlocks and focuses the box, and its arrow works from the second.
    const size = page.viewportSize();
    for (const height of [size.height, 9000]) {
      await page.setViewportSize({ ...size, height });
      await open(family, view);
      await retype(page.locator("#us-wages-1"), "31,0");
      await page.keyboard.press("Enter");
      assert.equal(await error.count(), 1);
      await retype(page.locator("#us-wages-1"), "31000");
      const { x, y } = await arrowAt(page.locator("#us-dependent-age-3"), true);
      await page.mouse.click(x, y, { clickCount: 2 });
      assert.equal(
        await page.locator("#us-dependent-age-3").inputValue(),
        String(family.filingUnit.dependents[2].age + 1),
        `${height} px tall`,
      );
      assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 31000);
    }
    await page.setViewportSize(size);
  },
  async "number arrows count on Enter and not before"({ page, open, draft }) {
    await open(nevada);
    const age = page.locator("#us-age-1");
    const saved = async () => (await draft()).filingUnit.adults[0].age;
    await age.focus();
    await age.press("ArrowDown");
    await age.press("ArrowDown");
    assert.equal(await age.inputValue(), "68");
    assert.equal(await saved(), 70);
    await age.press("Enter");
    assert.equal(await saved(), 68);
    assert.ok(await age.evaluate(el => el === document.activeElement));
  },
  async "a list changed without the focus keeps its choice and the open box"({ page, box, open, draft }) {
    const choose = (id, value) =>
      page.locator(`#${id}`).evaluate((el, value) => {
        el.value = value;
        for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
        return el.value;
      }, value);
    await open(nevada, west("Home"));
    await retype(box("nmComparisonPropertyBill"), "2300");
    assert.equal(await choose("us-destination", "US-NY"), "US-NY");
    assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    await page.selectOption("#us-destination", "US-NM");
    await card(page, "home");
    await retype(box("nmComparisonPropertyBill"), "2,40");
    await choose("us-destination", "US-NY");
    assert.equal(await page.locator("#us-destination").inputValue(), "US-NM");
    assert.equal(await box("nmComparisonPropertyBill").inputValue(), "2,40");
  },
  async "switching windows doesn't leave the box"({ wages, open, draft }) {
    await open(nevada);
    await retype(wages, "4100");
    // The browser reports the box as left but keeps it active.
    await wages.evaluate(el => {
      for (const type of ["blur", "focusout"]) el.dispatchEvent(new FocusEvent(type, { bubbles: type !== "blur" }));
    });
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 40000);
    await wages.press("0");
    await wages.blur();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 41000);
  },
  async "a device save whose link would be too large doesn't open"({ page, wages, open, draft, error }) {
    await open(parent, west("Dependent care"));
    const household = await draft();
    const store = scenario =>
      page.evaluate(scenario => {
        const save = JSON.parse(localStorage.getItem("taxcmp-us"));
        localStorage.setItem("taxcmp-us", JSON.stringify({ ...save, scenario: { ...save.scenario, ...scenario } }));
      }, scenario);
    const reopen = async () => {
      await page.goto("about:blank");
      await page.goto(PAGE_URL);
      await page.getByRole("button", { name: /Switch to US view/ }).click();
      await page
        .locator("#us-results:not([data-busy]) #us-region-plot .us-col[aria-label] .us-col-code")
        .first()
        .waitFor();
      return [await page.locator("#us-home").inputValue(), await wages.inputValue()];
    };
    const statements = household.filingUnit.nmPitRc.qualifyingCare["dependent-1"];
    statements[0].days = 200;
    await store(household);
    assert.deepEqual(await reopen(), ["US-NM", "30,000"]);
    // The household alone fits in 50,000 characters, but not with its topic and region.
    const limit = 50_000 + PAGE_URL.length;
    while (address(household).length < limit - 60) statements.push({ days: 1, dailyFee: 1 });
    assert.ok(address(household).length <= limit && address(household, west("Dependent care")).length > limit);
    await store(household);
    assert.deepEqual(await reopen(), ["US-CA", "75,000"]);
    assert.equal(await error.count(), 0);
    assert.ok(await page.locator("#copy-link").isEnabled());
  },
};

try {
  // Side by side, because most of the time goes on opening the page.
  await Promise.all(
    [375, 1280].map(async width => {
      const { page, errors, close } = await openPage(browser, { width, html });
      // The copy button needs the clipboard interface, which a test origin may lack.
      await page.addInitScript(() => {
        if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { value: {} });
      });
      page.setDefaultTimeout(15_000);
      for (const [name, run] of Object.entries(cases).filter(([name]) => name.includes(only))) {
        const label = `${name} (${width} px)`;
        try {
          await run(tools(page));
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
          assert.deepEqual(errors.splice(0), []);
          passed.push(label);
        } catch (error) {
          failed.push(`${label}\n    ${String(error.message).split("\n").slice(0, 8).join("\n    ")}`);
        }
      }
      await close();
    }),
  );
} finally {
  await browser.close();
}
for (const name of failed) console.error(`FAILED ${name}`);
assert.equal(failed.length, 0, `${failed.length} of ${failed.length + passed.length} cases failed`);
console.log(`${passed.length} box, limit, link, reload and Back cases passed offline at 375 and 1280 px.`);
