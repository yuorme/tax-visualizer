// Run against the build. Amounts use P8b and the independent schedules in p9b.md, p1181.md and p1182-ky.md.
import assert from "node:assert/strict";
import { globSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { finishEdits } from "../../e2e/helpers/finish-edits.mjs";
import { settle } from "../../e2e/page.mjs";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const fixtures = JSON.parse(readFileSync(new URL("../p8b/households.json", import.meta.url), "utf8"));
const [owner, family] = fixtures.map(fixture => fixture.scenario);
const regionFiles = globSync("{northeast,midwest,south-atlantic,south-central,west}/*.yaml", {
  cwd: new URL("../../../data/us/2026/", import.meta.url),
});
const collected = regionFiles.map(path => `US-${path.split("/").at(-1).split(".")[0]}`);
function address({ country, year, ...draft }) {
  return `${file}#${new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) })}`;
}

async function dependentCredits(page, open, draft) {
  // Joint renters, $60k + $40k, no other costs. Worked amounts in p1230.md.
  const couple = structuredClone(family);
  couple.home = "US-CA";
  delete couple.housingSubsidyStatus;
  couple.household = { annualTaxableSpending: 0, monthlyQualifyingRent: 0, annualMiles: 0 };
  couple.filingUnit.dependents = [];
  const wages = (first, second) =>
    [first, second].map((grossAnnualWages, i) => ({
      ...family.filingUnit.adults[1],
      id: `adult-${i + 1}`,
      grossAnnualWages,
    }));
  couple.filingUnit.adults = wages(60000, 40000);
  const keys = ["childTaxCreditQualifyingChild", "otherDependentCreditEligible", "eitcQualifyingChild"];
  const boxes = () => page.locator("#us-dependents fieldset").first().locator(":scope > .us-check input");
  const check = async (ctc, odc, eitc, unfinished = false) => {
    const values = await boxes().evaluateAll(inputs => Object.fromEntries(inputs.map(el => [el.name, el.checked])));
    const expected = [ctc, odc, eitc];
    assert.deepEqual(
      keys.map(key => values[`${key}-1`]),
      expected,
    );
    assert.equal(await page.locator("#us-form-error").count(), Number(unfinished));
    if (!unfinished)
      assert.deepEqual(
        keys.map(key => draft().filingUnit.dependents[0][key]),
        expected,
      );
  };
  const totals = async (ca, tx) => {
    assert.equal(await page.textContent("#us-estimate .us-total"), ca);
    assert.equal(await page.textContent("#us-comparison .us-total"), tx);
  };
  await open(couple);
  await page.selectOption("#us-destination", "US-TX");
  await page.fill("#us-count", "2");
  const age = value => page.fill("#us-dependent-age-1", String(value));
  await age(4);
  await page.fill("#us-dependent-age-2", "8");
  await totals("$13,157", "$10,893");
  const panels = ["#us-estimate", "#us-comparison"];
  for (const panel of panels) {
    const line = page.locator(panel).getByText(/^Assumed for dependent 1/);
    assert.match(await line.textContent(), /child tax credit yes, other dependent credit no, earned income credit yes/);
    await line.getByRole("button", { name: "Dependent 2 earned income credit yes" }).click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-eitcQualifyingChild-2");
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('#us-pair[data-state="complete"]').waitFor();
  const accepted = page.url();
  await age("");
  await check(false, false, false, true);
  assert.equal(page.url(), accepted);
  for (const years of [16, 17, 18, 19]) {
    await age(years);
    await check(years === 16, years !== 16, years !== 19);
  }
  await page.locator("#us-dependents summary").first().click();
  await age(3);
  await page.fill("#us-months-1", "5");
  await check(false, false, false);
  await age(0);
  await check(true, false, true);
  await age(19);
  await page.fill("#us-months-1", "12");
  await page.check("#us-fullTimeStudent-1");
  await check(false, true, true);
  await age(23);
  await check(false, true, true);
  for (const [first, second, eligible] of [
    [21, 21, false],
    [25, 21, true],
    [21, 25, true],
    [21, 23, false],
  ]) {
    await page.fill("#us-age-1", String(first));
    await page.fill("#us-age-2", String(second));
    await check(false, true, eligible);
  }
  for (const relationship of ["stepchild", "foster-child", "sibling", "descendant"]) {
    await page.selectOption("#us-relationship-1", relationship);
    await check(false, false, false);
  }
  await page.selectOption("#us-relationship-1", "child");
  await page.fill("#us-age-1", "40");
  await page.fill("#us-age-2", "40");
  await age(24);
  await check(false, true, false);
  await page.check("#us-permanentlyDisabled-1");
  await check(false, false, false);
  await page.uncheck("#us-permanentlyDisabled-1");
  await page.fill("#us-months-1", "6");
  await check(false, false, false);
  await page.fill("#us-months-1", "7");
  await check(false, true, false);
  await page.selectOption("#us-relationship-1", "other");
  await age(70);
  await check(false, false, false);
  await page.check("#us-eitcQualifyingChild-1");
  await age(71);
  await check(false, false, true);
  await page.fill("#us-count", "0");
  await page.fill("#us-count", "1");
  await age(8);
  await check(true, false, true);

  const joint = structuredClone(couple);
  joint.home = "US-MA";
  joint.housingSubsidyStatus = "subsidized";
  joint.filingUnit.adults = wages(21000, 12000);
  await open(joint);
  await page.fill("#us-count", "1");
  await age(4);
  await page.locator("#us-estimate .us-total").waitFor();
  assert.match(await page.textContent("#us-estimate"), /home upkeep.*not covered.*Yes assumed/);
  await page.selectOption("#us-home", "US-TX");
  await page.selectOption("#us-destination", "US-MA");
  await page.locator("#us-comparison .us-total").waitFor();
  assert.match(await page.textContent("#us-comparison"), /home upkeep.*not covered.*Yes assumed/);

  const own = { ...couple, home: "US-KS", tenure: "owner", household: { homeValue: 200000 } };
  own.filingUnit = { ...couple.filingUnit, adults: wages(12500, 12500) };
  await open(own);
  await page.selectOption("#us-destination", "US-WI");
  await page.fill("#us-count", "1");
  await age(4);
  for (const [panel, id] of [
    ["#us-estimate", "ksFederalEitcReceived"],
    ["#us-comparison", "wiAdditionalHomesteadIncome"],
  ]) {
    const edit = page.locator(panel).getByRole("button", { name: /^Edit .* (Kansas|Wisconsin)/ });
    await edit.click();
    assert.equal(await page.evaluate(() => document.activeElement.id), `us-topic-${id}`);
    await page.fill(`#us-topic-${id}`, "0");
    await page.locator(`${panel} .us-total`).waitFor();
    assert.equal(await edit.count(), 0);
  }

  // A pre-change link and device save each contain two all-false rows. Only child 2's CTC is an explicit No.
  const old = structuredClone(couple);
  old.filingUnit.dependents = [4, 8].map((age, i) => ({
    ...family.filingUnit.dependents[0],
    id: `child-${i + 1}`,
    age,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
  }));
  await open(old);
  await page.selectOption("#us-destination", "US-TX");
  await totals("$18,539", "$15,293");
  for (const panel of panels) {
    const assumptions = page.locator(panel).getByText(/^Assumed for dependent/);
    assert.equal(await assumptions.count(), 0);
  }
  const defaults = keys
    .flatMap(key => [`${key}-1`, `${key}-2`])
    .filter(name => name !== "childTaxCreditQualifyingChild-2");
  const link = `${address(old)}&${new URLSearchParams({ defaults: defaults.join(",") })}`;
  for (const source of ["link", "device"]) {
    if (source === "device")
      await page.evaluate(save => localStorage.setItem("taxcmp-us", JSON.stringify(save)), { scenario: old, defaults });
    await page.goto("about:blank");
    await page.goto(source === "link" ? link : file);
    if (source === "device") await page.click("#switch-country");
    await page.selectOption("#us-destination", "US-TX");
    await totals("$15,848", "$13,093");
    for (const panel of panels) {
      const line = page.locator(panel).getByText(/^Assumed for dependent 1/);
      assert.equal(await line.locator("button").count(), 5);
      assert.equal(await line.getByRole("button", { name: /Dependent 2 child tax credit/ }).count(), 0);
    }
    await check(true, false, true);
    assert.equal(await page.textContent("#us-origin-childTaxCreditQualifyingChild-1"), "Default");
    assert.equal(await page.textContent("#us-origin-childTaxCreditQualifyingChild-2"), "User-entered");
    await page.fill("#us-dependent-age-2", "17");
    await page.fill("#us-dependent-age-2", "8");
    assert.equal(await page.isChecked("#us-childTaxCreditQualifyingChild-2"), false);
    await page.check("#us-childTaxCreditQualifyingChild-2");
    await totals("$13,157", "$10,893");
  }
}

async function newYorkLocalRow(page, open, fits) {
  const worker = { ...owner.filingUnit.adults[0], grossAnnualWages: 60000, annualHealthPremium: 1672 };
  const single = {
    ...owner,
    tenure: "renter",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    filingUnit: { ...owner.filingUnit, adults: [worker] },
    homeOverrides: undefined,
  };
  const note =
    "We weight New York City tax after credits and the Yonkers surcharge by each city’s share of state residents. Any NYC refund reduces your total separately. We count the full NYC child care credit (IT-216) in state credits.";
  const box = page.locator("#us-topic-cityEffectivePercentOfGross");
  const city = root => page.locator(`${root} [data-line="city-income"]`);
  const check = async (root, amount) => {
    assert.equal(await city(root).textContent(), `${amount} · Default · ${note}`);
    const source = page.locator(root).getByRole("button", { name: "Source for city income tax" });
    assert.ok((await source.getAttribute("data-tip")).startsWith(note));
    await fits();
  };
  const refund = {
    ...single,
    filingUnit: {
      ...family.filingUnit,
      adults: [
        { ...worker, grossAnnualWages: 28000, annualHealthPremium: 7471 },
        { ...worker, id: "spouse", grossAnnualWages: 0, annualHealthPremium: 0 },
      ],
      dependents: [2, 7].map(age => ({ ...family.filingUnit.dependents[0], id: `child-${age}`, age })),
    },
  };
  for (const [scenario, amount, estimate] of [
    [single, "$715", "$714.84"],
    [refund, "$0", "$0.00"],
  ]) {
    await open(scenario);
    await check("#us-estimate", amount);
    assert.equal(await box.textContent(), `Estimated tax ${estimate}`);
    const tip = page.getByRole("button", { name: "About city effective % of gross wages" });
    assert.ok((await tip.getAttribute("data-tip")).startsWith(note));
    await page.selectOption("#us-level", "Advanced");
    assert.equal(await box.inputValue(), "");
    assert.equal(await box.getAttribute("placeholder"), `Estimated tax ${estimate}`);
    await open({
      ...scenario,
      home: "US-TX",
      homeOverrides: { home: "US-TX", year: 2026, cityEffectivePercentOfGross: 1 },
    });
    await page.selectOption("#us-destination", "US-NY");
    await check("#us-comparison", amount);
  }
  for (const rate of [0, 1]) {
    await open({ ...single, homeOverrides: { home: "US-NY", year: 2026, cityEffectivePercentOfGross: rate } });
    assert.equal(await city("#us-estimate").textContent(), `$${600 * rate} at ${rate}% · User-entered`);
  }

  const sick = {
    ...worker,
    age: 52,
    grossAnnualWages: 61420,
    annualHealthPremium: 0,
    annualQualifyingPension: 1200,
    nyPension: "ineligible",
    nyDisabilityPay: 1200,
    disabilityLine1h: 1200,
    disabilityPayrollExempt: false,
  };
  await open({ ...single, filingUnit: { ...single.filingUnit, adults: [sick] } });
  assert.equal(await page.textContent("#us-estimate .us-total"), "$4,995");
  assert.match(
    await page.textContent("#us-estimate"),
    /Known yearly tax subtotal.*amount of disability pay subject to payroll taxes/,
  );
  assert.equal(await city("#us-estimate").textContent(), "Unavailable until the income tax return is complete.");
  assert.equal(await box.textContent(), "Unavailable");
  await fits();
}

async function oregonLocalRow(page, open, fits) {
  const single = {
    ...owner,
    home: "US-OR",
    homeOverrides: undefined,
    household: {},
    filingUnit: {
      ...owner.filingUnit,
      adults: [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 300000 }],
    },
  };
  const check = async (root, amount) => {
    const line = page.locator(`${root} [data-line="county-income"]`);
    const text = await line.textContent();
    assert.ok(text.startsWith(`${amount} · Default · `), text);
    assert.match(text, /live and work in the same place/);
    assert.match(text, /Metro SHS applies in the Metro district/);
    assert.match(text, /Preschool for All applies only in Multnomah County/);
    assert.match(text, /Most Oregonians pay neither/);
    const source = page.locator(root).getByRole("button", { name: "Source for county income tax" });
    assert.match(await source.getAttribute("data-tip"), /MET-40.*MC-40/);
    await fits();
  };
  await open(single);
  await check("#us-estimate", "$1,232");
  const field = page.locator("#us-topic-countyEffectivePercentOfGross");
  assert.equal(await field.textContent(), "Estimated tax $1,232.36");
  const tip = page.getByRole("button", { name: "About county effective % of gross wages" });
  assert.match(await tip.getAttribute("data-tip"), /Most Oregonians pay neither/);
  const checkCity = async root => {
    const cityLine = page.locator(`${root} [data-line="city-income"]`);
    const cityText = await cityLine.textContent();
    assert.ok(cityText.startsWith("$62 · Default · "), cityText);
    assert.match(cityText, /Portland’s Arts Education Tax applies in Portland/);
    assert.match(cityText, /Eugene’s 0\.44% payroll tax applies in Eugene/);
    const citySource = page.locator(root).getByRole("button", { name: "Source for city income tax" });
    assert.match(await citySource.getAttribute("data-tip"), /Chapter 6\.10|Arts Education/);
    await fits();
  };
  await checkCity("#us-estimate");
  const cityField = page.locator("#us-topic-cityEffectivePercentOfGross");
  assert.equal(await cityField.textContent(), "Estimated tax $62.29");
  const cityTip = page.getByRole("button", { name: "About city effective % of gross wages" });
  assert.match(await cityTip.getAttribute("data-tip"), /Most Oregonians pay neither/);
  await open({ ...single, home: "US-CA" });
  await page.selectOption("#us-destination", "US-OR");
  await check("#us-comparison", "$1,213");
  await checkCity("#us-comparison");
}

async function householdLocalRows(page, open, fits) {
  const note =
    "We estimate local tax from your Maryland taxable income and local credits, weighted by where Maryland residents live.";
  const worker = { ...owner.filingUnit.adults[0], age: 35, grossAnnualWages: 30000, annualHealthPremium: 0 };
  const single = {
    ...family,
    home: "US-MD",
    filingUnit: { ...owner.filingUnit, adults: [worker] },
  };
  const head = {
    ...single,
    filingUnit: {
      ...single.filingUnit,
      filingStatus: "head-of-household",
      adults: [{ ...worker, grossAnnualWages: 35000 }],
      dependents: family.filingUnit.dependents,
    },
  };
  async function check(root, county, city, explanation = note) {
    for (const [kind, value] of [
      ["county", county],
      ["city", city],
    ]) {
      const line = page.locator(`${root} [data-line="${kind}-income"]`);
      const expected =
        typeof value === "number" ? `$${value.toLocaleString("en-US")} · Default · ${explanation}` : value;
      assert.equal(await line.textContent(), expected);
      if (typeof value === "number") {
        const tip = page.locator(root).getByRole("button", { name: `Source for ${kind} income tax` });
        assert.ok((await tip.getAttribute("data-tip")).startsWith(explanation));
      }
    }
    await fits();
  }
  const kyNote =
    "We estimate local wage taxes from each worker’s pay and age, weighted by where residents live. Some worker limits and city credits are unverified.";
  const kentucky = {
    ...single,
    home: "US-KY",
    filingUnit: { ...single.filingUnit, adults: [{ ...worker, grossAnnualWages: 300000 }] },
  };
  for (const [scenario, county, city, estimates, explanation] of [
    [single, 648, 68, { county: "$648.41", city: "$68.14" }, note],
    [head, 0, 0, { county: "$0.00", city: "$0.00" }, note],
    [kentucky, 3235, 1389, { county: "$3,234.51", city: "$1,388.86" }, kyNote],
    [
      { ...kentucky, filingUnit: { ...single.filingUnit, adults: [{ ...worker, grossAnnualWages: 0 }] } },
      0,
      0,
      { county: "$0.00", city: "$0.00" },
      kyNote,
    ],
  ]) {
    await open(scenario);
    await check("#us-estimate", county, city, explanation);
    for (const [kind, bill] of Object.entries(estimates)) {
      const box = page.locator(`#us-topic-${kind}EffectivePercentOfGross`);
      assert.equal(await box.textContent(), `Estimated tax ${bill}`);
      const tip = page.getByRole("button", { name: `About ${kind} effective % of gross wages` });
      assert.ok((await tip.getAttribute("data-tip")).startsWith(explanation));
    }
    await page.selectOption("#us-level", "Advanced");
    for (const [kind, bill] of Object.entries(estimates)) {
      const box = page.locator(`#us-topic-${kind}EffectivePercentOfGross`);
      assert.equal(await box.inputValue(), "");
      assert.equal(await box.getAttribute("placeholder"), `Estimated tax ${bill}`);
    }
    // The Texas overrides must stay in their own column.
    await open({
      ...scenario,
      home: "US-TX",
      homeOverrides: { home: "US-TX", year: 2026, countyEffectivePercentOfGross: 2, cityEffectivePercentOfGross: 1 },
    });
    await page.selectOption("#us-destination", scenario.home);
    await check("#us-comparison", county, city, explanation);
  }
  // Colorado's row is a fee, and its assumptions appear only in the tooltip.
  const colorado = { ...kentucky, home: "US-CO" };
  const coFee = page.locator('#us-estimate [data-line="city-income"]');
  const coTip = page.locator("#us-estimate").getByRole("button", { name: "Source for city occupational fees" });
  await open(colorado);
  assert.equal(await coFee.textContent(), "$9 · Default");
  assert.match(
    await coTip.getAttribute("data-tip"),
    /12 months of even pay.*\$8\.64 for one worker or \$17\.28 for two\..*Denver.*Glendale.*Greenwood Village.*Sheridan/,
  );
  assert.equal(await page.getByRole("button", { name: "Source for city income tax" }).count(), 0);
  await fits();
  await open({ ...colorado, homeOverrides: { home: "US-CO", year: 2026, cityEffectivePercentOfGross: 1 } });
  assert.equal(await coFee.textContent(), "$3,000 at 1% · User-entered");
  assert.equal(await coTip.count(), 0);
  assert.equal(await page.locator("#us-estimate dt", { hasText: "City income tax" }).count(), 1);
  // Delaware's row excludes §125 health premiums, shows no false percentage, and keeps its explanation in the tooltip.
  const delaware = {
    ...single,
    home: "US-DE",
    filingUnit: {
      ...single.filingUnit,
      adults: [{ ...worker, grossAnnualWages: 100000, annualHealthPremium: 24000 }],
    },
  };
  const deCity = page.locator('#us-estimate [data-line="city-income"]');
  const deTip = page.locator("#us-estimate").getByRole("button", { name: "Source for city income tax" });
  await open(delaware);
  assert.equal(await deCity.textContent(), "$66 · Default");
  assert.doesNotMatch(await deCity.textContent(), /%/);
  assert.match(await deTip.getAttribute("data-tip"), /Section 125 pretax health premiums.*401\(k\).*Wilmington/);
  assert.equal(await page.locator("#us-topic-cityEffectivePercentOfGross").textContent(), "Estimated tax $65.89");
  await fits();
  await open({ ...delaware, homeOverrides: { home: "US-DE", year: 2026, cityEffectivePercentOfGross: 1 } });
  assert.equal(await deCity.textContent(), "$1,000 at 1% · User-entered");
  const kyOverrides = { home: kentucky.home, year: kentucky.year };
  await open({ ...kentucky, homeOverrides: { ...kyOverrides, countyEffectivePercentOfGross: 0 } });
  await check("#us-estimate", "$0 at 0% · User-entered", 1389, kyNote);
  await open({ ...kentucky, homeOverrides: { ...kyOverrides, cityEffectivePercentOfGross: 1 } });
  await check("#us-estimate", 3235, "$3,000 at 1% · User-entered", kyNote);
  const overrides = { home: single.home, year: single.year };
  await open({ ...single, homeOverrides: { ...overrides, countyEffectivePercentOfGross: 2 } });
  await check("#us-estimate", "$600 at 2% · User-entered", 68);
  await open({ ...single, homeOverrides: { ...overrides, cityEffectivePercentOfGross: 1 } });
  await check("#us-estimate", 648, "$300 at 1% · User-entered");
  await open({
    ...single,
    homeOverrides: { ...overrides, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 },
  });
  await check("#us-estimate", "$0 at 0% · User-entered", "$0 at 0% · User-entered");
  const help = page.getByRole("button", { name: "About county effective % of gross wages" });
  assert.match(await help.getAttribute("data-tip"), /Basic county and city rates total .*The Basic benchmark uses/);

  function joint(wages, pension, expenses) {
    return {
      ...family,
      home: "US-MD",
      household: { annualMiles: 0, annualTaxableSpending: 0 },
      filingUnit: {
        ...family.filingUnit,
        adults: [
          { ...worker, age: 60, grossAnnualWages: wages, annualQualifyingPension: pension, mdPension: "unclassified" },
          { ...worker, id: "spouse", age: 60, grossAnnualWages: 0 },
        ],
        dependents: [],
        mdPensionDisability: false,
        dependentCare: {
          persons: [{ personId: "spouse", ageAtCare: 60, incapableOfSelfCare: true, netExpenses: expenses }],
        },
      },
    };
  }
  const unavailable = "Unavailable until the income tax return is complete.";
  const box = kind => page.locator(`#us-topic-${kind}EffectivePercentOfGross`);
  for (const home of ["US-MD", "US-TX"]) {
    const root = home === "US-MD" ? "#us-estimate" : "#us-comparison";
    for (const [scenario, amount, ranked] of [
      [joint(90000, 70, 268), "$6,885", false],
      [joint(70000, 79, 266), "$5,355", false],
      [joint(89971, 30, 271), "$19,157", true],
    ]) {
      await open({ ...scenario, home });
      if (home === "US-TX") await page.selectOption("#us-destination", "US-MD");
      assert.equal(await page.textContent(`${root} h3`), ranked ? "Estimated yearly tax" : "Known yearly tax subtotal");
      assert.equal(await page.textContent(`${root} .us-total`), amount);
      if (home === "US-TX")
        assert.match(await help.getAttribute("data-tip"), /Basic county and city rates total 0% of gross wages\./);
      if (ranked) {
        await check(root, 2138, 223);
        continue;
      }
      assert.match(await page.textContent(root), /Classify each recipient/);
      await check(root, unavailable, unavailable);
      for (const kind of ["county", "city"]) {
        const tip = page.locator(root).getByRole("button", { name: `Source for ${kind} income tax` });
        assert.ok((await tip.getAttribute("data-tip")).startsWith(unavailable));
        if (home === "US-MD") assert.equal(await box(kind).textContent(), "Unavailable");
      }
      if (home === "US-MD") {
        assert.ok((await help.getAttribute("data-tip")).startsWith(unavailable));
        await page.selectOption("#us-level", "Advanced");
        for (const kind of ["county", "city"]) {
          assert.equal(await box(kind).inputValue(), "");
          assert.equal(await box(kind).getAttribute("placeholder"), "Unavailable");
        }
        await fits();
      }
    }
  }
  await open({ ...joint(90047, 20, 273), homeOverrides: { ...overrides, countyEffectivePercentOfGross: 0 } });
  await check("#us-estimate", "$0 at 0% · User-entered", 223);
  assert.equal(await page.textContent("#us-estimate .us-total"), "$17,033");
  const mixed = joint(90000, 500, 268);
  await open({ ...mixed, homeOverrides: { ...overrides, cityEffectivePercentOfGross: 1 } });
  await check("#us-estimate", unavailable, "$900 at 1% · User-entered");
  assert.equal(await page.textContent("#us-estimate .us-total"), "$7,785");
  await page.selectOption("#us-level", "Advanced");
  assert.equal(await box("county").inputValue(), "");
  assert.equal(await box("city").inputValue(), "1");
  await open({ ...mixed, homeOverrides: { ...overrides, countyEffectivePercentOfGross: 0 } });
  await check("#us-estimate", "$0 at 0% · User-entered", unavailable);
  assert.equal(await page.textContent("#us-estimate .us-total"), "$6,885");
}

const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const page = await context.newPage();
      finishEdits(page);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => {
        if (/^https?:/.test(request.url())) errors.push(request.url());
      });
      const arrivals = [];
      page.on("worker", worker => arrivals.push(worker.url()));
      const total = async amount => {
        await page.locator(".us-total").waitFor();
        assert.equal(await page.textContent(".us-total"), amount, `${width} ${colorScheme}`);
      };
      const draft = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft"));
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const copy = page.locator("#copy-link");
      const open = async scenario => {
        await page.goto("about:blank");
        await page.goto(address(scenario));
      };
      await page.goto(`${file}#s=1&country=US&year=2026`);
      assert.equal(await page.textContent("#us-origin-wages-1"), "Default");
      await page.fill("#us-wages-1", "1");
      await page.fill("#us-wages-1", "0");
      await page.reload();
      assert.equal(await page.textContent("#us-origin-wages-1"), "User-entered");
      assert.equal(await page.textContent("#us-origin-age-1"), "Default");

      const wv = structuredClone(family);
      wv.home = "US-WV";
      wv.filingUnit.adults[0].grossAnnualWages = 280000;
      wv.filingUnit.adults[1].grossAnnualWages = 170000;
      const city = page.locator('#us-estimate [data-line="city-income"]');
      await open(wv);
      assert.match(await city.textContent(), /^\$39 · Default · .*104 covered worker-weeks/);
      assert.doesNotMatch(await city.textContent(), /%/);
      assert.equal(await page.getByRole("button", { name: "Source for municipal service fee" }).count(), 1);
      const cityRate = page.locator("#us-topic-cityEffectivePercentOfGross");
      const cityOrigin = page.locator("#us-topic-cityEffectivePercentOfGross-origin");
      const fee = "Municipal service fee $38.54";
      assert.equal(await cityRate.textContent(), fee);
      await page.selectOption("#us-level", "Advanced");
      await page.getByRole("button", { name: "About county effective % of gross wages" }).focus();
      const countyHelp = await page.locator("#tip:visible").textContent();
      assert.match(countyHelp, /municipal service fee per worker/);
      assert.doesNotMatch(countyHelp, /%|Basic county and city rates total/i);
      await page.keyboard.press("Escape");
      const checkFee = async () => {
        assert.match(await city.textContent(), /^\$39 · Default · .*104 covered worker-weeks/);
        assert.equal(await cityRate.inputValue(), "");
        assert.equal(await cityRate.getAttribute("placeholder"), fee);
        assert.equal(await cityOrigin.textContent(), "Default");
        assert.equal(draft().homeOverrides?.cityEffectivePercentOfGross, undefined);
        await fits();
      };
      await checkFee();
      await cityRate.fill("0.03");
      assert.equal(await city.textContent(), "$135 at 0.03% · User-entered");
      assert.equal(await cityRate.inputValue(), "0.03");
      assert.equal(await cityOrigin.textContent(), "User-entered");
      assert.equal(draft().homeOverrides.cityEffectivePercentOfGross, 0.03);
      await fits();
      await page.getByRole("button", { name: "Clear city effective % of gross wages" }).click();
      await checkFee();

      await open({ ...wv, homeOverrides: { home: wv.home, year: 2026, cityEffectivePercentOfGross: 0.03 } });
      assert.equal(await city.textContent(), "$135 at 0.03% · User-entered");
      await fits();

      const indiana = { ...owner, home: "US-IN" };
      const bill = { home: "US-IN", year: 2026, annualPropertyBill: 2500 };
      const countyLine = page.locator('#us-estimate [data-line="county-income"]');
      await open({ ...indiana, homeOverrides: { ...bill, inCountyFips: "057" } });
      assert.equal(await countyLine.textContent(), "$1,062 · CT-40 · Default");
      const source = page.locator("#us-estimate").getByRole("button", { name: "Source for county income tax" });
      assert.match(await source.getAttribute("data-tip"), /CT-40|p414-in-ct40/i);
      await fits();
      await open({ ...indiana, homeOverrides: { ...bill, countyEffectivePercentOfGross: 1 } });
      assert.equal(await countyLine.textContent(), "$1,010 at 1% · User-entered");

      await newYorkLocalRow(page, open, fits);
      await oregonLocalRow(page, open, fits);
      await householdLocalRows(page, open, fits);
      await open(owner);
      await total("$29,660");
      assert.equal(await page.getByRole("heading", { name: "Wage household", exact: true }).count(), 1);
      await page.getByText("Household assumptions", { exact: true }).click();
      await page.getByRole("button", { name: "Source for earner 1 roth 401(k)" }).focus();
      assert.ok((await page.textContent("#tip")).length > 0);
      await page.keyboard.press("Escape");
      await fits();

      const restored = structuredClone(family);
      restored.filingUnit.adults[0].grossAnnualWages = 63999.5;
      restored.household.annualTaxableSpending = 12000.49;
      await dependentCredits(page, open, draft);
      await open(restored);
      await total("$13,477");
      if (width <= 430) {
        assert.ok(
          await page.locator("#us-filing").evaluate(select => select.offsetWidth === select.form.clientWidth),
          "The filing status selector takes the full form width on phones",
        );
      }
      assert.deepEqual(draft().filingUnit, family.filingUnit);
      assert.deepEqual(draft().household, family.household);
      await page.fill("#us-wages-1", "64,99");
      assert.match(await page.textContent("#us-form-error"), /annual wages for earner 1/);
      await page.fill("#us-wages-1", "64,999.50");
      await page.locator("#us-wages-1").blur();
      await total("$13,674");
      assert.equal(await page.inputValue("#us-wages-1"), "65,000");
      await page.fill("#us-wages-2", "40999.5");
      await total("$13,870");
      assert.equal(draft().filingUnit.adults[1].grossAnnualWages, 41000);
      await page.fill("#us-dependent-age-1", "121");
      assert.match(await page.textContent("#us-form-error"), /age for dependent 1 from 0 to 120/);
      assert.equal(await page.locator("#us-unfinished").count(), 1);
      assert.equal(await page.locator("#us-estimate .us-total").count(), 1);
      await page.fill("#us-dependent-age-1", "120");
      await total("$15,570");
      assert.equal(draft().filingUnit.dependents[0].age, 120);
      await page.fill("#us-dependent-age-1", "17");
      await total("$15,570");
      await page.fill("#us-count", "0");
      await total("$16,070");

      await page.fill("#us-count", "1");
      assert.match(await page.textContent("#us-form-error"), /age for dependent 1/);
      await page.fill("#us-dependent-age-1", "8");
      await page.getByRole("button", { name: "About dependent credit eligibility" }).focus();
      assert.match(await page.textContent("#tip"), /Default answers follow the age.*keep your answer/);
      await page.keyboard.press("Escape");
      assert.equal(await page.isChecked("#us-childTaxCreditQualifyingChild-1"), true);
      await total("$13,870");
      await page.fill("#us-count", "7");
      assert.match(await page.textContent("#us-form-error"), /dependents from 0 to 6/);
      assert.equal(await page.locator("#us-unfinished").count(), 1);
      assert.equal(await page.locator("#us-estimate .us-total").count(), 1);
      await page.fill("#us-count", "1");
      await page.fill("#us-age-2", "");
      assert.match(await page.textContent("#us-form-error"), /age for earner 2/);
      assert.equal(await page.getAttribute("#us-age-2", "max"), "120");
      await page.fill("#us-age-2", "121");
      assert.match(await page.textContent("#us-form-error"), /age for earner 2 from 0 to 120/);
      assert.equal(await page.locator("#us-unfinished").count(), 1);
      await page.fill("#us-age-2", "120");
      await page.locator(".us-total").waitFor();
      assert.equal(draft().filingUnit.adults[1].age, 120);
      await page.fill("#us-age-2", "40");
      await total("$13,870");
      await page.locator("#us-dependents summary").click();
      // Keep the original explicit CTC claim through the stepchild and SSN edits.
      await page.uncheck("#us-childTaxCreditQualifyingChild-1");
      await page.check("#us-childTaxCreditQualifyingChild-1");
      await page.selectOption("#us-relationship-1", "stepchild");
      await page.fill("#us-months-1", "10");
      await page.check("#us-fullTimeStudent-1");
      await page.check("#us-permanentlyDisabled-1");
      await page.uncheck("#us-eligibleSsn-1");
      await total("$15,570");
      await page.uncheck("#us-childTaxCreditQualifyingChild-1");
      await total("$16,070");
      await page.check("#us-otherDependentCreditEligible-1");
      await total("$15,570");
      const dep = draft().filingUnit.dependents[0];
      assert.deepEqual(
        [dep.relationship, dep.monthsInHome, dep.fullTimeStudent, dep.permanentlyDisabled],
        ["stepchild", 10, true, true],
      );
      await fits();
      await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
      await copy.click();
      const shared = await page.inputValue("#share-url");
      assert.equal(shared, page.url());
      await page.goto("about:blank");
      await page.goto(shared);
      await total("$15,570");
      assert.equal(await page.inputValue("#us-relationship-1"), "stepchild");
      assert.equal(await page.locator("#us-permanentlyDisabled-1").isChecked(), true);
      assert.equal(await page.textContent("#us-origin-months-1"), "User-entered");
      assert.equal(await page.textContent("#us-origin-eitcQualifyingChild-1"), "Default");

      const oversizedFamily = structuredClone(family);
      oversizedFamily.filingUnit.dependents = Array.from({ length: 7 }, (_, i) => ({
        ...family.filingUnit.dependents[0],
        id: `child-${i}`,
      }));
      await open(oversizedFamily);
      assert.match(await page.textContent("#us-form-error"), /dependents from 0 to 6/);
      assert.equal(await copy.isDisabled(), true);
      assert.equal(draft().filingUnit.dependents.length, 7);
      await page.fill("#us-count", "6");
      await page.locator(".us-total").waitFor();
      assert.equal(draft().filingUnit.dependents.length, 6);
      await fits();

      const low = structuredClone(family);
      low.filingUnit = {
        filingStatus: "single",
        eligibleForFilingStatus: true,
        adults: [{ id: "adult-1", age: 24, eligibleSsn: true, grossAnnualWages: 5000, annualHealthPremium: 0 }],
        dependents: [],
      };
      low.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
      await open(low);
      await total("$383");
      await page.fill("#us-age-1", "25");
      await total("-$2");
      await page.uncheck("#us-ssn-1");
      await total("$383");
      await page.check("#us-ssn-1");
      await page.fill("#us-age-1", "24");
      await page.selectOption("#us-filing", "married-filing-jointly");
      assert.equal(await page.locator("#us-unfinished").count(), 1);
      await page.fill("#us-wages-2", "5000");
      assert.match(await page.textContent("#us-form-error"), /age for earner 2/);
      await page.fill("#us-age-2", "24");
      await total("$765");
      await page.fill("#us-age-2", "25");
      await total("$101");
      await page.fill("#us-count", "1");
      await page.fill("#us-dependent-age-1", "8");
      // The new default adds $1,125 ACTC. Opt out to retain the original EITC-only and filing-status checks.
      await total("-$3,769");
      await page.uncheck("#us-childTaxCreditQualifyingChild-1");
      await total("-$2,644");
      await page.selectOption("#us-filing", "head-of-household");
      await page.fill("#us-wages-1", "100000");
      // No child tax credit claimed, no remaining EITC, zero other taxes except FICA.
      await total("$17,244");
      await page.selectOption("#us-filing", "single");
      await total("$20,826");
      assert.equal(await page.locator("#us-wages-2").count(), 0);
      await fits();

      const codes = await page.locator("#us-home option").evaluateAll(options => options.map(el => el.value));
      const missing = codes.find(code => !collected.includes(code));
      if (missing) {
        await page.selectOption("#us-home", missing);
        await page.getByRole("heading", { name: "Coverage gap" }).waitFor();
        assert.equal(await page.locator(".us-total").count(), 0);
      }

      await page.click("#switch-country");
      await settle(page);
      assert.equal(await page.inputValue("#income"), "75,000");
      await page.click("#switch-country");
      assert.equal(await page.inputValue("#us-wages-1"), "100,000");
      assert.equal(await page.inputValue("#us-home"), missing ?? "US-TX");
      assert.ok(arrivals.some(url => url.startsWith("blob:")));

      // Oklahoma amounts are the signed totals from p1023/eligibility.json, displayed to dollars.
      const ok = {
        ...owner,
        home: "US-OK",
        tenure: "renter",
        household: { annualTaxableSpending: 0, annualMiles: 0 },
        homeOverrides: undefined,
        filingUnit: {
          ...owner.filingUnit,
          adults: [{ ...owner.filingUnit.adults[0], grossAnnualWages: 49999, annualHealthPremium: 0 }],
        },
      };
      const withheld = async path => {
        await page.locator("#us-estimate h3", { hasText: "Known yearly tax subtotal" }).waitFor();
        assert.ok((await page.textContent("#us-estimate")).includes(path), path);
      };
      const assumed = async (amount, answers, root = "#us-estimate") => {
        await page.locator(`${root} h3`, { hasText: "Estimated yearly tax" }).waitFor();
        assert.equal(await page.textContent(`${root} .us-total`), amount);
        for (const [label, value] of answers) {
          const term = page.locator(`${root} dt`, { hasText: label });
          assert.equal(await term.evaluate(el => el.nextElementSibling.textContent), `${value} assumed`, label);
        }
      };
      const federalZero = ["Federal EITC received (USD)", "$0"];
      const stateZero = ["Oklahoma EITC received (USD)", "$0"];
      const otherZero = ["Oklahoma other receipts (USD)", "$0"];
      const ordinary = ["Oklahoma 538-S eligibility", "Ordinary claim"];
      const receipts = [otherZero, federalZero, stateZero];
      const federal = page.locator("#us-topic-okReceived-federal");
      const state = page.locator("#us-topic-okReceived-oklahoma");
      await open({
        ...ok,
        filingUnit: {
          ...ok.filingUnit,
          adults: [{ ...ok.filingUnit.adults[0], grossAnnualWages: 15000 }],
        },
      });
      await assumed("$891", [ordinary, ...receipts]);
      await page.selectOption("#us-topic-okSalesClaim", "excluded");
      await total("$931");
      assert.equal(draft().filingUnit.okEitcReceived, undefined);
      assert.equal(await federal.count(), 0);

      await open(ok);
      await assumed("$9,345", [ordinary, ...receipts]);
      assert.equal(await federal.count(), 1);
      assert.equal(await state.count(), 1);
      await page.selectOption("#us-topic-okSalesClaim", "ordinary");
      // #1227 discloses even a zero award. Exclusion rules out the claim entirely.
      await assumed("$9,345", receipts);
      await page.selectOption("#us-topic-okSalesClaim", "excluded");
      await total("$9,345");
      assert.equal(await federal.count(), 0);
      const claim = page.locator("#us-topic-okSalesClaim");
      assert.match(await claim.locator('option[value="disability"]').textContent(), /employment/i);
      const help = page.getByRole("button", { name: "About oklahoma 538-s eligibility" });
      await help.focus();
      assert.match(await page.locator("#tip:visible").textContent(), /physical disability.*employment.*proof/i);
      await fits();
      await page.keyboard.press("Escape");
      await page.selectOption("#us-topic-okSalesClaim", "disability");
      await assumed("$9,305", receipts);
      await federal.fill("2");
      await total("$9,345");
      assert.deepEqual(draft().filingUnit.okEitcReceived, { federal: 2 });
      assert.equal(draft().filingUnit.okOtherReceipts, undefined);
      await federal.fill("");
      await assumed("$9,305", receipts);
      await page.fill("#us-topic-okOtherReceipts", "0");
      await assumed("$9,305", [federalZero, stateZero]);
      await federal.fill("0.24");
      await assumed("$9,305", [stateZero]);
      await state.fill("1.25");
      await total("$9,305");
      await page.reload();
      await total("$9,305");
      assert.equal(await federal.inputValue(), "0.24");
      assert.equal(await state.inputValue(), "1.25");
      assert.equal(await page.locator("#us-topic-okPropertyClaim").count(), 0);
      await fits();
      if (width < 1280 && process.argv.includes("--screenshots")) {
        const dir = new URL("../p1041/screenshots/", import.meta.url);
        mkdirSync(dir, { recursive: true });
        await page.locator("#us-topics").evaluate(el => el.scrollIntoView());
        await page.screenshot({ path: fileURLToPath(new URL(`ok-${width}-${colorScheme}.png`, dir)) });
      }
      await state.fill("");
      await assumed("$9,305", [stateZero]);
      await page.selectOption("#us-topic-okSalesClaim", "ordinary");
      await assumed("$9,345", [stateZero]);
      await page.selectOption("#us-topic-okSalesClaim", "excluded");
      await total("$9,345");
      assert.equal(await state.count(), 0);
      await fits();

      await open({
        ...ok,
        tenure: "owner",
        homeOverrides: { home: "US-OK", year: 2026, annualPropertyBill: 116, propertyReliefAlreadyIncluded: true },
        filingUnit: {
          ...ok.filingUnit,
          adults: [{ ...ok.filingUnit.adults[0], age: 64, januaryFirstBirthday: true, grossAnnualWages: 0 }],
          okSalesClaim: "excluded",
        },
      });
      await assumed("$116", [["Oklahoma 538-H eligibility", "Use age test, no disability"]]);
      await page.selectOption("#us-topic-okPropertyClaim", "eligible");
      await page.fill("#us-topic-okOtherReceipts", "10000");
      await state.fill("0");
      await assumed("$100", [federalZero]);
      await federal.fill("0");
      await total("$100");
      await fits();

      await open({
        ...ok,
        filingUnit: {
          ...ok.filingUnit,
          dependents: [
            { ...family.filingUnit.dependents[0], monthsInHome: 7 },
            {
              ...family.filingUnit.dependents[0],
              id: "other",
              age: 19,
              eligibleSsn: false,
              childTaxCreditQualifyingChild: false,
              eitcQualifyingChild: false,
              otherDependentCreditEligible: true,
            },
          ],
        },
      });
      await withheld("okSalesResident");
      assert.equal(await page.locator("#us-topic-okSalesResident-2").count(), 0);
      await page.selectOption("#us-topic-okSalesResident-1", "true");
      await federal.fill("0");
      await state.fill("0");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.equal(draft().filingUnit.dependents[0].okSalesResident, true);
      await fits();

      // The payment alone rules out both claims. Neither residence nor
      // 538-H eligibility can change the signed total (p1041.md).
      await open({
        ...ok,
        tenure: "owner",
        homeOverrides: { home: "US-OK", year: 2026, annualPropertyBill: 500, propertyReliefAlreadyIncluded: true },
        filingUnit: {
          ...ok.filingUnit,
          adults: [{ ...ok.filingUnit.adults[0], grossAnnualWages: 48000 }],
          dependents: [{ ...family.filingUnit.dependents[0], monthsInHome: 7 }],
        },
      });
      await withheld("okSalesResident");
      for (const topic of ["Household", "Retirement"]) {
        await page.selectOption("#us-topic", topic);
        await withheld("okSalesResident");
        await federal.fill("2001");
        await total("$6,446");
        assert.equal(await page.locator("#us-topic-okSalesResident-1").count(), 0);
        assert.equal(await page.locator("#us-topic-okPropertyClaim").count(), 0);
        assert.deepEqual(draft().filingUnit.okEitcReceived, { federal: 2001 });
        await fits();
        await federal.fill("2000");
        await withheld("okSalesResident");
      }

      // Maine asks only for the Star 5 part of the existing federal payment.
      const me = structuredClone(family);
      me.home = "US-ME";
      me.filingUnit.dependentCare = { persons: [{ personId: "child", ageAtCare: 8, netExpenses: 6000 }] };
      const star = page.locator("#us-topic-meStar5");
      const regular = page.locator("#us-topic-meRegular");
      const regularCare = [["Maine Star 5 care (USD)", "$0"]];
      await open(me);
      await assumed("$15,099", regularCare);
      await page.selectOption("#us-topic", "Dependent care");
      await star.fill("0");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      await total("$15,099");
      assert.deepEqual(draft().filingUnit.meCareProviderExpenses, { regular: 6000, star5: 0 });
      await star.fill("6001");
      assert.equal(await star.getAttribute("aria-invalid"), "true");
      await star.fill("2500");
      await page.reload();
      assert.equal(await star.inputValue(), "2500");
      assert.equal(await regular.textContent(), "$3,500.00");
      await page.getByRole("button", { name: "About maine star 5 care (usd)" }).focus();
      assert.match(await page.locator("#tip:visible").textContent(), /Star 5 Quality Certificate.*zero/i);
      await page.keyboard.press("Escape");
      await fits();
      if (width < 1280 && process.argv.includes("--maine-screenshots")) {
        const dir = new URL("../p1052/screenshots/", import.meta.url);
        mkdirSync(dir, { recursive: true });
        await page.locator("#us-topics").evaluate(el => el.scrollIntoView());
        await page.screenshot({ path: fileURLToPath(new URL(`me-${width}-${colorScheme}.png`, dir)) });
      }
      await page.getByRole("button", { name: "Clear maine star 5 care (usd)" }).click();
      await assumed("$15,099", regularCare);
      assert.equal(draft().filingUnit.meCareProviderExpenses, undefined);
      await page.selectOption("#us-level", "Advanced");
      await star.fill("6000");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.equal(await regular.textContent(), "$0.00");
      await fits();
      await page.fill("#us-topic-care-expenses-1", "50");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.equal(await star.count(), 0);
      assert.equal(draft().filingUnit.meCareProviderExpenses, undefined);
      await open({ ...me, home: "US-MD" });
      await page.selectOption("#us-topic", "Dependent care");
      await page.locator("#us-estimate .us-total").waitFor();
      assert.equal(await star.count(), 0);
      await page.selectOption("#us-destination", "US-ME");
      await assumed("$15,099", regularCare, "#us-comparison");
      await star.fill("0");
      await page.locator("#us-comparison h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.equal(await page.textContent("#us-comparison .us-total"), "$15,099");
      await fits();
      await page.selectOption("#us-destination", "");
      await star.waitFor({ state: "detached" });

      // The service age can stay zero after the newborn residence exception ends.
      const newborn = {
        ...owner,
        home: "US-ME",
        homeOverrides: undefined,
        household: {},
        seniorResidence: "launch-2026",
        filingUnit: {
          ...family.filingUnit,
          adults: [
            { id: "adult-1", age: 36, eligibleSsn: true, grossAnnualWages: 65000 },
            { id: "adult-2", age: 35, eligibleSsn: true, grossAnnualWages: 45000 },
          ],
          dependents: [
            { ...family.filingUnit.dependents[0], id: "child-1", age: 0, monthsInHome: 4 },
            { ...family.filingUnit.dependents[0], id: "child-2", age: 5 },
          ],
          dependentCare: {
            persons: [
              { personId: "child-1", ageAtCare: 0, netExpenses: 7000 },
              { personId: "child-2", ageAtCare: 5, netExpenses: 100 },
            ],
          },
        },
      };
      await open(newborn);
      await page.selectOption("#us-topic", "Dependent care");
      await star.fill("3000");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      const stale = draft();
      assert.deepEqual(stale.filingUnit.meCareProviderExpenses, { regular: 4100, star5: 3000 });
      await page.locator("#us-dependent-age-1").typeOnly("1");
      await page.keyboard.press("Tab");
      const checkAgeEdit = async () => {
        await total("$18,864");
        assert.equal(draft().filingUnit.meCareProviderExpenses, undefined);
        assert.equal(draft().filingUnit.dependentCare.persons[0].ageAtCare, 0);
        assert.equal(await star.count(), 0);
        await fits();
      };
      await checkAgeEdit();
      await page.reload();
      await checkAgeEdit();
      stale.filingUnit.dependents[0].age = 1;
      await open({ ...newborn, filingUnit: stale.filingUnit });
      await checkAgeEdit();

      // #1053 New Hampshire DP-8 collects town (ratio + education rate), net assessment and share.
      const nh = {
        ...owner,
        home: "US-NH",
        homeOverrides: undefined,
        household: {},
        filingUnit: {
          ...owner.filingUnit,
          filingStatus: "single",
          adults: [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 15000 }],
          dependents: [],
        },
      };
      const nhTown = page.locator("#us-topic-nhDp8Town");
      const nhRates = page.locator("#us-topic-nhDp8Rates");
      const nhAssessment = page.locator("#us-topic-nhDp8Assessment");
      const nhShare = page.locator("#us-topic-nhDp8Share");
      await open(nh);
      // No DP-8: $6,653.13 property + $189.89 fuel + $1,019.59 payroll − $475 EITC.
      const townMissing = ["New Hampshire DP-8 town", "No relief without a town"];
      const noParcel = [
        townMissing,
        ["NH DP-8 net assessed value (USD)", "No relief without an assessment"],
        ["NH DP-8 qualifying ownership share (%)", "No relief without an ownership share"],
      ];
      await assumed("$7,388", noParcel);
      await page.selectOption("#us-topic", "Home");
      await nhTown.selectOption("manchester");
      await nhRates.waitFor();
      assert.equal(await nhRates.textContent(), "Ratio 0.99 · $0.99/$1,000");
      await nhAssessment.fill("487100");
      await nhShare.fill("100");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.deepEqual(draft().nhHomesteadRelief, {
        town: "manchester",
        equalizationRatio: 0.99,
        stateEducationTaxPerThousand: 0.99,
        assessedValueAfterExemptions: 487100,
        qualifyingHomesteadPercent: 100,
      });
      await nhShare.fill("101");
      assert.equal(await nhShare.getAttribute("aria-invalid"), "true");
      await nhShare.fill("10");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      await page.reload();
      assert.equal(await nhTown.inputValue(), "manchester");
      assert.equal(await nhAssessment.inputValue(), "487100");
      assert.equal(await nhShare.inputValue(), "10");
      assert.equal(await nhRates.textContent(), "Ratio 0.99 · $0.99/$1,000");
      await page.getByRole("button", { name: "About new hampshire dp-8 town" }).focus();
      assert.match(await page.locator("#tip:visible").textContent(), /equalization ratio.*state education tax rate/i);
      await page.keyboard.press("Escape");
      await fits();
      if (width < 1280 && process.argv.includes("--nh-screenshots")) {
        const dir = new URL("../p1053/screenshots/", import.meta.url);
        mkdirSync(dir, { recursive: true });
        await page.locator("#us-topics").evaluate(el => el.scrollIntoView());
        await page.screenshot({ path: fileURLToPath(new URL(`nh-${width}-${colorScheme}.png`, dir)) });
      }
      await page.getByRole("button", { name: "Clear new hampshire dp-8 town" }).click();
      await assumed("$7,388", [townMissing]);
      assert.deepEqual(draft().nhHomesteadRelief, {
        assessedValueAfterExemptions: 487100,
        qualifyingHomesteadPercent: 10,
      });
      // Raising wages above the cap hides the DP-8 inputs and clears the stale parcel.
      await page.locator("#us-wages-1").typeOnly("50000");
      await page.keyboard.press("Tab");
      await page.locator("#us-estimate h3", { hasText: "Estimated yearly tax" }).waitFor();
      await nhTown.waitFor({ state: "detached" });
      assert.equal(draft().nhHomesteadRelief, undefined);
      await fits();
      // NH comparison column exposes the same inputs and hides them when another destination is chosen.
      await open({ ...nh, home: "US-MA" });
      await page.selectOption("#us-topic", "Home");
      await page.locator("#us-estimate .us-total").waitFor();
      assert.equal(await nhTown.count(), 0);
      await page.selectOption("#us-destination", "US-NH");
      // MA defaults change the property and gas amounts. Manchester then pays $215.62 (p1053).
      await assumed("$9,295", noParcel, "#us-comparison");
      await nhTown.selectOption("manchester");
      await nhAssessment.fill("487100");
      await nhShare.fill("100");
      await page.locator("#us-comparison h3", { hasText: "Estimated yearly tax" }).waitFor();
      assert.equal(await page.textContent("#us-comparison .us-total"), "$9,079");
      await fits();
      await page.selectOption("#us-destination", "");
      await nhTown.waitFor({ state: "detached" });

      // #836 pension classifications survive a reload, including a federally penalty-free early payment.
      for (const [home, kind] of [
        ["US-AL", "military"],
        ["US-AR", "military"],
        ["US-AR", "taxable"],
        ["US-MS", "taxable"],
        ["US-KY", 3000],
        ["US-LA", 3000],
        ["US-OK", 3000],
      ]) {
        const portion = typeof kind === "number";
        const pension = `${home.slice(3).toLowerCase()}${portion ? "Exempt" : ""}Pension`;
        const senior = structuredClone(owner);
        Object.assign(senior, {
          home,
          tenure: "renter",
          housingSubsidyStatus: "unsubsidized",
          household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 800, qualifyingRentMonths: 12 },
        });
        delete senior.homeOverrides;
        Object.assign(senior.filingUnit.adults[0], {
          age: kind === "taxable" ? 58 : 70,
          annualQualifyingPension: 10000,
          [pension]: portion ? 0 : "ordinary",
        });
        await open(senior);
        await page.locator("#us-estimate .us-total").waitFor();
        await page.selectOption("#us-topic", "Retirement");
        await page.selectOption("#us-level", "Advanced");
        if (portion) {
          const field = page.locator(`#us-topic-${pension}-1`);
          await field.fill(String(kind));
          await field.press("Tab");
        } else await page.selectOption(`#us-topic-${pension}-1`, kind);
        await page.waitForFunction(
          ([key, expected]) =>
            JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")).filingUnit.adults[0][key] === expected,
          [pension, kind],
        );
        await fits();
        await page.reload();
        await page.locator("#us-estimate .us-total").waitFor();
        assert.equal(draft().filingUnit.adults[0][pension], kind);
        await fits();
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log(
    "US wage edits, worker totals, coverage, validation and share links passed offline at three widths in both themes.",
  );
} finally {
  await browser.close();
}
