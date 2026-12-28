// Standalone offline browser check after npm run build.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { assumptions, card, more } from "../../e2e/helpers/finish-edits.mjs";

const file = new URL("../../../dist/index.html", import.meta.url).href;

async function homeEstimates(page, fits) {
  const home = "US-WI";
  const draft = {
    home,
    employment: "ordinary-covered-private-sector",
    residenceAndWork: "full-year-same-jurisdiction",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 60000 }],
      dependents: [],
    },
    homeOverrides: { home, year: 2026, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: false },
  };
  const link = (scenario, destination = "US-WA") =>
    `${file}#${new URLSearchParams({
      s: "1",
      country: "US",
      year: "2026",
      draft: JSON.stringify(scenario),
      topics: JSON.stringify({ topic: "Home", advanced: ["Home"], ...(destination && { destination }) }),
    })}`;
  const overrides = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).homeOverrides;
  const bill = page.locator("#us-topic-annualPropertyBill");
  const relief = page.locator("#us-topic-relief");
  const assumed = id => page.locator(`#us-assumed-list [data-control="us-topic-${id}"]`);
  const recovery = "Schedule 1 line 8z · $0 of your NJ property tax relief is assumed taxable.";
  const recoveryTip =
    "Check the return for each year you deducted property tax. If that deduction reduced your federal tax, enter the taxable part from IRS Publication 525. Stay NJ paid in 2026 relates to 2024.";
  const checkRecovery = async (expected, needsPayment = false) => {
    const list = await page.textContent("#us-assumed-list");
    assert.equal(await assumed("njTaxableRecovery").count(), expected);
    for (const text of ["Schedule 1 line 8z", recovery]) assert.equal(list.split(text).length - 1, expected, text);
    const tip = page.locator('#us-assumed-list [aria-label="About Schedule 1 line 8z"]');
    assert.equal(await tip.count(), expected);
    if (expected) assert.equal(await tip.getAttribute("data-tip"), recoveryTip);
    assert.ok(!list.includes(recoveryTip));
    assert.equal(
      await page
        .getByRole("button", { name: /Enter prior New Jersey property payments first/, includeHidden: true })
        .count(),
      Number(needsPayment),
    );
  };
  const settled = () => page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
  const tooltip = async (name, expected) => {
    await page.getByRole("button", { name, exact: true }).focus();
    const tip = page.locator("#tip:visible");
    assert.match(await tip.textContent(), expected);
    assert.ok(
      await tip.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return (
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight
        );
      }),
      name,
    );
    await page.keyboard.press("Escape");
    await fits();
  };
  const enter = async value => {
    await bill.fill(value);
    await bill.blur();
    await settled();
  };
  const gross = async () => {
    await settled();
    // p887: $11,938.58 outside the bill, including the capped $300 school credit.
    assert.equal(await page.textContent("#us-home-total"), "$17,939");
    assert.equal(await page.textContent("#us-needs"), "");
    // #1219. No is explicit. The estimated additional credits are still
    // $17,939 less the other $11,939 and the $6,000 bill, or $0.
    const list = page.locator("#us-assumed-list");
    assert.equal(await list.locator('[data-control="us-topic-relief"]').count(), 0);
    assert.match(await list.textContent(), /Estimated \$0 of additional bill credits, leaving \$6,000 payable/);
    assert.equal(
      await list.locator('[data-control="us-topic-wiPropertyTaxPaid"]').getAttribute("aria-label"),
      "Change Property tax paid this year $6,000",
    );
    assert.equal(await relief.inputValue(), "false");
    assert.equal(await bill.inputValue(), "6,000");
    assert.deepEqual(overrides(), draft.homeOverrides);
    await fits();
  };
  const net = async () => {
    await settled();
    const payment = overrides().annualPropertyBill;
    assert.ok(payment === 5481 || payment === 6000);
    assert.equal(await page.textContent("#us-home-total"), payment === 5481 ? "$17,420" : "$17,939");
    assert.deepEqual(await relief.locator("option").evaluateAll(options => options.map(o => o.value)), ["", "true"]);
    assert.notEqual(overrides()?.propertyReliefAlreadyIncluded, false);
    await fits();
  };
  for (const [state, age, wages, charge, total] of [
    ["US-KS", 70, 20000, 8000, "$10,705"],
    ["US-NJ", 62, 40000, 20000, "$25,286"],
  ]) {
    const scenario = {
      ...draft,
      home: state,
      filingUnit: {
        ...draft.filingUnit,
        adults: [{ ...draft.filingUnit.adults[0], age, grossAnnualWages: wages, annualHealthPremium: 0 }],
      },
      homeOverrides: { home: state, year: 2026, annualPropertyBill: charge },
    };
    await page.goto("about:blank");
    await page.goto(link(scenario));
    await settled();
    assert.equal(await page.textContent("#us-home-total"), total);
    if (state === "US-KS") {
      const value = page.locator("#us-topic-homeValue");
      const history = page.locator("#us-assumed-list li").filter({ hasText: "first appraisal" });
      assert.equal(await history.count(), 1);
      assert.match(await history.textContent(), /personal history can’t be entered.*\$533,333\.33.*\$6,933\.33/);
      assert.equal(await value.inputValue(), "673,600");
      assert.match(await page.textContent("#us-basis"), /673,600.*252,600/);
      await tooltip("About home value", /Kansas example.*252,600/);
      await value.fill("673600");
      await value.blur();
    } else {
      const answers = await page.textContent("#us-assumed-list");
      assert.match(answers, /Schedule 1 line 8z/);
      assert.ok(answers.includes(recovery));
      assert.doesNotMatch(answers, /Enter prior New Jersey property payments/);
      assert.doesNotMatch(answers, /Enter your property tax bill in New Jersey/);
      await checkRecovery(1, true);
      assert.equal(await assumed("njPropertyPayments").count(), 1);
      const paid = page.locator("#us-topic-njPropertyPayments");
      await assumptions(page);
      await tooltip(
        "About Schedule 1 line 8z",
        /^Check the return for each year.*Stay NJ paid in 2026 relates to 2024\.$/,
      );
      await page.getByRole("button", { name: /Enter prior New Jersey property payments first/ }).click();
      assert.ok(await paid.evaluate(el => el === document.activeElement));
      await paid.fill("1500");
      await paid.blur();
    }
    await settled();
    assert.equal(await page.textContent("#us-home-total"), total);
    await fits();
  }
  for (const [home, homeValue, grossAnnualWages, amount] of [
    ["US-NJ", 265400, 40000, "$4,500"],
    ["US-MN", 353800, 155290, "$4,000"],
  ]) {
    const adult = { ...draft.filingUnit.adults[0], age: 70, grossAnnualWages, annualHealthPremium: 0 };
    if (home === "US-MN") adult.roth401kAnnual = 8000;
    const filingUnit = { ...draft.filingUnit, adults: [adult] };
    await page.goto("about:blank");
    await page.goto(link({ ...draft, home, filingUnit, household: { homeValue }, homeOverrides: undefined }));
    await settled();
    assert.equal(await assumed("annualPropertyBill").count(), 1);
    assert.equal(
      await assumed("annualPropertyBill").getAttribute("aria-label"),
      `Change Property tax bill ${amount} a year`,
    );
    if (home === "US-NJ") {
      await checkRecovery(1, true);
      assert.match(await assumed("njPropertyPayments").getAttribute("aria-label"), /\$1,987\.5$/);
      assert.match(await assumed("njWorksheetH").getAttribute("aria-label"), /\$4,000$/);
      assert.match(await page.textContent("#us-assumed-list"), /base \$4,000.*earlier bills/);
    } else {
      const history = page.locator("#us-assumed-list li").filter({ hasText: "retirement contributions" });
      assert.equal(await history.count(), 1);
      assert.match(await history.textContent(), /prior return can’t be entered.*\$142,490.*limit \$7,500/);
    }
    await fits();
  }
  for (const age of [35, 62]) {
    const home = "US-NJ";
    const adult = { ...draft.filingUnit.adults[0], age, grossAnnualWages: 49000, annualHealthPremium: 0 };
    const filingUnit = { ...draft.filingUnit, adults: [adult] };
    await page.goto("about:blank");
    await page.goto(link({ ...draft, home, filingUnit, household: { homeValue: 2496895 }, homeOverrides: undefined }));
    await settled();
    // $2,496,895 × 0.016025740126847505, before rounding for the NJ deduction.
    assert.equal(await bill.inputValue(), "40014.590394024905");
    assert.ok((await page.textContent("#us-assumed-list")).includes(recovery));
    assert.equal(await page.textContent("#us-home-total"), "$44,997");
    await enter(await bill.inputValue());
    assert.equal(overrides().annualPropertyBill, 40014.590394024905);
    assert.equal(await page.textContent("#us-home-total"), "$44,997");
    await enter("40015");
    assert.equal(await page.textContent("#us-home-total"), "$44,998");
    await page.goto("about:blank");
    await page.goto(
      link({ ...draft, home, filingUnit, homeOverrides: { home, year: 2026, annualPropertyBill: 16000 } }),
    );
    await settled();
    const paid = page.locator("#us-topic-njPropertyPayments");
    await paid.fill("1500");
    await paid.blur();
    await settled();
    assert.equal(await assumed("njPropertyPayments").count(), 0);
    await checkRecovery(1);
    await assumptions(page);
    const change = page.locator('#us-assumed-list button[data-control="us-topic-njTaxableRecovery"]');
    assert.equal(await change.textContent(), recovery);
    assert.equal(await page.textContent("#us-home-total"), "$23,727");
    await change.click();
    const share = page.locator("#us-topic-njTaxableRecovery");
    assert.ok(await share.evaluate(el => el === document.activeElement));
    assert.equal(
      await page.locator(".us-topic-row", { has: share }).locator(".info").getAttribute("data-tip"),
      recoveryTip,
    );
    await share.fill("0");
    await share.blur();
    await settled();
    assert.equal(await page.textContent("#us-home-total"), "$23,727");
    assert.equal(await change.count(), 0);
    await checkRecovery(0);
    await share.fill("785.16");
    await share.blur();
    await settled();
    await checkRecovery(0);
    assert.equal(await page.textContent("#us-home-total"), "$23,823");
    await fits();
  }
  const maine = { ...draft, home: "US-ME", tenure: "renter", homeOverrides: undefined };
  for (const household of [{}, { monthlyQualifyingRent: 1329 }]) {
    await page.goto("about:blank");
    await page.goto(link({ ...maine, household }));
    await settled();
    assert.equal(await page.inputValue("#us-topic-monthlyQualifyingRent"), "1,329");
    assert.equal(await assumed("monthlyQualifyingRent").count(), household.monthlyQualifyingRent === undefined ? 1 : 0);
    const utilities = page.locator("#us-assumed-list li").filter({ hasText: "Utilities included in rent" });
    assert.equal(await utilities.count(), 1);
    // $1,329 × 12 × 15% = $2,392.20, rounded to whole dollars.
    assert.match(await utilities.textContent(), /15% \(\$2,392 a year\).*can’t change this percentage/);
    await tooltip("About Gross rent", /gross rent of \$1,329.*\$2,392 for utilities.*15%.*\$13,556 qualifies/);
  }
  for (const [state, expected] of [
    ["US-IL", /Enter the bill before the Schedule ICR property tax credit.*calculate it separately.*add it back/],
    ["US-MT", /Enter the bill before the Form 2EC elderly homeowner credit.*calculate it separately.*add it back/],
    ["US-MN", /assessor.*separately paid M1PR homestead refund.*Choose Yes.*Choose No/],
    ["US-NJ", /assessor.*separately paid ANCHOR, Senior Freeze or Stay NJ.*Choose Yes.*Choose No/],
  ]) {
    await page.goto("about:blank");
    await page.goto(
      link({ ...draft, home: state, homeOverrides: { home: state, year: 2026, annualPropertyBill: 4000 } }),
    );
    await settled();
    await tooltip("About property relief included in bill", expected);
    assert.equal(await relief.locator("option:checked").textContent(), "Assumed: On the bill only");
    const before = await page.textContent("#us-home-total");
    await relief.selectOption("");
    await settled();
    assert.equal(overrides().propertyReliefAlreadyIncluded, undefined);
    assert.equal(await page.textContent("#us-home-total"), before);
    if (state === "US-NJ") {
      assert.equal(await page.locator("#us-topic-njEmbeddedRelief").count(), 0);
      await relief.selectOption("true");
      await settled();
      await page.locator("#us-topic-njEmbeddedRelief").waitFor();
    }
  }
  if (page.viewportSize().width === 375) {
    for (const [home, age, grossAnnualWages, gross, net, total] of [
      ["US-NM", 35, 16000, 1550, 1200, "$1,973"],
      ["US-WY", 35, 40000, 304, 76, "$5,759"],
      ["US-MN", 70, 42000, 4000, 1578, "$8,789"],
    ]) {
      const scenario = structuredClone(draft);
      scenario.home = home;
      delete scenario.homeOverrides;
      const adult = scenario.filingUnit.adults[0];
      Object.assign(adult, { age, grossAnnualWages });
      if (home !== "US-MN") {
        adult.annualHealthPremium = 0;
        scenario.household = { annualMiles: 0, annualTaxableSpending: 0 };
      }
      if (home === "US-NM") scenario.filingUnit.nmRebateCounty = "Bernalillo";
      await page.goto("about:blank");
      await page.goto(link(scenario));
      await settled();
      await enter(String(gross));
      assert.equal(await relief.inputValue(), "");
      assert.equal(overrides().propertyReliefAlreadyIncluded, undefined);
      assert.equal(await page.textContent("#us-home-total"), total);
      for (const [choice, amount] of [
        ["false", gross],
        ["true", net],
      ]) {
        await relief.selectOption(choice);
        await settled();
        await enter(String(amount));
        assert.equal(await page.textContent("#us-home-total"), total);
        await page.reload();
        await settled();
        assert.equal(await relief.inputValue(), choice);
        assert.equal(overrides().annualPropertyBill, amount);
        assert.equal(await page.textContent("#us-home-total"), total);
        await fits();
      }
    }
  }
  await page.goto("about:blank");
  await page.goto(link(draft));
  await gross();
  await tooltip("About property relief included in bill", /assessor credits.*\$0.*Net Property Tax.*homestead credit/);
  await page.reload();
  await gross();
  // Reopen the device draft with no incoming scenario in the address.
  await enter("6001");
  await enter("6000");
  await page.goto("about:blank");
  await page.goto(file);
  await page.click("#switch-country");
  await gross();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await page.click("#copy-link");
  const shared = await page.inputValue("#share-url");
  assert.equal(shared, page.url());
  await page.goto("about:blank");
  await page.goto(shared);
  await gross();
  await page.goto(link({ ...draft, homeOverrides: { home, year: 2026, annualPropertyBill: 5481 } }));
  await net();
  await page.goBack();
  await gross();
  if (page.viewportSize().width === 375) {
    const clearRelief = page.getByRole("button", { name: "Reset Property relief included in bill" });
    const clearBill = page.getByRole("button", { name: /Reset property tax bill in Wisconsin/i });
    for (const destination of [null, "US-WA"]) {
      for (const reset of [() => clearRelief.click(), () => relief.selectOption(""), () => clearBill.click()]) {
        await page.goto(link(draft, destination));
        await gross();
        assert.equal(await page.inputValue("#us-destination"), destination ?? "");
        await reset();
        await relief.waitFor({ state: "detached" });
        await settled();
        assert.equal(await bill.inputValue(), "3,624");
        assert.equal(await page.textContent("#us-topic-annualPropertyBill-origin"), "Assumed");
        assert.equal(overrides()?.annualPropertyBill, undefined);
        assert.equal(overrides()?.propertyReliefAlreadyIncluded, undefined);
        await enter("5481");
        await net();
        assert.equal(overrides().annualPropertyBill, 5481);
      }
    }
    // An explicit net bill survives either way of returning Yes to the default.
    for (const reset of [() => clearRelief.click(), () => relief.selectOption("")]) {
      await relief.selectOption("true");
      await reset();
      await net();
      assert.equal(overrides().annualPropertyBill, 5481);
      assert.equal(overrides().propertyReliefAlreadyIncluded, undefined);
    }
    await page.goto(shared);
    await gross();
    await page.selectOption("#us-home", "US-WA");
    await settled();
    assert.equal(await page.inputValue("#us-destination"), home);
    assert.equal(overrides()?.annualPropertyBill, undefined);
    assert.equal(overrides()?.propertyReliefAlreadyIncluded, undefined);
    await page.goto(shared);
    await gross();
  }
  await enter("5481");
  assert.equal(overrides().propertyReliefAlreadyIncluded, false);
  await relief.selectOption("true");
  await net();
  assert.equal(overrides().annualPropertyBill, 5481);
  await page.getByRole("button", { name: /About property tax bill in Wisconsin/i }).focus();
  await page.locator("#tip").waitFor();
  assert.match(await page.textContent("#tip"), /Net Property Tax.*December bill.*special assessments/i);
  await fits();
  await page.goto(shared);
  await gross();
  await enter("");
  assert.equal(await relief.count(), 0);
  assert.equal(overrides()?.propertyReliefAlreadyIncluded, undefined);
  await enter("6000");
  await net();
  await page.goto(shared);
  await gross();
  await page.selectOption("#us-topic-tenure", "renter");
  await settled();
  assert.equal(await bill.count(), 0);
  assert.equal(overrides()?.annualPropertyBill, undefined);
  assert.equal(overrides()?.propertyReliefAlreadyIncluded, undefined);
  await page.selectOption("#us-topic-tenure", "owner");
  await enter("6000");
  await net();
  // Swapping the home and destination must never transfer a home bill.
  await page.selectOption("#us-home", "US-WA");
  await settled();
  assert.equal(await page.inputValue("#us-destination"), home);
  assert.equal(overrides()?.annualPropertyBill, undefined);
  await enter("6000");
  const comparison = page.locator("#us-results:not([data-busy]) #us-away-total:not(:empty)");
  const before = await comparison.textContent();
  await relief.selectOption("false");
  await settled();
  assert.equal(overrides().propertyReliefAlreadyIncluded, false);
  assert.equal(await comparison.textContent(), before);
  await relief.selectOption("");
  await settled();
  assert.equal(overrides().annualPropertyBill, 6000);
  assert.equal(await comparison.textContent(), before);
  await relief.selectOption("false");
  await page.selectOption("#us-home", home);
  await settled();
  assert.equal(overrides()?.annualPropertyBill, undefined);
  assert.equal(overrides()?.propertyReliefAlreadyIncluded, undefined);
  await enter("6000");
  await net();
  await page.selectOption("#us-home", "US-WA");
  await enter("6000");
  await relief.selectOption("false");
  await settled();
  assert.equal(overrides().propertyReliefAlreadyIncluded, false);
}

const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const draft = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).filingUnit;
      for (const home of ["US-AZ", "US-ID", "US-NM", "US-MN", "US-WI", "US-KS", "US-NE"]) {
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
                age: home === "US-AZ" ? 60 : 70,
                ...((home === "US-MN" || home === "US-WI") && { legallyBlind: true }),
                ...(home === "US-WI" && { wiBlindTransport: 0 }),
                ...(home === "US-ID" && { idFoodMonths: 12 }),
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
        await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
        await card(page, "retirement");
        await more(page);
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
        if (home === "US-KS" || home === "US-NE") {
          await page.reload();
          await card(page, "retirement");
          await page.locator(`#us-topic-${pension}-1`).waitFor();
          assert.equal(draft().adults[0][pension], "military");
          await page.selectOption(`#us-topic-${pension}-1`, "public");
          await page.waitForFunction(
            key =>
              JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] ===
              "public",
            pension,
          );
          const portion = pension.replace("Pension", "ExemptPension");
          await page.fill("#us-topic-annualQualifyingPension-1", "30000");
          await page.locator("#us-topic-annualQualifyingPension-1").blur();
          await page.waitForFunction(key => !location.hash.includes(key), pension);
          await enter(`${portion}-1`, 10000);
          await page.reload();
          await card(page, "retirement");
          await page.locator(`#us-topic-${portion}-1`).waitFor();
          assert.equal(draft().adults[0][portion], 10000);
          if (home === "US-NE") {
            await page.selectOption("#us-topic-neRetiredPublicSafety-1", "true");
            await page.waitForFunction(() => location.hash.includes("neRetiredPublicSafety"));
            assert.equal(draft().adults[0].neRetiredPublicSafety, true);
            await enter("neEligibleHealthPremium-1", 0);
            await page.reload();
            await card(page, "retirement");
            await page.locator("#us-topic-neEligibleHealthPremium-1").waitFor();
            assert.equal(draft().adults[0].neEligibleHealthPremium, 0);
          }
          await page.fill("#us-topic-annualQualifyingPension-1", "");
          await page.locator("#us-topic-annualQualifyingPension-1").blur();
          await page.waitForFunction(key => !location.hash.includes(key), portion);
          assert.equal(draft().adults[0][pension], undefined);
          if (home === "US-NE") {
            await card(page, "home");
            await more(page);
            await enter("nePtcQualifiedPaid", 52);
            await page.reload();
            await card(page, "home");
            await page.locator("#us-topic-nePtcQualifiedPaid").waitFor();
            assert.equal(await page.inputValue("#us-topic-nePtcQualifiedPaid"), "52");
          } else {
            await card(page, "home");
            await more(page);
            await page.selectOption("#us-topic-tenure", "owner");
            await enter("annualPropertyBill", 3000);
            await enter("eligibleGeneralPropertyTax", 2700);
            await enter("deductiblePropertyTaxPaid", 2800);
            await page.reload();
            await card(page, "home");
            await page.locator("#us-topic-deductiblePropertyTaxPaid").waitFor();
            assert.equal(await page.inputValue("#us-topic-eligibleGeneralPropertyTax"), "2,700");
            assert.equal(await page.inputValue("#us-topic-deductiblePropertyTaxPaid"), "2,800");
          }
          await fits();
          continue;
        }
        if (home === "US-MN" || home === "US-WI") {
          const amount = home === "US-WI" ? "wiBlindTransport" : "mnDisabilityIncome";
          const value = page.locator(`#us-topic-${amount}-1`);
          await value.fill("300");
          await value.blur();
          await page.waitForFunction(
            key =>
              JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === 300,
            amount,
          );
          await card(page, "home");
          await more(page);
          const claim = home === "US-WI" ? "wiRentIncludesHeat" : "mnRenterDisabled";
          await page.selectOption(`#us-topic-${claim}`, "false");
          await page.waitForFunction(key => location.hash.includes(key), claim);
          if (home === "US-WI") {
            await enter("wiAdditionalHomesteadIncome", 0);
            await page.selectOption("#us-topic-wiHomesteadDisabled", "true");
            await page.waitForFunction(() => location.hash.includes("wiHomesteadDisabled"));
          }
          await fits();
          await page.reload();
          await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").waitFor();
          await card(page, "home");
          assert.equal(draft()[claim], false);
          assert.equal(draft().adults[0][pension], "military");
          assert.equal(draft().adults[0][amount], 300);
          if (home === "US-WI") {
            assert.equal(draft().wiAdditionalHomesteadIncome, 0);
            assert.equal(draft().wiHomesteadDisabled, true);
            await page.selectOption("#us-topic-tenure", "owner");
            await enter("annualPropertyBill", 1000);
            await enter("wiPropertyTaxPaid", 0);
            await page.reload();
            await card(page, "home");
            await page.locator("#us-topic-wiPropertyTaxPaid").waitFor();
            const overrides = () =>
              JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft")).homeOverrides;
            assert.equal(overrides().annualPropertyBill, 1000);
            assert.equal(overrides().wiPropertyTaxPaid, 0);
            await fits();
            await page.selectOption("#us-topic-tenure", "renter");
            await page.waitForFunction(() => !location.hash.includes("wiPropertyTaxPaid"));
          }
          await fits();
          continue;
        }
        if (home === "US-ID") {
          await page.selectOption("#us-topic-idPension-1", "railroad");
          await enter("idRailroadNet-1", 20000);
          assert.equal(draft().adults[0].idRailroadNet, 20000);
          await enter("idRailroadDisabilityWages-1", 4000);
          assert.equal(draft().adults[0].idRailroadDisabilityWages, 4000);
          await fits();
          await page.selectOption("#us-topic-idPension-1", "ordinary");
          await page.waitForFunction(() => !location.hash.includes("idRailroadNet"));
          assert.equal(draft().adults[0].idRailroadDisabilityWages, undefined);
        }
        await card(page, "household");
        await more(page);
        if (home === "US-ID") {
          await enter("idFoodMonths-1", 0);
          await page.waitForFunction(
            () =>
              JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0].idFoodMonths ===
              0,
          );
        }
        if (home === "US-NM") {
          await card(page, "deductions");
          await enter("nmMedical", 27000);
          assert.equal(draft().nmMedical, 27000);
        }
        await fits();
        await card(page, "home");
        await more(page);
        if (home === "US-AZ") {
          await page.selectOption("#us-topic-azTitleXvi", "true");
          await enter("azPtcHouseholdIncome", 0);
          assert.equal(draft().azTitleXvi, true);
          await page.selectOption("#us-topic-azSharedHome", "false");
          await page.fill("#us-topic-azForm201", "300");
          await page.locator("#us-topic-azForm201").blur();
          await page.waitForFunction(() => location.hash.includes("azForm201"));
          assert.equal(draft().azForm201, 300);
          assert.equal(draft().azSharedHome, false);
        }
        if (home === "US-NM") {
          await enter("nmPensionBasis", 3000, "pensionBasis");
          assert.equal(draft().nmPitRc.pensionBasis, 3000);
          await page.fill("#us-topic-nmPitRcIncome", "0");
          await page.fill("#us-topic-nmPitRcRent", "5000");
          await page.locator("#us-topic-nmPitRcRent").blur();
          await page.waitForFunction(() => location.hash.includes("nmPitRcRent"));
          assert.equal(draft().nmPitRc.additionalHouseholdIncome, 0);
          assert.equal(draft().nmPitRcRent, 5000);
        }
        await fits();
        if (home !== "US-ID") {
          await page.selectOption("#us-topic-tenure", "owner");
          const key = home === "US-NM" ? "nmLotRent" : "azLotForm201";
          await enter(key, 300);
          assert.equal(draft()[key], 300);
          await fits();
        }
      }
      await homeEstimates(page, fits);
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log("42 offline state, width and theme combinations passed");
} finally {
  await browser.close();
}
