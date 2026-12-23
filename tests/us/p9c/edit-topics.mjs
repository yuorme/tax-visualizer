// Exercise the public, offline editor and share action. Independent amounts are documented in p9c.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { topicContextsFor } from "../../../scripts/e2e-shards.ts";

const { exerciseDcCare } = await tsImport("../../e2e/helpers/edit-dc-care.mjs", import.meta.url);
const { profileScenario } = await tsImport("../../../src/us/publication/check.ts", import.meta.url);
const { loadProfiles } = await tsImport("../../../src/us/publication/load.ts", import.meta.url);
const { defaultUsScenario } = await tsImport("../../../src/ui/country/us-scenario.ts", import.meta.url);
const { profiles } = loadProfiles(2026);
const oregonFamily = profiles.find(p => p.id === "mfj-two-children");

const file = new URL("../../../dist/index.html", import.meta.url).href;
const fixtures = JSON.parse(readFileSync(new URL("../p8b/households.json", import.meta.url), "utf8"));
const [ny, family] = fixtures.map(f => f.scenario);
family.filingUnit.caRenterEligible = true; // The pilot comparison assumes a qualifying private rental.
const owner = structuredClone(ny);
owner.home = "US-TX";
delete owner.homeOverrides;
Object.assign(owner.filingUnit.adults[0], { grossAnnualWages: 100000, annualHealthPremium: 0 });
owner.household = { homeValue: 400000, annualTaxableSpending: 10000, annualMiles: 0 };
function link({ country, year, ...draft }) {
  return `${file}#${new URLSearchParams({ s: "1", country, year, draft: JSON.stringify(draft) })}`;
}

async function exercise(page) {
  const field = id => page.locator(`#us-topic-${id}`);
  const origin = id => field(`${id}-origin`).textContent();
  const hash = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  const draft = () => JSON.parse(hash().get("draft"));
  const settled = () => page.locator("#us-estimate .us-total").waitFor();
  const topic = async name => {
    await page.selectOption("#us-topic", name);
    await settled();
  };
  const level = async name => {
    await page.selectOption("#us-level", name);
    await settled();
  };
  const away = async code => {
    await page.selectOption("#us-destination", code);
    await settled();
  };
  const total = (where = "estimate") => page.locator(`#us-${where} .us-total`).textContent();
  const lines = where => page.locator(`#us-${where} [data-line]`).allTextContents();
  const amounts = where => page.locator(`#us-${where} details:last-child dd`).allTextContents();
  const open = async url => {
    await page.goto("about:blank");
    await page.goto(url);
    await settled();
  };
  const fill = async (id, value) => {
    await field(id).fill(String(value));
    await settled();
  };
  const select = async (id, value) => {
    await field(id).selectOption(value);
    await settled();
  };
  const clear = async name => {
    await page.getByRole("button", { name: `Clear ${name}`, exact: true }).click();
    await settled();
  };
  async function share() {
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
    await page.click("#copy-link");
    const saved = await page.inputValue("#share-url");
    assert.equal(saved, page.url());
    const before = draft(),
      view = hash().get("topics");
    await open(saved);
    assert.deepEqual(draft(), before);
    assert.equal(hash().get("topics"), view);
    return before;
  }
  async function fits() {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Viewport overflow");
  }
  // Oregon WBF totals and coverage from docs/verification/2026/us/p1015.md.
  for (const [tenure, mixed, tracked] of [
    ["owner", "$20,329", "$20,322"],
    ["renter", "$16,271", "$16,263"],
  ]) {
    const scenario = profileScenario(oregonFamily, tenure, "US-OR");
    delete scenario.orWbfHours;
    await open(link(scenario));
    const chart = page.locator('#us-region-plot [aria-label^="OR ·"]');
    const heading = page.locator("#us-estimate h3").first();
    const gap = async () => {
      assert.equal(await heading.textContent(), "Known yearly tax subtotal");
      assert.match(await chart.getAttribute("aria-label"), /Coverage gap/);
      assert.match(await page.locator("#us-estimate").textContent(), /Oregon WBF needs assessable hours/);
    };
    await gap();
    assert.equal(await field("orWbfHours-1").inputValue(), "");
    assert.equal(await origin("orWbfHours-1"), "Unknown");
    for (const [name, pattern] of [
      ["reporting", /untracked work paid weekly or biweekly/],
      ["annual assessable hours", /overtime.*paid travel.*Exclude leave.*standby/],
    ]) {
      await page.getByRole("button", { name: `About earner 1 oregon wbf ${name}` }).click();
      const tip = page.locator("#tip");
      await tip.waitFor();
      assert.match(await tip.textContent(), pattern);
      assert.match(await tip.textContent(), /DCBS form 4999, pp. 4–5/);
      await fits();
      await page.keyboard.press("Escape");
    }
    await fill("orWbfHours-1", 1200);
    await gap();
    await fill("orWbfHours-2", 1200);
    assert.equal(await heading.textContent(), "Estimated yearly tax");
    assert.equal(await total(), tracked);
    assert.ok((await chart.getAttribute("aria-label")).includes(tracked));
    await field("orWbfHours-2").fill("-1");
    assert.equal(await field("orWbfHours-2").getAttribute("aria-invalid"), "true");
    assert.equal(draft().orWbfHours["adult-2"], 1200);
    await select("orWbfMethod-2", "untracked-flat");
    assert.equal(await field("orWbfHours-2").count(), 0);
    assert.equal(await total(), mixed);
    await fits();
    await fill("orWbfHours-1", "1246.5");
    assert.deepEqual((await share()).orWbfHours, { "adult-1": 1246.5, "adult-2": "untracked-flat" });
    assert.equal(await field("orWbfHours-1").inputValue(), "1246.5");
    assert.equal(await field("orWbfMethod-2").inputValue(), "untracked-flat");
    await fill("orWbfHours-1", 0);
    await page.goto("about:blank");
    await page.goto(file);
    await page.click("#switch-country");
    await settled();
    assert.deepEqual(draft().orWbfHours, { "adult-1": 0, "adult-2": "untracked-flat" });
    assert.equal(await field("orWbfHours-1").inputValue(), "0");
    assert.equal(await origin("orWbfHours-1"), "User-entered");
    assert.equal(await total(), tenure === "owner" ? "$20,319" : "$16,260");
    await clear("earner 1 oregon wbf annual assessable hours");
    await gap();
    await select("orWbfMethod-2", "");
    assert.equal(draft().orWbfHours, undefined);
    await fill("orWbfHours-1", 1200);
    await page.fill("#us-wages-2", "0");
    await settled();
    assert.equal(await field("orWbfMethod-2").count(), 0);
    assert.equal(await heading.textContent(), "Estimated yearly tax");
    await fits();
  }
  for (const home of ["US-DE", "US-MD", "US-GA", "US-NC", "US-SC", "US-VA", "US-WV", "US-NY", "US-PA"]) {
    const pension = `${home.slice(3).toLowerCase()}Pension`;
    const senior = structuredClone(owner);
    senior.home = home;
    senior.seniorResidence = "launch-2026";
    senior.tenure = "renter";
    senior.housingSubsidyStatus = "unsubsidized";
    senior.household = {
      annualTaxableSpending: 0,
      annualMiles: 0,
      monthlyQualifyingRent: 800,
      qualifyingRentMonths: 12,
    };
    senior.filingUnit.adults = [
      {
        id: "adult-1",
        age: 70,
        eligibleSsn: true,
        grossAnnualWages: 60000,
        annualHealthPremium: 0,
        annualQualifyingPension: 10000,
        ...(home === "US-MD" && { legallyBlind: true }),
        [pension]: "ordinary",
      },
    ];
    await open(link(senior));
    const heading = page.locator("#us-estimate h3").first();
    assert.equal((await heading.textContent())?.trim(), "Estimated yearly tax");
    await topic("Retirement");
    await level("Advanced");
    if (home === "US-SC") {
      await fill("scMilitaryPortion-1", 4000);
      await field("scMilitaryPortion-1").blur();
      assert.equal(draft().filingUnit.adults[0].scMilitaryPortion, 4000);
      await fits();
    }
    await select(`${pension}-1`, "military");
    await fits();
    const saved = (await share()).filingUnit.adults[0];
    assert.equal(saved[pension], "military");
    assert.equal(saved.scMilitaryPortion, undefined);
    await select(`${pension}-1`, "");
    assert.equal((await share()).filingUnit.adults[0][pension], "unclassified");
    await select(`${pension}-1`, "ordinary");
    if (home === "US-NY") {
      await fill("nyExemptPension-1", 2000);
      await field("nyExemptPension-1").blur();
      await fill("nyDisabilityLine5-1", 0);
      await field("nyDisabilityLine5-1").blur();
      assert.equal((await share()).filingUnit.adults[0].nyExemptPension, 2000);
      await fill("nyAfterBirthday-1", 6000);
      await field("nyAfterBirthday-1").blur();
      assert.equal((await share()).filingUnit.adults[0].nyAfterBirthday, 6000);
      await select("nyPension-1", "exempt");
      assert.equal(draft().filingUnit.adults[0].nyAfterBirthday, undefined);
      assert.equal(draft().filingUnit.adults[0].nyExemptPension, undefined);
      await topic("Home");
      await level("Advanced");
      await fill("nyResidenceMonths", 6);
      await field("nyResidenceMonths").blur();
      await fill("nyRealPropertyValue", 0);
      await field("nyRealPropertyValue").blur();
      assert.equal((await share()).filingUnit.nyResidenceMonths, 6);
      assert.equal((await share()).filingUnit.nyRealPropertyValue, 0);
      await select("nyTaxableRental", "false");
      assert.equal((await share()).filingUnit.nyTaxableRental, false);
      await fits();
    }
    if (home === "US-PA") {
      await fill("paTaxablePension-1", 4000);
      await field("paTaxablePension-1").blur();
      assert.equal((await share()).filingUnit.adults[0].paTaxablePension, 4000);
      await fill("paLocalTaxablePension-1", 0);
      await field("paLocalTaxablePension-1").blur();
      assert.equal((await share()).filingUnit.adults[0].paLocalTaxablePension, 0);
      await topic("Home");
      await level("Advanced");
      await fill("householdIncomeLine13", 70000);
      await field("householdIncomeLine13").blur();
      await select("landlordPaidTaxOrPilt", "true");
      const claim = (await share()).pa1000;
      assert.equal(claim.householdIncomeLine13, 70000);
      assert.equal(claim.landlordPaidTaxOrPilt, true);
      await fits();
    }
    if (home === "US-NC") {
      await select("ncPension-1", "bailey");
      await fill("annualQualifyingPension-1", 0);
      await field("annualQualifyingPension-1").blur();
      assert.equal((await share()).filingUnit.adults[0].ncPension, undefined);
      await fill("annualQualifyingPension-1", 80000);
      await field("annualQualifyingPension-1").blur();
      assert.equal((await share()).filingUnit.adults[0].ncPension, "unclassified");
      await select("ncPension-1", "ordinary");
    }
    if (home === "US-VA") {
      await fill("vaDisabilityIncome-1", 1000);
      await field("vaDisabilityIncome-1").blur();
      assert.equal((await share()).filingUnit.adults[0].vaDisabilityIncome, 1000);
    }
    if (home === "US-WV") {
      await select("wvDisabled-1", "false");
      await select("wvSurvivor-1", "second");
      assert.equal((await share()).filingUnit.adults[0].wvSurvivor, "second");
      assert.equal((await share()).filingUnit.adults[0].wvDisabled, false);
      await topic("Home");
      await level("Advanced");
      await select("tenure", "owner");
      await fill("annualPropertyBill", 1500);
      await field("annualPropertyBill").blur();
      await fill("wvSctcTax", 200);
      await field("wvSctcTax").blur();
      assert.equal((await share()).homeOverrides.wvSctcTax, 200);
      await topic("Retirement");
      await fill("wvHeptcOtherIncome", 10000);
      await field("wvHeptcOtherIncome").blur();
      assert.equal((await share()).filingUnit.wvHeptcOtherIncome, 10000);
      await topic("Home");
      await level("Advanced");
      await fits();
      await select("tenure", "renter");
    }
    if (home === "US-DE") {
      await select("deDisabled-1", "false");
      assert.equal((await share()).filingUnit.adults[0].deDisabled, false);
    }
    if (home === "US-MD") {
      await select("mdPensionDisability", "false");
      assert.equal((await share()).filingUnit.mdPensionDisability, false);
      await fill("mdReaderExpenses-1", 5000);
      await field("mdReaderExpenses-1").blur();
      assert.equal((await share()).filingUnit.adults[0].mdReaderExpenses, 5000);
      await topic("Home");
      await level("Advanced");
      await select("mdRtcEligible", "true");
      await fill("mdRtcIncome", 44000);
      await field("mdRtcIncome").blur();
      const claim = (await share()).filingUnit;
      assert.equal(claim.mdRtcEligible, true);
      assert.equal(claim.mdRtcIncome, 44000);
      await select("tenure", "owner");
      await fill("annualPropertyBill", 1500);
      await field("annualPropertyBill").blur();
      assert.equal(await field("monthlyQualifyingRent").inputValue(), "800");
      assert.equal((await share()).filingUnit.mdRtcIncome, 44000);
      await select("subsidy", "subsidized");
      assert.equal((await share()).housingSubsidyStatus, "subsidized");
      await fits();
      await select("tenure", "renter");
      await fits();
    }
    if (home === "US-GA") {
      await select("gaRetirementDisability-1", "false");
      assert.equal((await share()).filingUnit.adults[0].gaRetirementDisability, false);
    }
    assert.equal((await heading.textContent())?.trim(), "Estimated yearly tax");
    await fits();
  }
  const kansas = structuredClone(owner);
  kansas.home = "US-KS";
  kansas.household = {};
  kansas.filingUnit.adults = [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 60000 }];
  await open(link(kansas));
  await topic("Home");
  await level("Advanced");
  const ksTip = page.locator("#us-estimate").getByRole("button", { name: "Source for owner property tax" });
  const ksGap = page.locator("#us-estimate").getByText(/ksHomestead.refundAdvance/);
  await fill("annualPropertyBill", 15);
  await ksTip.focus();
  assert.match(await page.locator("#tip").textContent(), /\$0 Kansas advance.*at most \$15/);
  await fill("annualPropertyBill", 2800);
  await ksGap.waitFor({ state: "attached" });
  const awardQuestion = page.getByRole("button", { name: /About was a 2025 Kansas property tax refund awarded/i });
  await awardQuestion.focus();
  assert.match(await page.locator("#tip").textContent(), /applied to an earlier advance.*no check/);
  await select("ksPriorYearRefundAwarded", "false");
  await ksTip.focus();
  assert.match(await page.locator("#tip").textContent(), /\$0 Kansas advance.*no 2025 refund was awarded/);
  const zero = await total();
  assert.equal((await share()).homeOverrides.ksPriorYearRefundAwarded, false);
  await select("ksPriorYearRefundAwarded", "true");
  await ksGap.waitFor({ state: "attached" });
  await fill("ksRefundAdvance", 0);
  assert.equal(await total(), zero);
  assert.equal(await ksTip.count(), 0);
  await fill("ksRefundAdvance", 800);
  const dollars = text => Number(text.replace(/[$,]/g, ""));
  assert.equal(dollars(await total()) - dollars(zero), 800);
  assert.equal((await share()).homeOverrides.ksRefundAdvance, 800);
  await fits();
  await fill("annualPropertyBill", 6000);
  await fill("ksRefundAdvance", 385);
  const netTotal = await total();
  assert.equal(netTotal, "$19,274");
  assert.equal((await share()).homeOverrides.ksRefundAdvance, 385);
  await select("relief", "false");
  assert.equal(await field("ksRefundAdvance").inputValue(), "385");
  await fill("annualPropertyBill", 6385);
  assert.equal(await total(), netTotal);
  const gross = await share();
  assert.equal(gross.homeOverrides.ksPriorYearRefundAwarded, true);
  assert.equal(gross.homeOverrides.ksRefundAdvance, 385);
  assert.equal(gross.homeOverrides.propertyReliefAlreadyIncluded, false);
  assert.equal(await total(), netTotal);
  await fill("ksRefundAdvance", 0);
  assert.equal(await total(), "$19,251");
  await fill("ksRefundAdvance", 385);
  await select("relief", "true");
  await fill("annualPropertyBill", 6000);
  assert.equal(await total(), netTotal);
  await fits();

  // K-40H line 4 follows the return even without a Kansas parcel. See p978-k40h.md.
  const comparison = structuredClone(owner);
  comparison.home = "US-IN";
  comparison.household = { homeValue: 250000 };
  Object.assign(comparison.filingUnit.adults[0], { age: 56, grossAnnualWages: 44431 });
  await open(link(comparison));
  await away("US-KS");
  await topic("Home");
  await level("Advanced");
  const receipt = "ksFederalEitcReceived";
  const missing = page.locator("#us-comparison").getByText(/ksHomestead.federalEitcReceived/);
  await missing.waitFor({ state: "attached" });
  const indiana = await total();
  await fill(receipt, 0);
  await field(receipt).blur();
  assert.equal((await share()).filingUnit.ksFederalEitcReceived, 0);
  const atLimit = dollars(await total("comparison"));
  await fill(receipt, 1);
  await field(receipt).blur();
  assert.equal(dollars(await total("comparison")) - atLimit, 35);
  assert.equal(await total(), indiana);
  await fits();
  await fill(receipt, "");
  await missing.waitFor({ state: "attached" });
  assert.equal((await share()).filingUnit.ksFederalEitcReceived, undefined);

  const legacy = structuredClone(kansas);
  legacy.seniorResidence = "launch-2026";
  legacy.homeOverrides = { home: legacy.home, year: legacy.year, ksHomestead: { federalEitcReceived: 3002 } };
  Object.assign(legacy.filingUnit.adults[0], { age: 66, grossAnnualWages: 41430, annualHealthPremium: 0 });
  await open(link(legacy));
  await topic("Home");
  await level("Advanced");
  assert.equal(await total(), "$10,671");
  for (const received of [0, 3002]) {
    await fill(receipt, "");
    await page
      .locator("#us-estimate")
      .getByText(/EITC receipts/)
      .waitFor({ state: "attached" });
    await fill(receipt, received);
    await field(receipt).blur();
    const saved = await share();
    assert.equal(saved.homeOverrides?.ksHomestead, undefined);
    assert.equal(saved.filingUnit.ksFederalEitcReceived, received);
    assert.equal(await total(), received === 0 ? "$10,636" : "$10,671");
    await fits();
  }

  const district = structuredClone(owner);
  district.home = "US-DC";
  district.household = { annualMiles: 0, annualTaxableSpending: 0 };
  Object.assign(district.filingUnit.adults[0], { age: 70, grossAnnualWages: 80050 });
  district.homeOverrides = {
    home: district.home,
    year: district.year,
    annualPropertyBill: 2550,
    dcScheduleH: { claimantAge: 69, claimantId: "owner" },
  };
  await open(link(district));
  await topic("Home");
  assert.equal(await field("dcClaimant").inputValue(), "saved");
  assert.match(await page.locator("#us-estimate").textContent(), /saved Schedule H age/);
  await select("dcClaimant", "adult:owner");
  assert.equal(await total(), "$18,933");
  assert.deepEqual((await share()).homeOverrides.dcScheduleH, { claimantId: "owner" });
  await select("dcClaimant", "");
  assert.equal((await share()).homeOverrides.dcScheduleH, undefined);
  district.homeOverrides.dcScheduleH = { claimantId: "removed", eligibleClaimantIds: ["removed"] };
  await open(link(district));
  await topic("Home");
  await select("dcClaimant", "adult:owner");
  await select("dcEligible", "adult:owner");
  assert.equal(await total(), "$18,933");
  await level("Advanced");
  await select("relief", "false");
  assert.equal(
    await page.locator('#us-estimate [data-line="property"] a').getAttribute("href"),
    "https://github.com/yuorme/tax-visualizer/issues/794",
  );
  await select("relief", "true");
  await select("dcDisabledOwner", "true");
  await select("dcDisabilityClaimants", "adult:owner");
  assert.deepEqual((await share()).homeOverrides.dcDisabilityClaimants, ["owner"]);
  await select("dcDisabledOwner", "");
  assert.equal(await field("dcDisabilityClaimants").inputValue(), "adult:owner");
  await select("dcDisabilityClaimants", "");
  await fill("dcPropertyTaxPaid", 0);
  assert.equal((await share()).homeOverrides.dcPropertyTaxPaid, 0);
  await fill("dcIncomeTaxPaid", 4000);
  assert.equal((await share()).homeOverrides.dcIncomeTaxPaid, 4000);
  await select("tenure", "renter");
  assert.equal(await field("dcPropertyTaxPaid").inputValue(), "0");
  await fill("monthlyQualifyingRent", 1200);
  await select("subsidy", "subsidized");
  await select("dcTaxableRental", "true");
  await fill("annualRentalSupplement", 100);
  await fill("finalDcRentalMonths", 6);
  await fill("priorDcOwnerMonths", 6);
  await fill("annualPropertyBill", 675);
  assert.equal(await total(), "$16,828");
  assert.equal((await share()).homeOverrides.dcScheduleH.priorDcOwnerMonths, 6);
  await fits();
  await topic("Retirement");
  await level("Advanced");
  await fill("annualQualifyingPension-1", 20000);
  await fill("dcSurvivor-1", 10000);
  assert.equal((await share()).filingUnit.adults[0].dcGovernmentSurvivorBenefits, 10000);
  await fits();
  const formerHome = structuredClone(district);
  formerHome.tenure = "renter";
  formerHome.housingSubsidyStatus = "unsubsidized";
  formerHome.homeOverrides = { home: "US-DC", year: 2026, dcIncomeTaxPaid: 0 };
  Object.assign(formerHome.household, { monthlyQualifyingRent: 1600, annualCharitableGifts: 25000 });
  await open(link(formerHome));
  await topic("Home");
  await level("Advanced");
  assert.equal(await total(), "$13,245");
  await fill("dcPropertyTaxPaid", 4000);
  assert.equal(await total(), "$12,505");
  assert.equal((await share()).homeOverrides.dcPropertyTaxPaid, 4000);
  delete formerHome.household.annualCharitableGifts;
  Object.assign(formerHome.filingUnit.adults[0], {
    age: 63,
    grossAnnualWages: 0,
    annualQualifyingPension: 50000,
    dcGovernmentSurvivorBenefits: 0,
    socialSecurityBenefits: { gross: 10000, taxable: 8500, nontaxable: 1500 },
  });
  await open(link(formerHome));
  await topic("Home");
  await level("Advanced");
  assert.equal(await total(), "$5,830");
  await select("dcDisabilityClaimants", "adult:owner");
  assert.equal(await total(), "$5,230");
  assert.deepEqual((await share()).homeOverrides.dcDisabilityClaimants, ["owner"]);
  await fits();
  const sharedRent = structuredClone(district);
  sharedRent.tenure = "renter";
  sharedRent.housingSubsidyStatus = "unsubsidized";
  sharedRent.household.monthlyQualifyingRent = 1400;
  sharedRent.filingUnit.filingStatus = "married-filing-jointly";
  sharedRent.filingUnit.adults = [70, 69].map((age, i) => ({
    ...district.filingUnit.adults[0],
    id: `payer-${i}`,
    age,
    grossAnnualWages: 25000,
  }));
  delete sharedRent.homeOverrides;
  await open(link(sharedRent));
  await topic("Home");
  await level("Advanced");
  await select("dcEligible", "all");
  await fill("monthlyQualifyingRent", 4200);
  assert.equal(await total(), "$2,788");
  await select("dcClaimant", "adult:payer-0");
  assert.match(await page.locator("#us-estimate").textContent(), /share of the final rent/);
  await select("dcClaimant", "");
  await fill("monthlyQualifyingRent", 1400);
  await fill("dcRentShare", 200);
  assert.equal(await total(), "$3,383");
  assert.deepEqual((await share()).homeOverrides.dcScheduleH.rentShare, { id: "payer-0", monthly: 200 });
  await select("dcDisabilityClaimants", "all");
  await page.selectOption("#us-filing", "single");
  await settled();
  assert.deepEqual((await share()).homeOverrides.dcDisabilityClaimants, ["payer-0"]);
  await fits();
  await open(link({ ...owner, home: "US-NE", seniorResidence: "launch-2026", household: {} }));
  await topic("Home");
  await level("Advanced");
  const ptc = field("nePtcQualifiedPaid");
  assert.equal(await ptc.inputValue(), "52");
  await page.getByRole("button", { name: "About qualifying community college property tax paid (usd)" }).focus();
  const ptcTip = await page.locator("#tip").textContent();
  assert.match(ptcTip, /Lincoln District 1.*Southeast Community College/);
  assert.match(ptcTip, /unchanged withholding and a refund received after year-end/);
  const launchTotal = await total();
  await fill("nePtcQualifiedPaid", 259);
  assert.equal((await share()).homeOverrides.nePtcQualifiedPaid, 259);
  assert.notEqual(await total(), launchTotal);
  await fits();
  const senior = structuredClone(owner);
  senior.filingUnit.adults[0].age = 70;
  senior.seniorResidence = "launch-2026";
  senior.household = {};
  await open(link(senior));
  await topic("Home");
  await level("Advanced");
  assert.equal(await field("annualPropertyBill").inputValue(), "2700");
  const billTip = page.getByRole("button", { name: "About actual annual property tax bill (usd)", exact: true });
  await billTip.focus();
  assert.match(await page.locator("#tip").textContent(), /2025.*ceiling \$900/);
  await fill("annualPropertyBill", 10);
  await select("relief", "false");
  await page.getByRole("button", { name: "About property relief included in bill", exact: true }).focus();
  assert.match(await page.locator("#tip").textContent(), /gross Texas bill of \$15 or less/);
  await fits();

  for (const [home, bill, ownerFacts, renterFacts] of [
    ["US-IL", "3000", /Cook County.*\$68,000.*60 mills.*\$3,000/, /private rental.*no ownership/i],
    ["US-IA", "1838", /March.*2024.*September.*2025.*\$1,838/, /\$45,000.*2024 and 2025/],
    [
      "US-MO",
      "2000",
      /Jackson County.*\$2,000 base-year.*code 001 at 85\.679 mills.*\$4,283\.95.*\$2,283\.95 county credit/,
      /unsubsidized.*MO-PTS.*private pensions/i,
    ],
    ["US-CO", "1502", /ten-year.*40 school mills.*35 local mills.*\$1,502.25/, /\$44,000 prior.*PTC/],
    ["US-MT", "270", /2024 federal AGI \$12,000.*80% PTAP/, /unsubsidized.*no bundled services/i],
    ["US-UT", "565", /\$30,000.*\$835 homeowner credit/, /\$12,000.*5.5%.*\$660/],
  ]) {
    await open(link({ ...senior, home }));
    await topic("Home");
    await level("Advanced");
    assert.equal(await field("annualPropertyBill").inputValue(), bill);
    await billTip.focus();
    assert.match(await page.locator("#tip").textContent(), ownerFacts);
    if (home === "US-MT")
      assert.match(await page.locator("#tip").textContent(), /within \$15.*zero refundable credit receipts/);
    if (home === "US-UT") assert.match(await page.locator("#tip").textContent(), /No qualifying 2025 rent/);
    await fill("annualPropertyBill", 10);
    await select("relief", "false");
    if (["US-IL", "US-IA", "US-MO"].includes(home)) {
      await billTip.focus();
      assert.match(await page.locator("#tip").textContent(), /entered gross bill of \$15 or less/);
    } else {
      await page.getByRole("button", { name: "About property relief included in bill", exact: true }).focus();
      assert.match(await page.locator("#tip").textContent(), /gross bill of \$15 or less/);
    }
    await open(link({ ...senior, home, tenure: "renter" }));
    await topic("Home");
    await level("Advanced");
    await page.getByRole("button", { name: "About monthly qualifying rent (usd)", exact: true }).focus();
    assert.match(await page.locator("#tip").textContent(), renterFacts);
    if (home === "US-MT")
      assert.match(await page.locator("#tip").textContent(), /within \$15.*zero refundable credit receipts/);
    await fits();
  }

  const nyOwner = structuredClone(ny);
  delete nyOwner.homeOverrides;
  const hawaii = structuredClone(nyOwner);
  hawaii.home = "US-HI";
  delete hawaii.filingUnit.adults[0].annualHealthPremium;
  await open(link(hawaii));
  await topic("Household");
  const premiumInfo = page.getByRole("button", { name: "About earner 1 annual health premium (usd)", exact: true });
  await premiumInfo.scrollIntoViewIfNeeded();
  await premiumInfo.focus();
  const tip = page.locator("#tip");
  await tip.waitFor();
  const disclosure = await tip.textContent();
  assert.match(disclosure, /level monthly wages and full-year employee-only coverage/);
  assert.match(disclosure, /1\.5% of each month's gross wages/);
  assert.match(disclosure, /part-year coverage, uneven pay or dependent coverage/);
  assert.match(disclosure, /withheld for the year.*annual health premium field under Household → Advanced/);
  assert.ok(
    await tip.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }),
    "Hawaii premium tooltip fits in the viewport",
  );
  await fits();
  await open(link(nyOwner));
  await topic("Home");
  await level("Advanced");
  await fill("annualMortgageInterest", 40000);
  assert.equal(await total(), "$24,756");
  await select("tenure", "renter");
  const switchedTotal = await total();
  assert.equal(await field("annualMortgageInterest").count(), 0);
  assert.equal(draft().household.annualMortgageInterest, undefined);
  const freshRenter = structuredClone(nyOwner);
  freshRenter.tenure = "renter";
  delete freshRenter.household.annualMortgageInterest;
  await open(link(freshRenter));
  assert.equal(await total(), "$29,263");
  assert.equal(switchedTotal, await total());

  // Defaults follow the home even when the destination has different housing, spending and driving data.
  const fromHome = structuredClone(owner);
  fromHome.household = {};
  delete fromHome.filingUnit.adults[0].annualHealthPremium;
  await open(link(fromHome));
  const ownerDefaults = await amounts("estimate");
  assert.ok(ownerDefaults.some(value => /^[\d,]+ miles\/year · Default$/.test(value)));
  assert.ok(ownerDefaults.includes("$1,672/year · Default"));
  await away("US-CA");
  assert.deepEqual(await amounts("comparison"), ownerDefaults);
  await away("US-NY");
  assert.deepEqual(await amounts("estimate"), ownerDefaults);
  assert.deepEqual(await amounts("comparison"), ownerDefaults);
  await topic("Home");
  await select("tenure", "renter");
  assert.equal(await field("subsidy").textContent(), "Unknown");
  await level("Advanced");
  assert.equal(await field("subsidy").locator("option:checked").textContent(), "Default · Unknown");
  const renterDefaults = await amounts("estimate");
  assert.ok(renterDefaults.some(value => value.endsWith("/month · Default")));
  await away("US-CA");
  assert.deepEqual(await amounts("comparison"), renterDefaults);
  await fits();
  await open(link(owner));
  await away("US-CA");
  const basicHome = await lines("estimate"),
    basicAway = await lines("comparison"),
    basicTotal = await total();
  assert.equal(await field("premium-tier").textContent(), "Single");
  await level("Advanced");
  assert.equal(await origin("combinedSalesPercent"), "Default");
  await field("combinedSalesPercent").fill("101");
  assert.match(await page.locator("#us-form-error").textContent(), /0 to 100/);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  assert.equal(await page.locator(".us-total").count(), 0);
  await fill("combinedSalesPercent", 100);
  assert.equal(draft().homeOverrides.combinedSalesPercent, 100);
  await fill("combinedSalesPercent", 5);
  await fill("countyEffectivePercentOfGross", 1);
  await fill("cityEffectivePercentOfGross", 2);
  await level("Basic");
  assert.equal(await origin("cityEffectivePercentOfGross"), "User-entered");
  await page.getByRole("button", { name: "Show city effective % of gross wages" }).click();
  assert.equal(await page.inputValue("#us-level"), "Advanced");
  assert.equal(await field("cityEffectivePercentOfGross").evaluate(el => el === document.activeElement), true);
  await topic("Home");
  assert.equal(await page.inputValue("#us-level"), "Basic");
  await level("Advanced");
  await field("annualPropertyBill").fill("");
  await field("annualPropertyBill").pressSequentially("2999.50");
  await settled();
  assert.equal(draft().homeOverrides.annualPropertyBill, 3000);
  await select("relief", "false");
  assert.equal(await total(), "$27,326");
  assert.deepEqual(await lines("estimate"), [
    "$500 at 5% · User-entered",
    "$1,000 at 1% · User-entered",
    "$2,000 at 2% · User-entered",
    "$3,000 · User-entered",
  ]);
  assert.deepEqual(await lines("comparison"), basicAway);
  await level("Basic");
  assert.equal(await total(), "$27,326");
  await fits();
  const scoped = await share();
  assert.deepEqual(scoped.homeOverrides, {
    home: "US-TX",
    year: 2026,
    combinedSalesPercent: 5,
    countyEffectivePercentOfGross: 1,
    cityEffectivePercentOfGross: 2,
    annualPropertyBill: 3000,
    propertyReliefAlreadyIncluded: false,
  });
  assert.equal(await total(), "$27,326");
  await page.selectOption("#us-home", "US-CA");
  await settled();
  assert.equal(await page.inputValue("#us-destination"), "US-TX");
  assert.equal(draft().homeOverrides, undefined);
  await page.selectOption("#us-home", "US-TX");
  await settled();
  assert.equal(draft().homeOverrides, undefined);
  assert.equal(draft().household.annualTaxableSpending, 10000);
  assert.deepEqual(await lines("estimate"), basicHome);
  assert.deepEqual(await lines("comparison"), basicAway);
  assert.equal(await total(), basicTotal);

  // NY's nonzero weighted city prefill returns to the exact Basic value after an explicit zero.
  await page.selectOption("#us-home", "US-NY");
  await settled();
  await topic("Household");
  await level("Basic");
  const cityBasic = await field("cityEffectivePercentOfGross").textContent();
  const countyBasic = await field("countyEffectivePercentOfGross").textContent();
  assert.ok(Number(cityBasic) > 0);
  await level("Advanced");
  assert.equal(await field("cityEffectivePercentOfGross").inputValue(), cityBasic);
  assert.equal(await field("countyEffectivePercentOfGross").inputValue(), countyBasic);
  assert.equal(draft().homeOverrides, undefined);
  await page.getByRole("button", { name: "About city effective % of gross wages" }).focus();
  assert.match(await page.locator("#tip").textContent(), /gross wages.*single worker earning/s);
  assert.ok(
    (await page.locator("#tip").textContent()).includes(
      `total ${Number(cityBasic) + Number(countyBasic)}% of gross wages`,
    ),
  );
  await page.keyboard.press("Escape");
  await fill("cityEffectivePercentOfGross", 0);
  assert.equal(await origin("cityEffectivePercentOfGross"), "User-entered");
  await clear("city effective % of gross wages");
  assert.equal(await field("cityEffectivePercentOfGross").inputValue(), cityBasic);
  assert.equal(await origin("cityEffectivePercentOfGross"), "Default");
  await page.selectOption("#us-home", "US-DC");
  await page.waitForFunction(() => !document.querySelector("#us-topic-cityEffectivePercentOfGross"));
  assert.equal(await field("countyEffectivePercentOfGross").count(), 0);

  await page.selectOption("#us-home", "US-PA");
  await settled();
  assert.equal(await field("paCityIncomeTaxPercentOfGross").count(), 0);
  await fill("cityEffectivePercentOfGross", 1.052);
  await fill("paCityIncomeTaxPercentOfGross", 1);
  assert.equal((await share()).homeOverrides.paCityIncomeTaxPercentOfGross, 1);
  await clear("city effective % of gross wages");
  assert.equal(await field("paCityIncomeTaxPercentOfGross").count(), 0);
  assert.equal(draft().homeOverrides, undefined);
  assert.equal(await origin("cityEffectivePercentOfGross"), "Default");

  const bristolOwner = {
    ...owner,
    home: "US-PA",
    household: { ...owner.household, annualTaxableSpending: 0, annualMortgageInterest: 36810 },
    homeOverrides: {
      home: "US-PA",
      year: 2026,
      annualPropertyBill: 5000,
      cityEffectivePercentOfGross: 0.052,
      paCityIncomeTaxPercentOfGross: 0,
    },
  };
  await open(link(bristolOwner));
  await level("Advanced");
  assert.equal(await total(), "$22,671");
  const bristolCityRate = field("cityEffectivePercentOfGross");
  await bristolCityRate.press("ControlOrMeta+a");
  await bristolCityRate.pressSequentially("0.052");
  await settled();
  assert.equal(await total(), "$22,671");
  assert.match(await page.locator('#us-estimate [data-line="city-income"]').textContent(), /^\$52 at /);
  const bristolOverrides = draft().homeOverrides;
  assert.equal(bristolOverrides.cityEffectivePercentOfGross, 0.052);
  assert.equal(bristolOverrides.paCityIncomeTaxPercentOfGross, 0);

  await open(link(family));
  await away("US-CA");
  await level("Advanced");
  await fill("annualTaxableSpending", "19999.50");
  assert.equal(await total(), "$14,133");
  assert.equal(await total("comparison"), "$16,677");
  await fill("combinedSalesPercent", 10);
  assert.equal(await total(), "$14,493");
  assert.equal(await total("comparison"), "$16,677");
  assert.equal(await field("premium-tier").textContent(), "Family");
  await clear("earner 1 annual health premium (usd)");
  await clear("earner 2 annual health premium (usd)");
  assert.equal(await field("premium-1").inputValue(), "7471");
  assert.equal(await field("premium-2").inputValue(), "0");
  await select("payer", "second");
  assert.equal(await field("premium-1").inputValue(), "0");
  assert.equal(await field("premium-2").inputValue(), "7471");
  await fill("premium-1", "100.49");
  await fill("premium-2", "200.50");
  await select("treatment-1", "after-tax");
  const afterTax = await total();
  await select("treatment-1", "section125");
  assert.notEqual(await total(), afterTax);
  await select("treatment-1", "after-tax");
  await select("treatment-2", "section125");
  await field("annualCharitableGifts").fill("-1");
  assert.match(await page.locator("#us-form-error").textContent(), /nonnegative/);
  await fill("annualCharitableGifts", "1499.50");
  await fill("annualUnreimbursedMedical", "9000.49");
  await topic("Retirement");
  await level("Advanced");
  await fill("traditional401kAnnual-1", "1999.50");
  await fill("roth401kAnnual-1", "300.49");
  await fill("traditional401kAnnual-2", "999.50");
  await fill("roth401kAnnual-2", 0);
  await topic("Home");
  await level("Advanced");
  assert.equal(await field("annualPropertyBill").count(), 0);
  await fill("monthlyQualifyingRent", "1399.50");
  await field("qualifyingRentMonths").fill("13");
  assert.match(await page.locator("#us-form-error").textContent(), /0 to 12/);
  await fill("qualifyingRentMonths", 10);
  await select("subsidy", "subsidized");
  assert.equal(await field("annualMortgageInterest").count(), 0);
  await topic("Driving");
  await level("Advanced");
  await fill("annualMiles", 12000);
  await fill("litresPer100Km", 30);
  assert.equal(await field("gallons").textContent(), "400");
  const canonical = draft().household;
  await page.selectOption("#us-units", "metric");
  await settled();
  assert.equal(await field("annualMiles").inputValue(), "19312");
  await fill("annualMiles", "16093.44");
  await fill("litresPer100Km", 8);
  assert.ok(Math.abs(draft().household.annualMiles - 10000) < 1e-8);
  await page.selectOption("#us-units", "us");
  await settled();
  assert.equal(await field("annualMiles").inputValue(), "10000");
  await fill("annualMiles", 12000);
  await fill("litresPer100Km", 0);
  await field("litresPer100Km").blur();
  assert.equal(await field("litresPer100Km").inputValue(), "∞");
  assert.equal(await field("gallons").textContent(), "0");
  await fill("litresPer100Km", 30);
  await page.selectOption("#us-units", "metric");
  await settled();
  assert.deepEqual(draft().household, canonical);
  const common = await amounts("estimate");
  assert.ok(common.includes("12,000 miles/year · User-entered"));
  assert.ok(common.includes("30 US mpg · User-entered"));
  assert.ok(common.includes("400 US gallons/year"));
  assert.deepEqual(await amounts("comparison"), common);
  const saved = await share();
  assert.deepEqual(saved.household, {
    annualTaxableSpending: 20000,
    monthlyQualifyingRent: 1400,
    qualifyingRentMonths: 10,
    annualCharitableGifts: 1500,
    annualUnreimbursedMedical: 9000,
    annualMiles: 12000,
    litresPer100Km: canonical.litresPer100Km,
  });
  assert.equal(saved.housingSubsidyStatus, "subsidized");
  assert.equal(saved.filingUnit.defaultPremiumPayerId, "second");
  assert.deepEqual(
    saved.filingUnit.adults.map(a => [
      a.annualHealthPremium,
      a.healthPremiumTreatment,
      a.traditional401kAnnual,
      a.roth401kAnnual,
    ]),
    [
      [100, "after-tax", 2000, 300],
      [201, "section125", 1000, 0],
    ],
  );
  assert.equal(await page.inputValue("#us-topic"), "Driving");
  assert.equal(await page.inputValue("#us-level"), "Advanced");
  assert.equal(await page.inputValue("#us-units"), "metric");
  assert.equal(await page.inputValue("#us-destination"), "US-CA");
  await away("US-NY");
  assert.deepEqual(await amounts("comparison"), common);
  assert.deepEqual(await amounts("estimate"), common);
  await topic("Home");
  await select("tenure", "owner");
  assert.equal(await field("monthlyQualifyingRent").count(), 0);
  await fill("annualMortgageInterest", "1200.49");
  assert.equal(draft().household.annualMortgageInterest, 1200);
  await fill("homeValue", "399999.5");
  const ownerValues = await amounts("estimate");
  assert.ok(ownerValues.includes("$400,000 · User-entered"));
  await away("US-CA");
  assert.deepEqual(await amounts("comparison"), ownerValues);
  await fill("annualPropertyBill", 0);
  assert.equal(draft().homeOverrides.annualPropertyBill, 0);
  await fill("annualPropertyBill", 1500);
  await select("relief", "true");
  await clear("actual annual property tax bill (usd)");
  assert.equal(draft().homeOverrides.annualPropertyBill, undefined);
  assert.equal(draft().homeOverrides.propertyReliefAlreadyIncluded, undefined);
  await share();
  assert.equal(draft().household.homeValue, 400000);
  await fill("annualPropertyBill", 1);
  await select("tenure", "renter");
  assert.equal(draft().homeOverrides.annualPropertyBill, undefined);
  assert.equal(await field("relief").count(), 0);
  await page.click("#switch-country");
  await page.goto(file); // Start in Canada, then reopen the US device draft.
  await page.click("#switch-country");
  await settled();
  assert.equal(draft().household.monthlyQualifyingRent, 1400);
  assert.equal(await page.inputValue("#us-topic"), "Home");
  assert.equal(await origin("monthlyQualifyingRent"), "User-entered");
  await fits();

  const joint = structuredClone(owner);
  joint.home = "US-IN";
  joint.household = {};
  joint.filingUnit = {
    ...joint.filingUnit,
    filingStatus: "married-filing-jointly",
    dependents: [],
    adults: [
      {
        id: "first",
        age: 62,
        eligibleSsn: true,
        grossAnnualWages: 40000,
        annualHealthPremium: 0,
        socialSecurityBenefits: { gross: 12000, taxable: 4925, nontaxable: 7075 },
      },
      {
        id: "second",
        age: 62,
        eligibleSsn: true,
        grossAnnualWages: 0,
        socialSecurityBenefits: { gross: 0, taxable: 0, nontaxable: 0 },
      },
    ],
  };
  await open(link(joint));
  await topic("Retirement");
  await level("Advanced");
  assert.equal(await total(), "$9,280");
  await fill("socialSecurityNontaxable-2", "-3000");
  assert.equal(await total(), "$9,217");
  assert.equal((await share()).filingUnit.adults[1].socialSecurityBenefits.nontaxable, -3000);
  await page
    .getByRole("button", { name: "About earner 2 nontaxable social security benefits (usd)", exact: true })
    .focus();
  assert.match(await page.locator("#tip").textContent(), /railroad.*Annual taxable spending/i);

  const michiganEitc = structuredClone(owner);
  michiganEitc.home = "US-MI";
  michiganEitc.filingUnit = {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 29, eligibleSsn: true, grossAnnualWages: 24000 }],
    dependents: [
      {
        id: "child-1",
        age: 3,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      },
      {
        id: "child-2",
        age: 6,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      },
    ],
  };
  michiganEitc.household = {};
  const cityLine = page.locator('#us-estimate [data-line="city-income"]');
  const cityTip = page.locator("#us-estimate").getByRole("button", { name: "Source for city income tax" });
  await open(link(michiganEitc));
  assert.equal(await cityLine.textContent(), "$36 at 0.15% · City returns · Default");
  const miTipText = await cityTip.getAttribute("data-tip");
  assert.match(miTipText, /resident schedules/i);
  assert.doesNotMatch(miTipText, /75000|p812-mi-city/);
  await fits();
  await open(link({ ...michiganEitc, homeOverrides: { home: "US-MI", year: 2026, cityEffectivePercentOfGross: 1 } }));
  assert.equal(await cityLine.textContent(), "$240 at 1% · User-entered");
  await open(
    link({ ...michiganEitc, homeOverrides: { home: "US-MI", year: 2026, cityEffectivePercentOfGross: 0.004 } }),
  );
  assert.equal(await cityLine.textContent(), "$1 at 0.004% · User-entered");

  const renter = structuredClone(owner);
  renter.home = "US-MI";
  renter.tenure = "renter";
  renter.household = {};
  const worker = renter.filingUnit.adults[0];
  Object.assign(worker, { age: 50, grossAnnualWages: 50000 });
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 500 });
  async function checkCityTip(expected) {
    await open(link(renter));
    await cityTip.click();
    const tip = page.locator("#tip");
    await tip.waitFor();
    assert.match(await tip.textContent(), expected);
    assert.equal(await tip.textContent(), await cityTip.getAttribute("data-tip"));
    assert.ok(
      await tip.evaluate(el => {
        const box = el.getBoundingClientRect();
        return (
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.top >= 0 &&
          box.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight
        );
      }),
      "City tooltip must fit the viewport without clipping",
    );
    await fits();
  }
  await checkCityTip(/^Full-year resident.*Weight filed liabilities by 2025 residents including untaxed areas/);
  worker.grossAnnualWages = 20000;
  worker.annualQualifyingPension = 5000;
  worker.iaSurvivorPensions = [
    {
      amount: 5000,
      beneficiary: "insurable-interest",
      inheritedIra: true,
      coveredPublicSafetyPlan: false,
      decedentWouldQualifyByAgeOrDisability: true,
    },
  ];
  renter.homeOverrides = { home: "US-MI", year: 2026, cityEffectivePercentOfGross: 2 };
  await checkCityTip(/^\$400\.00 on wages at 2% \(User-entered\).*\$2\.63 on retirement \(City returns\)/);
  assert.match(
    await cityLine.textContent(),
    /^\$402\.63 · \$400\.00 on wages at 2% \(User-entered\) · \$2\.63 on retirement \(City returns\)/,
  );
  renter.homeOverrides.cityEffectivePercentOfGross = 0;
  await checkCityTip(/^\$0\.00 on wages at 0% \(User-entered\) · \$2\.63 on retirement \(City returns\)/);
  assert.match(
    await cityLine.textContent(),
    /^\$2\.63 · \$0\.00 on wages at 0% \(User-entered\) · \$2\.63 on retirement \(City returns\)/,
  );
  worker.grossAnnualWages = 100000;
  renter.homeOverrides.cityEffectivePercentOfGross = 0.004;
  await checkCityTip(/^\$4\.00 on wages at 0\.004% \(User-entered\) · \$2\.63 on retirement \(City returns\)/);
  assert.match(
    await cityLine.textContent(),
    /^\$6\.63 · \$4\.00 on wages at 0\.004% \(User-entered\) · \$2\.63 on retirement \(City returns\)/,
  );
  await page.setViewportSize(viewport);

  const michigan = structuredClone(owner);
  michigan.home = "US-MI";
  Object.assign(michigan.filingUnit.adults[0], { age: 50, grossAnnualWages: 0, annualQualifyingPension: 75000 });
  await open(link(michigan));
  const cityGap = "https://github.com/yuorme/tax-visualizer/issues/821";
  assert.equal(await cityLine.locator("a").getAttribute("href"), cityGap);
  assert.match(await cityLine.textContent(), /IRA or pension/);
  assert.match(await cityTip.getAttribute("data-tip"), /resident schedules/i);
  await topic("Retirement");
  await select("miCityQualifiedPension-1", "qualified");
  assert.equal(await cityLine.textContent(), "$0 · City returns · Default");
  await topic("Household");
  await select("miCityOtherIncome", "investment");
  assert.match(await cityLine.textContent(), /interest, dividends/);
  assert.equal(await cityLine.locator("a").getAttribute("href"), cityGap);
  assert.equal((await share()).filingUnit.miCityOtherIncome, "investment");
  await fits();

  // #1090 PA-1000 rebate fields are editable for PA comparison columns from a non-PA home.
  const orToPa = defaultUsScenario();
  orToPa.home = "US-OR";
  orToPa.tenure = "renter";
  orToPa.orWbfHours = { "adult-1": "untracked-flat" };
  orToPa.filingUnit = {
    filingStatus: "single",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 30, eligibleSsn: true, grossAnnualWages: 15000, orSevereDisability: false }],
    dependents: [],
  };
  await open(link(orToPa));
  await topic("Home");
  assert.equal(await field("permanentlyDisabledUnableToWork").count(), 0);
  await away("US-PA");
  await page.locator("#us-comparison h3", { hasText: "Known yearly tax subtotal" }).waitFor();
  assert.match(await page.textContent("#us-comparison"), /pa1000\.permanentlyDisabledUnableToWork/);
  await fill("householdIncomeLine13", 15000);
  await field("householdIncomeLine13").blur();
  await fill("qualifyingRentPaid", 15948);
  await field("qualifyingRentPaid").blur();
  await select("landlordPaidTaxOrPilt", "true");
  await select("permanentlyDisabledUnableToWork", "false");
  await page.locator("#us-comparison h3", { hasText: "Estimated yearly tax" }).waitFor();
  const paWithoutRebate = await total("comparison");
  await select("permanentlyDisabledUnableToWork", "true");
  await page.locator("#us-comparison h3", { hasText: "Estimated yearly tax" }).waitFor();
  assert.notEqual(await total("comparison"), paWithoutRebate);
  const paShared = (await share()).pa1000;
  assert.deepEqual(paShared, {
    householdIncomeLine13: 15000,
    qualifyingRentPaid: 15948,
    landlordPaidTaxOrPilt: true,
    permanentlyDisabledUnableToWork: true,
  });
  await page.reload();
  await settled();
  assert.equal(await field("permanentlyDisabledUnableToWork").inputValue(), "true");
  assert.equal(await field("householdIncomeLine13").inputValue(), "15000");
  await page.getByRole("button", { name: "About pa-1000 qualifying disability" }).focus();
  assert.match(await page.locator("#tip:visible").textContent(), /permanent disability/i);
  await page.keyboard.press("Escape");
  await fits();
  await away("US-WA");
  assert.equal(await field("permanentlyDisabledUnableToWork").count(), 0);

  const region = async name => {
    await page.getByRole("radio", { name, exact: true }).check();
    await settled();
  };
  const paBar = page.locator('#us-region-plot [aria-label^="PA ·"]');
  await open(link(orToPa));
  await topic("Home");
  await region("Northeast");
  assert.equal(await page.inputValue("#us-destination"), "");
  assert.match(await paBar.getAttribute("aria-label"), /Coverage gap/);
  await select("permanentlyDisabledUnableToWork", "false");
  assert.match(await paBar.getAttribute("aria-label"), /Estimated yearly tax \$1,856/);
  // Keep an invalid entry when PA remains visible via the new home's default region.
  await field("householdIncomeLine13").fill("invalid");
  await page.selectOption("#us-home", "US-NJ");
  assert.equal(await field("householdIncomeLine13").inputValue(), "invalid");
  await region("West");
  assert.equal(await field("householdIncomeLine13").count(), 0);
  await region("Northeast");
  assert.equal(await field("householdIncomeLine13").inputValue(), "");

  const paSenior = defaultUsScenario();
  paSenior.home = "US-OR";
  paSenior.filingUnit = profiles.find(p => p.id === "single-senior-retired").filingUnit;
  await open(link(paSenior));
  await away("US-PA");
  await topic("Retirement");
  await level("Advanced");
  await select("paPension-1", "ordinary");
  await fill("paTaxablePension-1", 0);
  await topic("Home");
  await fill("householdIncomeLine13", 32000);
  await fill("qualifyingPropertyTaxPaid", 4000);
  await select("supplementalCityResident", "false");
  assert.match(await page.textContent("#us-comparison"), /annualPropertyBill/);
  await fill("paComparisonPropertyBill", 4500);
  await page.locator("#us-comparison h3", { hasText: "Estimated yearly tax" }).waitFor();
  const savedOwner = await share();
  assert.equal(savedOwner.paComparisonPropertyBill, 4500);
  assert.equal(savedOwner.pa1000.qualifyingPropertyTaxPaid, 4000);
  assert.equal(savedOwner.homeOverrides, undefined);
  assert.equal(savedOwner.seniorResidence, undefined);
  assert.equal(await field("paComparisonPropertyBill").inputValue(), "4500");
  await fits();

  // #1103 The South Central chart can ask for 538-S facts without a destination.
  const okBar = page.locator('#us-region-plot [aria-label^="OK ·"]');
  const okRenter = defaultUsScenario();
  okRenter.tenure = "renter";
  okRenter.filingUnit = profiles.find(p => p.id === "single-eitc").filingUnit;
  await open(link(okRenter));
  assert.equal(await field("okSalesClaim").count(), 0);
  await region("South Central");
  assert.equal(await page.inputValue("#us-destination"), "");
  assert.match(await okBar.getAttribute("aria-label"), /Coverage gap/);
  await select("okSalesClaim", "ordinary");
  await fill("okOtherReceipts", 0);
  await fill("okReceived-federal", 0);
  await fill("okReceived-oklahoma", 0);
  assert.match(await okBar.getAttribute("aria-label"), /Estimated yearly tax/);
  await fits();

  const okOwner = defaultUsScenario();
  okOwner.home = "US-WA";
  okOwner.filingUnit = profiles.find(p => p.id === "single-senior-working-pension").filingUnit;
  await open(link(okOwner));
  await region("South Central");
  await topic("Retirement");
  await level("Advanced");
  await fill("okExemptPension-1", 0);
  await topic("Home");
  await level("Advanced");
  await fill("annualPropertyBill", 6500);
  assert.match(await okBar.getAttribute("aria-label"), /Coverage gap/);
  const waTotal = await total();
  const okBill = "okComparisonPropertyBill";
  await field(okBill).fill("invalid");
  assert.equal(await field(okBill).getAttribute("aria-invalid"), "true");
  await region("West");
  assert.equal(await field(okBill).count(), 0);
  await region("South Central");
  assert.equal(await field(okBill).inputValue(), "");
  await fill(okBill, 4500);
  assert.equal(await total(), waTotal);
  assert.match(await okBar.getAttribute("aria-label"), /Estimated yearly tax/);
  const shared = await share();
  assert.equal(shared.homeOverrides.annualPropertyBill, 6500);
  assert.equal(shared[okBill], 4500);
  assert.equal(shared.seniorResidence, undefined);
  assert.equal(await field(okBill).inputValue(), "4500");
  await fits();
  await away("US-OK");
  const okTotal = await total("comparison");
  assert.ok((await okBar.getAttribute("aria-label")).includes(okTotal));
  await region("West");
  await fill("annualPropertyBill", 6750);
  assert.notEqual(await total(), waTotal);
  assert.equal(await total("comparison"), okTotal);
  await fill(okBill, 5000);
  assert.notEqual(await total("comparison"), okTotal);
  assert.equal(draft().homeOverrides.annualPropertyBill, 6750);
  assert.equal(draft()[okBill], 5000);
  await fits();
  await select("tenure", "renter");
  assert.equal(await field(okBill).count(), 0);
  assert.equal(draft()[okBill], undefined);

  // #1105 A post-freeze bill can complete NM from the West chart alone.
  const nmOwner = defaultUsScenario();
  nmOwner.home = "US-TX";
  nmOwner.filingUnit = profiles.find(p => p.id === "mfj-senior-working").filingUnit;
  const nmBill = "nmComparisonPropertyBill";
  const nmBar = page.locator('#us-region-plot [aria-label^="NM ·"]');
  await open(link(nmOwner));
  await topic("Home");
  await region("West");
  assert.match(await nmBar.getAttribute("aria-label"), /Coverage gap/);
  await field(nmBill).fill("invalid");
  assert.equal(await field(nmBill).getAttribute("aria-invalid"), "true");
  await region("South Central");
  assert.equal(await field(nmBill).count(), 0);
  await region("West");
  assert.equal(await field(nmBill).inputValue(), "");
  await fill(nmBill, 1600);
  assert.match(await nmBar.getAttribute("aria-label"), /Estimated yearly tax/);
  const nmSaved = await share();
  assert.equal(nmSaved[nmBill], 1600);
  assert.equal(nmSaved.seniorResidence, undefined);
  assert.equal(nmSaved.homeOverrides, undefined);
  await away("US-NM");
  const nmTotal = await total("comparison");
  assert.ok((await nmBar.getAttribute("aria-label")).includes(nmTotal));
  await level("Advanced");
  await region("South Central");
  await fill("annualPropertyBill", 6500);
  assert.equal(await total("comparison"), nmTotal);
  await fill(nmBill, "");
  assert.match(await page.textContent("#us-comparison"), /annualPropertyBill/);
  await fill(nmBill, 1850);
  assert.notEqual(await total("comparison"), nmTotal);
  await fits();
  await select("tenure", "renter");
  assert.equal(draft()[nmBill], undefined);
  assert.equal(await field(nmBill).count(), 0);

  // A working-age comparison bill is before PIT-RC line 18c (p1105.md).
  const nmWorker = defaultUsScenario();
  nmWorker.home = "US-NJ";
  nmWorker.filingUnit = profiles.find(p => p.id === "single-eitc").filingUnit;
  await open(link(nmWorker));
  await topic("Home");
  await level("Advanced");
  await region("West");
  await fill("nmPitRcIncome", 0);
  await select("nmRebateCounty", "Santa Fe");
  await fill(nmBill, 1600);
  assert.match(await nmBar.getAttribute("aria-label"), /\$2,165/);
  await share();
  assert.equal(await field("nmRebateCounty").inputValue(), "Santa Fe");
  await away("US-NM");
  assert.equal(await total("comparison"), "$2,165");
  await select("nmRebateCounty", "Taos");
  assert.equal(await total("comparison"), "$2,515");
  await select("nmRebateCounty", "");
  assert.equal(await total("comparison"), "$2,338");
  await fits();

  // #1108 The WA levy exemption and TX ceiling are already on these bills.
  const billOwner = defaultUsScenario();
  billOwner.home = "US-NV";
  billOwner.filingUnit.adults[0].age = 70;
  billOwner.household = { annualTaxableSpending: 0, annualMiles: 0 };
  await open(link(billOwner));
  await topic("Home");
  await region("West");
  await fill("waComparisonPropertyBill", 720);
  assert.match(await page.locator('#us-region-plot [aria-label^="WA ·"]').getAttribute("aria-label"), /\$720/);
  await away("US-TX");
  await fill("txComparisonPropertyBill", 2700);
  await region("Midwest");
  assert.equal(await field("waComparisonPropertyBill").count(), 0);
  assert.equal(await field("txComparisonPropertyBill").inputValue(), "2700");
  await region("West");
  assert.equal(await field("waComparisonPropertyBill").inputValue(), "720");
  assert.equal(await total("comparison"), "$2,700");
  await fits();
  const savedBills = await share();
  assert.equal(savedBills.waComparisonPropertyBill, 720);
  assert.equal(savedBills.txComparisonPropertyBill, 2700);
  await page.selectOption("#us-home", "US-WA");
  await settled();
  assert.equal(draft().waComparisonPropertyBill, undefined);
  assert.equal(await total("comparison"), "$2,700");
  await select("tenure", "renter");
  assert.equal(draft().txComparisonPropertyBill, undefined);
  await fits();

  // State return credits use the net tax, independently of the selected destination.
  await open(link(billOwner));
  await topic("Home");
  await region("Northeast");
  await level("Advanced");
  await fill("maAdditionalIncome", 10700);
  await fill("maAssessedValue", 300000);
  await fill("maWaterSewer", 1001);
  await fill("maComparisonPropertyBill", 2000);
  await select("riPropertyClaim", "eligible");
  await fill("riAdditionalIncome", 10000);
  await select("riAdditionalMember", "false");
  await fill("riComparisonPropertyBill", 1000);
  await fits();
  const savedCredits = await share();
  assert.equal(savedCredits.maComparisonPropertyBill, 2000);
  assert.equal(savedCredits.riComparisonPropertyBill, 1000);
  await away("US-MA");
  assert.equal(await total("comparison"), "$499");
  await away("US-RI");
  assert.equal(await total("comparison"), "$400");
  await fits();

  const launch = structuredClone(billOwner);
  launch.seniorResidence = "launch-2026";
  Object.assign(launch.filingUnit.adults[0], { grossAnnualWages: 40000, annualHealthPremium: 0 });
  await open(link(launch));
  await topic("Home");
  await region("Northeast");
  await level("Advanced");
  const selected = id => field(id).locator("option:checked").textContent();
  assert.equal(await selected("riAdditionalMember"), "Default · No");
  assert.equal(await selected("meDisabledVeteran"), "Default · No");
  await fill("riComparisonPropertyBill", 1200);
  assert.equal(await selected("riAdditionalMember"), "Default · Unknown");
  assert.equal(await selected("meDisabledVeteran"), "Default · No");

  // #1113 Only part of these bills qualifies. The field needs its bill and leaves with it.
  const meBar = page.locator('#us-region-plot [aria-label^="ME ·"]');
  assert.equal(await field("meEligiblePropertyTax").count(), 0);
  await fill("meComparisonPropertyBill", 3300);
  assert.equal(await field("meEligiblePropertyTax").getAttribute("placeholder"), "3300");
  assert.equal(await selected("meDisabledVeteran"), "Default · Unknown");
  assert.match(await meBar.getAttribute("aria-label"), /Coverage gap/);
  await select("meDisabledVeteran", "false");
  assert.match(await meBar.getAttribute("aria-label"), /\$7,500/);
  await fill("meEligiblePropertyTax", 2300);
  assert.match(await meBar.getAttribute("aria-label"), /\$8,500/);
  await away("US-IL");
  assert.equal(await field("ilEligiblePropertyTax").count(), 0);
  await fill("ilComparisonPropertyBill", 3300);
  assert.equal(await field("ilEligiblePropertyTax").getAttribute("placeholder"), "3300");
  assert.equal(await total("comparison"), "$9,638");
  await fill("ilEligiblePropertyTax", 2300);
  assert.equal(await total("comparison"), "$9,688");
  await fits();
  const savedShares = await share();
  assert.equal(savedShares.filingUnit.meEligiblePropertyTax, 2300);
  assert.equal(savedShares.filingUnit.ilEligiblePropertyTax, 2300);
  // Clearing restores the launch bill and its full credit.
  await fill("ilComparisonPropertyBill", "");
  assert.equal(await field("ilEligiblePropertyTax").count(), 0);
  assert.equal(await total("comparison"), "$9,353");
  await away("US-ME");
  assert.equal(await total("comparison"), "$8,500");
  await fill("meComparisonPropertyBill", "");
  assert.equal(await total("comparison"), "$7,500");
  const cleared = (await share()).filingUnit;
  assert.equal(cleared.meEligiblePropertyTax, undefined);
  assert.equal(cleared.ilEligiblePropertyTax, undefined);
  await fits();

  if (
    page.viewportSize().width !== 375 ||
    !(await page.evaluate(() => matchMedia("(prefers-color-scheme: light)").matches))
  )
    return;
  for (const [code, chart, partial, full] of [
    ["ME", "Northeast", "$8,500", "$7,500"],
    ["IL", "Midwest", "$9,688", "$9,638"],
  ]) {
    const key = `${code.toLowerCase()}EligiblePropertyTax`;
    const state = `US-${code}`;
    for (const home of [state, "US-NV"]) {
      const local = home === state;
      const bill = local ? "annualPropertyBill" : `${code.toLowerCase()}ComparisonPropertyBill`;
      const expectedTotal = async expected => {
        if (local) assert.equal(await total(), expected);
        const bar = page.locator(`#us-region-plot [aria-label^="${code} ·"]`);
        assert.ok((await bar.getAttribute("aria-label")).includes(expected));
      };
      const verify = async (amount, expected) => {
        await settled();
        const saved = draft();
        assert.equal(local ? saved.homeOverrides.annualPropertyBill : saved[bill], 3300);
        assert.equal(saved.filingUnit[key], amount);
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us")).scenario);
        assert.deepEqual(saved, (({ country, year, ...rest }) => rest)(stored));
        assert.equal(await field(key).inputValue(), String(amount ?? ""));
        await expectedTotal(expected);
        await fits();
      };
      await open(link({ ...launch, home, filingUnit: { ...launch.filingUnit, meDisabledVeteran: false } }));
      await topic("Home");
      await region(chart);
      await level("Advanced");
      assert.equal(await field(key).count(), 0);
      await fill(bill, 3300);
      await verify(undefined, full);
      await fill(key, 2300);
      await verify(2300, partial);
      // Reverse the order by editing the qualifying amount before replacing an existing bill.
      await fill(bill, 1800);
      await fill(key, 0);
      await fill(key, 2300);
      await fill(bill, 3300);
      await verify(2300, partial);
      await share();
      await verify(2300, partial);
      await page.reload();
      await verify(2300, partial);
      await page.goto("about:blank");
      await page.goBack();
      await verify(2300, partial);

      // A rejected amount must never attach to a replacement parcel.
      await field(key).fill("oops");
      await fill(bill, "");
      assert.equal(await field(key).count(), 0);
      await fill(bill, 3300);
      await verify(undefined, full);
      await fill(key, 2300);
      await page.fill("#us-wages-1", "");
      if (local) {
        await field("tenure").selectOption("renter");
        await field("tenure").selectOption("owner");
      } else {
        await field(bill).fill("");
        await page.getByRole("radio", { name: "West", exact: true }).check();
      }
      await page.fill("#us-wages-1", "40000");
      await settled();
      if (!local) await region(chart);
      assert.equal(await field(key).count(), 0);
      await fill(bill, 3300);
      await verify(undefined, full);
      await fill(key, 2300);
      await field(key).fill("oops");
      await page.selectOption("#us-home", local ? "US-NV" : state);
      await settled();
      assert.equal(draft().filingUnit[key], undefined);
      await page.selectOption("#us-home", home);
      await settled();
      await region(chart);
      await fill(bill, 3300);
      await share();
      await verify(undefined, full);
    }
  }
}

// Optional two-build replay. US_BASE_HTML points to an independent build of main.
// Use the same edits on both pages, including the invalid intermediate states.
async function compareUnrelatedEdits(page, baseline, html) {
  let seed = 1113;
  const pick = values => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return values[Math.floor((seed / 2 ** 32) * values.length)];
  };
  const pages = [baseline, page];
  const states = ["US-ME", "US-IL", "US-MA", "US-RI", "US-TX", "US-ID", "US-HI", "US-NM", "US-NV"];
  const snapshot = async p => {
    await p.waitForFunction(() => !document.querySelector("#us-estimate")?.textContent.includes("Calculating"));
    return p.evaluate(() => ({
      hash: location.hash,
      stored: localStorage.getItem("taxcmp-us"),
      blocked: document.querySelector("#copy-link").disabled,
      totals: Array.from(document.querySelectorAll(".us-total"), el => el.textContent),
      chart: Array.from(document.querySelectorAll("#us-region-plot button"), el => el.getAttribute("aria-label")),
    }));
  };
  let edits = 0;
  for (const profile of profiles) {
    for (const tenure of profile.tenures) {
      const s = profileScenario(profile, tenure, pick(states));
      const url = link(s);
      await Promise.all(
        pages.map(async (p, i) => {
          await p.goto("about:blank");
          await p.goto(i ? url : pathToFileURL(html).href + new URL(url).hash);
          await p.locator("#us-estimate .us-total").waitFor();
        }),
      );
      const history = [profile.id, tenure, s.home];
      for (let i = 0; i < 20; i++) {
        const actions = await baseline.evaluate(() => {
          const controls = Array.from(
            document.querySelectorAll(
              "#us-form input, #us-form select, #us-topic, #us-level, #us-destination, #us-topic-fields input, #us-topic-tenure, #us-region-chart input[type=radio]",
            ),
          );
          return controls
            .filter(el => !el.disabled && !/property|eligibleTax|meDeferredTax/i.test(el.id))
            .map(el => [
              el.id,
              el.type,
              Array.from(el.options ?? [])
                .filter(o => !o.disabled)
                .map(o => o.value),
            ])
            .filter(([id]) => id);
        });
        const [id, type, options] = pick(actions);
        const amount = pick([0, 1, 5, 12, 13, 35, 70, 1200, 40000, 60000]);
        const edit =
          i === 4
            ? ["us-wages-1", "text", ""]
            : i === 8
              ? ["us-wages-1", "text", "55000"]
              : [id, type, options.length ? pick(options) : String(/age|months|count/i.test(id) ? amount % 6 : amount)];
        history.push(edit);
        await Promise.all(
          pages.map(p =>
            p.evaluate(([name, kind, value]) => {
              const el = document.getElementById(name);
              if (kind === "checkbox" || kind === "radio") return el.click();
              el.value = value;
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
            }, edit),
          ),
        );
        const [before, after] = await Promise.all(pages.map(snapshot));
        assert.deepEqual(after, before, JSON.stringify(history));
        edits++;
      }
    }
  }
  console.log(`Matched main after ${edits} non-property edits (seed 1113).`);
}

// Property bills and the answers tied to them, edited while other fields are blank or refused (#1113).
// Pass a page holding an independent build of main to compare every other answer, message and total with it.
const answers = {
  maEligiblePropertyTax: "MA",
  riEligibleTax: "RI",
  meDeferredTax: "ME",
  meEligiblePropertyTax: "ME",
  ilEligiblePropertyTax: "IL",
};
const states = ["MA", "RI", "ME", "IL"];
// Main has no such fields.
const added = [
  "meComparisonPropertyBill",
  "ilComparisonPropertyBill",
  "meEligiblePropertyTax",
  "ilEligiblePropertyTax",
];
const comparison = state => `${state.toLowerCase()}ComparisonPropertyBill`;
const billField = (state, home) => (home === `US-${state}` ? "annualPropertyBill" : comparison(state));
const copy = value => JSON.parse(JSON.stringify(value));

function billHousehold(home, wages, unit = {}, bill = undefined) {
  const local = states.includes(home.slice(3));
  return {
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    ...(bill && local && { homeOverrides: { home, year: 2026, annualPropertyBill: bill } }),
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [
        {
          id: "adult-1",
          age: 70,
          eligibleSsn: true,
          grossAnnualWages: wages,
          annualHealthPremium: 0,
          traditional401kAnnual: 0,
        },
      ],
      dependents: [],
      maAdditionalIncome: 10700,
      maAssessedValue: 300000,
      maWaterSewer: 0,
      riPropertyClaim: "eligible",
      riAdditionalIncome: 10000,
      riAdditionalMember: false,
      meDisabledVeteran: false,
      ...unit,
    },
  };
}

// Press real keys. A refused amount such as 2,500 passes through 2, which is an answer by itself.
async function typeKeys(page, id, text) {
  await page.locator(`#us-topic-${id}`).focus();
  await page.keyboard.press("ControlOrMeta+A");
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press("Delete");
}
async function openBills(page, file, scenario, region) {
  const topics = { topic: "Home", advanced: ["Home"], units: "us", region };
  const query = {
    s: "1",
    country: "US",
    year: "2026",
    draft: JSON.stringify(scenario),
    topics: JSON.stringify(topics),
  };
  await page.goto("about:blank");
  await page.goto(`${file}#${new URLSearchParams(query)}`);
  await page.locator("#us-estimate .us-total").waitFor();
}
const showRegion = (page, id) => page.locator(`#us-region-chart input[value="${id}"]`).evaluate(el => el.click());
async function readPage(page) {
  await page.waitForFunction(
    () =>
      document.querySelector("#copy-link").disabled ||
      !document.querySelector("#us-estimate").textContent.includes("Calculating"),
  );
  const { link, ...seen } = await page.evaluate(() => ({
    link: new URLSearchParams(location.hash.slice(1)).get("draft"),
    saved: JSON.parse(localStorage.getItem("taxcmp-us")).scenario,
    blocked: document.querySelector("#copy-link").disabled,
    locked: document.querySelector("#us-destination").disabled,
    invalid: Array.from(document.querySelectorAll("[aria-invalid=true]"), el => el.id.replace("us-topic-", "")),
    totals: Array.from(document.querySelectorAll(".us-total"), el => el.textContent),
    chart: Array.from(document.querySelectorAll("#us-region-plot button"), el => el.getAttribute("aria-label")),
  }));
  const { country, year, ...draft } = seen.saved;
  assert.deepEqual(JSON.parse(link), draft, "the link matches device storage");
  return seen;
}

/** The reviewed sequences, with totals worked in p1113.md. */
async function reviewedBillEdits(page, file) {
  const bar = async (code, amount) => {
    await readPage(page);
    const label = await page.locator(`#us-region-plot [aria-label^="${code} ·"]`).getAttribute("aria-label");
    assert.ok(label.includes(amount), `${label} includes ${amount}`);
  };
  for (const [code, region, share, whole, before, after] of [
    ["ME", "northeast", 2300, "4600", "$8,500", "$8,500"],
    ["IL", "midwest", 1000, "5000", "$9,753", "$11,253"],
  ]) {
    const key = `${code.toLowerCase()}EligiblePropertyTax`;
    const start = { ...billHousehold("US-NV", 40000, { [key]: share }), [comparison(code)]: 3300 };
    // Refused text cannot bring back a share that left with its bill.
    await openBills(page, file, start, region);
    await bar(code, before);
    await page.fill("#us-wages-1", "");
    await typeKeys(page, comparison(code), "");
    assert.equal(await page.inputValue(`#us-topic-${key}`), "");
    await typeKeys(page, comparison(code), whole);
    if (await page.locator(`#us-topic-${key}`).count()) await typeKeys(page, key, "1,500");
    await showRegion(page, "west");
    await page.fill("#us-wages-1", "40000");
    await showRegion(page, region);
    await bar(code, after);
    assert.equal((await readPage(page)).saved.filingUnit[key], undefined);
    // Nor does its first digit replace the saved one.
    await openBills(page, file, start, region);
    await typeKeys(page, key, "2,500");
    assert.ok((await readPage(page)).blocked);
    await showRegion(page, "west");
    assert.equal((await readPage(page)).blocked, false);
    await showRegion(page, region);
    await bar(code, before);
    assert.equal((await readPage(page)).saved.filingUnit[key], share);
  }
  // An answer given against the estimate after its bill was removed belongs to the next bill too.
  for (const [code, wages, key, whole, expected] of [
    ["MA", "0", "maEligiblePropertyTax", "5000", "$5,000"],
    ["RI", "0", "riEligibleTax", "1800", "$1,700"],
    ["ME", "40000", "meDeferredTax", "1600", "$7,000"],
  ]) {
    await openBills(page, file, billHousehold(`US-${code}`, Number(wages), {}, 3300), "west");
    await page.fill("#us-wages-1", "");
    await typeKeys(page, "annualPropertyBill", "");
    await typeKeys(page, key, "500");
    await page.fill("#us-wages-1", wages);
    await readPage(page);
    await typeKeys(page, "annualPropertyBill", whole);
    const { saved, totals } = await readPage(page);
    assert.equal(saved.filingUnit[key], 500);
    assert.equal(totals[0], expected);
  }
  // Typing a bill and deleting it before leaving the field adds nothing, so it removes nothing.
  await openBills(page, file, billHousehold("US-ME", 40000, { meDeferredTax: 500 }), "west");
  await page.fill("#us-wages-1", "");
  await typeKeys(page, "annualPropertyBill", "1600");
  await typeKeys(page, "annualPropertyBill", "");
  await page.fill("#us-wages-1", "40000");
  assert.equal((await readPage(page)).saved.filingUnit.meDeferredTax, 500);
  // Refused text falls back to the last finished amount, even one typed in the same visit with the same digits.
  await typeKeys(page, "meDeferredTax", "1200");
  await typeKeys(page, "meDeferredTax", "1200-");
  assert.equal((await readPage(page)).saved.filingUnit.meDeferredTax, 1200);
  await typeKeys(page, "meDeferredTax", "");
  await typeKeys(page, "meDeferredTax", "2,500");
  assert.equal((await readPage(page)).saved.filingUnit.meDeferredTax, undefined);
  // It leaves with its bill.
  await typeKeys(page, "annualPropertyBill", "1600");
  await page.keyboard.press("Tab");
  assert.ok((await readPage(page)).blocked);
  await typeKeys(page, "annualPropertyBill", "");
  assert.equal((await readPage(page)).blocked, false);
  await typeKeys(page, "meDeferredTax", "500");
  // Renting drops an answer even when there was no bill to remove and the switch back comes first.
  await page.fill("#us-wages-1", "");
  await page.locator("#us-topic-tenure").selectOption("renter");
  await page.locator("#us-topic-tenure").selectOption("owner");
  await page.fill("#us-wages-1", "40000");
  assert.equal((await readPage(page)).saved.filingUnit.meDeferredTax, undefined);
  // Leaving for Canada before the household is complete returns to the last complete one.
  await openBills(page, file, billHousehold("US-ME", 40000, { meDeferredTax: 500 }, 1600), "west");
  await page.fill("#us-wages-1", "");
  await typeKeys(page, "annualPropertyBill", "");
  await page.click("#switch-country");
  await page.click("#switch-country");
  assert.equal((await readPage(page)).totals[0], "$7,000");
  // An unsaved bill keeps the topic controls in place until a move drops it.
  await page.fill("#us-wages-1", "");
  await typeKeys(page, "annualPropertyBill", "1800");
  assert.ok(await page.isDisabled("#us-topic"));
  await page.selectOption("#us-home", "US-NV");
  assert.equal(await page.isDisabled("#us-topic"), false);
  // A hidden chart keeps its fields until the household is complete, including the one about to be used.
  await openBills(page, file, billHousehold("US-NV", 40000), "northeast");
  await page.fill("#us-wages-1", "");
  await showRegion(page, "west");
  await typeKeys(page, "maComparisonPropertyBill", "2500");
  await typeKeys(page, "maEligiblePropertyTax", "1800");
  await page.fill("#us-wages-1", "40000");
  assert.equal((await readPage(page)).saved.filingUnit.maEligiblePropertyTax, 1800);
  // The old share leaves even when its field is hidden before the household is complete again.
  await openBills(page, file, billHousehold("US-MA", 0, { maEligiblePropertyTax: 0 }, 3300), "west");
  await page.fill("#us-wages-1", "");
  await typeKeys(page, "annualPropertyBill", "");
  await typeKeys(page, "annualPropertyBill", "5000");
  await page.fill("#us-age-1", "35");
  await page.fill("#us-wages-1", "0");
  await readPage(page);
  await page.fill("#us-age-1", "70");
  assert.equal((await readPage(page)).totals[0], "$2,110");
}

const property = s => ({
  home: s.home,
  tenure: s.tenure,
  bills: Object.fromEntries(
    states.map(st => [st, s.home === `US-${st}` ? s.homeOverrides?.annualPropertyBill : s[comparison(st)]]),
  ),
  answers: Object.fromEntries(Object.keys(answers).map(key => [key, s.filingUnit[key]])),
});
function otherAnswers(s) {
  const rest = copy(s);
  for (const state of states) delete rest[comparison(state)];
  for (const key of Object.keys(answers)) delete rest.filingUnit[key];
  if (states.includes(s.home.slice(3))) delete rest.homeOverrides;
  return rest;
}

/** Compare random edits with these rules, and everything else with main. */
async function randomBillEdits(page, file, main) {
  let seed = 1113;
  const pick = values => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return values[Math.floor((seed / 2 ** 32) * values.length)];
  };
  let steps = 0;
  let compared = 0;
  for (let run = 0; run < (main ? 60 : 6); run++) {
    const start = billHousehold(
      pick(["US-NV", "US-NV", "US-TX", "US-MA", "US-RI", "US-ME", "US-IL"]),
      pick([0, 40000]),
    );
    const region = pick(["northeast", "midwest"]);
    // Stop driving main once the two builds hold different unfinished text.
    let comparable = !!main;
    const each = act => Promise.all((comparable ? [page, main.page] : [page]).map(act));
    await each((p, i) => openBills(p, i ? main.file : file, start, region));
    const model = copy(property(start));
    let saved = copy(model);
    let wages = String(start.filingUnit.adults[0].grossAnnualWages);
    let unfinishedHere = false; // Main could not receive an edit, or still holds one that a move already saved here.
    const history = [start.home, region];
    // Losing the bill loses its answers. So does moving out of or into its state, or renting.
    const retire = state => {
      delete model.bills[state];
      for (const [key, owner] of Object.entries(answers)) if (owner === state) delete model.answers[key];
    };
    for (let step = 0; step < 20; step++) {
      const edit = pick(["bill", "bill", "bill", "answer", "answer", "answer", "wages", "region", "home", "other"]);
      if (edit === "bill" || edit === "answer") {
        const [offered, onMain = offered] = await each(p =>
          p.locator("#us-topic-fields input:enabled").evaluateAll(els => els.map(el => el.id.replace("us-topic-", ""))),
        );
        const bills = states.map(state => billField(state, model.home));
        const ids = (edit === "bill" ? bills : Object.keys(answers)).filter(
          id => offered.includes(id) && (added.includes(id) || onMain.includes(id)),
        );
        if (!ids.length) continue;
        const id = pick(ids);
        const text = pick(["", "", "0", "500", "1800", "4600", "2,500", "18x", "-4", "1800-"]);
        history.push([id, text]);
        const enter = async p => {
          await typeKeys(p, id, text);
          await p.keyboard.press("Tab");
        };
        if (added.includes(id)) unfinishedHere = true;
        await (added.includes(id) ? enter(page) : each(enter));
        if (/^\d*$/.test(text)) {
          const amount = text ? Number(text) : undefined;
          if (edit === "answer") model.answers[id] = amount;
          else if (text) model.bills[states[bills.indexOf(id)]] = amount;
          // Clearing refused text from a blank bill removes nothing.
          else if (model.bills[states[bills.indexOf(id)]] !== undefined) retire(states[bills.indexOf(id)]);
        }
      } else if (edit === "wages") {
        wages = wages ? "" : pick(["0", "40000"]);
        history.push([edit, wages]);
        await each(p => p.fill("#us-wages-1", wages));
      } else if (edit === "region") {
        const id = pick(["west", "midwest", "northeast"]);
        history.push([edit, id]);
        await each(p => showRegion(p, id));
      } else if (edit === "home") {
        const home = pick(["US-NV", "US-TX", "US-MA", "US-RI", "US-ME", "US-IL"]);
        history.push([edit, home]);
        await each(p => p.selectOption("#us-home", home));
        if (home === model.home) continue;
        unfinishedHere = true;
        for (const code of [model.home.slice(3), home.slice(3)]) retire(code);
        model.home = home;
      } else {
        const action = pick(["35", "70", "owner", "renter", "reload", "share", "back", "canada"]);
        history.push(action);
        if (action === "35" || action === "70") await each(p => p.fill("#us-age-1", action));
        else if (action === "owner" || action === "renter") {
          await each(p => p.locator("#us-topic-tenure").selectOption(action));
          model.tenure = action;
          if (action === "renter") for (const state of states) retire(state);
        } else {
          // The browser itself refills unfinished text on Back, so leave only from a complete household.
          const complete = (await each(readPage)).every(seen => !seen.blocked);
          await each(async p => {
            const url = p.url();
            if (action === "canada") {
              await p.click("#switch-country");
              return p.click("#switch-country");
            }
            if (action === "reload" || !complete) return p.reload();
            await p.goto("about:blank");
            await (action === "share" ? p.goto(url) : p.goBack());
          });
          await each(p => p.locator("#us-estimate .us-total").waitFor());
          Object.assign(model, copy(saved));
          wages = await page.inputValue("#us-wages-1");
        }
      }
      steps++;
      const trail = JSON.stringify(history);
      const [here, there] = await each(readPage);
      const got = copy(property(here.saved));
      // Once the household is complete, renters have no bill and a qualifying share needs one.
      const next = copy(model.tenure === "renter" ? { ...model, bills: {}, answers: {} } : model);
      for (const state of ["ME", "IL"])
        if (next.bills[state] === undefined) delete next.answers[`${state.toLowerCase()}EligiblePropertyTax`];
      if (!here.blocked || isDeepStrictEqual(got, next)) {
        saved = next;
        Object.assign(model, copy(next));
      }
      assert.deepEqual(got, saved, trail);
      if (!comparable) continue;
      if (here.blocked !== there.blocked) {
        // Main lacks four of the fields. It also keeps refused text after its bill is gone.
        if (here.blocked)
          assert.ok(
            here.invalid.some(id => added.includes(id)),
            trail,
          );
        comparable = false;
      }
      if (!comparable) continue;
      if (here.blocked) {
        if (!unfinishedHere) assert.equal(here.locked, there.locked, trail);
        continue;
      }
      unfinishedHere = false;
      assert.deepEqual(otherAnswers(here.saved), otherAnswers(there.saved), trail);
      const sameProperty = isDeepStrictEqual(got, copy(property(there.saved)));
      if (!sameProperty || added.some(id => (here.saved[id] ?? here.saved.filingUnit[id]) !== undefined)) continue;
      assert.deepEqual([here.totals, here.chart], [there.totals, there.chart], trail);
      compared++;
    }
  }
  console.log(`Property edits: ${steps} random steps${main ? `, ${compared} equal to main` : ""}.`);
}

async function exerciseBills(page, file, main) {
  await reviewedBillEdits(page, file);
  await randomBillEdits(page, file, main);
}

const contexts = topicContextsFor(process.argv.slice(2));
const browser = await chromium.launch();
try {
  for (const { width, colorScheme } of contexts) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, offline: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    if (width === 375 && colorScheme === "light") {
      const html = process.env.US_BASE_HTML;
      const base = html && (await browser.newPage({ viewport: page.viewportSize(), colorScheme, offline: true }));
      base?.on("pageerror", e => errors.push(e.message));
      if (base) await compareUnrelatedEdits(page, base, html);
      await exerciseBills(page, file, base && { page: base, file: pathToFileURL(html).href });
      await base?.close();
    }
    await exercise(page);
    await exerciseDcCare(page);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(`US topic edits and Schedule ELC passed offline in ${contexts.length} contexts.`);
} finally {
  await browser.close();
}
