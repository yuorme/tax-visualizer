// Standalone offline browser check after npm run build: text counts when the visitor finishes a box, and only a
// household whose link opens again is accepted. An optional path tests another build: finish-boxes.mjs old/index.html
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { BUILT_HTML, openPage, PAGE_URL } from "../../e2e/page.mjs";

const html = process.argv[2] ? readFileSync(process.argv[2], "utf8") : BUILT_HTML;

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
const west = topic => ({ topic, advanced: [topic], units: "us", region: "west" });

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
      await page.locator("#us-estimate .us-total").waitFor();
      return page.locator("#us-estimate .us-total").textContent();
    },
    bar: async code => {
      const column = page.locator("#us-region-plot button", { has: page.getByText(code, { exact: true }) });
      await column.waitFor();
      return /\$[\d,]+/.exec(await column.getAttribute("aria-label"))[0];
    },
    async open(scenario, view) {
      await page.goto("about:blank");
      await page.goto(address(scenario, view));
      await page.locator("#us-region-plot .us-bar-code").first().waitFor();
    },
    region: name => page.getByRole("radio", { name, exact: true }),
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
      assert.ok(await page.locator("#copy-link").isDisabled(), "a refused household can't be copied");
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
/** Wait for the reply to the last edit. */
const settled = page =>
  page.waitForFunction(
    () => document.querySelector("#us-estimate .us-total") && document.querySelector("#us-region-plot button"),
  );

const cases = {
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
    await wages.press("End");
    await wages.press("Backspace");
    await wages.press("1");
    await wages.press("Tab");
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 52001);
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-age-1");
  },
  async "a region switch rejects 2,300 instead of saving 2"({ box, open, region, draft, bar }) {
    await open(nevada, west("Home"));
    assert.equal(await bar("NM"), "$8,691");
    const bill = box("nmComparisonPropertyBill");
    await bill.click();
    await bill.press("ControlOrMeta+a");
    await bill.pressSequentially("2,300");
    await region("Northeast").click();
    assert.ok(await region("Northeast").isChecked());
    assert.equal((await draft()).nmComparisonPropertyBill, 3300);
    await region("West").click();
    assert.equal(await bar("NM"), "$8,691");
    assert.equal(await bill.inputValue(), "3300");
  },
  async "a region switch counts a finished amount first"({ box, open, region, draft, bar }) {
    await open(nevada, west("Home"));
    const bill = box("nmComparisonPropertyBill");
    await bill.click();
    await bill.press("ControlOrMeta+a");
    await bill.pressSequentially("2300");
    await region("Northeast").click();
    assert.ok(await region("Northeast").isChecked());
    assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    await region("West").click();
    assert.equal(await bar("NM"), "$7,691");
  },
  async "topic and level switches finish the box first"({ page, box, open, draft }) {
    await open(nevada, west("Home"));
    const bill = box("nmComparisonPropertyBill");
    for (const [amount, id, option] of [
      ["2500", "us-topic", "Retirement"],
      ["2600", "us-level", "Basic"],
    ]) {
      await page.selectOption("#us-topic", "Home");
      await bill.click();
      await bill.press("ControlOrMeta+a");
      await bill.pressSequentially(amount);
      await page.locator(`#${id}`).focus();
      assert.equal((await draft()).nmComparisonPropertyBill, Number(amount));
      await page.selectOption(`#${id}`, option);
      assert.equal(await page.locator(`#${id}`).inputValue(), option);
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
  async "Copy counts the open box first, and does nothing when it is refused"({ page, wages, open, refusedAt }) {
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
    assert.equal(await page.evaluate(() => window.copied), undefined);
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
    // Removing the second dependent moves the other child up from row 3 to row 2.
    await page.locator("#us-count").fill("1");
    await page.locator("#us-count").blur();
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
    await page.locator("#us-dependents summary").first().click();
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
  async "reload keeps the last finished household"({ page, wages, open, draft }) {
    await open(nevada);
    await wages.fill("45000");
    await wages.blur();
    await wages.click();
    await wages.pressSequentially("9");
    await page.reload();
    await page.locator("#us-region-plot .us-bar-code").first().waitFor();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 45000);
    assert.equal(await wages.inputValue(), "45,000");
    await page.locator("#us-ssn-1").click();
    assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 45000);
  },
  async "Back opens the earlier household and copying opens the same one"({ page, wages, open, draft, total }) {
    await open(nevada);
    await wages.fill("45000");
    await wages.blur();
    const [text, amount, url] = [await draft(), await total(), page.url()];
    await page.goto(address(parent));
    await page.reload();
    await page.locator("#us-region-plot .us-bar-code").first().waitFor();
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
    const basic = (topic, advanced) => ({ topic, advanced: advanced ? [topic] : [], units: "us", region: "west" });
    for (const [topic, first, text, second, typed, read] of [
      ["Home", box("annualMortgageInterest"), "9000", box("homeValue"), "500000", s => s.household.homeValue],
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
      assert.equal(await second.inputValue(), typed);
    }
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
    const clear = n => page.getByRole("button", { name: `Clear dependent 1 · qualifying days ${n}`, exact: true });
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
    const remove = n => page.getByRole("button", { name: `Remove care person ${n}`, exact: true });
    const two = async () => {
      await open(family, view);
      await retype(page.locator("#us-count"), "2");
    };
    await two();
    await press(page, remove(2));
    assert.deepEqual(await people(), [second]);
    await two();
    // Their own card has gone with them. No one else may be removed.
    await press(page, remove(1));
    assert.deepEqual(await people(), [first, second]);
    await two();
    await press(page, box("care-incapable-2"));
    assert.deepEqual(await people(), [{ ...first, incapableOfSelfCare: true }, second]);
    await two();
    await drag(page, box("care-expenses-2"));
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
    await retype(page.locator("#us-count"), "2");
    await press(page, page.getByRole("button", { name: "Show care person 3", exact: true }));
    assert.equal(await page.evaluate(() => document.activeElement.value), "800");
  },
  async "the reason moves to the earner who is still wrong"({ page, box, wages, open, error, refusedAt, draft }) {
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
      // Another valid entry for the same earner isn't the reason.
      await enter(page.locator(`#us-age-${one}`), "71");
      await enter(military(two), "13000");
      await enter(wages, "41000");
      await refusedAt(military(1), reason);
      await enter(military(1), "1000");
      await refusedAt(military(2), reason);
      assert.equal(await military(1).getAttribute("aria-invalid"), null);
      assert.doesNotMatch(await military(1).getAttribute("aria-describedby"), /error/);
      await enter(military(2), "5000");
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
    const assumptions = page.locator("#us-estimate summary", { hasText: "Household assumptions" });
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
    assert.match(await page.locator("#tip:visible").textContent(), /^Arizona · /);
    assert.equal(await page.locator("#tip:visible").textContent(), await column.getAttribute("data-tip"));
    // New Hampshire's low-income relief is a gap until its questions are answered.
    const gap = structuredClone(nevada);
    gap.home = "US-NH";
    delete gap.nmComparisonPropertyBill;
    gap.filingUnit.adults[0].grossAnnualWages = 15000;
    await open(gap);
    await total();
    await retype(wages, "15500");
    const gaps = page.locator("#us-estimate summary", { hasText: "Coverage gaps" });
    await press(page, gaps);
    await settled(page);
    assert.ok(await gaps.evaluate(el => el.parentElement.open));
  },
  async "the first click on a locked list works once the box is right"({ page, box, wages, open, draft }) {
    for (const id of ["us-topic", "us-destination", "us-level"]) {
      const list = page.locator(`#${id}`);
      await open(nevada, west("Home"));
      const bill = box("nmComparisonPropertyBill");
      await retype(bill, "2,300");
      await page.keyboard.press("Tab");
      assert.ok(await list.isDisabled());
      await retype(bill, "2300");
      await press(page, list);
      assert.equal((await draft()).nmComparisonPropertyBill, 2300);
      assert.ok(await list.evaluate(el => el === document.activeElement && el.matches(":open")), `${id} is open`);
      await page.keyboard.press("Escape");
      // Text that is still wrong keeps it locked.
      await retype(bill, "2,400");
      await page.keyboard.press("Tab");
      await retype(bill, "2,500");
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
    await context.route(PAGE_URL, route => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
    const page = await context.newPage();
    const { box, wages, open, draft } = tools(page);
    const tap = async locator => {
      await locator.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await locator.boundingBox();
      await page.touchscreen.tap(x + width / 2, y + height / 2);
    };
    const bill = box("nmComparisonPropertyBill");
    for (const id of ["us-topic", "us-destination"]) {
      await open(nevada, west("Home"));
      await retype(bill, "2,300");
      await page.keyboard.press("Tab");
      await retype(bill, "2300");
      await tap(page.locator(`#${id}`));
      await page.waitForFunction(id => document.getElementById(id).matches(":open"), id);
      assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    }
    await open(nevada);
    await retype(wages, "41000");
    const assumptions = page.locator("#us-estimate summary", { hasText: "Household assumptions" });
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
    const heading = await page.locator("#us-form").boundingBox();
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
    await press(page, page.getByRole("button", { name: "About US tax estimates" }));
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
    // The row left behind is the next statement, and Tab goes on to its Clear button.
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute("aria-label")),
      "Clear dependent 1 · net daily fee (usd) 1",
    );
    // A first answer adds the box's Clear button, which is then the next stop.
    await open({ ...nevada, nmComparisonPropertyBill: undefined }, west("Home"));
    await retype(box("nmComparisonPropertyBill"), "3300");
    await page.keyboard.press("Tab");
    assert.match(
      await page.evaluate(() => document.activeElement.getAttribute("aria-label")),
      /^Clear nm final annual property tax bill/,
    );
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
    assert.equal(await choose("us-topic", "Retirement"), "Retirement");
    assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    await box("annualHealthPremium-1").or(box("annualQualifyingPension-1")).first().waitFor();
    await page.selectOption("#us-topic", "Home");
    await retype(box("nmComparisonPropertyBill"), "2,400");
    await choose("us-topic", "Retirement");
    assert.equal(await page.locator("#us-topic").inputValue(), "Home");
    assert.equal(await box("nmComparisonPropertyBill").inputValue(), "2,400");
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
      await page.locator("#us-region-plot .us-bar-code").first().waitFor();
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
    assert.deepEqual(await reopen(), ["US-CA", "0"]);
    assert.equal(await error.count(), 0);
    assert.ok(await page.locator("#copy-link").isEnabled());
  },
};

try {
  for (const width of [375, 1280]) {
    const { page, errors, close } = await openPage(browser, { width, html });
    // The copy button needs the clipboard interface, which a test origin may lack.
    await page.addInitScript(() => {
      if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { value: {} });
    });
    page.setDefaultTimeout(15_000);
    for (const [name, run] of Object.entries(cases)) {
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
  }
} finally {
  await browser.close();
}
for (const name of failed) console.error(`FAILED ${name}`);
assert.equal(failed.length, 0, `${failed.length} of ${failed.length + passed.length} cases failed`);
console.log(`${passed.length} box, limit, link, reload and Back cases passed offline at 375 and 1280 px.`);
