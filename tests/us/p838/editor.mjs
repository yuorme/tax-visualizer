// Standalone offline browser check after npm run build.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const draft = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).filingUnit;
      for (const home of ["US-ME", "US-MA", "US-VT"]) {
        const pension = `${home.slice(3).toLowerCase()}Pension`;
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
                eligibleSsn: true,
                grossAnnualWages: 60000,
                annualHealthPremium: 0,
                annualQualifyingPension: 10000,
                [pension]: "ordinary",
              },
            ],
          },
        };
        if (home === "US-VT") {
          scenario.filingUnit.filingStatus = "married-filing-jointly";
          scenario.filingUnit.adults.push({ ...scenario.filingUnit.adults[0], id: "adult-2" });
        }
        await page.goto("about:blank");
        await page.goto(
          `${file}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario) })}`,
        );
        await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
        await page.click('[data-card="retirement"]');
        if (await page.isVisible("#us-rare:not([open])")) await page.click("#us-rare > summary");
        await page.selectOption(`#us-topic-${pension}-1`, "military");
        await page.waitForFunction(
          key =>
            JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] ===
            "military",
          pension,
        );
        await fits();
        const enter = async (id, value, key = id.split("-")[0]) => {
          const field = page.locator(`#us-topic-${id}`);
          await field.fill(String(value));
          await field.blur();
          await page.waitForFunction(name => location.hash.includes(name), key);
        };
        assert.equal(draft().adults[0][pension], "military");
        if (home === "US-MA") {
          await page.selectOption("#us-topic-maPension-1", "reciprocal");
          await page.waitForFunction(() => location.hash.includes("reciprocal"));
          assert.equal(draft().adults[0].maPension, "reciprocal");
        }
        await page.click('[data-card="home"]');
        if (await page.isVisible("#us-rare:not([open])")) await page.click("#us-rare > summary");
        if (home === "US-ME") {
          await page.selectOption("#us-topic-meDisabledVeteran", "true");
          await page.waitForFunction(() => location.hash.includes("meDisabledVeteran"));
          assert.equal(draft().meDisabledVeteran, true);
          await page.selectOption("#us-topic-tenure", "owner");
          await enter("meDeferredTax", 3000);
          assert.equal(draft().meDeferredTax, 3000);
        }
        if (home === "US-VT") {
          await page.selectOption("#us-topic-vtVeteran-1", "true");
          await page.waitForFunction(() => location.hash.includes("vtVeteran"));
          assert.equal(draft().adults[0].vtVeteran, true);
          await page.selectOption("#us-topic-vtVeteran-2", "false");
          await page.waitForFunction(
            () =>
              JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[1].vtVeteran ===
              false,
          );
          assert.deepEqual(
            draft().adults.map(a => a.vtVeteran),
            [true, false],
          );
        }
        if (home === "US-MA") {
          await page.selectOption("#us-topic-maTaxableRental", "true");
          await enter("maAdditionalIncome", 50);
          assert.equal(draft().maTaxableRental, true);
          assert.equal(draft().maAdditionalIncome, 50);
          await page.selectOption("#us-topic-tenure", "owner");
          assert.equal(
            await page
              .getByRole("textbox", { name: "Assessed value of your home (Massachusetts)", exact: true })
              .count(),
            1,
          );
          await enter("maAssessedValue", 400000);
          await enter("maWaterSewer", 550);
          await enter("maEligiblePropertyTax", 3850);
          assert.equal(draft().maEligiblePropertyTax, 3850);
          assert.equal(draft().maWaterSewer, 550);
          assert.equal(draft().maAssessedValue, 400000);
        }
        await fits();
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log("18 offline state, width and theme combinations passed");
} finally {
  await browser.close();
}
