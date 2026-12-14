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
      for (const home of ["US-AZ", "US-ID", "US-NM"]) {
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
        await page.goto("about:blank");
        await page.goto(
          `${file}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario) })}`,
        );
        await page.locator("#us-estimate .us-total").waitFor();
        await page.selectOption("#us-topic", "Retirement");
        await page.selectOption("#us-level", "Advanced");
        await page.selectOption(`#us-topic-${pension}-1`, "military");
        await page.waitForFunction(
          key =>
            JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] ===
            "military",
          pension,
        );
        await fits();
        await page.selectOption("#us-topic", "Home");
        await page.selectOption("#us-level", "Advanced");
        if (home === "US-AZ") {
          await page.selectOption("#us-topic-azSharedHome", "false");
          await page.fill("#us-topic-azForm201", "300");
          await page.locator("#us-topic-azForm201").blur();
          await page.waitForFunction(() => location.hash.includes("azForm201"));
          assert.equal(draft().azForm201, 300);
          assert.equal(draft().azSharedHome, false);
        }
        if (home === "US-NM") {
          await page.fill("#us-topic-nmPitRcIncome", "0");
          await page.fill("#us-topic-nmPitRcRent", "5000");
          await page.locator("#us-topic-nmPitRcRent").blur();
          await page.waitForFunction(() => location.hash.includes("nmPitRcRent"));
          assert.equal(draft().nmPitRc.additionalHouseholdIncome, 0);
          assert.equal(draft().nmPitRcRent, 5000);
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
