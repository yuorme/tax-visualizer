// Exercise US Retirement (pension + Social Security) and Dependent care editors offline at 375, 430 and 1280 px.
// Independent expectations are derived in docs/verification/2026/us/p730.md.
import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const file = new URL("../../../../dist/index.html", import.meta.url).href;

function link({ country, year, ...draft }) {
  return `${file}#${new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) })}`;
}

function baseScenario(home, filingUnit) {
  return {
    country: "US",
    year: 2026,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit,
    tenure: "renter",
    housingSubsidyStatus: "unsubsidized",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
  };
}

const child = (id, age) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome: 12,
  relationship: "child",
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: false,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
});

const ndSenior = baseScenario("US-ND", {
  filingStatus: "single",
  eligibleForFilingStatus: true,
  adults: [{ id: "adult-1", age: 70, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 }],
  dependents: [],
});

const ndSeniorCouple = baseScenario("US-ND", {
  filingStatus: "married-filing-jointly",
  eligibleForFilingStatus: true,
  adults: [
    { id: "adult-1", age: 68, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 },
    { id: "adult-2", age: 66, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 0 },
  ],
  dependents: [],
});

const txHohCare = baseScenario("US-TX", {
  filingStatus: "head-of-household",
  eligibleForFilingStatus: true,
  adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
  dependents: [child("dependent-1", 4)],
});

const txMfjCare = baseScenario("US-TX", {
  filingStatus: "married-filing-jointly",
  eligibleForFilingStatus: true,
  adults: [
    { id: "adult-1", age: 36, eligibleSsn: true, grossAnnualWages: 65000, annualHealthPremium: 0 },
    { id: "adult-2", age: 35, eligibleSsn: true, grossAnnualWages: 45000, annualHealthPremium: 0 },
  ],
  dependents: [child("child-1", 2), child("child-2", 5)],
});

async function exercise(page, width, theme) {
  const field = id => page.locator(`#us-topic-${id}`);
  const origin = id => field(`${id}-origin`).textContent();
  const hash = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  const draft = () => JSON.parse(hash().get("draft"));
  const settled = () => page.locator("#us-estimate .us-total").waitFor();
  const total = () => page.locator("#us-estimate .us-total").textContent();
  const topic = async name => {
    await page.selectOption("#us-topic", name);
    await settled();
  };
  const level = async name => {
    await page.selectOption("#us-level", name);
    await settled();
  };
  const open = async scenario => {
    await page.goto("about:blank");
    await page.goto(link(scenario));
    await settled();
  };
  const fill = async (id, value) => {
    await field(id).fill(String(value));
    await settled();
  };
  const fits = async label => {
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      clipped: Array.from(document.querySelectorAll("#us-topics input, #us-topics select, #us-topics button")).some(
        el => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.right > window.innerWidth + 1;
        },
      ),
    }));
    assert.ok(
      overflow.scrollWidth <= overflow.innerWidth && !overflow.clipped,
      `Viewport overflow at ${width}px ${theme} (${label}): scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}, clipped=${overflow.clipped}`,
    );
  };
  const checkTip = async (buttonName, pattern) => {
    await page.getByRole("button", { name: buttonName, exact: true }).focus();
    assert.match(await page.locator("#tip").textContent(), pattern, buttonName);
    await page.keyboard.press("Escape");
  };
  async function share() {
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
    await page.click("#copy-link");
    const saved = await page.inputValue("#share-url");
    assert.equal(saved, page.url());
    const before = draft();
    const view = hash().get("topics");
    await page.goto("about:blank");
    await page.goto(saved);
    await settled();
    assert.deepEqual(draft(), before);
    assert.equal(hash().get("topics"), view);
    return before;
  }

  // 1. Single ND senior: pension and Social Security (gross, taxable, nontaxable).
  await open(ndSenior);
  assert.equal(await total(), "$0");
  await topic("Retirement");
  assert.equal(await field("annualQualifyingPension-1").textContent(), "0");
  assert.equal(await origin("annualQualifyingPension-1"), "Default");
  assert.equal(await field("socialSecurityGross-1").textContent(), "0");
  assert.equal(await origin("socialSecurityGross-1"), "Default");
  await fits("retirement-basic");

  await level("Advanced");
  await checkTip("About earner 1 annual qualifying pension (usd)", /qualified retirement payments/i);
  await checkTip("About earner 1 gross social security benefits (usd)", /SSA-1099/i);
  await checkTip("About earner 1 taxable social security benefits (usd)", /1040 line 6b/i);
  await checkTip("About earner 1 nontaxable social security benefits (usd)", /Schedule R line 13a/i);

  await field("annualQualifyingPension-1").fill("-5");
  assert.match(await page.locator("#us-form-error").textContent(), /nonnegative/i);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  assert.equal(await page.locator(".us-total").count(), 0);

  await fill("annualQualifyingPension-1", "29999.60");
  assert.equal(draft().filingUnit.adults[0].annualQualifyingPension, 30000);
  assert.equal(await origin("annualQualifyingPension-1"), "User-entered");
  assert.equal(await total(), "$588");

  // Gross alone prompts for taxable portion (no silent fabricated taxability).
  await field("socialSecurityGross-1").fill("24000");
  assert.match(await page.locator("#us-form-error").textContent(), /taxable Social Security/i);
  assert.equal(await field("socialSecurityTaxable-1").getAttribute("aria-invalid"), "true");
  assert.equal(await page.locator("#copy-link").isDisabled(), true);

  await fill("socialSecurityTaxable-1", "11300");
  assert.deepEqual(draft().filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  assert.equal(await total(), "$1,813");
  assert.equal(await origin("socialSecurityGross-1"), "User-entered");
  assert.equal(await origin("socialSecurityTaxable-1"), "User-entered");
  assert.equal(await origin("socialSecurityNontaxable-1"), "Default");

  // Taxable + nontaxable > gross is rejected.
  await field("socialSecurityNontaxable-1").fill("13000");
  assert.match(await page.locator("#us-form-error").textContent(), /cannot exceed gross/i);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);

  await fill("socialSecurityNontaxable-1", "12700");
  assert.deepEqual(draft().filingUnit.adults[0].socialSecurityBenefits, {
    gross: 24000,
    taxable: 11300,
    nontaxable: 12700,
  });
  assert.equal(await origin("socialSecurityNontaxable-1"), "User-entered");
  assert.equal(await total(), "$1,813");
  await fits("retirement-advanced");

  if (width === 375) {
    const axe = await new AxeBuilder({ page }).include("#us-topics").analyze();
    assert.deepEqual(axe.violations, [], `Axe violations on Retirement Advanced (${width}px ${theme})`);
  }

  // Basic shows User-entered provenance and Show action opens Advanced and focuses the field.
  await level("Basic");
  assert.equal(await origin("annualQualifyingPension-1"), "User-entered");
  assert.equal(await origin("socialSecurityGross-1"), "User-entered");
  assert.equal(await total(), "$1,813");
  await page.getByRole("button", { name: "Show earner 1 annual qualifying pension (usd)", exact: true }).click();
  assert.equal(await page.inputValue("#us-level"), "Advanced");
  assert.equal(await field("annualQualifyingPension-1").evaluate(el => el === document.activeElement), true);

  // Share link round-trip preserves pension and Social Security.
  const sharedSenior = await share();
  assert.equal(sharedSenior.filingUnit.adults[0].annualQualifyingPension, 30000);
  assert.deepEqual(sharedSenior.filingUnit.adults[0].socialSecurityBenefits, {
    gross: 24000,
    taxable: 11300,
    nontaxable: 12700,
  });
  assert.equal(await total(), "$1,813");

  // Clear nontaxable only, then clear entire SS statement via gross Clear, then clear pension.
  await page
    .getByRole("button", { name: "Clear earner 1 nontaxable social security benefits (usd)", exact: true })
    .click();
  await settled();
  assert.deepEqual(draft().filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  assert.equal(await origin("socialSecurityNontaxable-1"), "Default");

  await page.getByRole("button", { name: "Clear earner 1 gross social security benefits (usd)", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.adults[0].socialSecurityBenefits, undefined);
  assert.equal(await origin("socialSecurityGross-1"), "Default");
  assert.equal(await total(), "$588");

  await page.getByRole("button", { name: "Clear earner 1 annual qualifying pension (usd)", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(await total(), "$0");

  // 2. MFJ ND senior couple: per-adult pensions and Social Security.
  await open(ndSeniorCouple);
  await topic("Retirement");
  await level("Advanced");
  await fill("annualQualifyingPension-1", "30000");
  await fill("annualQualifyingPension-2", "20000");
  await field("socialSecurityGross-1").fill("24000");
  await fill("socialSecurityTaxable-1", "16860");
  await fill("socialSecurityNontaxable-1", "7140");
  await field("socialSecurityGross-2").fill("16000");
  await fill("socialSecurityTaxable-2", "11240");
  await fill("socialSecurityNontaxable-2", "4760");
  assert.equal(await total(), "$3,179");
  await fits("retirement-mfj-advanced");

  // 3. TX Head of household: Dependent care credit, Basic/Show, home switch, share link, age sync.
  await open(txHohCare);
  assert.equal(await total(), "$6,341");
  await topic("Dependent care");
  assert.equal(await field("dependentCare").textContent(), "None");
  assert.equal(await origin("dependentCare"), "Default");
  await checkTip("About dependent care", /Form 2441/i);
  await fits("care-basic-empty");

  await level("Advanced");
  await checkTip("About dependent care claim", /Form 2441/i);
  await field("care-add").click();
  await settled();
  assert.equal(await field("care-person-1").inputValue(), "dependent-1");
  assert.equal(await field("care-age-1").inputValue(), "4");
  assert.equal(await field("care-expenses-1").inputValue(), "0");
  await checkTip("About care person 1 selection", /qualifying person/i);
  await checkTip("About care person 1 age during care", /year-end age/i);
  await checkTip("About care person 1 annual net care expenses", /work-related/i);
  await checkTip("About care person 1 incapable of self-care", /incapable of self-care/i);

  // Validation: out-of-range ageAtCare and negative netExpenses are rejected.
  await field("care-age-1").fill("2");
  assert.match(await page.locator("#us-form-error").textContent(), /3 or 4/);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  await fill("care-age-1", "4");

  await field("care-expenses-1").fill("-10");
  assert.match(await page.locator("#us-form-error").textContent(), /nonnegative/i);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);

  await fill("care-expenses-1", "6000");
  assert.deepEqual(draft().filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 }],
  });
  assert.equal(await total(), "$5,291");
  await fits("care-advanced-single");

  if (width === 375) {
    const axe = await new AxeBuilder({ page }).include("#us-topics").analyze();
    assert.deepEqual(axe.violations, [], `Axe violations on Dependent care Advanced (${width}px ${theme})`);
  }

  // Basic shows summary and Show button; total stays $5,291.
  await level("Basic");
  assert.match(await field("care-summary-1").textContent(), /Age at care 4 · \$6,000\/year/);
  assert.equal(await origin("care-summary-1"), "User-entered");
  assert.equal(await total(), "$5,291");
  await fits("care-basic-entered");
  await page.getByRole("button", { name: "Show care person 1", exact: true }).click();
  assert.equal(await page.inputValue("#us-level"), "Advanced");
  assert.equal(await field("care-expenses-1").evaluate(el => el === document.activeElement), true);

  // Dependent care survives switching home jurisdiction (not a home-only override).
  await page.selectOption("#us-home", "US-CA");
  await settled();
  assert.deepEqual(draft().filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 }],
  });
  await page.selectOption("#us-home", "US-TX");
  await settled();
  assert.equal(await total(), "$5,291");

  // Share link round-trip and country switch round-trip.
  const sharedCare = await share();
  assert.deepEqual(sharedCare.filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 }],
  });
  assert.equal(await total(), "$5,291");

  await page.click("#switch-country");
  await page.click("#switch-country");
  await settled();
  assert.equal(await page.inputValue("#us-topic"), "Dependent care");
  assert.equal(await total(), "$5,291");

  // Changing dependent year-end age to 13 syncs ageAtCare -> 13 ($6,341); ageAtCare 12 or incapable -> $5,291.
  await page.fill("#us-dependent-age-1", "13");
  await settled();
  assert.equal(await field("care-age-1").inputValue(), "13");
  assert.equal(await total(), "$6,341");
  await fill("care-age-1", "12");
  assert.equal(await total(), "$5,291");
  await fill("care-age-1", "13");
  assert.equal(await total(), "$6,341");
  await field("care-incapable-1").check();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons[0].incapableOfSelfCare, true);
  assert.equal(await total(), "$5,291");

  // 4. TX MFJ with two children in paid care, Remove, and Clear dependent care.
  await open(txMfjCare);
  assert.equal(await total(), "$12,858");
  await topic("Dependent care");
  await level("Advanced");
  await field("care-add").click();
  await settled();
  await fill("care-expenses-1", "4000");
  await field("care-add").click();
  await settled();
  assert.equal(await field("care-person-2").inputValue(), "child-2");
  assert.equal(await field("care-age-2").inputValue(), "5");
  await fill("care-expenses-2", "3000");
  assert.equal(await total(), "$10,758");
  await fits("care-advanced-two-children");

  await page.getByRole("button", { name: "Remove care person 2", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons.length, 1);

  await field("care-clear").click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare, undefined);
  assert.equal(await total(), "$12,858");
}

const browser = await chromium.launch();
try {
  for (const width of [375, 430, 1280]) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, offline: true });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", r => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      await exercise(page, width, colorScheme);
      assert.deepEqual(errors, [], `Errors at ${width}px ${colorScheme}`);
      await context.close();
    }
  }
  console.log(
    "US Retirement (pension + Social Security) and Dependent care editors passed offline at 375, 430 and 1280 px in light and dark themes.",
  );
} finally {
  await browser.close();
}
