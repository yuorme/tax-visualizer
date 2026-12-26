// Standalone offline browser check after npm run build: what a reload, a replaced person, a press that closes its own
// control and a collapsed section do to unfinished work. Each case is a replay from the reviews of #1206.
// An optional path tests another build: recover.mjs old/index.html. A second argument picks cases by name.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  addChild,
  card,
  childDetails,
  dcTotal,
  more,
  observeDc,
  removeChild,
} from "../../e2e/helpers/finish-edits.mjs";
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
const household = (home, filingStatus, adults, dependents = [], { unit, ...more } = {}) => ({
  home,
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  tenure: "owner",
  household: { annualTaxableSpending: 0, annualMiles: 0 },
  filingUnit: { filingStatus, eligibleForFilingStatus: true, adults, dependents, ...unit },
  ...more,
});
const single = "single";
const head = "head-of-household";
const joint = "married-filing-jointly";
const renter = { tenure: "renter", household: {} };
const benefits = (wages, gross, taxable) =>
  household("US-NV", single, [adult(1, 68, wages, { socialSecurityBenefits: { gross, taxable } })]);
const nevada = household("US-NV", single, [adult(1, 70, 40000)]);
const texas = household("US-TX", single, [adult(1, 64, 62539)], [], {
  tenure: "renter",
  household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 },
});
const dc = household("US-DC", head, [adult(1, 35, 40000)], [child("dependent-1", 2)], {
  tenure: "renter",
  housingSubsidyStatus: "unsubsidized",
  household: { annualTaxableSpending: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
});
const paidCare = structuredClone(dc);
paidCare.filingUnit.dependents[0].dcChildCare = {
  birthMonth: 3,
  receivedDistrictSubsidy: false,
  claimedByAnotherTaxpayer: false,
  payments: [{ serviceMonth: 4, qualifiedDcFacility: true, amountPaid: 900 }],
};
const nebraska = (wages, reserved) =>
  household(
    "US-NE",
    head,
    [adult(1, 40, wages)],
    [child("dependent-1", 5, { neParentOrLegalGuardian: true, neQualifyingCareProgram: false })],
    {
      homeOverrides: { home: "US-NE", year: 2026, annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
      unit: { neForm7203ReservedAmount: reserved, neForm7203CertifiedChildIds: ["dependent-1"] },
    },
  );
const hawaii = household(
  "US-HI",
  joint,
  [adult(1, 35, 50000), adult(2, 35, 50000, { hiDisability: true })],
  [],
  renter,
);
const newHampshire = household("US-NH", single, [adult(1, 40, 20000)], [], {
  nhHomesteadRelief: { assessedValueAfterExemptions: 200000, qualifyingHomesteadPercent: 100 },
});
const family = household("US-NV", head, [adult(1, 40, 60000)], [child("dependent-1", 8)]);

const address = (scenario, topic, more) =>
  `${PAGE_URL}#${new URLSearchParams({
    s: "1",
    country: "US",
    year: "2026",
    draft: JSON.stringify(scenario),
    topics: JSON.stringify({ topic, advanced: [topic], units: "us" }),
    ...more,
  })}`;

const browser = await chromium.launch();

function tools(page) {
  const wage = id => page.locator(`#us-${id}`);
  const box = id => page.locator(`#us-topic-${id}`);
  const bar = page.locator("#us-unfinished");
  const undo = page.locator("#us-undo");
  const settled = () =>
    page.waitForFunction(
      () =>
        document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)") &&
        document.querySelector("#us-region-plot button"),
    );
  const draft = () => page.evaluate(() => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")));
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("taxcmp-us")).scenario);
  const total = async () => {
    await settled();
    return page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
  };
  return {
    page,
    wage,
    box,
    bar,
    undo,
    settled,
    draft,
    saved,
    unit: async () => (await draft()).filingUnit,
    total,
    error: page.locator("#us-form-error"),
    async open(scenario, topic = "Household") {
      await page.goto("about:blank");
      await page.goto(address(scenario, topic));
      await settled();
    },
    async reload() {
      await page.reload();
      await settled();
    },
    async enter(locator, text) {
      await locator.fill(text);
      await locator.press("Tab");
    },
    /**
     * The finished household is what counts everywhere, and the page says that something else is on it. Copying leaves
     * the box that is being typed in, so skip it then.
     */
    async stillFinished(household, amount, { copies = true } = {}) {
      assert.equal(await total(), amount, "the total");
      const link = await draft();
      assert.deepEqual(link, household, "the link");
      assert.deepEqual(await saved(), { ...household, country: "US", year: 2026 }, "the device save");
      assert.ok(await bar.isVisible());
      assert.ok(await undo.isVisible());
      assert.ok(await page.locator("#us-region-plot button").first().isDisabled());
      if (!copies) return;
      await page.click("#copy-link");
      await page.getByText("Link copied without the unfinished entry", { exact: true }).waitFor();
      const copied = await page.evaluate(() => window.copied);
      assert.deepEqual(JSON.parse(new URLSearchParams(new URL(copied).hash.slice(1)).get("draft")), household);
    },
    /** Where a mouse finds a number box's arrow. */
    async arrow(locator, up = true) {
      await locator.scrollIntoViewIfNeeded();
      return locator.evaluate((el, up) => {
        const { right, top, height } = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        const edge = Number.parseFloat(css.paddingRight) + Number.parseFloat(css.borderRightWidth);
        return [right - edge - 5, top + height / 2 + (up ? -5 : 5)];
      }, up);
    },
    /** Count the saves and link updates from here on. */
    async countWrites() {
      await page.evaluate(() => {
        window.writes = [0, 0];
        if (window.counting) return;
        window.counting = true;
        const { setItem } = Storage.prototype;
        Storage.prototype.setItem = function (key, value) {
          if (key === "taxcmp-us") window.writes[0]++;
          setItem.call(this, key, value);
        };
        const { replaceState } = history;
        history.replaceState = (...args) => {
          window.writes[1]++;
          replaceState.apply(history, args);
        };
      });
      return () => page.evaluate(() => new Promise(done => setTimeout(() => done(window.writes), 50)));
    },
    /** Hold the calculator's next replies until `window.calculate()`. */
    holdReplies: () =>
      page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        const held = [];
        Worker.prototype.postMessage = function (...args) {
          held.push(() => send.apply(this, args));
        };
        window.calculate = () => {
          Worker.prototype.postMessage = send;
          for (const run of held.splice(0)) run();
        };
      }),
  };
}

const cases = {};

// 1. A reload brings unfinished work back as unfinished.
for (const [wages, gross, taxable, refused, amount] of [
  [54000, 30000, 25500, "29500", "$13,470"],
  [20000, 24000, 5000, "22800", "$4,005"],
])
  cases[`reload: refused Social Security of $${refused} isn't accepted`] = async t => {
    const { open, enter, box, reload, draft, error, stillFinished, undo, wage } = t;
    await open(benefits(wages, gross, taxable), "Retirement");
    const before = await draft();
    await enter(box("socialSecurityTaxable-1"), refused);
    for (let i = 0; i < 2; i++) {
      assert.match(
        await error.textContent(),
        new RegExp(`^The taxed part can’t be more than \\$${(gross * 0.85).toLocaleString("en-US")}\\.00\\.$`),
      );
      await stillFinished(before, amount);
      assert.equal(await box("socialSecurityTaxable-1").inputValue(), Number(refused).toLocaleString("en-US"));
      assert.ok(await wage("wages-1").isDisabled());
      await reload();
    }
    await undo.click();
    assert.equal(await box("socialSecurityTaxable-1").inputValue(), taxable.toLocaleString("en-US"));
    assert.deepEqual(await draft(), before);
  };
cases["reload: half-typed wages in a refused box don't count"] = async t => {
  const { page, open, enter, wage, reload, draft, stillFinished, undo, bar, total } = t;
  await open(nevada);
  const before = await draft();
  for (const finish of [false, true]) {
    await enter(wage("wages-1"), "");
    await wage("wages-1").click();
    await page.keyboard.type("87");
    for (let i = 0; i < 2; i++) {
      await reload();
      assert.equal(await wage("wages-1").inputValue(), "87");
      assert.match(await bar.textContent(), /The totals still use \$40,000\./);
      await stillFinished(before, "$7,106", { copies: false });
    }
    if (finish) break;
    await undo.click();
    assert.equal(await wage("wages-1").inputValue(), "40,000");
    assert.deepEqual(await draft(), before);
    assert.equal(await total(), "$7,106");
  }
  await wage("wages-1").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("000");
  await page.keyboard.press("Tab");
  assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 87000);
  assert.equal(await bar.count(), 0);
};
cases["reload: unfinished work is found again after other edits were finished"] = async t => {
  const { open, enter, wage, box, reload, draft, bar } = t;
  // The page's own link lists a new answer after the older ones, and a reload puts it in its usual place.
  await open(hawaii);
  await box("hiDisability-1").selectOption("false");
  await enter(wage("age-1"), "36");
  const before = await draft();
  await addChild(t.page).click();
  await wage("dependent-age-1").fill("300");
  await reload();
  assert.equal(await wage("dependent-age-1").inputValue(), "300");
  assert.match(await bar.textContent(), /isn’t finished/);
  await wage("dependent-age-1").press("Tab");
  await reload();
  assert.equal(await wage("dependent-age-1").inputValue(), "300");
  assert.ok(await wage("wages-1").isDisabled());
  assert.deepEqual(await draft(), before);
};
cases["reload: only typed text stays unfinished until its box is left"] = async t => {
  const { page, open, wage, box, reload, settled, draft, bar, stillFinished } = t;
  // So does text in a box that was empty, even if it is erased again.
  await open(nevada, "Retirement");
  const gross = box("socialSecurityGross-1");
  await gross.fill("100");
  await reload();
  assert.equal(await gross.inputValue(), "100");
  assert.ok(await bar.isVisible());
  await gross.fill("");
  await page.keyboard.press("Tab");
  assert.equal(await bar.count(), 0);
  assert.equal((await draft()).filingUnit.adults[0].socialSecurityBenefits, undefined);
  await open(nevada);
  const before = await draft();
  const said = await wage("wages-1").inputValue();
  // Switching windows isn't leaving the box. Reload in the same turn as
  // typing, before a slow trip to the driver can count as a 300 ms pause.
  await wage("wages-1").evaluate(el => {
    window.addEventListener(
      "input",
      () => {
        el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        location.reload();
      },
      { once: true },
    );
  });
  await Promise.all([page.waitForEvent("load"), wage("wages-1").fill("41000")]);
  await settled();
  assert.equal(await wage("wages-1").inputValue(), "41000");
  assert.deepEqual(await draft(), before);
  assert.match(await bar.textContent(), /The totals still use \$40,000\./);
  // Back to what it was. The box can still be left, which finishes it.
  await wage("wages-1").fill(said);
  await page.keyboard.press("Tab");
  assert.equal(await bar.count(), 0);
  assert.deepEqual(await draft(), before);
  await wage("wages-1").fill("oops");
  await page.keyboard.press("Tab");
  await stillFinished(before, "$7,106");
};
cases["reload: text that a press has just left stays unfinished"] = async t => {
  const { page, open, wage, reload, draft, bar } = t;
  await open(family);
  await card(page, "household");
  const before = await draft();
  await wage("wages-1").fill("48279");
  const { x, y } = await wage("ssn-1").boundingBox();
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.down();
  await reload();
  await page.mouse.up();
  assert.ok(await bar.isVisible());
  assert.equal(await wage("wages-1").inputValue(), "48279");
  assert.deepEqual(await draft(), before);
};
cases["reload: a Schedule ELC form can still be finished"] = async t => {
  const { page, open, reload, draft, stillFinished, unit, bar, total } = t;
  await open(dc, "Dependent care");
  const [before, amount] = [await draft(), await total()];
  const fields = page.locator("#us-dc-care-forms :is(select, input, button[type=submit])");
  const lists = page.locator("#us-dc-care-forms select");
  await lists.nth(0).selectOption("9");
  await lists.nth(3).selectOption("itemize");
  await page.locator("#us-dc-care-forms input").fill("750");
  const open_ = await fields.evaluateAll(all => all.map(el => [el.value, el.matches(":disabled")]));
  // Switching countries doesn't fire pagehide. The latest changes must already be saved.
  await page.locator("#switch-country").click();
  await page.locator("#switch-country").click();
  await stillFinished(before, amount);
  assert.deepEqual(await fields.evaluateAll(all => all.map(el => [el.value, el.matches(":disabled")])), open_);
  for (let i = 0; i < 2; i++) {
    await reload();
    assert.deepEqual(await fields.evaluateAll(all => all.map(el => [el.value, el.matches(":disabled")])), open_);
    await stillFinished(before, amount);
  }
  await lists.nth(1).selectOption("false");
  await lists.nth(2).selectOption("false");
  await lists.nth(4).selectOption("5");
  await lists.nth(5).selectOption("true");
  await page.getByRole("button", { name: "Apply" }).click();
  assert.deepEqual((await unit()).dependents[0].dcChildCare, {
    birthMonth: 9,
    receivedDistrictSubsidy: false,
    claimedByAnotherTaxpayer: false,
    payments: [{ serviceMonth: 5, qualifiedDcFacility: true, amountPaid: 750 }],
  });
  assert.equal(await bar.count(), 0);
};
cases["reload: a Schedule ELC that was refused comes back to be applied again"] = async t => {
  const { page, open, reload, draft, stillFinished, unit, bar, total } = t;
  // One more payment is too much for the link.
  const withPayments = async count => {
    const full = structuredClone(paidCare);
    const { dcChildCare } = full.filingUnit.dependents[0];
    dcChildCare.payments = Array.from({ length: count }, () => dcChildCare.payments[0]);
    await open(full, "Dependent care");
    return page.evaluate(() => location.hash.length);
  };
  const [one, two] = [await withPayments(1), await withPayments(2)];
  const most = Math.floor((50_000 - one) / (two - one)) + 1;
  await withPayments(most);
  const [before, amount] = [await draft(), await total()];
  assert.equal(before.filingUnit.dependents[0].dcChildCare.payments.length, most);
  const apply = page.getByRole("button", { name: "Apply" });
  const paid = page.locator("#us-dc-care-forms input");
  await page.getByRole("button", { name: "Add payment" }).click();
  const lists = page.locator("#us-dc-care-forms select");
  const count = await lists.count();
  await lists.nth(count - 2).selectOption("5");
  await lists.nth(count - 1).selectOption("true");
  await paid.last().fill("750");
  await apply.click();
  await page.getByText("This household is too large for its link.").waitFor();
  assert.match(await bar.textContent(), /^\s*DC’s child care credit: child 1 isn’t finished/);
  await reload();
  assert.equal(await paid.count(), most + 1);
  assert.equal(await paid.last().inputValue(), "750");
  assert.ok(await apply.isEnabled());
  await stillFinished(before, amount);
  await lists.nth(3).selectOption("none");
  await apply.click();
  assert.deepEqual((await unit()).dependents[0].dcChildCare.payments, []);
  assert.equal(await bar.count(), 0);
};
cases["reload: an answer that was given isn't called a default again"] = async t => {
  const { page, enter, wage, reload, settled } = t;
  await page.goto("about:blank");
  await page.goto(address(nevada, "Household", { defaults: "filing,count" }));
  await settled();
  const defaults = () =>
    page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get("defaults")?.split(",").sort() ?? []);
  assert.deepEqual(await defaults(), ["filing"]);
  await wage("filing").selectOption(joint);
  await wage("ssn-2").click();
  await reload();
  assert.equal(await wage("ssn-2").isChecked(), false);
  // Explicitly choosing Married answers the filing question even before the spouse counts.
  assert.deepEqual(await defaults(), []);
  assert.match(await page.textContent("#us-joining"), /Your spouse counts once/);
  await enter(wage("wages-2"), "1000");
  await enter(wage("age-2"), "60");
  assert.deepEqual(await defaults(), []);
};
cases["reload: the note keeps naming the calculated default"] = async t => {
  const { open, enter, box, reload, bar, holdReplies, wage, page, settled } = t;
  await open({ ...nevada, household: {} }, "Driving");
  await enter(box("annualTaxableSpending"), "x");
  assert.match(await bar.textContent(), /The totals still use \$9,708\./);
  await reload();
  assert.match(await bar.textContent(), /The totals still use \$9,708\./);
  assert.equal(await box("annualTaxableSpending").inputValue(), "x");
  await t.undo.click();
  // The default can also come with a reply that is still on its way when the box is refused.
  await holdReplies();
  await enter(wage("wages-1"), "40001");
  await enter(box("annualTaxableSpending"), "x");
  assert.match(await bar.textContent(), /^\s*Spending with sales tax isn’t finished\. Finish/, "no totals, no value");
  await page.evaluate(() => window.calculate());
  await settled();
  assert.match(await bar.textContent(), /The totals still use \$9,70\d\./);
};
for (const share of ["180", "656"])
  cases[`reload: a refused New Hampshire share of ${share}% comes back`] = async t => {
    const { open, enter, box, reload, draft, total, stillFinished, bar } = t;
    await open(newHampshire, "Home");
    const [before, amount] = [await draft(), await total()];
    await enter(box("nhDp8Share"), share);
    await reload();
    assert.equal(await box("nhDp8Share").inputValue(), share);
    assert.match(await bar.textContent(), /The totals still use 100\./);
    await stillFinished(before, amount);
    await enter(box("nhDp8Share"), "50");
    assert.equal((await draft()).nhHomesteadRelief.qualifyingHomesteadPercent, 50);
  };
cases["reload: nothing can be changed until the unfinished work is back"] = async t => {
  const { page, open, enter, wage, draft, bar, undo, settled } = t;
  await open(nevada);
  const before = await draft();
  await enter(wage("wages-1"), "oops");
  const hold = () => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      window.calculate = () => send.apply(this, args);
    };
  };
  const context = page.context();
  const slow = await context.newPage();
  try {
    await slow.addInitScript(hold);
    // A second tab starts without the first one's work. This one gets a copy, as a duplicated tab does.
    const work = await page.evaluate(() => sessionStorage.getItem("taxcmp-us-unfinished"));
    await slow.goto(PAGE_URL);
    await slow.evaluate(text => sessionStorage.setItem("taxcmp-us-unfinished", text), work);
    // A new fragment makes the page reload itself. Let that finish, or the next reload cuts it off.
    await Promise.all([slow.waitForEvent("load"), slow.goto(page.url())]);
    await slow.reload();
    const t2 = tools(slow);
    await slow.waitForFunction(() => window.calculate);
    assert.ok(await t2.wage("wages-1").isDisabled());
    assert.ok(await t2.bar.isVisible());
    assert.deepEqual(await t2.draft(), before);
    // Another reload while it waits keeps the work.
    await slow.reload();
    await slow.waitForFunction(() => window.calculate);
    await slow.evaluate(() => window.calculate());
    await t2.settled();
    assert.equal(await t2.wage("wages-1").inputValue(), "oops");
    assert.ok(await t2.wage("wages-1").isEnabled());
    await slow.reload();
    await slow.waitForFunction(() => window.calculate);
    await t2.undo.click();
    assert.equal(await t2.bar.count(), 0);
    assert.ok(await t2.wage("wages-1").isEnabled());
    await slow.evaluate(() => window.calculate());
    await t2.settled();
    assert.equal(await t2.wage("wages-1").inputValue(), "40,000");
  } finally {
    await slow.close();
  }
  await settled();
  assert.ok(await bar.isVisible());
  await undo.click();
};
/** Another tab, whose calculator can be told to hold its replies or to fail, also while the page loads. */
async function slowTab({ page }, run) {
  const tab = await page.context().newPage();
  const errors = [];
  tab.on("pageerror", error => errors.push(error.message));
  try {
    await tab.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      window.held = [];
      window.calculate = () => {
        for (const go of window.held.splice(0)) go();
      };
      Worker.prototype.postMessage = function (...args) {
        const mode = sessionStorage.getItem("calculator");
        if (mode === "hold") window.held.push(() => send.apply(this, args));
        else if (mode === "fail") setTimeout(() => this.dispatchEvent(new ErrorEvent("error", { cancelable: true })));
        else send.apply(this, args);
      };
    });
    await tab.goto(PAGE_URL);
    await run({
      ...tools(tab),
      calculator: mode => tab.evaluate(mode => sessionStorage.setItem("calculator", mode), mode),
      held: () => tab.waitForFunction(() => window.held.length),
      reply: () => tab.evaluate(() => window.calculate()),
      failed: () => tab.locator("#us-chart-status", { hasText: "couldn’t be worked out" }).waitFor(),
    });
    assert.deepEqual(errors, []);
  } finally {
    await tab.close();
  }
}
// Whatever was unfinished comes back, and the finished household is what counts until then.
for (const [what, submitted, typed] of [
  ["a refused entry", true, false],
  ["typed text", false, true],
  ["typed text beside a refused entry", true, true],
  ["nothing", false, false],
])
  for (const [how, before] of Object.entries({
    async "after a slow reply"({ page, calculator, held }) {
      await calculator("hold");
      await page.reload();
      await held();
    },
    async "after two reloads before the reply"({ page, calculator, held }) {
      await calculator("hold");
      for (let i = 0; i < 2; i++) {
        await page.reload();
        await held();
      }
    },
    async "after the calculator failed"({ page, calculator, failed }) {
      await calculator("fail");
      for (let i = 0; i < 2; i++) {
        await page.reload();
        await failed();
      }
    },
  }))
    cases[`reload: ${what} comes back ${how}`] = t =>
      slowTab(t, async t => {
        const { page, open, box, enter, wage, undo, bar, draft, saved, total, error, calculator, reply, settled } = t;
        const [gross, taxable] = [box("socialSecurityGross-1"), box("socialSecurityTaxable-1")];
        const unfinished = submitted || typed;
        for (const finish of [true, false]) {
          await calculator("");
          await open(benefits(54000, 30000, 25500), "Retirement");
          const household = await draft();
          const counts = async () => {
            assert.deepEqual(await draft(), household);
            assert.deepEqual(await saved(), { ...household, country: "US", year: 2026 });
          };
          if (submitted) await enter(taxable, "29500");
          if (typed) {
            await gross.click();
            await page.keyboard.press("ControlOrMeta+a");
            await page.keyboard.type("3500");
          }
          await before(t);
          // The page can't be used until the limits are here, except to take the entry back.
          await counts();
          assert.equal(await wage("wages-1").isDisabled(), unfinished);
          assert.equal(await bar.count(), unfinished ? 1 : 0);
          if (unfinished) assert.match(await bar.textContent(), /^\s*Your last entry isn’t finished\./);
          const lost = await page.locator("#us-chart-status", { hasText: "Reload the page to bring back" }).count();
          assert.equal(lost, how.includes("failed") && unfinished ? 1 : 0);
          await calculator("");
          if (!finish) {
            if (!unfinished) return;
            await undo.click();
            await reply();
            assert.equal(await total(), "$13,470");
            assert.equal(await bar.count(), 0);
            assert.ok(await wage("wages-1").isEnabled());
            await page.reload();
          } else if (how.includes("failed")) await page.reload();
          else await reply();
          await settled();
          await counts();
          assert.equal(await total(), "$13,470");
          assert.equal(await gross.inputValue(), typed && finish ? "3500" : "30,000");
          assert.equal(await taxable.inputValue(), submitted && finish ? "29,500" : "25,500");
          assert.equal(await wage("wages-1").isDisabled(), submitted && finish);
          assert.equal(await error.count(), submitted && finish ? 1 : 0);
          if (submitted && finish)
            assert.match(await error.textContent(), /^The taxed part can’t be more than \$25,500\.00\.$/);
          assert.equal(await bar.count(), unfinished && finish ? 1 : 0);
          if (!finish || !unfinished) continue;
          // It can still be finished.
          if (typed) {
            await page.keyboard.press("ArrowRight");
            await page.keyboard.type("0");
            await page.keyboard.press("Tab");
          } else await enter(gross, "35000");
          assert.equal(await bar.count(), 0);
          const [{ socialSecurityBenefits }] = (await draft()).filingUnit.adults;
          assert.deepEqual(socialSecurityBenefits, {
            gross: 35000,
            taxable: submitted ? 29500 : 25500,
            nontaxable: submitted ? 5500 : 9500,
          });
        }
      });
cases["reload: an entry that needs a limit isn't accepted while the calculator fails"] = t =>
  slowTab(t, async t => {
    const { page, box, enter, draft, calculator, failed, error, bar, undo, total, settled } = t;
    for (const [taxable, fits] of [
      ["29500", false],
      ["20000", true],
    ]) {
      await calculator("fail");
      await page.goto("about:blank");
      await page.goto(address(benefits(54000, 30000, 25500), "Retirement"));
      await failed();
      const before = await draft();
      await enter(box("socialSecurityTaxable-1"), taxable);
      assert.match(await error.textContent(), /Checking the federal limit/);
      assert.deepEqual(await draft(), before);
      await calculator("");
      await page.reload();
      await settled();
      assert.equal(await box("socialSecurityTaxable-1").inputValue(), Number(taxable).toLocaleString("en-US"));
      assert.equal(await bar.count(), fits ? 0 : 1);
      if (!fits) assert.match(await error.textContent(), /^The taxed part can’t be more than \$25,500\.00\.$/);
      if (!fits) assert.equal(await total(), "$13,470");
      assert.equal((await draft()).filingUnit.adults[0].socialSecurityBenefits.taxable, fits ? 20000 : 25500);
      if (!fits) await undo.click();
    }
  });
cases["reload: a household that can't be calculated can be tried again"] = t =>
  slowTab(t, async t => {
    const { open, enter, wage, undo, calculator, failed, total } = t;
    await open(household("US-NV", single, [adult(1, 70, 54000)]));
    const amount = await total();
    await open(nevada);
    await calculator("fail");
    await enter(wage("wages-1"), "54000");
    await failed();
    await calculator("");
    await enter(wage("wages-1"), "x");
    await undo.click();
    assert.equal(await total(), amount);
  });
cases["reload: text in a closed section or on another card comes back in sight beside a refusal"] = async t => {
  const { page, open, enter, wage, box, reload, error, bar, unit } = t;
  const seen = async locator => {
    assert.ok(await locator.isVisible());
    assert.ok(await locator.evaluate(el => el === document.activeElement));
  };
  await open(nevada);
  await wage("filing").selectOption(head);
  await addChild(t.page).click();
  await page.locator("#us-dependents summary").click();
  await wage("months-1").fill("9");
  await reload();
  assert.equal(await wage("months-1").inputValue(), "9");
  await seen(wage("months-1"));
  assert.equal(await error.count(), 0);
  assert.match(await page.textContent("#us-joining"), /counts once you enter their age/);
  assert.equal((await unit()).dependents.length, 0);
  await page.keyboard.press("Tab");
  await enter(wage("dependent-age-1"), "4");
  assert.equal(await bar.count(), 0);
  assert.equal((await unit()).dependents[0].monthsInHome, 9);
  // The age is refused in the wage form, and the age during care is on a card.
  const care = structuredClone(family);
  care.home = "US-TX";
  care.filingUnit.dependents[0].age = 13;
  care.filingUnit.dependentCare = { persons: [{ personId: "dependent-1", ageAtCare: 12, netExpenses: 3000 }] };
  await open(care, "Dependent care");
  await enter(wage("dependent-age-1"), "15");
  assert.ok(await box("care-age-1").isVisible());
  await box("care-age-1").fill("1");
  await reload();
  assert.equal(await box("care-age-1").inputValue(), "1");
  await seen(box("care-age-1"));
  assert.equal(await wage("dependent-age-1").inputValue(), "15");
  assert.equal((await unit()).dependents[0].age, 13);
  assert.equal(await error.count(), 1);
  await page.keyboard.press("End");
  await page.keyboard.type("5");
  await page.keyboard.press("Tab");
  assert.equal(await bar.count(), 0);
  assert.deepEqual([(await unit()).dependents[0].age, (await unit()).dependentCare.persons[0].ageAtCare], [15, 15]);
};
cases["reload: the note names what the page shows for the finished household ($965)"] = async t => {
  const { page, open, box, wage, reload, bar, undo, total } = t;
  // The same address in another tab, which knows nothing of the unfinished text.
  const elsewhere = async id => {
    const tab = await page.context().newPage();
    try {
      await tab.goto(page.url());
      await tools(tab).settled();
      if (id.includes("Spending")) await card(tab, "spending");
      return [await tab.locator(id).inputValue(), await tools(tab).total()];
    } finally {
      await tab.close();
    }
  };
  for (const [control, id, amount] of [
    [box("annualTaxableSpending"), "#us-topic-annualTaxableSpending", "$17,850"],
    [wage("wages-1"), "#us-wages-1", "$17,850"],
  ]) {
    await open(household("US-NV", single, [adult(1, 55, 78654)], [], { household: { annualMiles: 0 } }));
    if (id.includes("Spending")) await card(page, "spending");
    assert.equal(await total(), amount);
    const link = page.url();
    await control.fill("549");
    for (let i = 0; i < 2; i++) {
      await reload();
      assert.equal(page.url(), link);
      const [value, sum] = await elsewhere(id);
      const [, said] =
        /The totals still use \$([\d,]+)\./.exec(await bar.textContent()) ?? assert.fail(await bar.textContent());
      assert.equal(said.replaceAll(",", ""), value.replaceAll(",", ""));
      assert.deepEqual([await total(), sum], [amount, amount]);
    }
    await undo.click();
    assert.equal(page.url(), link);
  }
};
cases["page points: reload names the premium and 401(k) amounts used for each worker"] = async t => {
  const { page, open, wage, box, reload, bar, undo, total, draft, saved } = t;
  for (const [scenario, control, expected] of [
    [household("US-NV", single, [adult(1, 40, 40200, { annualHealthPremium: 62100 })]), box("premium-1"), "$40,200"],
    [
      household("US-NV", joint, [adult(1, 40, 50000), adult(2, 40, 10000, { annualHealthPremium: 25000 })]),
      box("premium-2"),
      "$10,000",
    ],
    [household("US-NV", joint, [adult(1, 40, 50000), adult(2, 40, 10000)]), wage("wages-2"), "$10,000"],
    [
      household("US-NV", single, [adult(1, 35, 40200, { traditional401kAnnual: 50000 })]),
      box("traditional401kAnnual-1"),
      "$24,500",
    ],
    [household("US-NV", single, [adult(1, 35, 12000, { roth401kAnnual: 15000 })]), box("roth401kAnnual-1"), "$12,000"],
  ]) {
    await open(scenario);
    await card(page, "deductions");
    const before = [await total(), await draft(), await saved(), await control.inputValue()];
    await control.fill("12");
    await reload();
    assert.ok((await bar.textContent()).includes(`The totals still use ${expected}.`), await bar.textContent());
    await undo.click();
    assert.deepEqual([await total(), await draft(), await saved(), await control.inputValue()], before);
  }
};
cases["page points: Escape discards a valid unfinished premium after reload"] = async t => {
  const { page, open, box, reload, bar, saved } = t;
  await open(household("US-NV", single, [adult(1, 40, 40200, { annualHealthPremium: 62100 })]));
  await card(page, "deductions");
  const before = await saved();
  await box("premium-1").fill("12");
  await reload();
  await bar.waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  assert.equal(await bar.count(), 0);
  assert.deepEqual(await saved(), before);
};
cases["page points: removing a child never reissues a seven-digit or wrapped id"] = async t => {
  const { page, open, wage, enter, reload, unit, saved, settled } = t;
  for (const number of ["999999", "999999999999998"]) {
    const id = `dependent-${number}`;
    await open(household("US-NV", head, [adult(1, 40, 60000)], [child(id, 8)]));
    const seen = new Set([id]);
    for (const count of number === "999999" ? [0, 1, 0, 1] : [0, 1, 2, 1, 2]) {
      const adding = count > (await unit()).dependents.length;
      if (adding) {
        await addChild(page).click();
        await enter(wage(`dependent-age-${count}`), "5");
      } else await removeChild(page, count + 1).click();
      await reload();
      if (!adding && seen.size > 1) {
        // Open from device storage without the link.
        await page.goto("about:blank");
        await page.goto(PAGE_URL);
        if (!(await wage("filing").isVisible())) await page.click("#switch-country");
        await settled();
      }
      const { dependents } = await unit();
      assert.equal(dependents.length, count);
      assert.deepEqual((await saved()).filingUnit.dependents, dependents);
      if (adding) {
        const next = dependents.at(-1).id;
        assert.ok(!seen.has(next), `reissued ${next}`);
        assert.equal(next, `dependent-${BigInt(number) + BigInt(seen.size)}`);
        seen.add(next);
      }
    }
  }
};
cases["benefits entered before the first reply are checked against its limit"] = async t => {
  const { page } = t;
  const early = await page.context().newPage();
  try {
    await early.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      window.held = [];
      window.calculate = () => {
        Worker.prototype.postMessage = send;
        for (const run of window.held.splice(0)) run();
      };
      Worker.prototype.postMessage = function (...args) {
        window.held.push(() => send.apply(this, args));
      };
    });
    await early.goto(address(benefits(54000, 30000, 25500), "Retirement"));
    const t2 = tools(early);
    await early.waitForFunction(() => window.held.length);
    const before = await t2.draft();
    await t2.enter(t2.box("socialSecurityTaxable-1"), "29500");
    assert.deepEqual(await t2.draft(), before);
    await early.evaluate(() => window.calculate());
    assert.equal(await t2.total(), "$13,470");
    assert.match(await t2.error.textContent(), /^The taxed part can’t be more than \$25,500\.00\.$/);
    assert.deepEqual(await t2.draft(), before);
  } finally {
    await early.close();
  }
};

// 2. A replacement is someone new, also while the edit is unfinished and after a reload.
cases["benefits don't wait for a reply that never comes"] = async t => {
  const { page, enter, wage, box, unit, total, bar } = t;
  // The form has no such age, so nothing is calculated until it is repaired.
  await page.goto("about:blank");
  await page.goto(address(household("US-NV", single, [adult(1, 130, 40000)]), "Retirement"));
  await page.locator("#us-form-error").waitFor({ state: "attached" });
  await enter(box("socialSecurityGross-1"), "30000");
  await enter(box("socialSecurityTaxable-1"), "20000");
  await card(t.page, "household");
  await enter(wage("age-1"), "68");
  assert.ok(await total());
  assert.equal(await bar.count(), 0);
  const [{ age, socialSecurityBenefits }] = (await unit()).adults;
  assert.deepEqual([age, socialSecurityBenefits.gross, socialSecurityBenefits.taxable], [68, 30000, 20000]);
};
for (const reloads of [false, true]) {
  const when = reloads ? " after a reload" : "";
  const between = async t => {
    if (!reloads) return;
    await t.reload();
    assert.match(await t.page.textContent("#us-joining"), /counts once you enter their/);
    assert.equal(await t.bar.count(), 0);
  };
  const certified = async ({ unit }) => {
    const { dependents, neForm7203CertifiedChildIds = [] } = await unit();
    return neForm7203CertifiedChildIds.includes(dependents[0].id);
  };
  cases[`identity: a child replaced beside an unfinished spouse isn't certified ($737)${when}`] = async t => {
    const { open, enter, wage, box, unit, reload, total } = t;
    await open(nebraska(18000, 737), "Dependent care");
    await wage("filing").selectOption(joint);
    await removeChild(t.page, 1).click();
    await between(t);
    await addChild(t.page).click();
    assert.equal(await wage("dependent-age-1").inputValue(), "", "a new child has no age yet");
    assert.equal(await wage("eitcQualifyingChild-1").isChecked(), false);
    await between(t);
    await enter(wage("wages-2"), "4128");
    await enter(wage("age-2"), "38");
    await childDetails(t.page);
    await wage("eitcQualifyingChild-1").check();
    await wage("childTaxCreditQualifyingChild-1").check();
    await enter(wage("dependent-age-1"), "2");
    await reload();
    assert.equal((await unit()).dependents[0].id, "dependent-2");
    assert.equal(await certified(t), false);
    assert.equal(await box("neCertified-1").inputValue(), "");
    await box("neCertified-1").selectOption("no");
    assert.equal(await total(), "−$4,877");
  };
  cases[`identity: a child replaced during a joint return that is dropped isn't certified ($681)${when}`] = async t => {
    const { open, enter, wage, unit, reload, total } = t;
    await open(nebraska(19436, 681), "Dependent care");
    await wage("filing").selectOption(joint);
    await removeChild(t.page, 1).click();
    await addChild(t.page).click();
    await between(t);
    await wage("filing").selectOption(head);
    await childDetails(t.page);
    await wage("eitcQualifyingChild-1").check();
    await wage("childTaxCreditQualifyingChild-1").check();
    await enter(wage("dependent-age-1"), "2");
    await reload();
    assert.equal(await certified(t), false);
    assert.equal((await unit()).dependents[0].id, "dependent-2");
    await t.box("neCertified-1").selectOption("no");
    assert.equal(await total(), "−$5,083");
  };
  cases[`identity: a spouse replaced beside an unfinished child starts unanswered ($398)${when}`] = async t => {
    const { open, enter, wage, unit, reload, box } = t;
    for (const keepsChild of [true, false]) {
      await open(hawaii);
      await addChild(t.page).click();
      await wage("filing").selectOption(single);
      await between(t);
      await wage("filing").selectOption(joint);
      assert.equal(await wage("wages-2").inputValue(), "", "a new spouse has no wages yet");
      await between(t);
      if (keepsChild) {
        await card(t.page, "children");
        await enter(wage("dependent-age-1"), "4");
      } else await removeChild(t.page, 1).click();
      await enter(wage("age-2"), "42");
      await enter(wage("wages-2"), "40000");
      await reload();
      await card(t.page, "household");
      const [, spouse] = (await unit()).adults;
      assert.deepEqual([spouse.id, spouse.age, spouse.hiDisability], ["adult-3", 42, undefined]);
      assert.equal(await box("hiDisability-2").inputValue(), "");
      assert.equal((await unit()).dependents.length, keepsChild ? 1 : 0);
    }
  };
  cases[`identity: Undo brings the same people back${when}`] = async t => {
    const { open, enter, wage, draft, undo, total, box } = t;
    await open(nebraska(18000, 737), "Dependent care");
    const [before, amount] = [await draft(), await total()];
    await enter(wage("dependent-age-1"), "300");
    if (reloads) await t.reload();
    assert.ok(await t.bar.isVisible());
    await undo.click();
    assert.deepEqual(await draft(), before);
    assert.equal(await total(), amount);
    assert.equal(await wage("dependent-age-1").inputValue(), "5");
    assert.equal(await box("neCertified-1").inputValue(), "yes");
    // The next child is new again, and the number of the one who left stays retired.
    await removeChild(t.page, 1).click();
    await addChild(t.page).click();
    await enter(wage("dependent-age-1"), "2");
    assert.equal((await t.unit()).dependents[0].id, "dependent-2");
  };
}

// What a finished household says about people when one of them leaves.
const couple = (dcScheduleH, more) =>
  household("US-DC", joint, [adult(1, 70, 24500), adult(2, 69, 24900)], [], {
    tenure: "renter",
    housingSubsidyStatus: "unsubsidized",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
    homeOverrides: { home: "US-DC", year: 2026, dcScheduleH },
    ...more,
  });
for (const [name, claim] of Object.entries({
  "the only payer": { eligibleClaimantIds: ["adult-2"] },
  "one of two payers, with a share": {
    eligibleClaimantIds: ["adult-1", "adult-2"],
    rentShare: { id: "adult-1", monthly: 175 },
  },
  "the claimant": { claimantId: "adult-2" },
}))
  cases[`identity: DC asks again when ${name} has left ($1,475)`] = async t => {
    const { page, open, wage, box, reload, draft, enter } = t;
    const result = page.locator("#us-local-home");
    const asks = async () => {
      await reload();
      assert.match(await result.locator("p").first().textContent(), /^Known yearly tax subtotal/);
      assert.deepEqual((await draft()).homeOverrides.dcScheduleH, claim);
    };
    await observeDc(page);
    await open(couple(claim), "Home");
    await wage("filing").selectOption(single);
    await asks();
    // A new spouse is someone else, who has paid nothing yet.
    await wage("filing").selectOption(joint);
    await enter(wage("wages-2"), "24900");
    await enter(wage("age-2"), "69");
    await asks();
    await wage("filing").selectOption(single);
    if (claim.claimantId) await box("dcClaimant").selectOption("");
    // Only an answer settles it, with the amounts that a fresh link has.
    await box("dcEligible").selectOption("none");
    assert.equal(await dcTotal(page), "$1,969");
    await box("dcEligible").selectOption("adult:adult-1");
    assert.equal(await dcTotal(page), "$494");
  };
for (const id of ["annualTaxableSpending", "1", "__proto__", "dependent-9007199254740991"])
  cases[`identity: removing a child called ${id} removes nothing else`] = async t => {
    const { open, enter, wage, box, draft, reload, total, unit, page } = t;
    const one = household("US-NV", joint, [adult(1, 49, 77123), adult(2, 40, 0)], [child(id, 7)], {
      household: { annualTaxableSpending: 43129, annualMiles: 0 },
    });
    const none = structuredClone(one);
    none.filingUnit.dependents = [];
    await open(none);
    const [alone, amount] = [await draft(), await total()];
    await open(one);
    await removeChild(t.page, 1).click();
    await reload();
    assert.deepEqual(await draft(), alone);
    assert.equal(await total(), amount);
    await card(page, "spending");
    assert.equal(await box("annualTaxableSpending").inputValue(), "43,129");
    // New children are two other people.
    await addChild(page).click();
    await enter(wage("dependent-age-1"), "3");
    await addChild(page).click();
    await enter(wage("dependent-age-2"), "4");
    const ids = (await unit()).dependents.map(d => d.id);
    assert.deepEqual([ids.length, new Set([...ids, id]).size], [2, 3]);
    await page.click("#copy-link");
    await page.getByText("Link copied", { exact: true }).waitFor();
  };
cases["identity: a number stays retired through another removal, Undo and a reload"] = async t => {
  const { open, enter, wage, undo, reload, unit } = t;
  const two = structuredClone(family);
  two.filingUnit.dependents.push(child("dependent-2", 6));
  await open(two);
  await removeChild(t.page, 2).click();
  await removeChild(t.page, 1).click();
  await enter(wage("wages-1"), "x");
  await undo.click();
  await reload();
  await addChild(t.page).click();
  await enter(wage("dependent-age-1"), "4");
  assert.equal((await unit()).dependents[0].id, "dependent-3");
};
cases["identity: a space in an id joins nobody's groups"] = async t => {
  const { open, enter, wage, box, undo } = t;
  const care = structuredClone(family);
  care.filingUnit.dependents = [child("kid a", 8), child("kid b", 10)];
  care.filingUnit.dependentCare = {
    persons: [
      { personId: "kid a", ageAtCare: 8, netExpenses: 3000 },
      { personId: "kid b", ageAtCare: 10, netExpenses: 2500 },
    ],
  };
  await open(care, "Dependent care");
  await enter(wage("dependent-age-1"), "5");
  for (const [n, editable] of [
    [1, true],
    [2, false],
  ]) {
    assert.equal(await wage(`dependent-age-${n}`).isEnabled(), editable);
    assert.equal(await box(`care-expenses-${n}`).isEnabled(), editable);
  }
  await undo.click();
};
cases["identity: an age during care is offered only when there is one"] = async t => {
  const { open, enter, wage, bar, undo, box, page } = t;
  const show = bar.getByRole("button", { name: "Show age when cared for" });
  await open(nevada);
  await enter(wage("age-1"), "125");
  assert.ok(await bar.isVisible());
  assert.equal(await show.isVisible(), false);
  const care = structuredClone(family);
  care.filingUnit.dependentCare = { persons: [{ personId: "dependent-1", ageAtCare: 8, netExpenses: 3000 }] };
  // Both ages now share the Children and care card. No extra navigation is needed.
  await open(care, "Dependent care");
  await enter(wage("dependent-age-1"), "125");
  assert.equal(await show.isVisible(), false);
  assert.ok(await box("care-age-1").isVisible());
  await undo.click();
  // Without the card there is nothing to show either.
  await page.locator(".us-care-head button").first().click();
  await enter(wage("dependent-age-1"), "125");
  assert.equal(await box("care-age-1").count(), 0);
  assert.equal(await show.isVisible(), false);
};
cases["identity: California asks a single renter again"] = async t => {
  const { page, open, wage, box, unit, reload, total } = t;
  await open(
    household("US-CA", joint, [adult(1, 40, 30000), adult(2, 41, 20000)], [], {
      tenure: "renter",
      housingSubsidyStatus: "unsubsidized",
      household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 },
      unit: { caRenterEligible: true },
    }),
  );
  await wage("filing").selectOption(single);
  await reload();
  await card(page, "home");
  assert.equal((await unit()).caRenterEligible, undefined);
  assert.equal(await box("caRenterEligible").inputValue(), "");
  // The question is open again, so the total takes the usual Yes and says so (#1153). The credit is $60 for one filer.
  assert.equal(await total(), "$4,219");
  assert.equal(
    await page.locator("#us-assumed-list [data-control=us-topic-caRenterEligible]").getAttribute("aria-label"),
    "Change Meets California's rules for the renter's credit Yes",
  );
  await box("caRenterEligible").selectOption("false");
  assert.equal(await total(), "$4,279");
};
for (const refusal of [false, true])
  cases[`identity: Massachusetts forgets the old couple's assessment ($440)${refusal ? " during a refusal" : ""}`] =
    async t => {
      const { open, wage, enter, unit, draft, reload, total } = t;
      const pair = (more, spouse) =>
        household("US-MA", joint, [adult(1, 40, 60000), { ...adult(2, 40, 30000), id: spouse }], [], { unit: more });
      await open(pair({}, "adult-3"));
      const expected = await total();
      await open(pair({ maForm1: { assessedSpouseCount: 1 } }, "adult-2"));
      const dollars = text => Number(text.replace(/[$,]/g, ""));
      assert.equal(dollars(expected) - dollars(await total()), 440);
      // Without a refusal the household is accepted between the two spouses.
      if (refusal) {
        await addChild(t.page).click();
        await enter(wage("dependent-age-1"), "300");
        assert.ok(await t.bar.isVisible());
      }
      await wage("filing").selectOption(single);
      assert.equal((await unit()).adults.length, refusal ? 2 : 1);
      if (refusal) await reload();
      await wage("filing").selectOption(joint);
      if (refusal) await removeChild(t.page, 1).click();
      await enter(wage("wages-2"), "30000");
      await enter(wage("age-2"), "40");
      await reload();
      assert.equal((await unit()).adults[1].id, "adult-3");
      assert.equal((await draft()).filingUnit.maForm1?.assessedSpouseCount, undefined);
      assert.equal(await total(), expected);
    };
cases["identity: a child who stays keeps every answer when another leaves ($155)"] = async t => {
  const { page, open, wage, draft, reload, total, saved } = t;
  // Everything that the contract can say about a dependent. Idaho's credit is $155 for a full year.
  const facts = {
    januaryFirstBirthday: true,
    okSalesResident: true,
    idFoodMonths: 0,
    hiPresenceMonths: 3,
    hiGestationPresence: true,
    laCertifiedCareStars: 4,
    orWfhdcHouseholdMember: true,
    inLegalGuardianship: "first-eligible-year",
    miDisabilityExemptionClaimed: true,
    providedOverHalfOwnSupport: false,
    ohDependentExemption: true,
    neQualifyingCareProgram: true,
    neParentOrLegalGuardian: true,
    dcChildCare: { birthMonth: 3, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false, payments: [] },
  };
  const idaho = more =>
    household(
      "US-ID",
      head,
      [adult(1, 40, 60000, { idFoodMonths: 12 })],
      [child("dependent-1", 5, { ...facts, ...more }), child("dependent-2", 8)],
    );
  const totals = [];
  for (const idFoodMonths of [0, 12]) {
    await open(idaho({ idFoodMonths }));
    const [stays] = (await draft()).filingUnit.dependents;
    for (const key of Object.keys(facts)) assert.ok(key in stays, key);
    await removeChild(page, 2).click();
    await reload();
    totals.push(Number((await total()).replace(/[$,]/g, "")));
    const household = await draft();
    assert.deepEqual(household.filingUnit.dependents, [stays]);
    assert.deepEqual((await saved()).filingUnit.dependents, [stays]);
    await page.click("#copy-link");
    await page.getByText("Link copied", { exact: true }).waitFor();
    const copied = await page.evaluate(() => window.copied);
    assert.deepEqual(JSON.parse(new URLSearchParams(new URL(copied).hash.slice(1)).get("draft")), household);
    // The device save alone brings the same household back.
    await page.goto("about:blank");
    await page.goto(PAGE_URL);
    if (!(await wage("filing").isVisible())) await page.click("#switch-country");
    await t.settled();
    assert.deepEqual((await draft()).filingUnit.dependents, [stays]);
  }
  assert.equal(totals[0] - totals[1], 155);
};

// 3. A press that closes its own control changes nothing.
// Massachusetts gives $440 for each person on its care lines. A child of 15 counts only when incapable of self-care, so
// a blank assumes No. Taking the five-year-old off the claim adds $440 to $14,932 and nothing else.
for (const answer of [false, undefined])
  for (const from of ["link", "save"])
    cases[`identity: ${answer === false ? "a No" : "no answer"} from a ${from} stays when a care person leaves`] =
      async t => {
        const { page, open, enter, wage, box, undo, reload, unit, saved, settled, total } = t;
        const rows = [
          {
            personId: "dependent-1",
            ageAtCare: 15,
            residenceTestMet: true,
            ...(answer === false && { incapableOfSelfCare: false }),
            netExpenses: 0,
          },
          { personId: "care-person-2", ageAtCare: 5, netExpenses: 0 },
        ];
        const before = household("US-MA", head, [adult(1, 39, 61382)], [child("dependent-1", 15)], {
          unit: {
            dependentCare: { persons: rows },
            maForm1: {
              filedCarePersonIds: ["dependent-1", "care-person-2"],
              people: { "care-person-2": { dependency: "dependent", ageAtYearEnd: 5, memberAtYearEnd: true } },
            },
          },
        });
        if (from === "link") await open(before, "Dependent care");
        else {
          await page.goto("about:blank");
          await page.goto(PAGE_URL);
          await page.evaluate(scenario => localStorage.setItem("taxcmp-us", JSON.stringify(scenario)), {
            country: "US",
            year: 2026,
            ...before,
          });
          await page.goto("about:blank");
          await page.goto(PAGE_URL);
          if (!(await wage("filing").isVisible())) await page.click("#switch-country");
          await settled();
          await card(page, "children");
          await more(page);
          await settled();
        }
        assert.equal(await total(), "$14,932");
        // Match every rendered ordinary care control to the two rows and the shared benefit in the edit sweep.
        assert.deepEqual(
          await page
            .locator(".us-care-editor :is(input,select):not(#us-dc-care-forms *)")
            .evaluateAll(els => els.map(el => el.id).sort()),
          [
            "us-topic-care-excluded",
            ...[1, 2].flatMap(n => ["person", "age", "expenses", "incapable"].map(key => `us-topic-care-${key}-${n}`)),
          ].sort(),
        );
        const incapable = box("care-incapable-1");
        const kept = async () => {
          assert.equal(await total(), "$15,372");
          const assumptions = await page.locator("#us-assumed-list").textContent();
          assert.equal(assumptions.includes("no year-end incapacity"), answer === undefined);
          assert.equal(await incapable.isChecked(), false);
          for (const { filingUnit } of [{ filingUnit: await unit() }, await saved()]) {
            assert.deepEqual(filingUnit.dependentCare.persons, rows.slice(0, 1));
            assert.deepEqual(filingUnit.maForm1.filedCarePersonIds, ["dependent-1"]);
          }
        };
        await page.locator(".us-care-head button").nth(1).click();
        await kept();
        await enter(wage("wages-1"), "x");
        await undo.click();
        await kept();
        // The card's own unfinished work holds the answer too, also while it waits in the tab.
        await enter(box("care-expenses-1"), "x");
        await reload();
        await kept();
        await enter(box("care-expenses-1"), "0");
        await kept();
        await enter(box("care-expenses-1"), "x");
        await reload();
        await undo.click();
        await kept();
        await page.click("#copy-link");
        await page.getByText("Link copied", { exact: true }).waitFor();
        const copied = await page.evaluate(() => window.copied);
        await page.goto("about:blank");
        await page.goto(copied);
        await settled();
        await card(page, "children");
        await more(page);
        await kept();
        // Ticking and unticking the box is an answer.
        await incapable.check();
        await settled();
        assert.equal((await unit()).dependentCare.persons[0].incapableOfSelfCare, true);
        await incapable.uncheck();
        assert.equal(await total(), "$15,372");
        for (const { filingUnit } of [{ filingUnit: await unit() }, await saved()])
          assert.equal(filingUnit.dependentCare.persons[0].incapableOfSelfCare, false);
      };

cases["lock: the number arrows of a control that the press locks ($966)"] = async t => {
  const { page, open, wage, arrow, draft, enter, total, reload, bar } = t;
  const type = async text => {
    await wage("wages-1").click();
    await page.keyboard.press("ControlOrMeta+a");
    if (text) await page.keyboard.type(text);
    else await page.keyboard.press("Backspace");
  };
  const ways = {
    async "one step"() {
      await page.mouse.click(...(await arrow(wage("age-1"))));
    },
    async "two quick steps"() {
      await page.mouse.click(...(await arrow(wage("age-1"))), { clickCount: 2 });
    },
    async "a held arrow"() {
      await page.mouse.move(...(await arrow(wage("age-1"))));
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
    },
    async "an arrow key before the mouse is let go"() {
      const { x, y, height } = await wage("age-1").boundingBox();
      await page.mouse.move(x + 20, y + height / 2);
      await page.mouse.down();
      await page.keyboard.press("ArrowUp");
      await page.mouse.up();
      await page.keyboard.press("ArrowUp");
    },
    async "the wheel before the mouse is let go"() {
      await page.evaluate(() => addEventListener("wheel", () => {}));
      const { x, y, height } = await wage("age-1").boundingBox();
      await page.mouse.move(x + 20, y + height / 2);
      await page.mouse.down();
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(50);
      await page.mouse.up();
      await page.mouse.wheel(0, -100);
    },
    async "a change without the focus"() {
      await wage("age-1").evaluate(el => {
        el.stepUp();
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
    },
  };
  for (const [name, step] of Object.entries(ways)) {
    await open(texas);
    const before = await draft();
    await type("");
    await step();
    await bar.waitFor();
    assert.ok(await wage("age-1").isDisabled(), name);
    assert.equal(await wage("age-1").inputValue(), "64", name);
    // Going on in the box doesn't count the control that was pressed.
    await enter(wage("wages-1"), "x");
    assert.ok(await wage("age-1").isDisabled(), name);
    await enter(wage("wages-1"), "62539");
    assert.equal(await bar.count(), 0, name);
    await wage("wages-1").click();
    await wage("home").focus();
    assert.deepEqual(await draft(), before, name);
    await reload();
    assert.equal(await total(), "$10,107", name);
  }
};
cases["lock: every other control that a press closes shows the household again"] = async t => {
  const { page, open, wage, arrow, draft, enter, bar, box } = t;
  await open(paidCare, "Dependent care");
  await childDetails(page);
  const before = await draft();
  const paid = page.locator("#us-dc-care-forms input[type=number]");
  const month = page.locator("#us-dc-care-1-birth");
  const state = () =>
    page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          ":is(input, select)[form=us-form], #us-topics :is(input, select), #us-destination, #us-region-plot button",
        ),
        el => `${el.id} ${el.type === "checkbox" || el.type === "radio" ? el.checked : el.value}`,
      ).filter(text => !text.startsWith("us-wages-1")),
    );
  const all = await state();
  const pick = (locator, value) =>
    locator.evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  for (const [name, press] of Object.entries({
    "a payment's arrow": async () => page.mouse.click(...(await arrow(paid))),
    "a payment's text": () => pick(paid, "950"),
    "a birth month": () => pick(month, "10"),
    Apply: () => page.getByRole("button", { name: "Apply" }).click(),
    "Add payment": () => page.getByRole("button", { name: "Add payment" }).click(),
    "Remove payment": () => page.getByRole("button", { name: "Remove payment" }).click(),
    "a check box": () => wage("eligibleSsn-1").click(),
    "a label": () => page.locator("label:has(#us-eitcQualifyingChild-1)").click(),
    "a filing status": () => pick(wage("filing"), joint),
    "a home": () => pick(wage("home"), "US-TX"),
    "a topic": () => page.locator("#us-cards [data-card=spending]").click(),
    "a comparison": () => pick(wage("destination"), "US-TX"),
    "a region": () => page.locator("#us-region-plot [data-state=US-MI]").click(),
    "a child": () => addChild(page).click(),
    "an excluded amount": () => pick(box("care-excluded"), "50"),
    "a different view": () => page.locator("[data-view=breakdown]").click(),
  })) {
    await wage("wages-1").fill("");
    await press();
    await bar.waitFor();
    assert.match(await bar.textContent(), /^\s*Yearly pay isn’t finished/, name);
    assert.deepEqual(await state(), all, name);
    assert.ok(await month.isDisabled(), name);
    assert.ok(await wage("wages-1").isEnabled(), name);
    await enter(wage("wages-1"), "40000");
    assert.equal(await bar.count(), 0, name);
    assert.deepEqual(await draft(), before, name);
  }
};

// 4. One press saves once.
cases["save: a press that unlocks its control saves once, when it has landed"] = async (t, width) => {
  const { page, open, enter, wage, draft, countWrites, settled } = t;
  for (const [name, find, more] of [
    ["a check box", () => wage("ssn-1"), s => s.filingUnit.adults[0].eligibleSsn === false],
    ["its label", () => page.locator("label:has(#us-ssn-1)"), s => s.filingUnit.adults[0].eligibleSsn === false],
    ["another check box", () => wage("eitcQualifyingChild-1"), s => !s.filingUnit.dependents[0].eitcQualifyingChild],
    ["a region", () => page.locator("#us-region-plot [data-state=US-MI]"), () => true],
    ["a region that is already chosen", () => page.locator("#us-region-plot .is-home"), () => true],
    ["a button", () => page.getByRole("button", { name: "Add care costs" }), s => s.filingUnit.dependentCare],
    ["a box", () => wage("age-1"), () => true],
    ["a list", () => wage("filing"), () => true],
  ]) {
    await open(family, ["another check box", "a button"].includes(name) ? "Dependent care" : "Household");
    if (name === "another check box") await childDetails(page);
    await enter(wage("wages-1"), "");
    await wage("wages-1").fill("48279");
    const control = find();
    await control.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const { x, y, width: w, height: h } = await control.boundingBox();
    const written = await countWrites();
    await page.mouse.click(x + w / 2, y + h / 2);
    assert.deepEqual(await written(), [1, 1], `${name} at ${width} px`);
    const s = await draft();
    assert.equal(s.filingUnit.adults[0].grossAnnualWages, 48279, name);
    assert.ok(more(s), name);
    await settled();
  }
  // Let go somewhere else, and the finished box still counts.
  await open(family, "Household");
  await enter(wage("wages-1"), "");
  await wage("wages-1").fill("48279");
  const { x, y } = await wage("ssn-1").boundingBox();
  const written = await countWrites();
  await page.mouse.move(x + 5, y + 5);
  await page.mouse.down();
  await page.mouse.move(x + 5, y + 200);
  assert.deepEqual(await written(), [0, 0]);
  await page.mouse.up();
  assert.deepEqual(await written(), [1, 1]);
  assert.equal(await wage("ssn-1").isChecked(), true);
  // Copy link reads what its own press finished.
  await wage("wages-1").fill("50000");
  await page.click("#copy-link");
  const copied = await page.evaluate(() => window.copied);
  assert.equal(new URL(copied).hash, new URL(page.url()).hash);
  assert.equal((await draft()).filingUnit.adults[0].grossAnnualWages, 50000);
};
cases["save: a press without a click still saves the box it left"] = async t => {
  const { page, open, enter, wage, draft, bar, settled } = t;
  const middle = locator =>
    locator.evaluate(el => {
      el.scrollIntoView({ block: "nearest" });
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x + Math.min(width, 80) / 2, y + height / 2];
    });
  const correct = async () => {
    await open(family);
    await enter(wage("wages-1"), "");
    await wage("wages-1").fill("48279");
  };
  const saved = () => page.waitForFunction(() => decodeURIComponent(location.hash).includes('Wages":48279'));
  // A locked control sends no mouse up.
  await correct();
  await page.mouse.move(...(await middle(page.locator("#us-pay-card .us-label").first())));
  await page.mouse.down();
  await page.mouse.move(...(await middle(wage("age-1"))));
  assert.ok(await wage("age-1").isDisabled());
  const old = await page.locator("#us-results:not([data-busy]) #us-home-total:not(:empty)").textContent();
  await page.mouse.up();
  await saved();
  assert.equal(await bar.count(), 0);
  // The press is over, so the new estimate may be drawn.
  await page.waitForFunction(old => {
    const total = document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)")?.textContent;
    return total && total !== old;
  }, old);
  // An open list can keep the mouse up to itself.
  await correct();
  await wage("filing").evaluate(el => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse" }));
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  });
  await saved();
  assert.equal((await draft()).filingUnit.filingStatus, head);
  // The page can also be left in the middle of a press.
  await correct();
  await page.mouse.move(...(await middle(wage("ssn-1"))));
  await page.mouse.down();
  await page.goto("about:blank");
  await page.mouse.up();
  await page.goBack();
  await settled();
  const [{ grossAnnualWages, eligibleSsn }] = (await draft()).filingUnit.adults;
  assert.deepEqual([grossAnnualWages, eligibleSsn], [48279, true]);
  assert.equal(await bar.count(), 0);
};
cases["save: a tap that unlocks its control saves once"] = async (_, width) => {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true });
  try {
    await serveBuild(context, html);
    const page = await context.newPage();
    const { open, enter, wage, countWrites, draft } = tools(page);
    await open(family, "Household");
    await enter(wage("wages-1"), "");
    await wage("wages-1").fill("48279");
    const written = await countWrites();
    await wage("ssn-1").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const { x, y, width: w, height: h } = await wage("ssn-1").boundingBox();
    await page.touchscreen.tap(x + w / 2, y + h / 2);
    assert.deepEqual(await written(), [1, 1]);
    const [{ grossAnnualWages, eligibleSsn }] = (await draft()).filingUnit.adults;
    assert.deepEqual([grossAnnualWages, eligibleSsn], [48279, false]);
  } finally {
    await context.close();
  }
};

// 5. The note and Undo stay in sight.
cases["collapse: the note and Undo stay when the section around the box is closed"] = async t => {
  const { page, open, enter, wage, bar, undo, error, reload, draft } = t;
  await open(family, "Dependent care");
  const before = await draft();
  const summary = page.locator("#us-dependents summary");
  const details = page.locator("#us-dependents details");
  const seen = async () => {
    for (const el of [bar, undo, error]) await el.waitFor({ state: "visible", timeout: 2000 });
    const { bottom } = await undo.evaluate(el => el.getBoundingClientRect().toJSON());
    assert.ok(bottom <= (await page.evaluate(() => innerHeight)));
  };
  await summary.click();
  await enter(wage("months-1"), "13");
  await seen();
  assert.equal(await details.locator("#us-undo").count(), 1, "beside its box while the section is open");
  await summary.click();
  await seen();
  assert.equal(await details.locator("#us-undo").count(), 0);
  // The keyboard still reaches it.
  await summary.focus();
  await page.keyboard.press("Tab");
  assert.ok(await undo.evaluate(el => el === document.activeElement));
  await reload();
  await seen();
  assert.ok(await wage("months-1").isVisible(), "the reload opens the section again");
  assert.equal(await wage("months-1").inputValue(), "13");
  await summary.click();
  await seen();
  await undo.click();
  assert.equal(await bar.count(), 0);
  assert.equal(await wage("months-1").inputValue(), "12");
  assert.deepEqual(await draft(), before);
  // Text that is only typed is in the same place after a reload.
  await wage("months-1").evaluate(el => el.closest("details").setAttribute("open", ""));
  await wage("months-1").fill("9");
  await reload();
  assert.ok(await wage("months-1").evaluate(el => el === document.activeElement));
  await summary.click();
  await page.waitForTimeout(50);
  assert.equal((await draft()).filingUnit.dependents[0].monthsInHome, 9);
};

const passed = [];
const failed = [];
try {
  // Side by side, because most of the time goes on opening the page.
  await Promise.all(
    [375, 1280].map(async width => {
      const { page, errors, close } = await openPage(browser, { width, html });
      await page.context().addInitScript(() => {
        if (!navigator.clipboard) Object.defineProperty(navigator, "clipboard", { value: {} });
        navigator.clipboard.writeText = async copied => {
          window.copied = copied;
        };
      });
      page.setDefaultTimeout(6_000);
      for (const [name, run] of Object.entries(cases).filter(([name]) => name.includes(only))) {
        const label = `${name} (${width} px)`;
        try {
          await run(tools(page), width);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
          assert.deepEqual(errors.splice(0), []);
          passed.push(label);
        } catch (error) {
          errors.length = 0;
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
console.log(`${passed.length} recovery, identity and press cases passed offline at 375 and 1280 px.`);
