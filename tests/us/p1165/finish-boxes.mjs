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
