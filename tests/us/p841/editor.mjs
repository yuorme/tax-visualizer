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
      for (const home of ["US-CA", "US-OR"]) {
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
                ...(home === "US-CA" ? { caSeniorHead: false } : { legallyBlind: true, orSevereDisability: false }),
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

        const type = home === "US-CA" ? "military" : "federal";
        await page.selectOption(`#us-topic-${pension}-1`, type);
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
        const claim = home === "US-CA" ? "caSeniorHead" : "orSevereDisability";
        await page.selectOption(`#us-topic-${claim}-1`, "true");
        await page.waitForFunction(
          key =>
            JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === true,
          claim,
        );
        if (home === "US-OR") {
          await enter("orMedical", 0);
          assert.equal(draft().adults[0].orMedical, 0);
        }
        await page.reload();
        await page.locator("#us-estimate .us-total").waitFor();
        assert.equal(draft().adults[0][claim], true);
        assert.equal(draft().adults[0][pension], type);
        await fits();
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log("12 offline state, width and theme combinations passed");
} finally {
  await browser.close();
}
