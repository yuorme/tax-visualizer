// Standalone offline browser coverage after npm run build.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const scenario = {
  home: "US-HI",
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  tenure: "renter",
  household: { monthlyQualifyingRent: 900 },
  filingUnit: {
    filingStatus: "single",
    eligibleForFilingStatus: true,
    dependents: [],
    adults: [
      {
        id: "adult-1",
        age: 65,
        eligibleSsn: true,
        grossAnnualWages: 60000,
        annualHealthPremium: 0,
        annualQualifyingPension: 20000,
        hiExemptPension: 0,
        legallyBlind: true,
        hiDisability: false,
      },
    ],
  },
};
const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.goto(
        `${file}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario) })}`,
      );
      const total = page.locator("#us-estimate .us-total").first();
      await total.waitFor();
      const initial = await total.textContent();
      await page.selectOption("#us-topic", "Household");
      await page.selectOption("#us-level", "Advanced");
      await page.selectOption("#us-topic-hiDisability-1", "true");
      await page.waitForFunction(
        () => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0].hiDisability,
      );
      await fits();
      await page.selectOption("#us-topic", "Retirement");
      await page.selectOption("#us-level", "Advanced");
      const exempt = page.locator("#us-topic-hiExemptPension-1");
      await exempt.fill("7000");
      await exempt.blur();
      await page.waitForFunction(
        () =>
          JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0].hiExemptPension ===
          7000,
      );
      await fits();
      await page.reload();
      await total.waitFor();
      assert.notEqual(await total.textContent(), initial);
      const adult = JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).filingUnit
        .adults[0];
      assert.deepEqual([adult.hiDisability, adult.hiExemptPension], [true, 7000]);
      await fits();
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log("6 offline Hawaii editor combinations passed");
} finally {
  await browser.close();
}
