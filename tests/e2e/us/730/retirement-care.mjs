// Exercise US Retirement (pension + Social Security) and Dependent care editors offline at 375, 430 and 1280 px.
// Independent expectations are derived in docs/verification/2026/us/p730.md.
import assert from "node:assert/strict";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { careModel, complete } from "../../../us/p1113/entry.mjs";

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

const child = (id, age, monthsInHome = 12, ctc = monthsInHome > 6) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome,
  relationship: "child",
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: false,
  childTaxCreditQualifyingChild: ctc,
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

const txHohExcludedCare = baseScenario("US-TX", {
  filingStatus: "head-of-household",
  eligibleForFilingStatus: true,
  adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 64000, annualHealthPremium: 0 }],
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
    await complete(field(id), String(value));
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

  // 1. Single ND senior: pension and Social Security (gross, taxable, nontaxable), statement-level Clear.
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
  await checkTip("About earner 1 gross social security benefits (usd)", /this recipient's own.*SSA-1099/i);
  await checkTip("About earner 1 taxable social security benefits (usd)", /split the joint line 6b/i);
  await checkTip("About earner 1 nontaxable social security benefits (usd)", /Schedule R line 13a/i);

  await complete(field("annualQualifyingPension-1"), "-5");
  assert.match(await page.locator("#us-form-error").textContent(), /nonnegative/i);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  assert.equal(await page.locator(".us-total").count(), 0);

  await fill("annualQualifyingPension-1", "29999.60");
  assert.equal(draft().filingUnit.adults[0].annualQualifyingPension, 30000);
  assert.equal(await origin("annualQualifyingPension-1"), "User-entered");
  assert.equal(await total(), "$588");

  // Gross alone prompts for taxable portion.
  await complete(field("socialSecurityGross-1"), "24000");
  assert.match(await page.locator("#us-form-error").textContent(), /taxable Social Security/i);
  assert.equal(await field("socialSecurityTaxable-1").getAttribute("aria-invalid"), "true");
  assert.equal(await page.locator("#copy-link").isDisabled(), true);

  await fill("socialSecurityTaxable-1", "11300");
  assert.deepEqual(draft().filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  assert.equal(await total(), "$1,813");
  assert.equal(await origin("socialSecurityGross-1"), "User-entered");
  assert.equal(await origin("socialSecurityTaxable-1"), "User-entered");
  assert.equal(await origin("socialSecurityNontaxable-1"), "Default");

  // Required gross/taxable pair has ONE statement-level Clear (no separate Clear button on taxable).
  assert.equal(
    await page
      .getByRole("button", { name: "Clear earner 1 taxable social security benefits (usd)", exact: true })
      .count(),
    0,
  );

  // Taxable + nontaxable > gross is rejected.
  await complete(field("socialSecurityNontaxable-1"), "13000");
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

  // Clear nontaxable only, then clear entire SS statement cleanly without error or disabling Copy Link, then clear pension.
  await page
    .getByRole("button", { name: "Clear earner 1 nontaxable social security benefits (usd)", exact: true })
    .click();
  await settled();
  assert.deepEqual(draft().filingUnit.adults[0].socialSecurityBenefits, { gross: 24000, taxable: 11300 });
  assert.equal(await origin("socialSecurityNontaxable-1"), "Default");

  await page.getByRole("button", { name: "Clear earner 1 social security benefits", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.adults[0].socialSecurityBenefits, undefined);
  assert.equal(await origin("socialSecurityGross-1"), "Default");
  assert.equal(await origin("socialSecurityTaxable-1"), "Default");
  assert.equal(await page.locator("#us-form-error").count(), 0);
  assert.equal(await page.locator("#copy-link").isDisabled(), false);
  assert.equal(await total(), "$588");

  await page.getByRole("button", { name: "Clear earner 1 annual qualifying pension (usd)", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(await total(), "$0");

  // Positive Ohio retirement credit income link: pension Clear resets both without error or disabling Copy Link.
  const ohioLinkedSenior = structuredClone(ndSenior);
  ohioLinkedSenior.filingUnit.adults[0].annualQualifyingPension = 30000;
  ohioLinkedSenior.filingUnit.adults[0].ohRetirementIncome = 10000;
  await open(ohioLinkedSenior);
  await topic("Retirement");
  await level("Advanced");
  assert.equal(await total(), "$588");
  await page.getByRole("button", { name: "Clear earner 1 annual qualifying pension (usd)", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.adults[0].annualQualifyingPension, undefined);
  assert.equal(draft().filingUnit.adults[0].ohRetirementIncome, undefined);
  assert.equal(await page.locator("#copy-link").isDisabled(), false);
  assert.equal(await total(), "$0");

  const workingSenior = structuredClone(ndSenior);
  Object.assign(workingSenior.filingUnit.adults[0], {
    grossAnnualWages: 100000,
    annualQualifyingPension: 20000,
    socialSecurityBenefits: { gross: 24000, taxable: 20400, nontaxable: 3600 },
  });
  await open(workingSenior);
  await topic("Retirement");
  await level("Advanced");
  assert.equal(await page.locator("#us-estimate h3").first().textContent(), "Known yearly tax subtotal");
  await checkTip("About earner 1 nd pension exclusions", /launch example assumes an ordinary private pension/);
  await field("ndPensionExclusions-1").selectOption("none");
  await settled();
  assert.deepEqual(draft().filingUnit.adults[0].ndPensionExclusions, {});
  assert.equal(await total(), "$30,069");
  await complete(field("ndPension-military-1"), "20001");
  assert.match(await page.locator("#us-form-error").textContent(), /cannot exceed/);
  await fill("ndPension-military-1", "");
  assert.deepEqual(draft().filingUnit.adults[0].ndPensionExclusions, {});
  assert.equal(await total(), "$30,069");

  await fill("ndPension-railroad-1", "10000");
  await complete(field("annualQualifyingPension-1"), "-1");
  await field("ndPensionExclusions-1").selectOption("none");
  await field("ndPensionExclusions-1").selectOption("amounts");
  await complete(field("ndPension-military-1"), "10000");
  await fill("annualQualifyingPension-1", "20000");
  assert.deepEqual(draft().filingUnit.adults[0].ndPensionExclusions, { railroad: 10000, military: 10000 });
  assert.equal(await total(), "$29,679");

  await field("ndPensionExclusions-1").selectOption("none");
  await settled();
  await fill("ndPension-military-1", "8000");
  assert.equal(await total(), "$29,913");
  await fill("ndPension-railroad-1", "10000");
  await fill("ndPension-peaceOfficer-1", "2000");
  assert.equal(await total(), "$29,679");
  await complete(field("ndPension-peaceOfficer-1"), "2000.01");
  assert.match(await page.locator("#us-form-error").textContent(), /cannot exceed/);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  await fill("ndPension-peaceOfficer-1", "2000");
  await complete(field("annualQualifyingPension-1"), "19999");
  assert.match(await page.locator("#us-form-error").textContent(), /cannot exceed/);
  await fill("annualQualifyingPension-1", "20000");
  await fits("classified ND pension");
  assert.deepEqual((await share()).filingUnit.adults[0].ndPensionExclusions, {
    railroad: 10000,
    military: 8000,
    peaceOfficer: 2000,
  });
  assert.equal(await field("ndPension-military-1").inputValue(), "8000");
  await field("ndPensionExclusions-1").selectOption("");
  await settled();
  assert.equal(draft().filingUnit.adults[0].ndPensionExclusions, undefined);
  assert.equal(await page.locator("#us-estimate h3").first().textContent(), "Known yearly tax subtotal");

  // 2. MFJ ND senior couple (Sol's case): $30k gross each, $40k combined pension -> rejects double-counted $28,100, split -> $2,063.
  await open(ndSeniorCouple);
  await topic("Retirement");
  await level("Advanced");
  await fill("annualQualifyingPension-1", "25000");
  await fill("annualQualifyingPension-2", "15000");
  await complete(field("socialSecurityGross-1"), "30000");
  await complete(field("socialSecurityGross-2"), "30000");
  await complete(field("socialSecurityTaxable-1"), "28100");
  await complete(field("socialSecurityTaxable-2"), "28100");
  assert.match(await page.locator("#us-form-error").textContent(), /85%/);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);

  await complete(field("socialSecurityTaxable-1"), "14050");
  await fill("socialSecurityTaxable-2", "14050");
  assert.equal(await total(), "$2,063");
  await fits("retirement-mfj-advanced");

  // 3. TX Head of household: Dependent care credit, excluded employer benefits (Sol's case), Basic/Show, home switch, share link.
  await open(txHohExcludedCare);
  assert.equal(await total(), "$7,127");
  await topic("Dependent care");
  await level("Advanced");
  await field("care-add").click();
  await settled();
  await fill("care-expenses-1", "3000");
  assert.equal(await total(), "$6,077");
  await checkTip("About excluded employer dependent care benefits", /IRC §129/i);
  await fill("care-excluded", "5000");
  assert.equal(draft().filingUnit.dependentCare.excludedDependentCareBenefits, 5000);
  assert.equal(await origin("care-excluded"), "User-entered");
  assert.equal(await total(), "$7,127");
  await fits("care-advanced-excluded");

  await level("Basic");
  assert.match(await field("care-excluded-summary").textContent(), /\$5,000\/year/);
  assert.equal(await origin("care-excluded-summary"), "User-entered");
  await page.getByRole("button", { name: "Show excluded employer dependent care benefits", exact: true }).click();
  assert.equal(await page.inputValue("#us-level"), "Advanced");
  assert.equal(await field("care-excluded").evaluate(el => el === document.activeElement), true);
  await page.getByRole("button", { name: "Clear excluded employer dependent care benefits", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.excludedDependentCareBenefits, undefined);
  assert.equal(await total(), "$6,077");

  // 4. TX HoH $60k wages: Dependent care validation, Basic/Show, home switch, share link, country switch, Sol's 12->13 typing.
  await open(txHohCare);
  assert.equal(await total(), "$6,341");
  await topic("Dependent care");
  assert.equal(await field("dependentCare").textContent(), "None");
  assert.equal(await origin("dependentCare"), "Default");
  await checkTip("About dependent care", /under age 13.*Form 2441/i);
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
  await checkTip("About care person 1 incapable of self-care", /age 13 or older/i);

  // Validation: out-of-range ageAtCare (committed on change/blur) and negative netExpenses are rejected.
  await field("care-age-1").fill("2");
  await field("care-age-1").blur();
  assert.match(await page.locator("#us-form-error").textContent(), /3 or 4/);
  assert.equal(await page.locator("#copy-link").isDisabled(), true);
  await field("care-age-1").fill("4");
  await field("care-age-1").blur();
  await settled();

  await complete(field("care-expenses-1"), "-10");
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

  // Sol's 12->13 typing case: typing "13" over "12" in year-end age commits on change/blur and preserves compatible care age 12 ($5,291).
  const txAge12 = baseScenario("US-TX", {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
    dependents: [child("dependent-1", 12)],
    dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 12, netExpenses: 3000 }] },
  });
  await open(txAge12);
  await topic("Dependent care");
  await level("Advanced");
  assert.equal(await total(), "$5,291");
  const depAgeInput = page.locator("#us-dependent-age-1");
  await depAgeInput.click();
  await depAgeInput.press("ControlOrMeta+a");
  await depAgeInput.pressSequentially("13");
  await depAgeInput.blur();
  await settled();
  assert.equal(draft().filingUnit.dependents[0].age, 13);
  assert.equal(draft().filingUnit.dependentCare.persons[0].ageAtCare, 12);
  assert.equal(await field("care-age-1").inputValue(), "12");
  assert.equal(await total(), "$5,291");

  // Editing care age 12 -> 13 via sequential typing commits on blur ($6,341), then incapable restores $5,291.
  const careAgeInput = field("care-age-1");
  await careAgeInput.click();
  await careAgeInput.press("ControlOrMeta+a");
  await careAgeInput.pressSequentially("13");
  await careAgeInput.blur();
  await settled();
  assert.equal(await total(), "$6,341");
  await field("care-incapable-1").check();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons[0].incapableOfSelfCare, true);
  assert.equal(await total(), "$5,291");

  // 5. Changing care person resets person-specific facts (residenceTestMet, state ages, itemized payments) and kills ignored-selection mutant.
  const txReassign = baseScenario("US-TX", {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
    dependents: [child("child-1", 4, 12), child("child-2", 6, 2)],
    dependentCare: {
      persons: [
        {
          personId: "child-1",
          ageAtCare: 4,
          residenceTestMet: true,
          orAgeOnJanuary1: 3,
          nyAgeAtYearEnd: 4,
          netExpenses: [{ qualifiedDcFacility: true, serviceMonth: 1, amountPaid: 3000 }],
        },
      ],
    },
  });
  await open(txReassign);
  assert.equal(await total(), "$5,291");
  await topic("Dependent care");
  await level("Advanced");
  await field("care-person-1").selectOption("child-2");
  await settled();
  const reassignedPerson = draft().filingUnit.dependentCare.persons[0];
  assert.equal(reassignedPerson.personId, "child-2");
  assert.equal(reassignedPerson.ageAtCare, 6);
  assert.equal(reassignedPerson.residenceTestMet, undefined);
  assert.equal(reassignedPerson.orAgeOnJanuary1, undefined);
  assert.equal(reassignedPerson.nyAgeAtYearEnd, undefined);
  assert.equal(reassignedPerson.netExpenses, 3000);
  assert.equal(await total(), "$6,341");

  // Selecting Other qualifying person resets ageAtCare to "" and assigns a unique external ID.
  await field("care-person-1").selectOption("__other__");
  assert.equal(await field("care-age-1").inputValue(), "");
  assert.match(await page.locator("#us-form-error").textContent(), /age during care/i);
  await field("care-age-1").fill("5");
  await field("care-age-1").blur();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons[0].personId, "care-person-1");
  assert.equal(await total(), "$5,291");

  // 6. Sol's legacy paScheduleDC case: displayed as User-entered, preserved on Add until valid replacement is committed.
  const txLegacy = baseScenario("US-TX", {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [{ id: "adult-1", age: 33, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
    dependents: [child("dependent-1", 4)],
    paScheduleDC: { qualifyingExpenses: [3000], receivedFederalCredit: true },
  });
  await open(txLegacy);
  assert.equal(await total(), "$5,291");
  await topic("Dependent care");
  assert.equal(await origin("care-legacy"), "User-entered");
  assert.match(await field("care-legacy").textContent(), /1 person · \$3,000\/year/);
  await fits("care-basic-legacy");

  await level("Advanced");
  assert.equal(await origin("dependentCare"), "User-entered");
  assert.match(await field("care-legacy-banner-value").textContent(), /1 person · \$3,000\/year/);
  await field("care-add").click();
  // Adding a blank draft row must NOT delete paScheduleDC or change total ($5,291).
  assert.ok(draft().filingUnit.paScheduleDC);
  assert.equal(draft().filingUnit.dependentCare, undefined);
  assert.equal(await total(), "$5,291");
  await complete(field("care-expenses-1"), "0");
  assert.match(await page.locator("#us-form-error").textContent(), /above \$0/);
  assert.ok(draft().filingUnit.paScheduleDC);
  await fill("care-expenses-1", "3000");
  assert.equal(draft().filingUnit.paScheduleDC, undefined);
  assert.deepEqual(draft().filingUnit.dependentCare, {
    persons: [{ personId: "dependent-1", ageAtCare: 4, netExpenses: 3000 }],
  });
  assert.equal(await total(), "$5,291");

  // 7. MFJ -> Single removes adult-1 from dependentCare.persons.
  const txMfjSpouseCare = baseScenario("US-TX", {
    filingStatus: "married-filing-jointly",
    eligibleForFilingStatus: true,
    adults: [
      { id: "adult-1", age: 36, eligibleSsn: true, grossAnnualWages: 65000, annualHealthPremium: 0 },
      { id: "adult-2", age: 35, eligibleSsn: true, grossAnnualWages: 45000, annualHealthPremium: 0 },
    ],
    dependents: [],
    dependentCare: {
      persons: [{ personId: "adult-1", ageAtCare: 36, incapableOfSelfCare: true, netExpenses: 3000 }],
    },
  });
  await open(txMfjSpouseCare);
  await topic("Dependent care");
  await level("Advanced");
  await page.selectOption("#us-filing", "single");
  await settled();
  assert.equal(draft().filingUnit.dependentCare, undefined);

  // 8. TX MFJ with two children ($4k + $2k): Remove asserts surviving ID & total; M7 dirty carePending dependent removal; Clear.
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
  await fill("care-expenses-2", "2000");
  assert.equal(await total(), "$10,758");
  await fits("care-advanced-two-children");

  // Removing row 2 must keep child-1 ($4,000 -> $1,050 credit -> $11,808), not child-2 ($2,000 -> $700 credit -> $12,158).
  await page.getByRole("button", { name: "Remove care person 2", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons.length, 1);
  assert.equal(draft().filingUnit.dependentCare.persons[0].personId, "child-1");
  assert.equal(draft().filingUnit.dependentCare.persons[0].netExpenses, 4000);
  assert.equal(await total(), "$11,808");

  // M7 mutant kill: with dirty invalid carePending on child-2, reducing #us-count from 2 to 1 drops child-2 (also dropping its $2,200 CTC -> $14,008).
  await field("care-add").click();
  await settled();
  await complete(field("care-expenses-2"), "-10");
  assert.match(await page.locator("#us-form-error").textContent(), /nonnegative/i);
  await complete(page.locator("#us-count"), "1");
  await settled();
  assert.equal(draft().filingUnit.dependentCare.persons.length, 1);
  assert.equal(draft().filingUnit.dependentCare.persons[0].personId, "child-1");
  assert.equal(await total(), "$14,008");

  await field("care-clear").click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare, undefined);
  assert.equal(await total(), "$15,058");

  // State-only claims start empty. The full annual totals include payroll and refundable credits.
  for (const home of ["US-NE", "US-NM"]) {
    const ne = home === "US-NE";
    const scenario = baseScenario(home, {
      filingStatus: "head-of-household",
      eligibleForFilingStatus: true,
      adults: [
        { id: "adult-0", age: 40, eligibleSsn: true, grossAnnualWages: ne ? 18000 : 25000, annualHealthPremium: 0 },
      ],
      dependents: [{ ...child("child-1", ne ? 5 : 14), eitcQualifyingChild: true }],
    });
    scenario.tenure = "owner";
    scenario.household = { annualTaxableSpending: 0, annualMiles: 0 };
    scenario.homeOverrides = { home, year: 2026, annualPropertyBill: 0, ...(ne && { nePtcQualifiedPaid: 0 }) };
    await open(scenario);
    assert.equal(await page.locator("#us-estimate h3").first().textContent(), "Known yearly tax subtotal");
    await topic("Dependent care");
    await level("Advanced");
    if (ne) {
      await checkTip("About nebraska form 7203 reservation (usd)", /proration/i);
      await fill("neReservation", 0);
      assert.equal(await total(), "-$5,193");
      await field("neCertified-1").selectOption("yes");
      await field("neParent-1").selectOption("yes");
      await field("neEnrolled-1").selectOption("no");
      await fill("neReservation", 737);
      assert.equal(await total(), "-$5,930");
      const saved = (await share()).filingUnit;
      assert.deepEqual(saved.neForm7203CertifiedChildIds, ["child-1"]);
      assert.equal(saved.dependents[0].neParentOrLegalGuardian, true);
      assert.equal(saved.dependents[0].neQualifyingCareProgram, false);
    } else {
      await checkTip("About new mexico pit-cg statements", /public assistance/i);
      await fill("nmPitRcIncome", 0);
      await field("nmCareClaim").selectOption("none");
      await settled();
      assert.equal(await total(), "-$5,849");
      await complete(field("nmDays-1-1"), "100");
      await fill("nmFee-1-1", 7);
      await complete(field("nmDays-1-2"), "50");
      await fill("nmFee-1-2", 10);
      assert.equal(await total(), "-$6,289");
      const saved = (await share()).filingUnit;
      assert.deepEqual(saved.nmPitRc.qualifyingCare, {
        "child-1": [
          { days: 100, dailyFee: 7 },
          { days: 50, dailyFee: 10 },
        ],
      });
    }
    assert.equal(draft().filingUnit.dependentCare, undefined);
    assert.equal(await page.locator("#us-estimate h3").first().textContent(), "Estimated yearly tax");
    await fits(`${home} care statements`);
  }
}

// #1113 A claim and its unfinished text belong to one person. Removing the person ends both, whatever else is
// unfinished at the time. Each case starts from its own link.
async function exerciseOwnership(page) {
  const field = id => page.locator(`#us-topic-${id}`);
  const wages = page.locator("#us-wages-1");
  const count = page.locator("#us-count");
  const saved = () => JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("draft"));
  const ready = () => page.locator("#us-estimate .us-total").waitFor();
  const chart = name => page.getByRole("radio", { name, exact: true }).check();
  const select = (id, value) => page.selectOption(id, value);
  const joint = () => select("#us-filing", "married-filing-jointly");
  const typed = async (control, value) => {
    await control.selectText();
    await control.pressSequentially(String(value));
    await control.blur();
  };
  const start = async (scenario, topic = "Dependent care") => {
    await page.goto("about:blank");
    await page.goto(link(scenario));
    await ready();
    await select("#us-topic", topic);
    await select("#us-level", "Advanced");
    await ready();
  };
  // The link, this device, a reload and Back must agree on the household.
  const recover = async check => {
    const verify = async () => {
      await ready();
      check(saved().filingUnit, saved());
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us")).scenario);
      check(stored.filingUnit, stored);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    await page.reload();
    await verify();
    await page.goto("about:blank");
    await page.goBack();
    await verify();
    const url = page.url();
    await page.goto("about:blank");
    await page.goto(url);
    await verify();
  };
  const newMexico = async total => {
    await chart("West");
    await ready();
    const label = await page.locator('#us-region-plot [aria-label^="NM ·"]').getAttribute("aria-label");
    assert.ok(label.includes(total), label);
  };
  const kid = (id, age) => ({ ...child(id, age), eitcQualifyingChild: true });
  const owner = (grossAnnualWages, dependents) => ({
    ...baseScenario("US-NV", {
      filingStatus: dependents.length ? "head-of-household" : "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages, annualHealthPremium: 0 }],
      dependents,
    }),
    tenure: "owner",
    housingSubsidyStatus: undefined,
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    nmComparisonPropertyBill: 0,
  });

  // TY2026 tax without a care credit, as if the child had never been entered.
  for (const [status, expenses, total] of [
    ["head-of-household", 5000, "$10,930"],
    ["married-filing-jointly", 5000, "$17,682"],
    ["married-filing-jointly", "abc", "$17,682"],
  ]) {
    const parent = owner(60000, [kid("child", 8)]);
    parent.filingUnit.dependentCare = { persons: [{ personId: "child", ageAtCare: 8, netExpenses: 3000 }] };
    await start(parent);
    await joint();
    await typed(field("care-expenses-1"), expenses);
    await typed(count, 0);
    assert.equal(await field("care-person-1").count(), 0, `The child's claim stayed after ${expenses}`);
    await select("#us-filing", status);
    if (status === "married-filing-jointly") {
      await typed(page.locator("#us-wages-2"), 40000);
      await typed(page.locator("#us-age-2"), 40);
    }
    await ready();
    assert.equal(await page.locator("#us-estimate .us-total").textContent(), total);
    await recover(unit => assert.equal(unit.dependentCare, undefined));
    assert.equal(await page.locator("#us-estimate .us-total").textContent(), total);
  }

  // The other child keeps these exact statements. Only the removed person's rejected or unfinished days go.
  const statements = [
    { days: 300, dailyFee: 1 },
    { days: 10, dailyFee: 8 },
  ];
  const other = [{ days: 30, dailyFee: 5 }];
  const three = [{ days: 10, dailyFee: 2 }, { days: 5, dailyFee: 3 }, statements[1]];
  for (const [rows, id, text, remove, total] of [
    [other, "nmDays-2-1", 360, "dependent", "-$5,909"],
    [three, "nmDays-2-3", 100, "dependent", "-$5,895"],
    [other, "nmDays-2-1", 360, "care person", "-$5,909"],
    [other, "nmFee-2-1", "1.234", "care person", "-$5,909"],
  ]) {
    const family = owner(25000, [kid("child", 14)]);
    const unit = family.filingUnit;
    unit.dependentCare = { persons: [{ personId: "other", ageAtCare: 9, netExpenses: 0 }] };
    if (remove === "dependent") unit.dependents.push(kid("removed", 12));
    else unit.dependentCare.persons.unshift({ personId: "removed", ageAtCare: 9, netExpenses: 0 });
    unit.nmPitRc = {
      additionalHouseholdIncome: 0,
      custodialYearEndAges: { other: 9 },
      qualifyingCare: { removed: statements, other: rows },
    };
    await start(family);
    await typed(field(id), text);
    assert.equal(await page.isDisabled("#copy-link"), true);
    await typed(wages, "oops");
    if (remove === "dependent") await typed(count, 1);
    else await page.getByRole("button", { name: "Remove care person 1", exact: true }).click();
    await typed(wages, 25000);
    await ready();
    const check = ({ nmPitRc }) => {
      assert.deepEqual(nmPitRc.qualifyingCare, { other: rows }, `${id} moved after removing the ${remove}`);
      assert.deepEqual(nmPitRc.custodialYearEndAges, { other: 9 });
    };
    check(saved().filingUnit);
    await chart("Midwest");
    await recover(check);
    await newMexico(total);
  }

  // A temporary disagreement between the two ages does not end either claim.
  // The 150 days at $8 give a $480 credit with no federal offset.
  const correction = owner(25000, [kid("child", 14)]);
  const signed = { other: [{ days: 150, dailyFee: 8 }] };
  correction.filingUnit.dependentCare = { persons: [{ personId: "other", ageAtCare: 9, netExpenses: 0 }] };
  correction.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, qualifyingCare: signed };
  await start(correction);
  await complete(field("care-expenses-1"), "");
  await typed(field("nmAge-2"), 11);
  await typed(field("care-age-1"), 11);
  await typed(field("care-expenses-1"), 0);
  await ready();
  const corrected = ({ dependentCare, nmPitRc }) => {
    assert.deepEqual(dependentCare.persons, [{ personId: "other", ageAtCare: 11, netExpenses: 0 }]);
    assert.deepEqual(nmPitRc.qualifyingCare, signed);
    assert.deepEqual(nmPitRc.custodialYearEndAges, { other: 11 });
  };
  corrected(saved().filingUnit);
  await recover(corrected);
  await newMexico("-$6,329");

  // This custodial child lives elsewhere, so only the statements name the ID. A new dependent must not take it.
  const away = owner(25000, [kid("dependent-1", 14)]);
  away.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, qualifyingCare: { "dependent-2": statements } };
  await start(away);
  await typed(count, 2);
  await typed(page.locator("#us-dependent-age-2"), 8);
  await ready();
  assert.deepEqual(saved().filingUnit.nmPitRc.qualifyingCare, { "dependent-2": statements });
  assert.equal(await field("nmDays-2-1").inputValue(), "");
  assert.equal(await field("nmDays-3-1").inputValue(), "300");

  // A Maine split covers the bills of the children still on the claim.
  const maine = owner(64000, [kid("child", 8), kid("sibling", 8)]);
  maine.home = "US-ME";
  maine.filingUnit.dependentCare = {
    persons: ["child", "sibling"].map(personId => ({ personId, ageAtCare: 8, netExpenses: 3000 })),
  };
  await start(maine);
  await typed(field("meStar5"), 4000);
  assert.deepEqual(saved().filingUnit.meCareProviderExpenses, { regular: 2000, star5: 4000 });
  await typed(wages, "oops");
  await typed(count, 1);
  await typed(field("meStar5"), 2500);
  await typed(wages, 64000);
  await ready();
  assert.deepEqual(saved().filingUnit.meCareProviderExpenses, { regular: 500, star5: 2500 });

  // A reload drops an unfinished spouse or rejected count and keeps every completed entry.
  const tooMany = () => typed(count, 9);
  const single = { ...owner(40000, []), nmComparisonPropertyBill: 3300 };
  single.filingUnit.adults[0].age = 70;
  for (const unfinished of [joint, tooMany]) {
    await start(single, "Home");
    await unfinished();
    await typed(wages, 50000);
    await chart("West");
    await typed(field("nmComparisonPropertyBill"), 2300);
    await chart("Midwest");
    assert.equal(await page.isDisabled("#copy-link"), true);
    await recover((unit, scenario) => {
      assert.equal(unit.filingStatus, "single");
      assert.equal(unit.adults[0].grossAnnualWages, 50000);
      assert.equal(scenario.nmComparisonPropertyBill, 2300);
    });
    assert.equal(await page.inputValue("#us-filing"), "single");
    await newMexico("$10,086");
  }

  const mixed = owner(25000, [kid("dependent-1", 8), kid("dependent-2", 12)]);
  mixed.filingUnit.dependentCare = {
    persons: [
      { personId: "dependent-1", ageAtCare: 8, netExpenses: 3000 },
      { personId: "care-person-1", ageAtCare: 9, netExpenses: 500 },
    ],
  };
  mixed.filingUnit.nmPitRc = {
    additionalHouseholdIncome: 0,
    qualifyingCare: { "dependent-2": statements, "care-person-1": other, "dependent-3": [{ days: 15, dailyFee: 3 }] },
  };
  await careModel(page, () => start(mixed), { seed: 1118, steps: 240 });
  // Blank the other child's federal expenses, change December age, then renumber the children.
  await careModel(page, () => start(mixed), { seed: 44905, steps: 20 });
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
      // Width and theme change no household, so one run is enough.
      if (width === 375 && colorScheme === "light") await exerciseOwnership(page);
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
