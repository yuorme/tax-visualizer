// Exercise the public, offline editor and share action. Independent amounts are documented in p9c.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { topicContextsFor } from "../../../scripts/e2e-shards.ts";
import {
  assumptions,
  awayTotal,
  breakdown,
  card,
  cardsByTopic,
  dcTotal,
  finishEdits,
  homeTotal,
  more,
  observeDc,
  settled,
} from "../../e2e/helpers/finish-edits.mjs";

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
  const row = id => page.locator(".us-topic-row", { has: field(id) });
  const tipFor = id => row(id).locator(".info");
  const currentCard = () => page.locator("#us-cards [aria-expanded=true]").getAttribute("data-card");
  const section = async id => {
    if (await field(id).isVisible()) return;
    if (
      /^(premium|payer|treatment|traditional401k|roth401k|annualMortgage|annualUnreimbursed|annualCharitable)/.test(id)
    )
      await card(page, "deductions");
    else if (/^(annualTaxableSpending|combinedSalesPercent|annualMiles|litresPer100Km)/.test(id))
      await card(page, "spending");
    else if (
      /^(tenure|monthlyQualifyingRent|homeValue|countyEffective|cityEffective|paCity|annualPropertyBill|relief|qualifyingRentMonths|subsidy)/.test(
        id,
      )
    )
      await card(page, "home");
    else await more(page);
  };
  const field = id => page.locator(`#us-topic-${id}`);
  const origin = id => field(`${id}-origin`).textContent();
  const hash = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  const draft = () => JSON.parse(hash().get("draft"));
  const settled = () => page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
  const topic = async name => {
    await card(page, cardsByTopic[name]);
    await settled();
  };
  const level = async name => {
    await more(page, name === "Advanced");
    await settled();
  };
  const away = async code => {
    await page.selectOption("#us-destination", code);
    await settled();
  };
  const total = (where = "estimate") => page.textContent(where === "estimate" ? homeTotal : awayTotal);
  const lines = where =>
    page.locator(`#us-local-${where === "estimate" ? "home" : "away"} [data-line]`).allTextContents();
  const amounts = where =>
    page.locator(`#us-local-${where === "estimate" ? "home" : "away"} dl:last-child dd`).allTextContents();
  const open = async url => {
    await page.goto("about:blank");
    await page.goto(url);
    await breakdown(page);
    await more(page);
  };
  const fill = async (id, value) => {
    await section(id);
    await field(id).fill(String(value));
    await settled();
  };
  const select = async (id, value) => {
    await section(id);
    await field(id).selectOption(value);
    await settled();
  };
  const clear = async name => {
    await row(name).locator("button.linkbtn").click();
    await settled();
  };
  async function share() {
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
    await page.click("#copy-link");
    const saved = await page.inputValue("#share-url");
    assert.equal(saved, page.url());
    const before = draft(),
      view = hash().get("topics");
    const selected = await currentCard();
    await open(saved);
    await card(page, selected);
    assert.deepEqual(draft(), before);
    assert.equal(hash().get("topics"), view);
    return before;
  }
  async function fits() {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Viewport overflow");
  }
  // Oregon WBF totals and coverage from docs/verification/2026/us/p1015.md, plus $3.5798 of city tax (p1203-or.md).
  for (const [tenure, mixed, tracked] of [
    ["owner", "$20,333", "$20,325"],
    ["renter", "$16,274", "$16,266"],
  ]) {
    const scenario = profileScenario(oregonFamily, tenure, "US-OR");
    delete scenario.orWbfHours;
    await open(link(scenario));
    const chart = page.locator('#us-region-plot [data-state="US-OR"]');

    const full = tenure === "owner" ? "$20,341" : "$16,282";
    const assumption = page.locator('#us-local-home [aria-label="Source for oregon wbf"]');
    const assumed = async (amount, earners) => {
      assert.match(await total(), /^−?\$[\d,]+$/);
      assert.equal(await total(), amount);
      assert.ok((await chart.getAttribute("aria-label")).includes(amount));
      assert.match(await page.locator("#us-local-home").textContent(), /Full-time assumed/);
      assert.ok((await page.locator("#us-local-home").textContent()).includes(`Full-time assumed for ${earners}`));
      for (const attribute of ["aria-label", "data-tip"])
        assert.ok((await chart.getAttribute(attribute)).includes(`Full-time work assumed for ${earners}`));
      await assumption.click();
      const tip = await page.locator("#tip").textContent();
      assert.match(tip, /Oregon DCBS.*Workers’ Benefit Fund/);
      assert.equal(tip.includes("hours each"), earners.includes(" and "));
      assert.ok((await page.locator("#tip").textContent()).includes(`assumed for ${earners} (2,080 hours`));
      await fits();
      await page.keyboard.press("Escape");
    };
    await assumed(full, "earner 1 and earner 2");
    assert.equal(await field("orWbfHours-1").inputValue(), "");
    assert.equal(await origin("orWbfHours-1"), "Assumed");
    for (const [name, pattern] of [
      ["reporting", /untracked work paid weekly or biweekly/],
      ["annual assessable hours", /Blank assumes full-time.*overtime.*paid travel.*Exclude leave.*standby/],
    ]) {
      await tipFor(name === "reporting" ? "orWbfMethod-1" : "orWbfHours-1").click();
      const tip = page.locator("#tip");
      await tip.waitFor();
      assert.match(await tip.textContent(), pattern);
      assert.match(await tip.textContent(), /DCBS form 4999, pp. 4–5/);
      await fits();
      await page.keyboard.press("Escape");
    }
    await fill("orWbfHours-1", 1200);
    await assumed(mixed, "earner 2");
    await fill("orWbfHours-2", 1200);
    assert.equal(await assumption.count(), 0);
    assert.match(await total(), /^−?\$[\d,]+$/);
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
    await breakdown(page);
    await more(page);
    assert.deepEqual(draft().orWbfHours, { "adult-1": 0, "adult-2": "untracked-flat" });
    assert.equal(await field("orWbfHours-1").inputValue(), "0");
    assert.equal(await origin("orWbfHours-1"), "User-entered");
    assert.equal(await total(), tenure === "owner" ? "$20,322" : "$16,263");
    await clear("orWbfHours-1");
    await assumed(full, "earner 1");
    await select("orWbfMethod-2", "");
    await assumed(full, "earner 1 and earner 2");
    assert.equal(draft().orWbfHours, undefined);
    await fill("orWbfHours-1", 1200);
    await page.fill("#us-wages-2", "0");
    await settled();
    assert.equal(await field("orWbfMethod-2").count(), 0);
    assert.match(await total(), /^−?\$[\d,]+$/);
    await fits();
  }
  const toOregon = profileScenario(oregonFamily, "owner", "US-OK", "US-OR");
  delete toOregon.orWbfHours;
  await open(link(toOregon));
  await away("US-OR");
  const beforeOregon = await total();
  const oregonColumn = page.locator("#us-local-away");
  assert.equal(await total("comparison"), "$18,403");
  assert.match(await oregonColumn.textContent(), /Full-time assumed/);
  assert.doesNotMatch(await page.locator("#us-local-home").textContent(), /Full-time assumed/);
  await fill("orWbfHours-2", 0);
  assert.equal(await total("comparison"), "$18,384");
  assert.equal(await origin("orWbfHours-2"), "User-entered");
  await select("orWbfMethod-1", "untracked-flat");
  assert.doesNotMatch(await oregonColumn.textContent(), /Full-time assumed/);
  await clear("orWbfHours-2");
  assert.equal(await total("comparison"), "$18,403");
  assert.match(await oregonColumn.textContent(), /Full-time assumed/);
  assert.equal(await total(), beforeOregon);
  await fits();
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

    assert.match(await total(), /^−?\$[\d,]+$/);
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
    assert.match(await total(), /^−?\$[\d,]+$/);
    await fits();
  }
  const kansas = structuredClone(owner);
  kansas.home = "US-KS";
  kansas.household = {};
  kansas.filingUnit.adults = [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 60000 }];
  await open(link(kansas));
  await topic("Home");
  await level("Advanced");
  const ksTip = page.locator("#us-local-home").getByRole("button", { name: "Source for owner property tax" });
  const assumed = async (where, amount, id, answer) => {
    assert.equal(await total(where), amount);
    const term = page.locator(`#us-assumed-list button[data-control="us-topic-${id}"]`);
    assert.ok((await term.getAttribute("aria-label")).endsWith(` ${answer}`), id);
  };
  const noAdvance = () => assumed("estimate", "$15,823", "ksRefundAdvance", "$0");
  await fill("annualPropertyBill", 15);
  await ksTip.focus();
  assert.match(await page.locator("#tip").textContent(), /\$0 Kansas advance.*at most \$15/);
  await fill("annualPropertyBill", 2800);
  await noAdvance();
  const awardQuestion = tipFor("ksPriorYearRefundAwarded");
  await awardQuestion.focus();
  assert.match(await page.locator("#tip").textContent(), /applied to an earlier advance.*no check/);
  await select("ksPriorYearRefundAwarded", "false");
  await ksTip.focus();
  assert.match(await page.locator("#tip").textContent(), /\$0 Kansas advance.*no 2025 refund was awarded/);
  const zero = await total();
  assert.equal(zero, "$15,823");
  assert.equal((await share()).homeOverrides.ksPriorYearRefundAwarded, false);
  await select("ksPriorYearRefundAwarded", "true");
  await noAdvance();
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
  const ksReceipt = "ksFederalEitcReceived";
  await assumed("comparison", "$12,411", ksReceipt, "$0");
  const indiana = await total();
  await fill(receipt, 0);
  await field(receipt).blur();
  assert.equal((await share()).filingUnit.ksFederalEitcReceived, 0);
  const atLimit = dollars(await total("comparison"));
  assert.equal(atLimit, 12411);
  await fill(receipt, 1);
  await field(receipt).blur();
  assert.equal(dollars(await total("comparison")) - atLimit, 35);
  assert.equal(await total(), indiana);
  await fits();
  await fill(receipt, "");
  await assumed("comparison", "$12,411", ksReceipt, "$0");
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
    await assumed("estimate", "$10,636", ksReceipt, "$0");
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
  assert.match(await page.locator("#us-local-home").textContent(), /saved Schedule H age/);
  await select("dcClaimant", "adult:owner");
  assert.equal(await dcTotal(page), "$18,933");
  assert.deepEqual((await share()).homeOverrides.dcScheduleH, { claimantId: "owner" });
  await select("dcClaimant", "");
  assert.equal((await share()).homeOverrides.dcScheduleH, undefined);
  district.homeOverrides.dcScheduleH = { claimantId: "removed", eligibleClaimantIds: ["removed"] };
  await open(link(district));
  await topic("Home");
  await select("dcClaimant", "adult:owner");
  await select("dcEligible", "adult:owner");
  assert.equal(await dcTotal(page), "$18,933");
  await level("Advanced");
  await select("relief", "false");
  assert.equal(
    await page.locator('#us-local-home [data-line="property"] a').getAttribute("href"),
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
  assert.equal(await dcTotal(page), "$16,828");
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
  assert.equal(await dcTotal(page), "$13,245");
  await fill("dcPropertyTaxPaid", 4000);
  assert.equal(await dcTotal(page), "$12,505");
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
  assert.equal(await dcTotal(page), "$5,830");
  await select("dcDisabilityClaimants", "adult:owner");
  assert.equal(await dcTotal(page), "$5,230");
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
  assert.equal(await dcTotal(page), "$2,788");
  await select("dcClaimant", "adult:payer-0");
  assert.match(await page.locator("#us-local-home").textContent(), /share of the final rent/);
  await select("dcClaimant", "");
  await fill("monthlyQualifyingRent", 1400);
  await fill("dcRentShare", 200);
  assert.equal(await dcTotal(page), "$3,383");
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
  await tipFor("nePtcQualifiedPaid").focus();
  const ptcTip = await page.locator("#tip").textContent();
  assert.match(ptcTip, /Lincoln District 1.*Southeast Community College/);
  assert.match(ptcTip, /state income tax paid before refundable credits, as with ordinary withholding/);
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
  assert.equal(await field("annualPropertyBill").inputValue(), "2,700");
  const billTip = tipFor("annualPropertyBill");
  await billTip.focus();
  assert.match(await page.locator("#tip").textContent(), /2025.*ceiling \$900/);
  await fill("annualPropertyBill", 10);
  await select("relief", "false");
  await tipFor("relief").focus();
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
    assert.equal(await field("annualPropertyBill").inputValue(), Number(bill).toLocaleString("en-US"));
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
      await tipFor("relief").focus();
      assert.match(await page.locator("#tip").textContent(), /gross bill of \$15 or less/);
    }
    await open(link({ ...senior, home, tenure: "renter" }));
    await topic("Home");
    await level("Advanced");
    await tipFor("monthlyQualifyingRent").focus();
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
  await card(page, "deductions");
  const premiumInfo = tipFor("premium-1");
  await premiumInfo.scrollIntoViewIfNeeded();
  await premiumInfo.focus();
  const tip = page.locator("#tip");
  await tip.waitFor();
  const disclosure = await tip.textContent();
  assert.match(disclosure, /level monthly wages and full-year employee-only coverage/);
  assert.match(disclosure, /1\.5% of each month's gross wages/);
  assert.match(disclosure, /part-year coverage, uneven pay or dependent coverage/);
  assert.match(disclosure, /withheld for the year.*health premium box under Deductions/);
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
  assert.equal(await total(), "$24,354");
  await select("tenure", "renter");
  const switchedTotal = await total();
  assert.equal(await field("annualMortgageInterest").count(), 0);
  assert.equal(draft().household.annualMortgageInterest, undefined);
  const freshRenter = structuredClone(nyOwner);
  freshRenter.tenure = "renter";
  delete freshRenter.household.annualMortgageInterest;
  await open(link(freshRenter));
  assert.equal(await total(), "$29,354");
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
  assert.equal(await field("subsidy").inputValue(), "");
  await level("Advanced");
  assert.equal(await field("subsidy").locator("option:checked").textContent(), "Not answered");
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
  await card(page, "deductions");
  assert.equal(await field("premium-tier").textContent(), "Single");
  await level("Advanced");
  await card(page, "spending");
  assert.equal(await origin("combinedSalesPercent"), "Assumed");
  await field("combinedSalesPercent").fill("101");
  assert.match(await page.locator("#us-form-error").textContent(), /0 to 100/);
  assert.equal(await page.locator("#us-unfinished").count(), 1);
  assert.equal(await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").count(), 1);
  await fill("combinedSalesPercent", 100);
  assert.equal(draft().homeOverrides.combinedSalesPercent, 100);
  await fill("combinedSalesPercent", 5);
  await fill("countyEffectivePercentOfGross", 1);
  await fill("cityEffectivePercentOfGross", 2);
  await level("Basic");
  assert.equal(await origin("cityEffectivePercentOfGross"), "User-entered");
  await more(page);
  await field("cityEffectivePercentOfGross").focus();
  assert.equal(await field("cityEffectivePercentOfGross").evaluate(el => el === document.activeElement), true);
  await topic("Home");
  assert.equal(await currentCard(), "home");
  await level("Advanced");
  await field("annualPropertyBill").typeOnly("");
  await field("annualPropertyBill").pressSequentially("2999.50");
  await field("annualPropertyBill").blur();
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

  // The NY estimate is a bill. Clearing a zero override restores that bill and an empty input.
  await page.selectOption("#us-home", "US-NY");
  await settled();
  await topic("Home");
  const nyCity = field("cityEffectivePercentOfGross");
  const bill = await nyCity.getAttribute("placeholder");
  assert.match(bill, /^Estimated tax \$[1-9]/);
  await level("Advanced");
  assert.equal(await nyCity.inputValue(), "");
  assert.equal(await nyCity.getAttribute("placeholder"), bill);
  await fill("cityEffectivePercentOfGross", 0);
  assert.equal(await origin("cityEffectivePercentOfGross"), "User-entered");
  await clear("cityEffectivePercentOfGross");
  assert.equal(await nyCity.inputValue(), "");
  assert.equal(await nyCity.getAttribute("placeholder"), bill);
  assert.equal(await origin("cityEffectivePercentOfGross"), "Assumed");

  // Missouri still uses a nonzero weighted city percentage as its prefill.
  await page.selectOption("#us-home", "US-MO");
  await settled();
  await level("Basic");
  await card(page, "home");
  const cityBasic = await field("cityEffectivePercentOfGross").inputValue();
  const countyBasic = await field("countyEffectivePercentOfGross").inputValue();
  assert.ok(Number(cityBasic) > 0);
  await level("Advanced");
  assert.equal(await field("cityEffectivePercentOfGross").inputValue(), cityBasic);
  assert.equal(await field("countyEffectivePercentOfGross").inputValue(), countyBasic);
  assert.equal(draft().homeOverrides, undefined);
  assert.equal(await page.locator("#tip").isHidden(), true);
  const cityInfo = tipFor("cityEffectivePercentOfGross");
  const countyInfo = tipFor("countyEffectivePercentOfGross");
  const checkMoCityTip = async () => {
    const text = await page.locator("#tip:visible").textContent();
    assert.match(text, /gross wages.*single worker earning/s);
    assert.ok(text.includes(`total ${Number(cityBasic) + Number(countyBasic)}% of gross wages`));
  };
  await cityInfo.focus();
  await checkMoCityTip();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await checkMoCityTip();
  await countyInfo.dispatchEvent("pointerout", { pointerType: "mouse", bubbles: true });
  await countyInfo.dispatchEvent("focusout", { bubbles: true });
  await checkMoCityTip();
  const slideUnderMouse = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await cityInfo.scrollIntoViewIfNeeded();
    const box = await cityInfo.boundingBox();
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    const moved = await page.evaluate(() => {
      const before = scrollY;
      scrollBy(0, before >= 40 ? -40 : 40);
      return scrollY - before;
    });
    assert.notEqual(moved, 0);
    await page.mouse.move(cx, cy);
    await page.evaluate(dy => scrollBy(0, -dy), moved);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await cityInfo.evaluate(el => el.matches(":hover")), true);
    assert.equal(await page.locator("#tip").isHidden(), true);
    return [cx, cy];
  };
  let [cx, cy] = await slideUnderMouse();
  await cityInfo.dispatchEvent("pointermove", { pointerType: "mouse", clientX: cx, clientY: cy, bubbles: true });
  assert.equal(await page.locator("#tip").isHidden(), true);
  await cityInfo.focus();
  await checkMoCityTip();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#tip").isHidden(), true);
  await page.mouse.move(cx + 1, cy);
  assert.equal(await page.locator("#tip").isHidden(), true);
  [cx, cy] = await slideUnderMouse();
  await page.mouse.click(cx, cy);
  await checkMoCityTip();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#tip").isHidden(), true);
  await page.mouse.move(cx + 1, cy);
  assert.equal(await page.locator("#tip").isHidden(), true);
  // Leaving the icon or the window and re-entering reopens the tooltip, including at the same coordinates.
  await cityInfo.dispatchEvent("pointerout", { pointerType: "mouse", bubbles: true });
  await page.mouse.move(cx + 1, cy);
  await checkMoCityTip();
  await page.mouse.move(0, 0);
  assert.equal(await page.locator("#tip").isHidden(), true);
  await cityInfo.hover();
  await checkMoCityTip();
  await page.keyboard.press("Escape");
  await fill("cityEffectivePercentOfGross", 0);
  assert.equal(await origin("cityEffectivePercentOfGross"), "User-entered");
  await clear("cityEffectivePercentOfGross");
  assert.equal(await field("cityEffectivePercentOfGross").inputValue(), cityBasic);
  assert.equal(await origin("cityEffectivePercentOfGross"), "Assumed");
  await page.selectOption("#us-home", "US-DC");
  await page.waitForFunction(() => !document.querySelector("#us-topic-cityEffectivePercentOfGross"));
  assert.equal(await field("countyEffectivePercentOfGross").count(), 0);

  await page.selectOption("#us-home", "US-PA");
  await settled();
  assert.equal(await field("paCityIncomeTaxPercentOfGross").count(), 0);
  await fill("cityEffectivePercentOfGross", 1.052);
  await fill("paCityIncomeTaxPercentOfGross", 1);
  assert.equal((await share()).homeOverrides.paCityIncomeTaxPercentOfGross, 1);
  await clear("cityEffectivePercentOfGross");
  assert.equal(await field("paCityIncomeTaxPercentOfGross").count(), 0);
  assert.equal(draft().homeOverrides, undefined);
  assert.equal(await origin("cityEffectivePercentOfGross"), "Assumed");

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
  await topic("Home");
  await level("Advanced");
  assert.equal(await total(), "$22,671");
  const bristolCityRate = field("cityEffectivePercentOfGross");
  await bristolCityRate.press("ControlOrMeta+a");
  await bristolCityRate.pressSequentially("0.052");
  await bristolCityRate.blur();
  await settled();
  assert.equal(await total(), "$22,671");
  assert.match(await page.locator('#us-local-home [data-line="city-income"]').textContent(), /^\$52 at /);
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
  await card(page, "deductions");
  assert.equal(await field("premium-tier").textContent(), "Family");
  await clear("premium-1");
  await clear("premium-2");
  assert.equal(await field("premium-1").inputValue(), "7,471");
  assert.equal(await field("premium-2").inputValue(), "0");
  await select("payer", "second");
  assert.equal(await field("premium-1").inputValue(), "0");
  assert.equal(await field("premium-2").inputValue(), "7,471");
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
  assert.equal(await field("gallons").textContent(), "400 gallons a year");
  const canonical = draft().household;
  // A metric link still opens on the same household, with miles and mpg in the card.
  const metric = hash();
  metric.set(
    "topics",
    JSON.stringify({ ...JSON.parse(metric.get("topics")), topic: "Driving", advanced: ["Driving"], units: "metric" }),
  );
  await open(`${file}#${metric}`);
  assert.equal(await currentCard(), "spending");
  assert.equal(await field("annualMiles").inputValue(), "12,000");
  assert.equal(await field("litresPer100Km").inputValue(), "30");
  await fill("annualMiles", 10000);
  assert.ok(Math.abs(draft().household.annualMiles - 10000) < 1e-8);
  await fill("annualMiles", 12000);
  await fill("litresPer100Km", 0);
  await field("litresPer100Km").blur();
  assert.equal(await field("litresPer100Km").inputValue(), "∞");
  assert.equal(await field("gallons").textContent(), "0 gallons a year");
  await fill("litresPer100Km", 30);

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
  assert.equal(await currentCard(), "spending");
  assert.equal(JSON.parse(hash().get("topics")).units, "us");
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
  await clear("annualPropertyBill");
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
  assert.equal(await currentCard(), "home");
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
  await tipFor("socialSecurityNontaxable-2").focus();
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
  const cityLine = page.locator('#us-local-home [data-line="city-income"]');
  const cityTip = page.locator("#us-local-home").getByRole("button", { name: "Source for city income tax" });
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
  await assumed("estimate", "$12,883", "miCityQualifiedPension-1", "Ordinary employer retirement benefit");
  await assumed("estimate", "$12,883", "miPension-1", "Ordinary private pension");
  assert.equal(await cityLine.textContent(), "$0 · City returns · Default");
  // State taxability does not classify the city distribution. The ordinary
  // city exemption keeps the same zero as an explicit qualified pension.
  await topic("Retirement");
  await select("miPension-1", "taxable");
  const cityGap = "https://github.com/yuorme/tax-visualizer/issues/821";
  await assumed("estimate", "$15,757", "miCityQualifiedPension-1", "Ordinary employer retirement benefit");
  assert.equal(await page.locator('#us-assumed-list [data-control="us-topic-miPension-1"]').count(), 0);
  assert.equal(await cityLine.textContent(), "$0 · City returns · Default");
  assert.equal(draft().filingUnit.adults[0].miPension, "taxable");
  assert.equal(draft().filingUnit.adults[0].miCityQualifiedPension, undefined);
  assert.match(await cityTip.getAttribute("data-tip"), /resident schedules/i);
  await select("miCityQualifiedPension-1", "qualified");
  assert.equal(await total(), "$15,757");
  assert.equal(await page.locator('#us-assumed-list [data-control="us-topic-miCityQualifiedPension-1"]').count(), 0);
  assert.equal(draft().filingUnit.adults[0].miCityQualifiedPension, true);
  assert.equal(await cityLine.textContent(), "$0 · City returns · Default");
  await select("miPension-1", "ordinary");
  assert.equal(await total(), "$12,883");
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
  await assumed("comparison", "$1,856", "permanentlyDisabledUnableToWork", "No");
  await fill("householdIncomeLine13", 15000);
  await field("householdIncomeLine13").blur();
  await fill("qualifyingRentPaid", 15948);
  await field("qualifyingRentPaid").blur();
  await select("landlordPaidTaxOrPilt", "true");
  await select("permanentlyDisabledUnableToWork", "false");
  assert.match(await page.textContent(awayTotal), /^−?\$[\d,]+$/);
  const paWithoutRebate = await total("comparison");
  assert.equal(paWithoutRebate, "$1,856");
  await select("permanentlyDisabledUnableToWork", "true");
  assert.match(await page.textContent(awayTotal), /^−?\$[\d,]+$/);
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
  await topic("Home");
  assert.equal(await field("permanentlyDisabledUnableToWork").inputValue(), "true");
  assert.equal(await field("householdIncomeLine13").inputValue(), "15,000");
  await tipFor("permanentlyDisabledUnableToWork").focus();
  assert.match(await page.locator("#tip:visible").textContent(), /permanent disability/i);
  await page.keyboard.press("Escape");
  await fits();
  await away("US-WA");
  assert.equal(await field("permanentlyDisabledUnableToWork").count(), 0);

  const compareBar = async state => {
    await page.click('[data-view="states"]');
    await page.locator(`#us-region-plot [data-state="${state}"]`).click();
    await settled();
    assert.equal(await page.inputValue("#us-destination"), state);
  };
  const paBar = page.locator('#us-region-plot [data-state="US-PA"]');
  await open(link(orToPa));
  await topic("Home");
  await compareBar("US-PA");
  assert.match(
    await paBar.getAttribute("aria-label"),
    /\$1,856 a year.*No assumed\. Change “PA-1000 qualifying disability” under Home/,
  );
  await select("permanentlyDisabledUnableToWork", "false");
  assert.match(await paBar.getAttribute("aria-label"), /\$1,856 a year/);
  // A move and a new region wait for an invalid entry, so it can't be lost or applied elsewhere.
  await field("householdIncomeLine13").fill("invalid");
  assert.equal(await page.locator("#us-home").isDisabled(), true);
  assert.equal(await page.locator("#us-region-plot [data-state=US-NM]").isDisabled(), true);
  assert.equal(await field("householdIncomeLine13").inputValue(), "invalid");
  await page.click("#us-undo");
  assert.equal(await field("householdIncomeLine13").inputValue(), "");
  await page.selectOption("#us-home", "US-NJ");
  await compareBar("US-NM");
  assert.equal(await field("householdIncomeLine13").count(), 0);
  await compareBar("US-PA");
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
  // #1227 supplies the $3,000 PA bill. The separate $4,000 line 14 still determines the rebate.
  assert.equal(await total("comparison"), "$3,587");
  assert.match(await paBar.getAttribute("data-tip"), /Typical home for a senior owner assumed/);
  assert.match(
    await page.locator('#us-assumed-list section[data-state="Pennsylvania"]').textContent(),
    /Property tax bill/,
  );
  await fill("paComparisonPropertyBill", 4500);
  assert.match(await page.textContent(awayTotal), /^−?\$[\d,]+$/);
  assert.equal(await total("comparison"), "$5,087");
  const savedOwner = await share();
  assert.equal(savedOwner.paComparisonPropertyBill, 4500);
  assert.equal(savedOwner.pa1000.qualifyingPropertyTaxPaid, 4000);
  assert.equal(savedOwner.homeOverrides, undefined);
  assert.equal(savedOwner.seniorResidence, undefined);
  assert.equal(await field("paComparisonPropertyBill").inputValue(), "4,500");
  await fits();

  // #1103 The South Central chart can ask for 538-S facts without a destination.
  const okBar = page.locator('#us-region-plot [data-state="US-OK"]');
  const okRenter = defaultUsScenario();
  okRenter.tenure = "renter";
  okRenter.filingUnit = profiles.find(p => p.id === "single-eitc").filingUnit;
  await open(link(okRenter));
  assert.equal(await field("okSalesClaim").count(), 0);
  await compareBar("US-OK");
  const okLabel = await okBar.getAttribute("aria-label");
  assert.match(okLabel, /\$1,224 a year/);
  assert.match(okLabel, /Ordinary claim assumed\. Change “Oklahoma 538-S eligibility” under Household/);
  for (const label of ["Federal EITC received", "Oklahoma EITC received", "Oklahoma other receipts"])
    assert.ok(okLabel.includes(`$0 assumed. Change “${label} (USD)” under Household`), okLabel);
  await select("okSalesClaim", "ordinary");
  await fill("okOtherReceipts", 0);
  await fill("okReceived-federal", 0);
  await fill("okReceived-oklahoma", 0);
  assert.match(await okBar.getAttribute("aria-label"), /\$1,224 a year/);
  await fits();

  const okOwner = defaultUsScenario();
  okOwner.home = "US-WA";
  okOwner.filingUnit = profiles.find(p => p.id === "single-senior-working-pension").filingUnit;
  await open(link(okOwner));
  await compareBar("US-OK");
  await topic("Retirement");
  await level("Advanced");
  await fill("okExemptPension-1", 0);
  await topic("Home");
  await level("Advanced");
  await fill("annualPropertyBill", 6500);
  // #1227 supplies the senior parcel until the visitor replaces its bill.
  assert.match(await okBar.getAttribute("aria-label"), /\$[\d,]+ a year/);
  assert.match(await okBar.getAttribute("data-tip"), /Typical home for a senior owner assumed/);
  const waTotal = await total();
  const okBill = "okComparisonPropertyBill";
  const okBillDefault = await field(okBill).inputValue();
  assert.match(okBillDefault, /^[\d,]+$/);
  await field(okBill).fill("invalid");
  assert.equal(await field(okBill).getAttribute("aria-invalid"), "true");
  await page.click("#us-undo");
  await compareBar("US-NM");
  assert.equal(await field(okBill).count(), 0);
  await compareBar("US-OK");
  assert.equal(await field(okBill).inputValue(), okBillDefault);
  assert.equal(await origin(okBill), "Assumed");
  assert.equal(draft()[okBill], undefined);
  await fill(okBill, 4500);
  assert.doesNotMatch((await okBar.getAttribute("data-tip")) ?? "", /Typical home/);
  assert.equal(await total(), waTotal);
  assert.match(await okBar.getAttribute("aria-label"), /\$[\d,]+ a year/);
  const shared = await share();
  assert.equal(shared.homeOverrides.annualPropertyBill, 6500);
  assert.equal(shared[okBill], 4500);
  assert.equal(shared.seniorResidence, undefined);
  assert.equal(await field(okBill).inputValue(), "4,500");
  await fits();
  await away("US-OK");
  const okTotal = await total("comparison");
  assert.ok((await okBar.getAttribute("aria-label")).includes(okTotal));
  await page.locator('#us-region-plot [data-state="US-NM"]').focus();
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

  // #1105 and #1227 The post-freeze bill replaces the same $1,600 estimate on the West chart.
  const nmOwner = defaultUsScenario();
  nmOwner.home = "US-TX";
  nmOwner.filingUnit = profiles.find(p => p.id === "mfj-senior-working").filingUnit;
  const nmBill = "nmComparisonPropertyBill";
  const nmBar = page.locator('#us-region-plot [data-state="US-NM"]');
  await open(link(nmOwner));
  await topic("Home");
  await compareBar("US-NM");
  const nmEstimate = await nmBar.getAttribute("aria-label");
  assert.match(nmEstimate, /\$[\d,]+ a year/);
  assert.match(await nmBar.getAttribute("data-tip"), /Typical home for a senior owner assumed/);
  const nmBillDefault = await field(nmBill).inputValue();
  assert.match(nmBillDefault, /^[\d,]+$/);
  await field(nmBill).fill("invalid");
  assert.equal(await field(nmBill).getAttribute("aria-invalid"), "true");
  await page.click("#us-undo");
  await compareBar("US-OK");
  assert.equal(await field(nmBill).count(), 0);
  await compareBar("US-NM");
  assert.equal(await field(nmBill).inputValue(), nmBillDefault);
  assert.equal(await origin(nmBill), "Assumed");
  assert.equal(draft()[nmBill], undefined);
  await fill(nmBill, 1600);
  const annualAmount = label => label.match(/−?\$[\d,]+ a year/)[0];
  assert.equal(annualAmount(await nmBar.getAttribute("aria-label")), annualAmount(nmEstimate));
  assert.match(await nmBar.getAttribute("aria-label"), /\$[\d,]+ a year/);
  assert.doesNotMatch((await nmBar.getAttribute("data-tip")) ?? "", /Typical home/);
  const nmSaved = await share();
  assert.equal(nmSaved[nmBill], 1600);
  assert.equal(nmSaved.seniorResidence, undefined);
  assert.equal(nmSaved.homeOverrides, undefined);
  await away("US-NM");
  const nmTotal = await total("comparison");
  assert.ok((await nmBar.getAttribute("aria-label")).includes(nmTotal));
  await level("Advanced");
  await okBar.focus();
  await fill("annualPropertyBill", 6500);
  assert.equal(await total("comparison"), nmTotal);
  await fill(nmBill, "");
  assert.equal(await total("comparison"), nmTotal);
  assert.match(await nmBar.getAttribute("data-tip"), /Typical home for a senior owner assumed/);
  assert.match(
    await page.locator('#us-assumed-list section[data-state="New Mexico"]').textContent(),
    /Property tax bill/,
  );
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
  await compareBar("US-NM");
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
  await compareBar("US-WA");
  await fill("waComparisonPropertyBill", 720);
  assert.match(await page.locator('#us-region-plot [data-state="US-WA"]').getAttribute("aria-label"), /\$720/);
  await away("US-TX");
  await fill("txComparisonPropertyBill", 2700);
  assert.equal(await page.inputValue("#us-destination"), "US-TX");
  assert.equal(await field("waComparisonPropertyBill").count(), 0);
  assert.equal(await field("txComparisonPropertyBill").inputValue(), "2,700");
  await compareBar("US-WA");
  assert.equal(await field("waComparisonPropertyBill").inputValue(), "720");
  await away("US-TX");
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
  await compareBar("US-MA");
  await level("Advanced");
  await fill("maAdditionalIncome", 10700);
  await fill("maAssessedValue", 300000);
  await fill("maWaterSewer", 1001);
  await fill("maComparisonPropertyBill", 2000);
  await away("US-RI");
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
  await compareBar("US-RI");
  await level("Advanced");
  const selected = id => field(id).locator("option:checked").textContent();
  assert.equal(await selected("riAdditionalMember"), "Assumed: No");
  await fill("riComparisonPropertyBill", 1200);
  assert.equal(await selected("riAdditionalMember"), "Not answered");
  await fits();
}

// #1113. Keep the credit basis, the cash bill and the visitor's device draft separate.
function billOwner(code, wages = 40000, bill, answers = {}) {
  const s = defaultUsScenario();
  s.home = `US-${code}`;
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  Object.assign(s.filingUnit.adults[0], { age: 70, grossAnnualWages: wages, annualHealthPremium: 0 });
  Object.assign(s.filingUnit, answers);
  if (bill !== undefined) s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill };
  return s;
}

async function openBills(page, s, destination, html = file) {
  const topics = { topic: "Home", advanced: ["Home"], units: "us", destination: `US-${destination}` };
  await page.goto("about:blank");
  await page.goto(`${html}${new URL(link(s)).hash}&topics=${encodeURIComponent(JSON.stringify(topics))}`);
  await settled(page);
}

async function readPage(page) {
  await settled(page);
  const { draft, device, ...seen } = await page.evaluate(() => {
    const input = id => document.getElementById(id);
    return {
      draft: JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")),
      device: JSON.parse(localStorage.getItem("taxcmp-us"))?.scenario,
      totals: [input("us-home-total").textContent, input("us-away-total").textContent],
      locked: input("us-home").disabled,
      unfinished: input("us-unfinished")?.textContent,
      cleared: input("us-cleared")?.textContent,
      fields: Object.fromEntries(
        Array.from(document.querySelectorAll("#us-topics input"), el => [el.id.slice(9), el.value]),
      ),
    };
  });
  const { country, year, ...stored } = device;
  assert.deepEqual(draft, stored);
  return { saved: draft, ...seen };
}

async function qualifyingBills(page) {
  const field = id => page.locator(`#us-topic-${id}`);
  const reset = id => page.locator(".us-topic-row", { has: field(id) }).locator("button.linkbtn");
  const keys = ["meEligiblePropertyTax", "ilEligiblePropertyTax"];
  const bills = ["annualPropertyBill", "ilComparisonPropertyBill"];
  await openBills(page, billOwner("ME"), "IL");
  for (const [i, key] of keys.entries()) {
    await card(page, "deductions");
    await assumptions(page);
    const button = page.locator(`#us-assumed-list button[data-control="us-topic-${key}"]`);
    assert.equal(await button.count(), 1);
    await button.press("Enter");
    const box = field(key);
    assert.equal(await box.evaluate(el => el === document.activeElement), true);
    assert.equal(await box.inputValue(), "");
    assert.equal(await box.getAttribute("placeholder"), "3,000");
    assert.equal(await field(`${key}-origin`).textContent(), "Assumed");
    assert.equal(await reset(key).isVisible(), false);
    const row = page.locator(".us-topic-row", { has: box });
    assert.equal(await row.evaluate(el => el.previousElementSibling.querySelector("input").id), `us-topic-${bills[i]}`);
    assert.match(await row.locator(".info").getAttribute("data-tip"), i ? /seller reimbursements/ : /10 acres/);
    assert.match(await row.locator("label").textContent(), /Amount that qualifies for the credit \((Maine|Illinois)\)/);
    const before = await readPage(page);
    await box.fill("2300");
    const pending = await readPage(page);
    assert.equal(pending.locked, true);
    assert.match(pending.unfinished, /\$3,000/);
    assert.match(await page.textContent("#us-form-error"), /property tax bill/);
    assert.deepEqual(pending.saved, before.saved);
    assert.deepEqual(pending.totals, before.totals);
    assert.equal(await field(bills[i]).isEnabled(), true);
    assert.equal(await field(bills[1 - i]).isDisabled(), true);
    assert.equal(await field(keys[1 - i]).isDisabled(), true);
    await page.click("#us-undo");
    assert.equal(await box.inputValue(), "");
    if (i) await box.fill("2300");
    await field(bills[i]).fill("3300");
    if (!i) await box.fill("2300");
    const partial = await readPage(page);
    assert.equal(partial.saved.filingUnit[key], 2300);
    assert.equal(partial.totals[i], i ? "$9,688" : "$8,500");
    assert.equal(await button.count(), 0);
    await reset(key).click();
    const blank = await readPage(page);
    assert.equal(blank.saved.filingUnit[key], undefined);
    assert.equal(blank.totals[i], i ? "$9,638" : "$7,500");
    assert.equal(await box.getAttribute("placeholder"), "3,300");
    await box.fill("0");
    assert.equal((await readPage(page)).totals[i], i ? "$9,803" : "$9,200");
    await box.fill("4000");
    const capped = await readPage(page);
    assert.equal(capped.totals[i], blank.totals[i]);
    assert.equal(capped.saved.filingUnit[key], 4000);
    await box.fill("2300");
    await box.fill("-1");
    await reset(bills[i]).click();
    const removed = await readPage(page);
    assert.equal(removed.locked, false);
    assert.match(removed.cleared, /eligible tax/);
    assert.equal(removed.saved.filingUnit[key], undefined);
    await page.click("#us-undo-cleared");
    assert.deepEqual((await readPage(page)).saved, partial.saved);
    await field(bills[i]).fill("oops");
    await box.fill("500");
    await field(bills[i]).fill("5000");
    const replaced = await readPage(page);
    assert.equal(replaced.saved.filingUnit[key], 500);
    assert.equal(replaced.totals[i], i ? "$11,478" : "$10,900");
  }
  await page.reload();
  assert.deepEqual((await readPage(page)).totals, ["$10,900", "$11,478"]);
  for (const [i, key] of keys.entries()) {
    const box = field(key);
    for (const bill of [3300, 0]) {
      await field(bills[i]).fill(String(bill));
      await box.typeOnly("8000");
      await box.press("Enter");
      const accepted = await readPage(page);
      assert.equal(accepted.totals[i], (bill ? ["$7,500", "$9,638"] : ["$5,900", "$6,503"])[i]);
      assert.equal(accepted.saved.filingUnit[key], 8000);
      assert.equal(accepted.fields[key], "8,000");
      await box.typeOnly("12x");
      await box.press("Enter");
      const refused = await readPage(page);
      assert.equal(refused.locked, true);
      assert.match(refused.unfinished, /The last amount you entered was \$8,000\./);
      assert.doesNotMatch(refused.unfinished, /totals still use/i);
      assert.deepEqual(refused.saved, accepted.saved);
      assert.deepEqual(refused.totals, accepted.totals);
      await page.click("#us-undo");
      assert.equal(await box.inputValue(), "8,000");
    }
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

// Each viewport/theme takes one row so the long pauses run just once per box.
const billEdits = [
  [
    "MA",
    "maEligiblePropertyTax",
    0,
    3300,
    "$2,000",
    { maAdditionalIncome: 10700, maAssessedValue: 300000, maWaterSewer: 0 },
  ],
  [
    "RI",
    "riEligibleTax",
    0,
    3300,
    "$2,585",
    { riPropertyClaim: "eligible", riAdditionalIncome: 10000, riAdditionalMember: false },
  ],
  ["ME", "meDeferredTax", 40000, 1600, "$5,500"],
  ["ME", "meEligiblePropertyTax", 40000, 3300, "$8,500"],
  ["IL", "ilEligiblePropertyTax", 40000, 3300, "$9,688"],
];

async function typeKeys(page, box, prefix, suffix) {
  await box.focus();
  await box.evaluate((el, caret) => el.setSelectionRange(0, caret ? 3 : el.value.length), prefix === "1");
  await page.keyboard.type(prefix);
  await page.waitForTimeout(450);
  if (suffix) await page.keyboard.type(suffix);
}

async function reviewedBillEdits(page, [code, key, pay, bill, total, answers]) {
  const box = page.locator(`#us-topic-${key}`);
  const row = page.locator(".us-topic-row", { has: box });
  for (const away of [false, true]) {
    const owner = away
      ? { ...billOwner("NV", pay, undefined, answers), [comparison(code)]: bill }
      : billOwner(code, pay, bill, answers);
    await openBills(page, owner, away ? code : "NV");
    await box.typeOnly("2300");
    await box.press("Enter");
    assert.equal((await readPage(page)).saved.filingUnit[key], 2300);
    await box.typeOnly("12x");
    await box.press("Enter");
    assert.equal((await readPage(page)).locked, true);
    await more(page, false);
    await more(page);
    assert.equal(await box.inputValue(), "12x");
    assert.equal(await box.getAttribute("aria-invalid"), "true");
    assert.equal(await box.getAttribute("aria-describedby"), "us-form-error");
    await row.locator("#us-form-error").waitFor({ state: "visible" });
    await box.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-undo");
    await page.keyboard.press("Enter");
    assert.equal(await box.inputValue(), "2,300");
    await row.locator("button.linkbtn").click();
    assert.equal((await readPage(page)).saved.filingUnit[key], undefined);
  }
  if (["meDeferredTax", "maEligiblePropertyTax", "riEligibleTax"].includes(key)) {
    await openBills(page, billOwner(code, pay, bill, answers), "NV");
    await box.typeOnly("2300");
    await box.press("Enter");
    assert.equal((await readPage(page)).totals[0], total);
    await more(page, false);
    await box.waitFor({ state: "visible" });
    assert.equal(await box.inputValue(), "2,300");
    await page.locator(".us-topic-row", { has: box }).locator("button.linkbtn").click();
    assert.equal((await readPage(page)).saved.filingUnit[key], undefined);
  }
  const s = billOwner(code, pay, bill, { ...answers, [key]: 2300 });
  await openBills(page, s, "NV");
  const before = await readPage(page);
  assert.equal(before.totals[0], total);
  for (const [prefix, suffix] of [
    ["1", ",x"],
    ["2", "x"],
  ]) {
    await typeKeys(page, box, prefix, suffix);
    assert.deepEqual((await readPage(page)).saved, before.saved, key);
    await box.press("Tab");
    const refused = await readPage(page);
    assert.equal(refused.locked, true);
    assert.match(refused.unfinished, /The totals still use \$2,300\./);
    assert.deepEqual(refused.totals, before.totals);
    assert.deepEqual(refused.saved, before.saved);
    assert.equal(await page.locator("#us-region-plot [data-state=US-NM]").isDisabled(), true);
    if (prefix === "1") {
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async url => {
              window.copied = url;
            },
          },
        }),
      );
      await page.click("#copy-link");
      assert.match(await page.textContent("#share-status"), /without the unfinished entry/i);
      const fresh = await page.context().newPage();
      try {
        await fresh.goto(await page.evaluate(() => window.copied));
        const shared = await readPage(fresh);
        assert.equal(shared.locked, false);
        assert.deepEqual(shared.saved, before.saved);
        assert.deepEqual(shared.totals, before.totals);
      } finally {
        await fresh.close();
      }
      await page.reload();
      const resumed = await readPage(page);
      assert.equal(resumed.locked, true);
      assert.equal(resumed.fields[key], refused.fields[key]);
    }
    await page.click("#us-undo");
    const undone = await readPage(page);
    assert.equal(undone.fields[key], "2,300");
    assert.deepEqual(undone.saved, before.saved);
    assert.deepEqual(undone.totals, before.totals);
  }
  if (code === "IL") {
    await page.goto("about:blank");
    await page.goBack();
    assert.deepEqual((await readPage(page)).saved, before.saved);
    await page.click("#switch-country");
    await page.click("#switch-country");
    assert.deepEqual((await readPage(page)).saved, before.saved);
    await card(page, "home");
  }
  await box.typeOnly("1,500");
  await box.press("Enter");
  assert.equal((await readPage(page)).saved.filingUnit[key], 1500);
  await box.fill("2,500");
  await card(page, "household");
  await page.fill("#us-age-1", "35");
  await card(page, "home", false);
  await more(page, false);
  assert.ok(await box.isVisible(), key);
  assert.equal(await box.inputValue(), "2,500");
  await page.locator(".us-topic-row", { has: box }).locator("button.linkbtn").click();
  assert.equal((await readPage(page)).saved.filingUnit[key], undefined);
  await card(page, "household");
  await page.fill("#us-age-1", "70");
  await card(page, "home");
  const parent = page.locator("#us-topic-annualPropertyBill");
  await parent.fill("");
  await box.fill("500");
  const first = await readPage(page);
  const needsBill = key === "meEligiblePropertyTax" || key === "ilEligiblePropertyTax";
  assert.equal(first.locked, needsBill);
  assert.equal(first.saved.filingUnit[key], needsBill ? undefined : 500);
  await parent.fill("5000");
  assert.equal((await readPage(page)).saved.filingUnit[key], 500);
  await parent.fill("3300");
  await box.fill("1,5x0");
  await page.click("#us-undo");
  await page.reload();
  assert.equal((await readPage(page)).saved.filingUnit[key], undefined);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

// Port of the #1115 / #1120 sequences. The model knows only the rules in p1113 and p1201.
// Set BILL_BASE to a separate checkout's file:///.../dist/index.html for all 60 runs.
const adjustments = {
  ME: ["meEligiblePropertyTax", "meDeferredTax"],
  IL: ["ilEligiblePropertyTax"],
  RI: ["riEligibleTax"],
  MA: ["maEligiblePropertyTax"],
};
const paymentKeys = Object.values(adjustments).flat();
const comparison = code => `${code.toLowerCase()}ComparisonPropertyBill`;
const billField = (s, code) => (s.home === `US-${code}` ? "annualPropertyBill" : comparison(code));
const taxBill = (s, code) => (s.home === `US-${code}` ? s.homeOverrides?.annualPropertyBill : s[comparison(code)]);

function otherAnswers(s) {
  const rest = structuredClone(s);
  delete rest.homeOverrides;
  for (const code of Object.keys(adjustments)) delete rest[comparison(code)];
  for (const key of paymentKeys) delete rest.filingUnit[key];
  return rest;
}

function retireBill(s, code) {
  if (s.home === `US-${code}`) delete s.homeOverrides;
  delete s[comparison(code)];
  for (const key of adjustments[code]) delete s.filingUnit[key];
}

function picker() {
  let seed = 1113;
  return values => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return values[Math.floor((seed / 2 ** 32) * values.length)];
  };
}

// Drive the two builds serially. Include changes attempted during a refusal and check the saved
// household before returning to a comparison. The chart's wording changes, its amounts must agree.
async function compareUnrelatedEdits(page, base) {
  const pick = picker();
  const steps = Array.from({ length: 20 }, (_, i) =>
    i === 4 || i === 8
      ? ["pay", i === 4 ? "" : "55000"]
      : pick([
          ["pay", "40000"],
          ["pay", "0"],
          ["chart", pick(["IL", "MA", "RI", "NM", "ID", "TX"])],
          ["bill", pick(["3300", "2300", ""])],
          ["interest", pick(["0", "500", "oops"])],
        ]),
  );
  async function replay(html) {
    await openBills(page, billOwner("ME"), "IL", html);
    const seen = [];
    for (const [kind, value] of steps) {
      if (await page.isDisabled("#us-home")) {
        await page.locator("#us-region-plot [data-state=US-TX]").evaluate(el => el.click());
        await page.click("#us-undo");
      }
      if (kind === "pay") await page.fill("#us-wages-1", value);
      if (kind === "chart") await page.locator(`#us-region-plot [data-state=US-${value}]`).evaluate(el => el.click());
      if (kind === "bill" || kind === "interest") {
        await card(page, kind === "bill" ? "home" : "deductions");
        await page.fill(kind === "bill" ? "#us-topic-annualPropertyBill" : "#us-topic-annualMortgageInterest", value);
      }
      const { saved, locked, totals, unfinished } = await readPage(page);
      const chart = await page.locator("#us-amounts button b").allTextContents();
      assert.equal(chart.length, 51);
      seen.push({ saved: otherAnswers(saved), locked, totals, unfinished, chart });
    }
    return seen;
  }
  const reference = await replay(base);
  assert.deepEqual(await replay(file), reference, JSON.stringify({ seed: 1113, steps }));
}

async function randomBillEdits(page, base) {
  const pick = picker();
  // Price the independent accepted household, never the draft read back from the page.
  const source = base ? new URL("../src/us/", base) : new URL("../../../src/us/", import.meta.url);
  const { topicEstimate } = await tsImport(new URL("ui/topics/estimate.ts", source).href, import.meta.url);
  const { loadYear } = await tsImport(new URL("data/load.ts", source).href, import.meta.url);
  const data = loadYear(2026);
  const usd = n =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
      .format(n)
      .replace("-", "−");
  const codes = Object.keys(adjustments);
  const different = code => pick(codes.filter(c => c !== code));
  const box = id => page.locator(`#us-topic-${id}`);
  const runs = base ? 60 : 2;
  for (let run = 0; run < runs; run++) {
    if (base && run % 10 === 0) console.log("Seed 1113, run", run);
    const home = pick(codes);
    let model = billOwner(home, pick([0, 40000]), 3300);
    let away = different(home);
    let undo, pending;
    const steps = [home, away, model.filingUnit.adults[0].grossAnnualWages];
    await openBills(page, model, away);
    for (let step = 0; step < 20; step++) {
      try {
        const local = model.home.slice(3);
        const code = pick([local, away]);
        const bill = billField(model, code);
        const action = pending
          ? pick(["locked", "undo", "correct", "correct"])
          : pick([
              "bill",
              "bill",
              "amount",
              "amount",
              "amount",
              "move",
              "chart",
              "tenure",
              "undo",
              "reload",
              "amount",
              "bill",
            ]);
        steps.push([action, code]);
        if (action === "locked") {
          const chart = page.locator(`#us-region-plot [data-state=US-${different(local)}]`);
          assert.equal(await chart.isDisabled(), true);
          await chart.evaluate(el => el.click());
          assert.equal(await page.isDisabled("#us-destination"), true);
        } else if (action === "undo" && pending) {
          await page.click("#us-undo");
          pending = undefined;
        } else if (action === "undo" && undo) {
          await page.click("#us-undo-cleared");
          ({ model, away } = undo);
          undo = undefined;
        } else if (action === "reload") {
          await page.reload();
          undo = undefined;
        } else if (action === "chart" || action === "undo") {
          const next = pick(codes.filter(c => c !== local && c !== away));
          await page.locator(`#us-region-plot [data-state=US-${next}]`).evaluate(el => el.click());
          away = next;
          undo = undefined;
        } else if (action === "move") {
          const next = different(local);
          undo = { model: structuredClone(model), away };
          retireBill(model, local);
          retireBill(model, next);
          model.home = `US-${next}`;
          if (next === away) away = local;
          await page.selectOption("#us-home", model.home);
          await page.locator("#us-home").blur();
        } else if (action === "tenure" || model.tenure === "renter") {
          undo = { model: structuredClone(model), away };
          model.tenure = model.tenure === "owner" ? "renter" : "owner";
          if (model.tenure === "renter") for (const c of codes) retireBill(model, c);
          await box("tenure").selectOption(model.tenure);
          await box("tenure").blur();
        } else {
          const id = pending?.id ?? (action === "bill" ? bill : pick(adjustments[code]));
          const state = pending?.code ?? code;
          const value = pending
            ? pending.needsBill
              ? ""
              : "500"
            : pick(["0", "500", "2,500", "3300", "4600", "18x", "1,50", "-4", (await box(id).inputValue()) ? "" : "0"]);
          steps.at(-1).push(id, value);
          const amount = value === "" ? undefined : Number(value === "2,500" ? "2500" : value);
          const parent = id === billField(model, state);
          const old = taxBill(model, state);
          const needsBill = id === adjustments[state][0] && ["ME", "IL"].includes(state) && old === undefined;
          undo = undefined;
          await box(id).typeOnly(value);
          await box(id).press(pick(["Enter", "Tab"]));
          if (value !== "" && (!Number.isFinite(amount) || amount < 0 || needsBill)) {
            pending = { id, code: state, value: amount >= 0 ? amount.toLocaleString("en-US") : value, needsBill };
          } else {
            pending = undefined;
            if (parent) {
              if (old !== undefined && amount !== old) {
                undo = { model: structuredClone(model), away };
                retireBill(model, state);
              }
              if (amount !== undefined) {
                if (state === local)
                  model.homeOverrides = { home: model.home, year: model.year, annualPropertyBill: amount };
                else model[comparison(state)] = amount;
              }
            } else if (amount === undefined) delete model.filingUnit[id];
            else model.filingUnit[id] = amount;
          }
        }
        const seen = await readPage(page);
        const { country, year, ...expected } = model;
        assert.deepEqual(seen.saved, expected);
        assert.equal(seen.locked, !!pending);
        assert.equal(!!seen.unfinished, !!pending);
        assert.equal(!!seen.cleared, !!undo);
        const destination = `US-${away}`;
        const result = topicEstimate({ scenario: model, destination }, data, ["US-DC"]);
        const columns = [result.home, result.destination];
        assert.deepEqual(
          seen.totals,
          columns.map((c, i) => {
            if (c.tax.netYearlyTax !== null) return usd(c.tax.netYearlyTax);
            // Rhode Island requires the entered line 2 to fit the cash bill plus eligible land rent.
            assert.equal(i ? destination : model.home, "US-RI");
            assert.ok(model.filingUnit.riEligibleTax > taxBill(model, "RI"));
            assert.match(JSON.stringify(c.tax.gaps), /riEligibleTax/);
            return "No total yet";
          }),
        );
        for (const [i, state] of [model.home.slice(3), away].entries()) {
          const parent = billField(model, state);
          for (const key of [parent, ...adjustments[state]]) {
            if (model.tenure === "renter") assert.ok(!(key in seen.fields), key);
            else {
              const n =
                key === parent
                  ? (taxBill(model, state) ?? Math.round(columns[i].inputs.annualOwnerTax.value))
                  : model.filingUnit[key];
              assert.equal(
                seen.fields[key],
                pending?.id === key ? pending.value : (n?.toLocaleString("en-US") ?? ""),
                key,
              );
            }
          }
        }
      } catch (error) {
        console.error(JSON.stringify({ seed: 1113, run, steps }));
        throw error;
      }
    }
  }
  console.log(`Checked ${runs * 20} bill edits (seed 1113).`);
}

const contexts = topicContextsFor(process.argv.slice(2));
const browser = await chromium.launch();
try {
  for (const { width, colorScheme } of contexts) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, offline: true });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await observeDc(page);
    finishEdits(page);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    if (width === 375 && colorScheme === "light") await qualifyingBills(page);
    const index = topicContextsFor([]).findIndex(c => c.width === width && c.colorScheme === colorScheme);
    if (index < billEdits.length) await reviewedBillEdits(page, billEdits[index]);
    if (width === 1280 && colorScheme === "dark") {
      const base = process.env.BILL_BASE;
      if (base) await compareUnrelatedEdits(page, base);
      await randomBillEdits(page, base);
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
