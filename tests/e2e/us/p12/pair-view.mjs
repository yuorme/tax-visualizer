// P12 (#436): the California–province card, offline at 375, 430 and 1280 px in light and dark themes.
// Checks the profile gate, native columns, FX disclosure, matched difference and the separate health cost.
// Pass --screenshots to save each width and theme under ./screenshots/.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { finishEdits } from "../../helpers/finish-edits.mjs";

const file = new URL("../../../../dist/index.html", import.meta.url).href;
const screenshots = new URL("./screenshots/", import.meta.url);
const capture = process.argv.includes("--screenshots");
if (capture) mkdirSync(screenshots, { recursive: true });

function link({ country, year, ...draft }) {
  return `${file}#${new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) })}`;
}

const child = (id, age) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome: 12,
  relationship: "child",
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
});
// A two-earner California family in the pair profile, with every shared quantity left at its default.
const family = {
  country: "US",
  year: 2026,
  home: "US-CA",
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  filingUnit: {
    filingStatus: "married-filing-jointly",
    eligibleForFilingStatus: true,
    adults: [
      { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 90000 },
      { id: "adult-2", age: 38, eligibleSsn: true, grossAnnualWages: 60000 },
    ],
    dependents: [child("child-1", 4), child("child-2", 9)],
  },
  tenure: "owner",
  household: {},
};
// At 17 the pair reads the other-dependent credit from US data, so a child-tax-credit answer is sent back to the editor.
const outside = structuredClone(family);
outside.filingUnit.dependents[1] = child("child-2", 17);
const adultChild = structuredClone(family);
adultChild.filingUnit.dependents[1] = { ...child("child-2", 18), childTaxCreditQualifyingChild: false };
// Manitoba 55 PLUS turns on the birthday at 55 (P11), so the pair needs this earner's birth month.
const manitoba55 = {
  ...family,
  filingUnit: {
    filingStatus: "single",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 55, eligibleSsn: true, grossAnnualWages: 5600 }],
    dependents: [],
  },
  tenure: "renter",
  household: { annualTaxableSpending: 4200, monthlyQualifyingRent: 560, annualMiles: 0 },
};
const newYork = structuredClone(family);
newYork.home = "US-NY";

const amount = text => {
  const match = /(−|-)?(?:US\$|C\$|\$)([\d,]+)/.exec(text);
  assert.ok(match, `No amount in ${text}`);
  return (match[1] ? -1 : 1) * Number(match[2].replaceAll(",", ""));
};

async function ready(page, state) {
  const pair = page.locator('[data-view="pair"]');
  await pair.waitFor();
  if ((await pair.getAttribute("aria-pressed")) === "false") await pair.click();
  await page.locator(`#us-pair[data-state="${state}"]`).waitFor({ timeout: 30000 });
}

async function exercise(page, width, theme) {
  const card = page.locator("#us-pair");
  const province = page.locator("#us-pair-province");
  const currency = page.locator("#us-pair-currency");
  await page.goto(link(family));
  await ready(page, "complete");
  await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor({ state: "attached" });

  // Native columns: California in USD, the province in CAD, the six matched groups and three total rows.
  const head = await page.locator("#us-pair-table thead th").allInnerTexts();
  assert.deepEqual(
    head.map(t => t.replace(/\s+/g, " ").trim()),
    ["CA USD", "ON CAD"],
  );
  const labels = await page.locator("#us-pair-table tbody th").allInnerTexts();
  assert.deepEqual(labels, [
    "Income tax",
    "Employee payroll",
    "Sales tax",
    "Property tax",
    "Gasoline tax",
    "Credits and benefits",
    "Total tax",
    "Total in USD",
    "Share of pay",
  ]);
  const cells = async label =>
    page
      .locator("#us-pair-table tbody tr", { has: page.getByRole("rowheader", { name: label, exact: true }) })
      .locator("td")
      .allInnerTexts();

  // The California column is the same engine result the US editor shows for this household.
  const [usTotal, onTotal] = await cells("Total tax");
  assert.equal(amount(usTotal), amount(await page.locator("#us-home-total").textContent()));
  assert.match(usTotal, /^US\$/);
  assert.match(onTotal, /^C\$/);
  // In USD display, California's converted total is its native total.
  const [usDisplay, onDisplay] = await cells("Total in USD");
  assert.equal(amount(usDisplay), amount(usTotal));
  assert.match(onDisplay, /^US\$/);

  // The difference is US minus Canada in the display currency, and the health cost never enters it.
  const difference = page.locator("#us-pair-difference");
  assert.equal(await difference.getAttribute("data-status"), "complete");
  const signed = amount(await difference.locator(".cp-amount").textContent());
  assert.ok(Math.abs(signed - (amount(usDisplay) - amount(onDisplay))) <= 1, "difference = US − Canada (±$1 rounding)");
  const health = await page.locator("#us-pair-health tbody td").allInnerTexts();
  assert.match(health[0], /^US\$[\d,]+\n/);
  assert.match(health[0], /Assumed/);
  assert.match(health[1], /^C\$0\n.*Public coverage/s);
  assert.ok(!labels.some(l => /premium|health/i.test(l)), "health cost stays out of the tax table");

  // Shared inputs: both native units and their provenance.
  const shared = await page.locator("#us-pair-shared").textContent();
  assert.match(shared, /Your pay\s*US\$90,000 · C\$[\d,]+\s*Your spouse’s pay\s*US\$60,000 · C\$[\d,]+/);
  assert.match(shared, /Taxable spending( i)?\s*US\$[\d,]+ · C\$[\d,]+ a year\s*Assumed/);
  assert.match(shared, /Home value( i)?\s*US\$[\d,]+ · C\$[\d,]+\s*Assumed/);
  assert.match(shared, /Driving( i)?\s*[\d,]+ miles · [\d,]+ km a year\s*Assumed/);
  assert.match(await page.locator("#us-pair-denominator").textContent(), /US\$150,000/);

  // FX: dated, provisional, with its source in the tooltip.
  const fx = page.locator("#us-pair-fx");
  assert.match(await fx.textContent(), /US\$1 = C\$1\.4288 · daily rate, 2026-12-09\s*Provisional/);
  assert.match(
    await fx.locator("button.info").getAttribute("data-tip"),
    /annual average is not yet published.*Bank of Canada/s,
  );
  assert.match(
    await card.getByRole("button", { name: "About filing assumptions" }).getAttribute("data-tip"),
    /US return: married filing jointly.*Ontario: each adult files individually/s,
  );

  // Another province and Canadian dollars.
  await province.selectOption("BC");
  await page.getByRole("heading", { name: "California and British Columbia" }).waitFor();
  await ready(page, "complete");
  assert.deepEqual(
    (await page.locator("#us-pair-table thead th").allInnerTexts()).map(t => t.replace(/\s+/g, " ").trim()),
    ["CA USD", "BC CAD"],
  );
  await currency.selectOption("CAD");
  await page.getByRole("rowheader", { name: "Total in CAD", exact: true }).waitFor();
  const [usCad, bcCad] = await cells("Total in CAD");
  assert.match(usCad, /^C\$/);
  assert.equal(amount(bcCad), amount((await cells("Total tax"))[1]));
  assert.match(await difference.locator(".cp-amount").textContent(), /C\$/);
  assert.match(await page.locator("#us-pair-health tbody td small").first().textContent(), /^C\$/);

  // The choice is remembered on this device.
  await page.reload();
  await ready(page, "complete");
  assert.equal(await province.inputValue(), "BC");
  assert.equal(await currency.inputValue(), "CAD");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `Page overflow ${overflow}px at ${width}px ${theme}`);
  const axe = await new AxeBuilder({ page }).include("#us-pair").analyze();
  assert.deepEqual(axe.violations, [], `Axe violations on the pair card (${width}px ${theme})`);
  if (capture) {
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: fileURLToPath(new URL(`pair-${width}-${theme}.png`, screenshots)) });
  }
  await currency.selectOption("USD");
  await province.selectOption("ON");

  // Load each relief answer in a fresh document so the previous answer's comparison cannot satisfy the assertions.
  for (const relief of [undefined, true, false]) {
    await page.goto("about:blank");
    await page.goto(
      link({
        ...family,
        filingUnit: {
          ...family.filingUnit,
          filingStatus: "single",
          adults: [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 35000 }],
          dependents: [],
        },
        household: { homeValue: 800000, annualTaxableSpending: 10000, annualMiles: 0 },
        homeOverrides: { home: "US-CA", year: 2026, annualPropertyBill: 0, propertyReliefAlreadyIncluded: relief },
      }),
    );
    await ready(page, "complete");
    assert.equal((await cells("Total tax"))[0], "US$5,974");
    assert.equal(amount(await difference.locator(".cp-amount").textContent()), -7400);
  }

  // Households outside the profile are explained, not computed.
  await page.goto(link(outside));
  await ready(page, "outside");
  assert.match(await card.textContent(), /Child 2 should be marked eligible for the other dependent credit/);
  assert.equal(await page.locator("#us-pair-table").count(), 0);
  await page.goto(link(adultChild));
  await ready(page, "outside");
  assert.match(await card.textContent(), /Child 2 must be 17 or younger on December 31/);
  assert.equal(await page.locator("#us-pair-table").count(), 0);
  await page.goto(link(newYork));
  await ready(page, "outside");
  assert.match(await card.textContent(), /Choose it as your home state/);
  // Changing the editor's home back to California brings the pair back.
  await page.click('[data-view="states"]');
  await page.locator("#us-home").selectOption("US-CA");
  await ready(page, "complete");

  // A Canadian result that turns on the birthday lists the gap and asks for the month in the card.
  await province.selectOption("MB");
  await page.goto(link(manitoba55));
  await ready(page, "incomplete");
  assert.equal(await difference.getAttribute("data-status"), "incomplete");
  assert.equal(await difference.locator(".cp-amount").count(), 0);
  assert.match(
    await difference.locator("li").first().textContent(),
    /^Manitoba: your birth month is needed\. The MB result depends on the birth month at age 55$/,
  );
  // Every total built on Manitoba's subtotal is marked, and the marks wrap inside the phone width (both reviewers).
  for (const label of ["Total tax", "Total in USD", "Share of pay"]) {
    const [us, mb] = await cells(label);
    assert.match(mb, /partial$/, label);
    assert.doesNotMatch(us, /partial/, label);
  }
  const gapOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(gapOverflow <= 0, `Page overflow ${gapOverflow}px with a gap at ${width}px ${theme}`);
  if (capture) {
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: fileURLToPath(new URL(`gap-${width}-${theme}.png`, screenshots)) });
  }
  const month = page.getByRole("combobox", { name: "Your birth month" });
  await month.selectOption("3");
  await ready(page, "complete");
  const march = amount(await difference.locator(".cp-amount").textContent());
  assert.doesNotMatch((await cells("Total tax"))[1], /partial/);
  // The applied month stays visible and can be corrected (Neon). December leaves one 55 PLUS quarter instead of four,
  // so Manitoba's tax rises and California minus Manitoba falls.
  assert.equal(await month.inputValue(), "3");
  const before = (await difference.locator(".cp-amount").textContent()).trim();
  await month.selectOption("12");
  await page.waitForFunction(
    text => document.querySelector("#us-pair-difference .cp-amount")?.textContent.trim() !== text,
    before,
  );
  assert.ok(amount(await difference.locator(".cp-amount").textContent()) < march, "December pays fewer quarters");
  assert.equal(await month.inputValue(), "12");
  // Another household never inherits the month (Sol's US$339 case): edit the wages, then reload the page.
  await page.locator("#us-wages-1").fill("6040");
  await ready(page, "incomplete");
  assert.equal(await month.inputValue(), "");
  await month.selectOption("3");
  await ready(page, "complete");
  await page.reload();
  await ready(page, "incomplete");
  assert.equal(await page.getByRole("combobox", { name: "Your birth month" }).inputValue(), "");

  // A refused entry changes nothing here. The comparison stays with the last finished household, like the totals.
  const pairText = await card.textContent();
  await page.locator("#us-wages-1").fill("");
  await page.locator("#us-unfinished").waitFor();
  assert.equal(await card.textContent(), pairText);
  await page.locator("#us-wages-1").fill("6040");
  await page.locator("#us-unfinished").waitFor({ state: "detached" });
  await ready(page, "incomplete");

  // Editor states P11 rejects are listed, never an error (Neon): head of household without a child, and an owner's
  // home value left behind after switching to renting.
  await page.goto(link({ ...manitoba55, filingUnit: { ...manitoba55.filingUnit, filingStatus: "head-of-household" } }));
  await ready(page, "outside");
  assert.match(await card.textContent(), /Head of household needs a child/);
  await page.goto(link({ ...manitoba55, household: { ...manitoba55.household, homeValue: 800000 } }));
  await ready(page, "incomplete");
  await page.evaluate(() => localStorage.removeItem("taxcmp-us-pair"));
}

const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme, offline: true });
      const page = await context.newPage();
      finishEdits(page);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await exercise(page, width, colorScheme);
      assert.deepEqual(errors, [], `Errors at ${width}px ${colorScheme}`);
      await context.close();
    }
  }
  console.log(
    "P12 pair card passed profile, FX, difference and health-cost checks at 375, 430 and 1280 px in both themes.",
  );
} finally {
  await browser.close();
}
