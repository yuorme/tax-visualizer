// Standalone offline browser check after npm run build: while one group of boxes is unfinished the rest of the page is
// locked, a new person never gets a removed person's answers, and unfinished work survives a reload.
// An optional path tests another build: guard.mjs old/index.html. A second argument picks cases whose names contain it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { BUILT_HTML, openPage, PAGE_URL } from "../../e2e/page.mjs";

const [path, only = ""] = process.argv.slice(2);
const html = path ? readFileSync(path, "utf8") : BUILT_HTML;

const adult = (n, age, wages, more) => ({
  id: `adult-${n}`,
  age,
  eligibleSsn: true,
  grossAnnualWages: wages,
  annualHealthPremium: 0,
  ...more,
});
const child = (id, age, more) => ({
  id,
  age,
  relationship: "child",
  eligibleSsn: true,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
  monthsInHome: 12,
  fullTimeStudent: false,
  permanentlyDisabled: false,
  ...more,
});
function household(home, filingStatus, adults, dependents = [], more = {}) {
  const { unit, ...rest } = more;
  return {
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    filingUnit: { filingStatus, eligibleForFilingStatus: true, adults, dependents, ...unit },
    ...rest,
  };
}
const single = "single";
const head = "head-of-household";
const joint = "married-filing-jointly";
const nevada = household("US-NV", single, [adult(1, 70, 40000)], [], { nmComparisonPropertyBill: 3300 });
const texasCare = (age, ageAtCare) =>
  household("US-TX", head, [adult(1, 33, 60000)], [child("dependent-1", age)], {
    tenure: "renter",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 },
    unit: { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare, netExpenses: 3000 }] } },
  });
const newMexico = household(
  "US-NM",
  head,
  [adult(1, 35, 30000)],
  [child("dependent-1", 5), child("dependent-2", 8)],
  {
    tenure: "renter",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 800, qualifyingRentMonths: 12 },
    unit: { nmPitRc: { additionalHouseholdIncome: 0, qualifyingCare: { "dependent-1": [{ days: 200, dailyFee: 8 }] } } },
  },
);
const address = (scenario, view) =>
  `${PAGE_URL}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario), ...(view && { topics: JSON.stringify(view) }) })}`;
const on = (topic, more) => ({ topic, advanced: [topic], units: "us", ...more });
const west = topic => on(topic, { region: "west" });

const passed = [];
const failed = [];
const browser = await chromium.launch();

function tools(page) {
  const draft = () => page.evaluate(() => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")));
  const box = id => page.locator(`#us-topic-${id}`);
  const wage = id => page.locator(`#us-${id}`);
  const bar = page.locator("#us-unfinished");
  const undo = page.locator("#us-undo");
  const settled = () =>
    page.waitForFunction(
      () => document.querySelector("#us-estimate .us-total") && document.querySelector("#us-region-plot button"),
    );
  return {
    page,
    draft,
    unit: async () => (await draft()).filingUnit,
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us")).scenario),
    box,
    wage,
    bar,
    undo,
    error: page.locator("#us-form-error"),
    settled,
    async total() {
      await settled();
      return page.locator("#us-estimate .us-total").textContent();
    },
    async column(code) {
      const button = page.locator("#us-region-plot button", { has: page.getByText(code, { exact: true }) });
      await button.waitFor();
      return /\$[\d,]+/.exec(await button.getAttribute("aria-label"))[0];
    },
    async open(scenario, view) {
      await page.goto("about:blank");
      await page.goto(address(scenario, view));
      await settled();
    },
    async reload() {
      await page.reload();
      await settled();
    },
    /** Type over a box and leave it. */
    async enter(locator, text) {
      await locator.fill(text);
      await locator.blur();
    },
    /** What a visitor tries. A locked control does nothing. */
    async attempt(locator, act) {
      if (!(await locator.isEnabled())) return false;
      await act(locator);
      return true;
    },
    topic: name => page.selectOption("#us-topic", name),
    region: name => page.getByRole("radio", { name, exact: true }),
    enabled: () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "#us-form :is(input, select), #us-topics :is(input, select, button:not([data-tip])), #us-region-picker input, #us-destination",
          ),
        ]
          .filter(el => !el.matches(":disabled") && !el.closest("#us-unfinished") && el.getClientRects().length)
          .map(el => el.id || el.getAttribute("aria-label") || el.textContent),
      ),
  };
}

const cases = {
  // Section 1 of the plan, and the replays behind it.
  async "a bill edited beside an unfinished box isn't lost ($1,000)"(t) {
    const { box, wage, open, enter, attempt, region, draft, column } = t;
    await open(nevada, west("Home"));
    const bill = box("nmComparisonPropertyBill");
    await enter(wage("wages-1"), "oops");
    const typed = await attempt(bill, el => enter(el, "2300"));
    await attempt(region("Midwest"), el => el.click());
    await enter(wage("wages-1"), "40000");
    await region("West").click();
    if (!typed) await enter(bill, "2300");
    assert.equal((await draft()).nmComparisonPropertyBill, 2300);
    assert.equal(await column("NM"), "$7,691");
  },
  async "a child's age that moves and returns leaves the age during care alone ($1,050)"(t) {
    const { box, wage, open, enter, undo, unit, total, page } = t;
    await open(texasCare(13, 12), on("Dependent care"));
    assert.equal(await total(), "$5,291");
    await enter(wage("dependent-age-1"), "14");
    await enter(wage("dependent-age-1"), "13");
    assert.equal((await unit()).dependentCare.persons[0].ageAtCare, 12);
    assert.equal(await total(), "$5,291");
    await enter(wage("dependent-age-1"), "14");
    assert.match(await page.locator("#us-form-error").textContent(), /age during care is 12/);
    await undo.click();
    assert.equal(await wage("dependent-age-1").inputValue(), "13");
    // Both ages are one group, although they are on two cards.
    await enter(wage("dependent-age-1"), "15");
    await enter(box("care-age-1"), "14");
    const { dependents, dependentCare } = await unit();
    assert.deepEqual([dependents[0].age, dependentCare.persons[0].ageAtCare], [15, 14]);
    assert.equal(await total(), "$6,341");
  },
  async "a removed child's care claim doesn't become another person's ($1,050)"(t) {
    const { box, wage, open, enter, attempt, unit, total, undo } = t;
    const family = household("US-NV", head, [adult(1, 40, 60000)], [child("dependent-1", 8)], {
      unit: { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 8, netExpenses: 3000 }] } },
    });
    await open(family, on("Dependent care"));
    await wage("filing").selectOption(joint);
    await attempt(box("care-expenses-1"), el => enter(el, "5000"));
    if (!(await attempt(wage("count"), el => enter(el, "0")))) {
      await undo.click();
      await enter(wage("count"), "0");
    }
    await wage("filing").selectOption(head);
    assert.equal((await unit()).dependentCare, undefined);
    assert.equal(await total(), "$10,930");
  },
  async "removing a care person removes their New Mexico claim ($152)"(t) {
    const { page, open, unit, settled, total } = t;
    const other = structuredClone(newMexico);
    other.filingUnit.adults[0].grossAnnualWages = 25000;
    other.filingUnit.dependentCare = { persons: [{ personId: "care-person-1", ageAtCare: 7, netExpenses: 0 }] };
    const claim = { days: 40, dailyFee: 5 };
    Object.assign(other.filingUnit.nmPitRc, {
      custodialYearEndAges: { "care-person-1": 7 },
      qualifyingCare: { ...other.filingUnit.nmPitRc.qualifyingCare, "care-person-1": [claim] },
    });
    await open(other, on("Dependent care"));
    await page.getByRole("button", { name: "Remove care person 1", exact: true }).click();
    await settled();
    assert.deepEqual((await unit()).nmPitRc, newMexico.filingUnit.nmPitRc);
    const amount = await total();
    // The next person gets a new id, also after a reload.
    await page.reload();
    await settled();
    assert.equal(await total(), amount);
    await page.getByRole("button", { name: "Add care person", exact: true }).click();
    await page.locator("#us-topic-care-person-1").selectOption("__other__");
    await t.enter(t.box("care-age-1"), "7");
    assert.equal((await unit()).dependentCare.persons[0].personId, "care-person-2");
    assert.deepEqual((await unit()).nmPitRc, newMexico.filingUnit.nmPitRc);
  },
  async "removing the last claimed child leaves the care question unanswered"(t) {
    const { wage, open, enter, unit } = t;
    const one = structuredClone(newMexico);
    one.filingUnit.nmPitRc = { qualifyingCare: { "dependent-2": [{ days: 10, dailyFee: 8 }] } };
    await open(one, on("Dependent care"));
    await enter(wage("count"), "1");
    assert.equal((await unit()).nmPitRc, undefined);
  },
  async "an answer given beside an unfinished box survives a move ($60 and $863)"(t) {
    const { page, box, wage, open, enter, attempt, draft, topic } = t;
    const california = { ...household("US-CA", single, [adult(1, 35, 50000)]), tenure: "renter", household: {} };
    delete california.filingUnit.adults[0].annualHealthPremium;
    const virginia = household("US-VA", single, [adult(1, 40, 60000)]);
    for (const [scenario, card, field, answer, read] of [
      [california, "Household", "caRenterEligible", el => el.selectOption("false"), s => s.filingUnit.caRenterEligible],
      [
        virginia,
        "Retirement",
        "vaDisabilityIncome-1",
        el => enter(el, "15000"),
        s => s.filingUnit.adults[0].vaDisabilityIncome,
      ],
    ]) {
      const pay = String(scenario.filingUnit.adults[0].grossAnnualWages);
      await open(scenario, on(card));
      await enter(wage("wages-1"), "");
      const answered = await attempt(box(field), answer);
      const moved = await attempt(wage("home"), el => el.selectOption("US-TX"));
      await enter(wage("wages-1"), pay);
      if (!answered) await answer(box(field));
      if (!moved) await wage("home").selectOption("US-TX");
      await wage("home").selectOption(scenario.home);
      const want = field === "caRenterEligible" ? false : 15000;
      assert.equal(read(await draft()), want, field);
      await page.goto(page.url());
      await page.reload();
      assert.equal(read(await draft()), want);
      await topic(card);
      assert.notEqual(await box(field).inputValue(), "");
    }
  },
  async "a replacement spouse starts unanswered ($398)"(t) {
    const { box, wage, open, enter, attempt, unit, topic, reload } = t;
    const hawaii = {
      ...household("US-HI", joint, [adult(1, 35, 50000), adult(2, 35, 50000, { hiDisability: true })]),
      tenure: "renter",
      household: {},
    };
    await open(hawaii, on("Household"));
    await attempt(wage("topic"), () => topic("Driving"));
    await enter(wage("wages-1"), "");
    const left = await attempt(wage("filing"), async el => {
      await el.selectOption(single);
      await el.selectOption(joint);
    });
    if (!left) {
      await enter(wage("wages-1"), "50000");
      await wage("filing").selectOption(single);
      await wage("filing").selectOption(joint);
    }
    await enter(wage("wages-2"), "40000");
    await enter(wage("age-2"), "42");
    if (left) await enter(wage("wages-1"), "50000");
    await reload();
    const [, spouse] = (await unit()).adults;
    assert.deepEqual([spouse.age, spouse.grossAnnualWages, spouse.hiDisability], [42, 40000, undefined]);
    assert.equal(spouse.id, "adult-3");
    await topic("Household");
    assert.equal(await box("hiDisability-2").inputValue(), "");
  },
  async "a new child doesn't get a removed child's Nebraska certificate ($737)"(t) {
    const { page, box, wage, open, enter, unit, total, reload } = t;
    const nebraska = household("US-NE", head, [adult(1, 40, 18000)], [
      child("dependent-1", 5, { neParentOrLegalGuardian: true, neQualifyingCareProgram: false }),
    ], {
      homeOverrides: { home: "US-NE", year: 2026, annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
      unit: { neForm7203ReservedAmount: 737, neForm7203CertifiedChildIds: ["dependent-1"] },
    });
    const replace = async () => {
      await enter(wage("dependent-age-1"), "2");
      await page.check("#us-eitcQualifyingChild-1");
      await page.check("#us-childTaxCreditQualifyingChild-1");
      assert.equal((await unit()).neForm7203CertifiedChildIds?.includes((await unit()).dependents[0].id) ?? false, false);
      assert.equal(await box("neCertified-1").inputValue(), "", "not answered");
      assert.notEqual(await total(), "-$5,930");
    };
    await open(nebraska, on("Dependent care"));
    assert.equal(await total(), "-$5,930");
    await enter(wage("count"), "0");
    await reload();
    await enter(wage("count"), "1");
    await replace();
    assert.equal((await unit()).dependents[0].id, "dependent-2");
    // A link from before still names the child who left.
    const old = structuredClone(nebraska);
    old.filingUnit.dependents = [];
    old.filingUnit.filingStatus = single;
    await open(old, on("Dependent care"));
    await enter(wage("count"), "1");
    await enter(wage("dependent-age-1"), "2");
    assert.notEqual((await unit()).dependents[0].id, "dependent-1");
  },
};

try {
  // Side by side, because most of the time goes on opening the page.
  await Promise.all(
    [375, 1280].map(async width => {
      const { page, errors, close } = await openPage(browser, { width, html });
      await page.addInitScript(() => {
        if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { value: {} });
        navigator.clipboard.writeText = async copied => {
          window.copied = copied;
        };
      });
      page.setDefaultTimeout(8_000);
      for (const [name, run] of Object.entries(cases).filter(([name]) => name.includes(only))) {
        const label = `${name} (${width} px)`;
        try {
          await run(tools(page), width);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
          assert.deepEqual(errors.splice(0), []);
          passed.push(label);
        } catch (error) {
          failed.push(`${label}\n    ${String(error.stack).split("\n").slice(0, 14).join("\n    ")}`);
        }
      }
      await close();
    }),
  );
} finally {
  await browser.close();
}
for (const name of failed) console.error(`FAILED ${name}`);
assert.equal(failed.length, 0, `${failed.length} of ${failed.length + passed.length} cases failed`);
console.log(`${passed.length} lock, identity and recovery cases passed offline at 375 and 1280 px.`);
