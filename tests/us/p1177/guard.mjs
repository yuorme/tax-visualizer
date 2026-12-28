// Standalone offline browser check after npm run build: while one group of boxes is unfinished the rest of the page is
// locked, a new person never gets a removed person's answers, and unfinished work survives a reload.
// An optional path tests another build: guard.mjs old/index.html. A second argument picks cases whose names contain it.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { addChild, card, childDetails, removeChild } from "../../e2e/helpers/finish-edits.mjs";
import { BUILT_HTML, openPage, PAGE_URL, readBuild, serveBuild } from "../../e2e/page.mjs";

const [path, only = ""] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;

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
const newMexico = household("US-NM", head, [adult(1, 35, 30000)], [child("dependent-1", 5), child("dependent-2", 8)], {
  tenure: "renter",
  household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 800, qualifyingRentMonths: 12 },
  unit: { nmPitRc: { additionalHouseholdIncome: 0, qualifyingCare: { "dependent-1": [{ days: 200, dailyFee: 8 }] } } },
});
const address = (scenario, view) =>
  `${PAGE_URL}#${new URLSearchParams({ s: "1", country: "US", year: "2026", draft: JSON.stringify(scenario), ...(view && { topics: JSON.stringify(view) }) })}`;
const on = (topic, more) => ({ topic, advanced: [topic], units: "us", ...more });
const west = topic => on(topic, { region: "west", destination: "US-NM" });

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
      () =>
        document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)") &&
        document.querySelector("#us-region-plot button"),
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
      return page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
    },
    async column(code) {
      const button = page.locator("#us-region-plot button", { has: page.getByText(code, { exact: true }) });
      await button.waitFor();
      await settled();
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
    topic: name => card(page, name === "Driving" ? "spending" : name.toLowerCase()),
    region: name =>
      page.locator(`#us-region-plot [data-state="US-${{ Midwest: "IL", Northeast: "NY", West: "NM" }[name]}"]`),
    enabled: () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll(
            ":is(input, select)[form=us-form], #us-topics :is(input, select, button:not([data-tip])), #us-region-plot button, #us-destination",
          ),
        ]
          .filter(el => !el.matches(":disabled") && !el.closest("#us-unfinished") && el.getClientRects().length)
          .map(
            el =>
              el.id ||
              `${el.closest(".us-topic-row, .us-care-person, .us-care-field")?.querySelector("input, select")?.id} ${el.textContent}`,
          ),
      ),
  };
}

/** Each group: a household, edits that leave it unfinished, what stays open, the totals' own value, and the edits that finish it. */
const care = (home, more) =>
  household(home, head, [adult(1, 35, 60000)], [child("dependent-1", 8), child("dependent-2", 5)], {
    unit: { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 8, netExpenses: 3000 }] } },
    ...more,
  });
const retired = home =>
  household(home, single, [adult(1, 68, 20000, { socialSecurityBenefits: { gross: 24000, taxable: 5000 } })]);
const nevadaParent = { ...nevada, filingUnit: { ...nevada.filingUnit, filingStatus: head } };
const home = (code, homeOverrides, more) =>
  household(code, single, [adult(1, 40, 60000)], [], {
    homeOverrides: { home: code, year: 2026, ...homeOverrides },
    ...more,
  });
const groups = {
  "one wage": {
    start: [nevada, on("Household")],
    edits: [["wages-1", ""]],
    open: ["us-wages-1"],
    says: /^Yearly pay isn’t finished\. The totals still use \$40,000\./,
    finish: [["wages-1", "41000"]],
    check: s => s.filingUnit.adults[0].grossAnnualWages === 41000,
  },
  "a new child": {
    start: [nevadaParent, on("Household")],
    edits: [["dependent-age-1", "300"]],
    open: ["us-filing", /-1$/, "us-dependent-age-1"],
    says: /^Child 1 isn’t finished\./,
    finish: [["dependent-age-1", "4"]],
    check: s => s.filingUnit.dependents[0].age === 4,
  },
  "a new spouse": {
    start: [nevada, on("Household")],
    edits: [["age-2", "300"]],
    open: ["us-filing", /-2$/],
    says: /^Your spouse isn’t finished\./,
    finish: [
      ["wages-2", "30000"],
      ["age-2", "50"],
    ],
    check: s => s.filingUnit.adults[1].grossAnnualWages === 30000,
  },
  "Social Security statements": {
    start: [retired("US-NV"), on("Retirement")],
    edits: [["topic-socialSecurityGross-1", "4000"]],
    open: [/^us-topic-socialSecurity/, /^us-topic-.*-1( Reset)?$/],
    says: /The totals still use \$24,000\./,
    finish: [["topic-socialSecurityTaxable-1", "3000"]],
    check: ({ filingUnit }) => filingUnit.adults[0].socialSecurityBenefits.gross === 4000,
  },
  "a New Mexico statement": {
    start: [newMexico, on("Dependent care")],
    edits: [
      ["topic-nmDays-1-1", "400"],
      ["topic-nmFee-1-1", ""],
    ],
    open: ["us-dependent-age-1", /^us-topic-nm(Days|Fee|Age)-1/],
    says: /The totals still use 200\./,
    finish: [
      ["topic-nmDays-1-1", "360"],
      ["topic-nmFee-1-1", "9"],
    ],
    check: s => s.filingUnit.nmPitRc.qualifyingCare["dependent-1"][0].days === 360,
  },
  "a care person": {
    start: [care("US-NV"), on("Dependent care")],
    edits: [["topic-care-expenses-1", ""]],
    open: ["us-dependent-age-1", /^us-topic-care-(person|age|expenses|incapable)-1/, /1$/],
    says: /The totals still use \$3,000\./,
    finish: [["topic-care-expenses-1", "3500"]],
    check: s => s.filingUnit.dependentCare.persons[0].netExpenses === 3500,
  },
  "excluded benefits": {
    start: [care("US-NV"), on("Dependent care")],
    edits: [["topic-care-excluded", "abc"]],
    open: ["us-topic-care-excluded", /^us-topic-care-excluded-clear$/],
    says: /isn’t finished\./,
    finish: [["topic-care-excluded", "500"]],
    check: s => s.filingUnit.dependentCare.excludedDependentCareBenefits === 500,
  },
  "Michigan receipts": {
    start: [
      household("US-MI", single, [adult(1, 40, 20000)], [], {
        unit: { miOtherReceipts: 800, miPublicAssistance: 500 },
      }),
      on("Retirement"),
    ],
    edits: [["topic-miOtherReceipts", "300"]],
    open: [/^us-topic-mi(OtherReceipts|PublicAssistance)( Reset)?$/],
    says: /The totals still use \$800\./,
    finish: [["topic-miPublicAssistance", "200"]],
    check: s => s.filingUnit.miPublicAssistance === 200 && s.filingUnit.miOtherReceipts === 300,
  },
  "a bill and its relief": {
    start: [home("US-WV", { annualPropertyBill: 2400, propertyReliefAlreadyIncluded: true }), on("Home")],
    edits: [["topic-annualPropertyBill", "2,4000"]],
    open: [/^us-topic-(annualPropertyBill|relief)( Reset)?$/],
    says: /The totals still use \$2,400\./,
    finish: [["topic-annualPropertyBill", "2500"]],
    check: s => s.homeOverrides.annualPropertyBill === 2500,
  },
  "Pennsylvania city rates": {
    start: [home("US-PA", { cityEffectivePercentOfGross: 3, paCityIncomeTaxPercentOfGross: 2 }), on("Home")],
    edits: [["topic-cityEffectivePercentOfGross", "1"]],
    open: [/^us-topic-(city|paCity)/],
    says: /The totals still use 3\./,
    finish: [["topic-paCityIncomeTaxPercentOfGross", "1"]],
    check: s => s.homeOverrides.cityEffectivePercentOfGross === 1,
  },
  "months in DC homes": {
    start: [
      home(
        "US-DC",
        { dcScheduleH: { finalDcRentalMonths: 8, priorDcRentalMonths: 4 } },
        {
          tenure: "renter",
          household: { annualTaxableSpending: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
        },
      ),
      on("Home"),
    ],
    edits: [["topic-finalDcRentalMonths", "10"]],
    open: [/^us-topic-(final|prior)Dc/],
    says: /The totals still use 8\./,
    finish: [["topic-priorDcRentalMonths", "2"]],
    check: s => s.homeOverrides.dcScheduleH.finalDcRentalMonths === 10,
  },
  "Oregon hours": {
    start: [
      household("US-OR", single, [adult(1, 40, 30000)], [], { orWbfHours: { "adult-1": 1200 } }),
      on("Household"),
    ],
    edits: [["topic-orWbfHours-1", "-1"]],
    open: [/^us-topic-orWbf(Hours|Method)-1/],
    says: /The totals still use 1200\./,
    finish: [["topic-orWbfMethod-1", "untracked-flat"]],
    check: s => s.orWbfHours["adult-1"] === "untracked-flat",
  },
  "a DC care schedule": {
    start: [
      household("US-DC", head, [adult(1, 35, 40000)], [child("dependent-1", 2)], {
        tenure: "renter",
        housingSubsidyStatus: "unsubsidized",
        household: { annualTaxableSpending: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
        unit: { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 2, netExpenses: 0 }] } },
      }),
      on("Dependent care"),
    ],
    edits: [["dc-care-forms select >> nth=0", "10"]],
    open: [/^(us-dc-|undefined )/],
    says: /^DC’s child care credit: child 1 isn’t finished\./,
    finish: [
      ["dc-care-forms select >> nth=1", "false"],
      ["dc-care-forms select >> nth=2", "true"],
      ["dc-care-forms button[type=submit]", ""],
    ],
    check: s => s.filingUnit.dependents[0].dcChildCare.birthMonth === 10,
  },
  "a New Hampshire parcel": {
    start: [
      household("US-NH", single, [adult(1, 40, 20000)], [], {
        nhHomesteadRelief: { assessedValueAfterExemptions: 200000, qualifyingHomesteadPercent: 100 },
      }),
      on("Home"),
    ],
    edits: [["topic-nhDp8Share", "500"]],
    open: [/^us-topic-nhDp8/],
    says: /The totals still use 100\./,
    finish: [["topic-nhDp8Share", "50"]],
    check: s => s.nhHomesteadRelief.qualifyingHomesteadPercent === 50,
  },
};
async function setControl(t, id, value) {
  const control = t.page.locator(`#us-${id}`);
  if (await control.evaluate(el => el instanceof HTMLButtonElement)) await control.click();
  else if (await control.evaluate(el => el instanceof HTMLSelectElement)) await control.selectOption(value);
  else await t.enter(control, value);
}
/** What every control of the household shows, and the defaults and notes around them. */
const shown = page =>
  page.evaluate(() => [
    ...[
      ...document.querySelectorAll(":is(input, select)[form=us-form], #us-topics :is(input, select), #us-destination"),
    ].map(el => `${el.id} ${el.type === "checkbox" ? el.checked : el.value} ${el.placeholder} ${el.disabled}`),
    ...["us-pay-card", "us-adults", "us-dependents", "us-topics"].flatMap(id =>
      document.getElementById(id).textContent.split(/\s{2,}/),
    ),
  ]);

async function checkChoice(t, id, value, name, edit = el => el.selectOption(value)) {
  const amount = await t.total();
  const before = await t.draft();
  await edit(t.box(id));
  assert.notDeepEqual(await t.draft(), before);
  assert.ok((await t.page.locator("#us-cleared").allTextContents()).join().includes(name), name);
  await t.page.click("#us-undo-cleared");
  await t.reload();
  assert.deepEqual(await t.draft(), before);
  assert.deepEqual(await t.saved(), { country: "US", year: 2026, ...before });
  assert.equal(await t.total(), amount);
}

async function checkRate(t, kind, amount) {
  const { page, box } = t;
  const key = `${kind}EffectivePercentOfGross`;
  const name = `${kind === "city" ? "City" : "County"} income tax override (% of gross pay)`;
  const input = box(key);
  const label = page.locator(`label[for="us-topic-${key}"]`);
  assert.ok(await label.isVisible());
  assert.equal(await label.textContent(), name);
  assert.equal(await page.getByRole("textbox", { name, exact: true }).getAttribute("id"), `us-topic-${key}`);
  assert.equal(await input.inputValue(), "");
  assert.equal(await input.getAttribute("placeholder"), "");
  const unit = page.locator(`#us-topic-${key} + .per`);
  assert.ok(await unit.isVisible());
  assert.equal(await unit.textContent(), "%");
  const tip = page.getByRole("button", { name: `About ${name}`, exact: true });
  assert.equal(
    await tip.getAttribute("data-tip"),
    "Leave blank to keep the estimate. Enter a percentage to replace it.",
  );
  const note = page.locator(`#us-assumed-list [data-control="us-topic-${key}"]`);
  const text = await note.textContent();
  assert.match(text, /income tax estimated at \$[\d,]+\.\d\d · Override \(% of gross pay\)/);
  if (amount) assert.ok(text.includes(amount));
  await page.locator("#us-assumed").evaluate(el => (el.open = true));
  await note.click();
  await page.waitForFunction(id => document.activeElement?.id === id, `us-topic-${key}`);
}

const cases = {
  async "local override units and links before typing"(t) {
    for (const [home, kind] of [
      ["US-IN", "county"],
      ["US-IA", "county"],
      ["US-IA", "city"],
      ["US-PA", "city"],
      ["US-MO", "city"],
      ["US-MI", "city"],
    ]) {
      await t.open(household(home, single, [adult(1, 35, 70000, { annualHealthPremium: 2000 })]), on("Home"));
      await t.topic("Home");
      const total = await t.total();
      await checkRate(t, kind);
      await t.box(`${kind}EffectivePercentOfGross`).press("Tab");
      assert.equal(await t.total(), total);
    }
  },
  async "North Carolina bill, spending and driving match the linked assumptions"(t) {
    await t.open(
      household("US-NC", single, [adult(1, 39, 62819)], [], {
        household: { homeValue: 487321, annualMortgageInterest: 24377, annualCharitableGifts: 15512 },
      }),
      on("Home"),
    );
    for (const [id, text] of [
      ["annualPropertyBill", "3092.409948631115"],
      ["annualTaxableSpending", "13642.105263157895"],
      ["annualMiles", "14771.595151296551"],
      ["litresPer100Km", "26.1349537037037"],
    ]) {
      const note = t.page.locator(`#us-assumed-list button[data-control="us-topic-${id}"]`);
      assert.equal(await note.count(), 1);
      assert.ok((await note.textContent()).includes(text));
      await t.page.locator("#us-assumed").evaluate(el => (el.open = true));
      await note.click();
      const box = t.box(id);
      assert.equal(await box.inputValue(), text);
      assert.ok(await box.evaluate(el => el.scrollWidth <= el.clientWidth), id);
      await t.enter(box, text);
      assert.equal(await t.total(), "$12,294");
      assert.equal(await note.count(), 0);
      await t.reload();
      assert.equal(await box.inputValue(), text);
      assert.equal(await t.total(), "$12,294");
    }
  },
  async "Indiana linked county survives a rate, reload, zero and clearing"(t) {
    const home = "US-IN";
    const homeOverrides = { home, year: 2026, inCountyFips: "057" };
    await t.open(
      household(home, single, [adult(1, 35, 70000)], [], {
        tenure: "renter",
        household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 3000, qualifyingRentMonths: 1 },
        homeOverrides,
      }),
      on("Home"),
    );
    const key = "countyEffectivePercentOfGross";
    const box = t.box(key);
    const before = Number((await t.total()).replace(/[$,]/g, ""));
    await checkRate(t, "county", "$726.00");
    for (const [text, change] of [
      ["1.25", 149],
      ["0", -726],
      ["", 0],
    ]) {
      await t.enter(box, text);
      await t.settled();
      const expected = text ? { ...homeOverrides, [key]: Number(text) } : homeOverrides;
      assert.deepEqual((await t.draft()).homeOverrides, expected);
      assert.deepEqual((await t.saved()).homeOverrides, expected);
      await t.reload();
      await t.topic("Home");
      assert.equal(await box.inputValue(), text);
      assert.equal(await t.total(), `$${(before + change).toLocaleString("en-US")}`);
    }
    await checkRate(t, "county", "$726.00");
  },
  async "Michigan city tax stays an estimate through focus, Undo, sharing and reload"(t) {
    const { page, box, draft, saved, total, undo, enter } = t;
    const parent = adult(1, 73, 18409, { annualHealthPremium: undefined });
    await t.open(
      household("US-MI", head, [parent], [child("dependent-1", 5)], {
        household: { homeValue: 544562, annualMortgageInterest: 7311 },
        unit: { dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 5, netExpenses: 3000 }] } },
      }),
      on("Home"),
    );
    const key = "cityEffectivePercentOfGross";
    const rate = box(key);
    const percent = page.locator(`#us-topic-${key} + .per`);
    async function assumed() {
      await t.topic("Home");
      assert.equal(await total(), "$1,544"); // #1274, $1,543.61 before display rounding
      assert.equal(await rate.inputValue(), "");
      await checkRate(t, "city", "$22.58");
      assert.equal(
        await page.locator('#us-local-home [data-line="city-income"]').textContent(),
        "$23 · City returns · Default",
      );
      assert.equal(await box(`${key}-origin`).textContent(), "Estimated annual tax $22.58");
      assert.equal((await draft()).homeOverrides?.[key], undefined);
      assert.equal((await saved()).homeOverrides?.[key], undefined);
    }
    await assumed();
    await rate.focus();
    await rate.press("Tab");
    await assumed();
    await enter(rate, "101");
    await undo.click();
    await assumed();
    await page.click("#copy-link");
    await page.locator("#share-status").getByText("Link copied", { exact: true }).waitFor();
    const link = await page.evaluate(() => window.copied);
    await enter(rate, "0");
    assert.equal(await total(), "$1,521");
    assert.equal(await percent.isVisible(), true);
    assert.equal((await draft()).homeOverrides[key], 0);
    await page.goto("about:blank");
    await page.goto(link);
    await t.settled();
    await assumed();
    await t.reload();
    await assumed();
    await enter(rate, "0.24644940799084983");
    assert.equal(await total(), "$1,566");
    await enter(rate, "");
    await assumed();
  },
  async "round two: resetting either New Mexico care amount names and restores both"(t) {
    await t.open(newMexico, on("Dependent care"));
    await t.reload();
    for (const id of ["nmDays-1-1", "nmFee-1-1"]) {
      await checkChoice(t, id, "", "NM signed days and daily fees", async el => {
        await t.page
          .locator(".us-topic-row", { has: el })
          .getByRole("button", { name: /^Reset/ })
          .click();
      });
    }
  },
  async "round two: a pause while retyping a pension never drops the Indiana portion"(t) {
    const retiree = adult(1, 70, 20000, { annualQualifyingPension: 20000, inPension: { military: 1200 } });
    await t.open(household("US-IN", single, [retiree]), on("Retirement"));
    const before = await t.draft();
    const pension = t.box("annualQualifyingPension-1");
    await pension.fill("2000");
    await t.page.waitForTimeout(800);
    assert.deepEqual(await t.draft(), before);
    assert.equal(await t.page.locator("#us-cleared").count(), 0);
    await pension.pressSequentially("0");
    await pension.press("Tab");
    await t.reload();
    assert.deepEqual(await t.draft(), before);
    assert.deepEqual((await t.saved()).filingUnit.adults[0].inPension, retiree.inPension);
    await checkChoice(t, "annualQualifyingPension-1", "", "military", async el => {
      await el.fill("2000");
      await el.press("Enter");
    });
  },
  async "round two: a typed zero waits for blur before clearing PA city income tax"(t) {
    const home = "US-PA";
    await t.open(
      household(home, single, [adult(1, 35, 40000)], [], {
        homeOverrides: { home, year: 2026, cityEffectivePercentOfGross: 2, paCityIncomeTaxPercentOfGross: 1 },
      }),
      on("Home"),
    );
    const before = await t.draft();
    await checkChoice(t, "cityEffectivePercentOfGross", "", "PA city income tax", async el => {
      await el.fill("0");
      await t.page.waitForTimeout(800);
      assert.deepEqual(await t.draft(), before);
      await el.blur();
    });
  },
  async "page points: clearing inferred Michigan rental history restores previous rent with Undo"(t) {
    await t.open(household("US-MI", single, [adult(1, 70, 10000)], [], { tenure: "renter" }), on("Retirement"));
    await t.enter(t.box("miPreviousMonthlyRent"), "850");
    assert.equal((await t.unit()).miNoMove, undefined);
    assert.equal(await t.box("miNoMove").inputValue(), "false");
    await checkChoice(t, "miNoMove", "", "MI previous monthly rent");
    await t.enter(t.box("miPreviousMonthlyRent"), "");
    assert.equal(await t.page.locator("#us-cleared").count(), 0);
  },
  async "page points: Nebraska premium and certificate choices offer Undo"(t) {
    const retiree = adult(1, 70, 20000, {
      annualHealthPremium: 2000,
      healthPremiumTreatment: "after-tax",
      neRetiredPublicSafety: true,
      neEligibleHealthPremium: 1200,
    });
    await t.open(household("US-NE", single, [retiree]), on("Retirement"));
    await checkChoice(t, "neRetiredPublicSafety-1", "false", "NE eligible health premium");
    await card(t.page, "deductions");
    await checkChoice(t, "treatment-1", "section125", "NE eligible health premium");
    await t.open(
      household("US-NE", head, [adult(1, 40, 25000)], [child("one", 5), child("two", 4)], {
        unit: { neForm7203CertifiedChildIds: ["one", "two"], neForm7203ReservedAmount: 737 },
      }),
      on("Dependent care"),
    );
    await checkChoice(t, "neCertified-1", "", "NE certified children");
    for (const n of [1, 2]) await t.box(`neCertified-${n}`).selectOption("no");
    await t.reload();
    assert.deepEqual((await t.unit()).neForm7203CertifiedChildIds, []);
    await checkChoice(t, "neCertified-1", "", "NE certified children");
    assert.equal(await t.box("neCertified-2").inputValue(), "no");
  },
  async "page points: changing premiums restores the separate eligible amount"(t) {
    const retiree = adult(1, 70, 20000, {
      annualHealthPremium: 2000,
      healthPremiumTreatment: "after-tax",
      neRetiredPublicSafety: true,
      neEligibleHealthPremium: 1200,
    });
    await t.open(household("US-NE", single, [retiree]), on("Household"));
    await card(t.page, "deductions");
    await checkChoice(t, "premium-1", "2100", "NE eligible health premium", async el => {
      await t.enter(el, "2100");
      assert.equal((await t.unit()).adults[0].neEligibleHealthPremium, undefined);
    });
  },
  async "page points: DC payer and subsidy choices offer Undo"(t) {
    const home = "US-DC";
    await t.open(
      household(home, joint, [adult(1, 70, 10000), adult(2, 65, 0)], [], {
        tenure: "renter",
        housingSubsidyStatus: "subsidized",
        household: { monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
        homeOverrides: {
          home,
          year: 2026,
          dcScheduleH: {
            eligibleClaimantIds: ["adult-1", "adult-2"],
            rentShare: { id: "adult-1", monthly: 500 },
            annualRentalSupplement: 200,
          },
        },
      }),
      on("Home"),
    );
    await checkChoice(t, "dcEligible", "adult:adult-1", "DC monthly rent share");
    await checkChoice(t, "subsidy", "unsubsidized", "DC annual Title III supplement");
    await checkChoice(t, "dcEligible", "adult:adult-2", "DC monthly rent share", async el => {
      await el.pressSequentially("your");
      assert.equal(await el.inputValue(), "adult:adult-2");
    });
  },
  async "page points: Oregon flat reporting offers Undo for zero hours"(t) {
    await t.open(
      household("US-OR", single, [adult(1, 40, 30000)], [], { orWbfHours: { "adult-1": 0 } }),
      on("Household"),
    );
    await checkChoice(t, "orWbfMethod-1", "untracked-flat", "OR assessable hours");
  },
  async "page points: dropping New Mexico statements offers Undo for signed days and fees"(t) {
    for (const answer of ["none", ""]) {
      await t.open(newMexico, on("Dependent care"));
      await checkChoice(t, "nmCareClaim", answer, "NM signed days and daily fees");
    }
  },
  async "parent choices name NJ relief and OH retirement answers and Undo restores them through reload"(t) {
    const { open, box, draft, page, total, reload } = t;
    const home = "US-NJ";
    await open(
      household(home, single, [adult(1, 70, 10000)], [], {
        homeOverrides: { home, year: 2026, annualPropertyBill: 3000, propertyReliefAlreadyIncluded: true },
      }),
      on("Home"),
    );
    const fresh = await draft();
    await t.enter(box("njEmbeddedRelief"), "650");
    async function check(id, names, amount) {
      assert.equal(await total(), amount);
      const original = await draft();
      await box(id).selectOption("false");
      assert.match(await page.textContent("#us-cleared"), names);
      await page.click("#us-undo-cleared");
      await reload();
      assert.deepEqual(await draft(), original);
      assert.equal(await total(), amount);
    }
    await check("relief", /NJ relief included in the bill/, "$2,431");
    await box("relief").selectOption("false");
    await box("relief").selectOption("true");
    await reload();
    assert.deepEqual(await draft(), fresh);
    assert.equal(await total(), "$1,817");
    await open(
      household(
        "US-OH",
        joint,
        [
          adult(1, 67, 20000, { annualQualifyingPension: 20000 }),
          adult(2, 67, 0, { ohPriorRetirementRecipient: true }),
        ],
        [],
        {
          homeOverrides: { home: "US-OH", year: 2026, annualPropertyBill: 0 },
          unit: { ohPriorLumpSumRetirementCredit: true, ohAnnualLumpSumCarryforward: 75 },
        },
      ),
      on("Retirement"),
    );
    await check("ohPriorLumpSumRetirementCredit", /OH annual carryforward.*OH retirement credit recipient/, "$2,296");
  },
  async "bill edits keep Indiana's Lake County answer until a different amount is finished"(t) {
    const { page, open, box, draft, total, enter, reload } = t;
    const home = "US-IN";
    await open(
      household(home, single, [adult(1, 70, 10000)], [], {
        homeOverrides: { home, year: 2026, annualPropertyBill: 3000, inLakeResidentialCreditClaimed: true },
      }),
      on("Home"),
    );
    const original = await draft();
    const bill = box("annualPropertyBill");
    assert.equal(await total(), "$3,818");
    await bill.fill("3");
    await page.waitForTimeout(900);
    assert.deepEqual(await draft(), original);
    await bill.pressSequentially("000");
    await bill.blur();
    assert.deepEqual(await draft(), original);
    assert.equal(await total(), "$3,818");
    await enter(bill, "3200");
    assert.match(await page.textContent("#us-cleared"), /Lake County/);
    assert.equal((await draft()).homeOverrides.inLakeResidentialCreditClaimed, undefined);
    await page.click("#us-undo-cleared");
    await reload();
    assert.deepEqual(await draft(), original);
    assert.equal(await total(), "$3,818");
  },
  async "bill edits need a real Kansas switch and Undo restores even an award without amounts"(t) {
    const { open, page, draft, total, box, enter, reload } = t;
    const home = "US-KS";
    const owner = more =>
      household(home, single, [adult(1, 70, 10000)], [], {
        homeOverrides: { home, year: 2026, annualPropertyBill: 3000, ...more },
      });
    await open(
      owner({
        propertyReliefAlreadyIncluded: true,
        ksRefundAdvance: 500,
        ksHomestead: { eligibleGeneralPropertyTax: 1200 },
      }),
      on("Home"),
    );
    const bill = box("annualPropertyBill");
    const before = await draft();
    await enter(bill, "2500");
    assert.equal(await total(), "$1,390");
    assert.match(await page.textContent("#us-cleared"), /refund advance.*general property tax/);
    await page.click("#us-undo-cleared");
    assert.deepEqual(await draft(), before);
    await enter(bill, "2500");
    await reload();
    assert.equal(await total(), "$1,390");
    await open(owner({ ksPriorYearRefundAwarded: true }), on("Home"));
    const award = await draft();
    await enter(bill, "");
    assert.match(await page.textContent("#us-cleared"), /prior-year refund award/);
    await page.click("#us-undo-cleared");
    assert.deepEqual(await draft(), award);
    await enter(bill, "");
    await t.wage("wages-1").fill("12");
    assert.equal(await page.locator("#us-cleared").count(), 0);
    await t.wage("wages-1").blur();
  },
  async "the PA claimant follows the spouse through an age correction, reload and Undo"(t) {
    const { open, wage, enter, draft, page, reload, total } = t;
    const home = "US-PA";
    await open(
      household(home, joint, [adult(1, 35, 10000), adult(2, 70, 0)], [], {
        homeOverrides: { home, year: 2026, annualPropertyBill: 4000 },
        pa1000: { claimantAge: 70, coResidentSpouseAge: 35, householdIncomeLine13: 10000 },
      }),
      on("Household"),
    );
    await enter(wage("age-2"), "71");
    await reload();
    const before = await draft();
    assert.equal(before.pa1000.claimantId, "adult-2");
    await wage("filing").selectOption(single);
    assert.equal(await total(), "$4,504");
    assert.deepEqual((await draft()).pa1000, { householdIncomeLine13: 10000 });
    assert.match(await page.textContent("#us-cleared"), /PA-1000 claimant/);
    await page.click("#us-undo-cleared");
    assert.deepEqual(await draft(), before);
    await wage("filing").selectOption(single);
    await reload();
    assert.equal(await total(), "$4,504");
  },
  async "Undo a simple spouse removal and a child's separate care expenses"(t) {
    const { open, page, draft, total, saved } = t;
    const care = texasCare(4, 4);
    care.filingUnit.dependentCare.persons[0].netExpenses = 2750;
    for (const [scenario, button, pattern, original, removed] of [
      [care, removeChild(page, 1), /child 1.*care expenses/, "$5,378", "$8,541"],
      [
        household("US-TX", joint, [adult(1, 35, 60000), adult(2, 35, 33201)]),
        page.getByRole("button", { name: "Remove spouse", exact: true }),
        /Removed spouse/,
        "$17,918",
        "$13,574",
      ],
    ]) {
      await open(scenario, on("Household"));
      const before = await draft();
      const device = await saved();
      const amount = await total();
      assert.equal(amount, original);
      const url = page.url();
      await button.click();
      assert.match(await page.textContent("#us-cleared"), pattern);
      assert.equal(await total(), removed);
      assert.notDeepEqual(await saved(), device);
      await page.click("#us-undo-cleared");
      assert.equal(await total(), amount);
      assert.deepEqual(await draft(), before);
      assert.deepEqual(await saved(), device);
      assert.equal(page.url(), url);
    }
  },
  async "removing Nebraska's last certified child keeps an uncertified sibling and Undo restores the draft"(t) {
    const { open, page, wage, draft, enter, unit, total } = t;
    const home = "US-NE";
    await open(
      household(
        home,
        head,
        [adult(1, 70, 18000)],
        [child("named", 3, { neQualifyingCareProgram: true }), child("other", 3, { neQualifyingCareProgram: true })],
        {
          homeOverrides: { home, year: 2026, annualPropertyBill: 0 },
          unit: { neForm7203CertifiedChildIds: ["named"], neForm7203ReservedAmount: 737 },
        },
      ),
      on("Dependent care"),
    );
    const before = await draft();
    assert.equal(await total(), "−$9,616");
    await wage("filing").selectOption(joint);
    await enter(wage("wages-2"), "4128");
    await removeChild(page, 1).click();
    assert.equal((await unit()).dependents[0].id, "other");
    assert.equal((await unit()).neForm7203ReservedAmount, undefined);
    assert.equal((await unit()).neForm7203CertifiedChildIds, undefined);
    assert.equal(await total(), "−$5,193");
    assert.match(await page.textContent("#us-cleared"), /NE Form 7203 reservation/);
    await page.click("#us-undo-cleared");
    assert.equal(await total(), "−$9,616");
    assert.deepEqual(await draft(), before);
    assert.equal(await wage("wages-2").inputValue(), "4,128");
    assert.equal(await wage("age-2").inputValue(), "");
    await wage("filing").selectOption(head);
    assert.match(await page.textContent("#us-cleared"), /Removed spouse/);
    await page.click("#us-undo-cleared");
    assert.equal(await wage("wages-2").inputValue(), "4,128");
    assert.equal(await total(), "−$9,616");
  },
  async "old amounts leave with the bill, one Undo restores both, and pausing on a digit is safe"(t) {
    const { open, box, draft, page, total, enter, reload, saved } = t;
    const home = "US-MA";
    const s = household(home, single, [adult(1, 70, 0)], [], {
      homeOverrides: { home, year: 2026, annualPropertyBill: 3300 },
      unit: { maEligiblePropertyTax: 0, maWaterSewer: 0, maAssessedValue: 300000, maAdditionalIncome: 10700 },
    });
    const notice = page.locator("#us-cleared");
    await open(s, on("Home"));
    const old = await draft();
    assert.equal(await total(), "$3,300");
    const bill = box("annualPropertyBill");
    await bill.fill("3");
    await page.waitForTimeout(500);
    await bill.pressSequentially("300");
    await bill.blur();
    assert.deepEqual(await draft(), old);
    assert.equal(await notice.count(), 0);
    for (const [value, expected] of [
      ["4000", "$1,110"],
      ["", "$2,110"],
    ]) {
      await enter(bill, value);
      assert.equal(await total(), expected);
      assert.equal(await notice.count(), 1);
      assert.match(await notice.textContent(), /MA eligible tax.*MA assessed value.*MA water and sewer/);
      assert.equal((await saved()).filingUnit.maAdditionalIncome, 10700);
      assert.equal((await saved()).filingUnit.maEligiblePropertyTax, undefined);
      await notice.getByRole("button", { name: "Undo" }).click();
      assert.equal(await total(), "$3,300");
      assert.deepEqual(await draft(), old);
    }
    await box("tenure").selectOption("renter");
    assert.match(await notice.textContent(), /MA property tax bill.*MA eligible tax/);
    await box("tenure").selectOption("owner");
    assert.equal(await total(), "$2,110");
    await reload();
    assert.equal(await total(), "$2,110");
    assert.equal((await draft()).filingUnit.maAssessedValue, undefined);
  },
  async "moving retires the old amounts in both columns and leaves a third bill alone"(t) {
    const { open, wage, page, draft, total, column } = t;
    const home = "US-ME";
    await open(
      household(home, single, [adult(1, 70, 40000)], [], {
        homeOverrides: { home, year: 2026, annualPropertyBill: 3300 },
        unit: { meDeferredTax: 2000, meDisabledVeteran: false, maWaterSewer: 500 },
        pa1000: { qualifyingPropertyTaxPaid: 0, householdIncomeLine13: 10000 },
        paComparisonPropertyBill: 4000,
        maComparisonPropertyBill: 3000,
      }),
      on("Home", { destination: "US-PA" }),
    );
    const old = await draft();
    assert.equal(await total(), "$7,200");
    const before = await column("PA");
    await wage("home").selectOption("US-PA");
    const moved = await draft();
    assert.equal(moved.filingUnit.meDeferredTax, undefined);
    assert.equal(moved.filingUnit.meDisabledVeteran, false);
    assert.deepEqual(moved.pa1000, { householdIncomeLine13: 10000 });
    assert.equal(moved.maComparisonPropertyBill, 3000);
    assert.equal(moved.filingUnit.maWaterSewer, 500);
    assert.match(await page.textContent("#us-cleared"), /ME deferred tax.*PA-1000 eligible tax/);
    const fresh = await total();
    await page.click("#us-undo-cleared");
    assert.equal(await total(), "$7,200");
    assert.equal(await column("PA"), before);
    assert.deepEqual(await draft(), old);
    await open(moved, on("Home"));
    assert.equal(await total(), fresh);
  },
  async "the Ohio retirement claim and carryforward leave with the spouse and Undo restores both"(t) {
    const { open, page, draft, total, reload } = t;
    const home = "US-OH";
    await open(
      household(
        home,
        joint,
        [
          adult(1, 67, 20000, { annualQualifyingPension: 20000 }),
          adult(2, 67, 0, { ohPriorRetirementRecipient: true }),
        ],
        [],
        {
          homeOverrides: { home, year: 2026, annualPropertyBill: 0 },
          unit: { ohPriorLumpSumRetirementCredit: true, ohAnnualLumpSumCarryforward: 75 },
        },
      ),
      on("Retirement"),
    );
    const old = await draft();
    assert.equal(await total(), "$2,296");
    const remove = page.getByRole("button", { name: "Remove spouse", exact: true });
    await remove.click();
    assert.equal(await total(), "$3,897");
    assert.match(await page.textContent("#us-cleared"), /OH prior retirement credit.*OH annual carryforward/);
    await page.click("#us-undo-cleared");
    assert.equal(await total(), "$2,296");
    assert.deepEqual(await draft(), old);
    await remove.click();
    await reload();
    assert.equal(await total(), "$3,897");
    assert.equal((await draft()).filingUnit.ohAnnualLumpSumCarryforward, undefined);
  },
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
    assert.match(await page.locator("#us-form-error").textContent(), /age when cared for is 12/);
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
    if (!(await attempt(removeChild(t.page, 1), el => el.click()))) {
      await undo.click();
      await removeChild(t.page, 1).click();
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
    await page.getByRole("button", { name: "Remove care for Someone else", exact: true }).click();
    await settled();
    assert.deepEqual((await unit()).nmPitRc, newMexico.filingUnit.nmPitRc);
    const amount = await total();
    // The next person gets a new id, also after a reload.
    await page.reload();
    await settled();
    assert.equal(await total(), amount);
    await page.getByRole("button", { name: "Add care costs", exact: true }).click();
    await page.locator("#us-topic-care-person-1").selectOption("__other__");
    await t.enter(t.box("care-age-1"), "7");
    assert.equal((await unit()).dependentCare.persons[0].personId, "care-person-2");
    assert.deepEqual((await unit()).nmPitRc, newMexico.filingUnit.nmPitRc);
  },
  async "removing the last claimed child leaves the care question unanswered"(t) {
    const { open, unit } = t;
    const one = structuredClone(newMexico);
    one.filingUnit.nmPitRc = { qualifyingCare: { "dependent-2": [{ days: 10, dailyFee: 8 }] } };
    await open(one, on("Dependent care"));
    await removeChild(t.page, 2).click();
    assert.equal((await unit()).nmPitRc, undefined);
  },
  async "an answer given beside an unfinished box survives a move ($60 and $863)"(t) {
    const { page, box, wage, open, enter, attempt, draft, topic } = t;
    const california = { ...household("US-CA", single, [adult(1, 35, 50000)]), tenure: "renter", household: {} };
    delete california.filingUnit.adults[0].annualHealthPremium;
    const virginia = household("US-VA", single, [adult(1, 40, 60000)]);
    for (const [scenario, card, field, answer, read] of [
      [california, "Home", "caRenterEligible", el => el.selectOption("false"), s => s.filingUnit.caRenterEligible],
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
    await attempt(t.page.locator("[data-card=spending]"), () => topic("Driving"));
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
    const nebraska = household(
      "US-NE",
      head,
      [adult(1, 40, 18000)],
      [child("dependent-1", 5, { neParentOrLegalGuardian: true, neQualifyingCareProgram: false })],
      {
        homeOverrides: { home: "US-NE", year: 2026, annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
        unit: { neForm7203ReservedAmount: 737, neForm7203CertifiedChildIds: ["dependent-1"] },
      },
    );
    const replace = async () => {
      await enter(wage("dependent-age-1"), "2");
      await childDetails(page);
      await page.check("#us-eitcQualifyingChild-1");
      await page.check("#us-childTaxCreditQualifyingChild-1");
      assert.equal(
        (await unit()).neForm7203CertifiedChildIds?.includes((await unit()).dependents[0].id) ?? false,
        false,
      );
      assert.equal(await box("neCertified-1").inputValue(), "", "not answered");
      assert.notEqual(await total(), "−$5,930");
    };
    await open(nebraska, on("Dependent care"));
    assert.equal(await total(), "−$5,930");
    await removeChild(t.page, 1).click();
    await reload();
    await addChild(t.page).click();
    await replace();
    assert.equal((await unit()).dependents[0].id, "dependent-2");
    // A link from before still names the child who left.
    const old = structuredClone(nebraska);
    old.filingUnit.dependents = [];
    old.filingUnit.filingStatus = single;
    await open(old, on("Dependent care"));
    await addChild(t.page).click();
    await enter(wage("dependent-age-1"), "2");
    assert.notEqual((await unit()).dependents[0].id, "dependent-1");
  },
  // Every kind of group, left unfinished, undone and finished.
  ...Object.fromEntries(
    Object.entries(groups).map(([name, { start, edits, open, says, finish, check }]) => [
      `group: ${name}`,
      async t => {
        const { page, bar, undo, error, draft, total, settled, enabled } = t;
        await t.open(...start);
        if (name === "a new child") await addChild(page).click();
        if (name === "a new spouse") await page.getByRole("button", { name: "+ Spouse", exact: true }).click();
        const before = await draft();
        const [amount, boxes, address] = [await total(), await shown(page), page.url()];
        const edit = async () => {
          for (const [id, value] of edits) await setControl(t, id, value);
        };
        await edit();
        await error.waitFor();
        assert.match((await bar.textContent()).trim(), says);
        assert.ok(await bar.isVisible());
        assert.equal(await total(), amount, "the finished total stays");
        assert.equal(page.url(), address);
        const others = (await enabled()).filter(id =>
          open.every(allowed => (typeof allowed === "string" ? allowed !== id : !allowed.test(id))),
        );
        assert.deepEqual(others, [], "only the group is open");
        assert.match(await page.locator("#us-home").getAttribute("title"), /^Finish or undo .+ first$/);
        await page.waitForTimeout(100);
        // Undo is the next stop after the reason, so the keyboard can always reach it.
        await page.evaluate(() => {
          const marked = document.querySelector('[aria-invalid="true"], #us-dc-care-forms button[type=submit]');
          marked.focus({ preventScroll: true });
        });
        for (let i = 0; i < 25; i++) {
          if (await undo.evaluate(el => el === document.activeElement)) break;
          await page.keyboard.press("Tab");
        }
        await page.keyboard.press("Enter");
        await settled();
        assert.equal(await bar.count(), 0);
        assert.equal(await error.count(), 0);
        assert.deepEqual(await shown(page), boxes, "Undo brings back every box");
        assert.deepEqual(await draft(), before);
        assert.equal(await total(), amount);
        await edit();
        for (const [id, value] of finish) await setControl(t, id, value);
        await settled();
        assert.equal(await error.count(), 0);
        assert.equal(await bar.count(), 0);
        assert.ok(check(await draft()));
        assert.equal(await page.locator("#us-home").isDisabled(), false);
        assert.equal(await page.locator("[data-locked]").count(), 0);
      },
    ]),
  ),
  async "both ages on the Children card form one group"(t) {
    const { page, wage, box, open, enter, bar, error, unit, topic } = t;
    await open(texasCare(13, 12), on("Dependent care"));
    await enter(wage("dependent-age-1"), "15");
    assert.match(await error.textContent(), /age when cared for is 12/);
    assert.ok(await page.locator("[data-card=household]").isDisabled());
    await box("care-age-1").focus();
    assert.equal(await page.locator("[data-card=children]").getAttribute("aria-expanded"), "true");
    assert.equal(await box("care-age-1").evaluate(el => el === document.activeElement), true);
    await enter(box("care-age-1"), "15");
    assert.equal(await bar.count(), 0);
    assert.deepEqual([(await unit()).dependents[0].age, (await unit()).dependentCare.persons[0].ageAtCare], [15, 15]);
    await topic("Household");
  },
  async "days refused for one child never reach another ($280 to $572)"(t) {
    const { box, open, enter, attempt, unit, undo } = t;
    await open(newMexico, on("Dependent care"));
    await enter(box("nmDays-1-1"), "400");
    if (!(await attempt(removeChild(t.page, 2), el => el.click()))) {
      await undo.click();
      await removeChild(t.page, 2).click();
    }
    assert.deepEqual((await unit()).nmPitRc.qualifyingCare, { "dependent-1": [{ days: 200, dailyFee: 8 }] });
    assert.equal((await unit()).dependents[0].id, "dependent-1");
  },
  async "erased care days are not answered"(t) {
    const { box, open, enter, unit } = t;
    const one = structuredClone(newMexico);
    one.filingUnit.nmPitRc = { qualifyingCare: { "dependent-1": [{ days: 10, dailyFee: 8 }] } };
    await open(one, on("Dependent care"));
    await enter(box("nmDays-1-1"), "");
    await enter(box("nmFee-1-1"), "");
    assert.equal((await unit()).nmPitRc?.qualifyingCare, undefined);
  },
  async "a reload brings back unfinished work, marked and never counted"(t) {
    const { page, wage, box, open, enter, bar, error, draft, saved, total, undo, reload, unit } = t;
    const wait = () => page.waitForTimeout(150);
    // Two equal statements, the second one's fee unfinished.
    const twice = structuredClone(newMexico);
    twice.filingUnit.nmPitRc.qualifyingCare["dependent-1"] = [
      { days: 100, dailyFee: 8 },
      { days: 100, dailyFee: 8 },
    ];
    await open(twice, on("Dependent care"));
    const [before, amount] = [await draft(), await total()];
    await enter(box("nmFee-1-2"), "8.x");
    await reload();
    await wait();
    assert.equal(await box("nmFee-1-2").inputValue(), "8.x");
    assert.equal(await box("nmFee-1-1").inputValue(), "8");
    assert.equal(await error.count(), 1);
    assert.match(await bar.textContent(), /isn’t finished/);
    assert.ok(await wage("home").isDisabled());
    assert.deepEqual(
      [await draft(), await saved(), await total()],
      [before, { ...before, country: "US", year: 2026 }, amount],
    );
    await enter(box("nmFee-1-2"), "9");
    assert.deepEqual((await unit()).nmPitRc.qualifyingCare["dependent-1"], [
      { days: 100, dailyFee: 8 },
      { days: 100, dailyFee: 9 },
    ]);
    await reload();
    assert.equal(await bar.count(), 0, "finished work leaves nothing behind");
    // A child without an age.
    await addChild(page).click();
    await page.locator("#us-dependents details").nth(2).locator("summary").click();
    await wage("eligibleSsn-3").uncheck();
    await reload();
    assert.equal(await page.locator("#us-dependents fieldset").count(), 3);
    assert.equal(await wage("dependent-age-3").inputValue(), "");
    assert.equal(await wage("eligibleSsn-3").isChecked(), false);
    assert.equal((await unit()).dependents.length, 2);
    await addChild(page).click();
    assert.equal((await unit()).dependents.length, 2, "the first new child still has no age");
    assert.equal(await page.evaluate(() => document.activeElement.id), "us-dependent-age-3");
    await enter(wage("dependent-age-3"), "6");
    await addChild(page).click();
    await enter(wage("dependent-age-4"), "7");
    assert.equal(await wage("dependent-age-4").inputValue(), "7");
    const { dependents } = await unit();
    assert.deepEqual(dependents.map(({ id, age }) => [id, age]).slice(2), [
      ["dependent-3", 6],
      ["dependent-4", 7],
    ]);
    // Text that hadn't been left.
    await wage("wages-1").fill("31,00");
    await reload();
    await wait();
    assert.equal(await wage("wages-1").inputValue(), "31,00");
    assert.equal(await wage("wages-1").evaluate(el => el === document.activeElement), true);
    assert.match(await bar.textContent(), /The totals still use \$30,000\./);
    assert.equal((await unit()).adults[0].grossAnnualWages, 30000);
    await undo.click();
    assert.equal(await wage("wages-1").inputValue(), "30,000");
    assert.equal((await unit()).adults[0].grossAnnualWages, 30000);
    await reload();
    assert.equal(await bar.count(), 0);
  },
  async "the first click on any locked control works once the box is right"(t) {
    const { page, wage, box, open, enter, draft, region } = t;
    const owner = { ...care("US-NM"), nmComparisonPropertyBill: undefined };
    const size = page.viewportSize();
    // A page that fits its window can't scroll to keep the control under the pointer.
    for (const height of [900, 9000])
      for (const [find, worked] of [
        [() => wage("ssn-1"), async el => !(await el.isChecked())],
        [() => region("Northeast"), async () => (await wage("destination").inputValue()) === "US-NY"],
        [() => page.getByRole("button", { name: "Add care costs" }), () => box("care-person-2").count()],
        [() => box("care-excluded"), el => el.evaluate(input => input === document.activeElement)],
      ]) {
        await page.setViewportSize({ ...size, height });
        await open(owner, on("Dependent care", { region: "west", destination: "US-NM" }));
        if ((await find().getAttribute("id")) === "us-ssn-1") await card(page, "household");
        await enter(wage("wages-1"), "6100x");
        const control = find();
        assert.ok(await control.isDisabled());
        await wage("wages-1").fill("61000");
        await control.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await control.evaluate(el => {
          const bar = document.getElementById("us-unfinished").getBoundingClientRect();
          window.scrollBy(0, Math.max(0, el.getBoundingClientRect().bottom - bar.top + 20));
        });
        const { x, y, width, height: tall } = await control.boundingBox();
        await page.mouse.click(x + width / 2, y + tall / 2);
        assert.ok(await worked(control), `${await control.getAttribute("id")} at ${height} px`);
        assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 61000);
        await page.waitForTimeout(50);
        assert.equal(await page.evaluate(() => document.getElementById("us-form").closest("[style*=padding]")), null);
      }
    await page.setViewportSize(size);
  },
  async "boxes that a late reply brings are locked too"(t) {
    const { page, box, wage, open, enter, settled } = t;
    const [start, view] = groups["a New Hampshire parcel"].start;
    await open(household("US-VT", single, [adult(1, 40, 20000)], [], { tenure: "owner" }), view);
    await page.evaluate(() => {
      const send = Worker.prototype.postMessage;
      window.held = [];
      Worker.prototype.postMessage = function (...args) {
        window.held.push(() => send.apply(this, args));
      };
      window.calculate = () => {
        Worker.prototype.postMessage = send;
        for (const run of window.held) run();
      };
    });
    await page.selectOption("#us-home", start.home);
    await enter(wage("wages-1"), "2,30");
    assert.equal(await box("nhDp8Town").count(), 0);
    await page.evaluate(() => window.calculate());
    await settled();
    assert.ok(await box("nhDp8Town").isDisabled(), "New Hampshire's town list came with the reply");
    assert.deepEqual(
      (await t.enabled()).filter(name => !name.startsWith("us-wages-1")),
      [],
    );
  },
  async "Copy shares the last finished household and says so"(t) {
    const { page, wage, open, enter, undo } = t;
    await open(nevada, on("Household"));
    const status = page.locator("#share-status");
    const link = page.url();
    await enter(wage("wages-1"), "oops");
    await page.click("#copy-link");
    await status.getByText("without the unfinished entry").waitFor();
    assert.equal(await page.evaluate(() => window.copied), link);
    await undo.click();
    await page.click("#copy-link");
    await status.getByText("Link copied", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.copied), link);
  },
  async "Canada and back keeps unfinished work, and another link drops it"(t) {
    const { page, wage, open, enter, bar, settled } = t;
    await open(nevada, on("Household"));
    const link = page.url();
    await enter(wage("wages-1"), "");
    await page.click("#switch-country");
    assert.equal(await bar.isVisible(), false);
    await page.click("#switch-country");
    await settled();
    assert.equal(await wage("wages-1").inputValue(), "");
    assert.ok(await bar.isVisible());
    await open(newMexico, on("Household"));
    assert.equal(await bar.count(), 0);
    await page.goto("about:blank");
    await page.goto(link);
    await settled();
    assert.equal(await wage("wages-1").inputValue(), "40,000");
    assert.equal(await bar.count(), 0);
  },
};

/** What the page and a finger do around a reply that would redraw it. The page may not move under the finger. */
async function tapCase(width, name) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true });
  try {
    await serveBuild(context, html);
    const page = await context.newPage();
    const t = tools(page);
    await t.open(texasCare(8, 8), west("Dependent care"));
    // Step 1 kept the chart's height. Without that the reply would move everything below it.
    await page.addStyleTag({ content: "#us-region-plot { min-height: 0 !important }" });
    await page.evaluate(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) {
        window.calculate = () => {
          Worker.prototype.postMessage = send;
          send.apply(this, args);
        };
      };
    });
    await t.enter(t.wage("wages-1"), "31000");
    await childDetails(page);
    const credit = t.wage("childTaxCreditQualifyingChild-1");
    await credit.scrollIntoViewIfNeeded();
    const { x, y, width: w, height: h } = await credit.boundingBox();
    const session = await context.newCDPSession(page);
    const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", { x: x + w / 2, y: y + h / 2 });
    await page.evaluate(() => window.calculate());
    await page.waitForTimeout(400);
    assert.equal(
      await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").count(),
      0,
      "the reply waits for the finger",
    );
    if (name === "cancelled") {
      await touch("touchCancel");
      await t.settled();
      assert.equal((await t.unit()).dependents[0].childTaxCreditQualifyingChild, true);
      return;
    }
    await touch("touchEnd");
    await t.settled();
    const { dependents } = await t.unit();
    assert.deepEqual(
      [dependents[0].childTaxCreditQualifyingChild, dependents[0].eitcQualifyingChild],
      [false, true],
      "the tap lands where the finger was",
    );
  } finally {
    await context.close();
  }
}
cases["a reply waits until a tap has landed"] = (_, width) => tapCase(width, "tapped");
cases["a cancelled touch lets the reply through"] = (_, width) => tapCase(width, "cancelled");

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
