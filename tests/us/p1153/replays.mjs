// Standalone offline browser check after npm run build: an exception to any of the ten assumed answers survives a home
// change, a new spouse or child starts unanswered, and the page names each assumption with its control (#1153).
// An optional path tests another build: replays.mjs old/index.html. A second argument picks cases by name.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  addChild,
  assumptions,
  cardsByTopic,
  childDetails,
  card as openCard,
  removeChild,
} from "../../e2e/helpers/finish-edits.mjs";
import { BUILT_HTML, openPage, PAGE_URL, readBuild } from "../../e2e/page.mjs";

const [path, only = "", colorScheme = "light"] = process.argv.slice(2);
const html = path ? readBuild(path) : BUILT_HTML;
const single = "single";
const head = "head-of-household";
const joint = "married-filing-jointly";
const adult = (n, more) => ({
  id: `adult-${n}`,
  age: 35,
  eligibleSsn: true,
  grossAnnualWages: 50000,
  annualHealthPremium: 0,
  ...more,
});
const child = (age, more) => ({
  id: "dependent-1",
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
const renter = (home, filingStatus, adults, unit = {}, household = {}) => ({
  home,
  residenceAndWork: "full-year-same-jurisdiction",
  employment: "ordinary-covered-private-sector",
  tenure: "renter",
  household: { annualTaxableSpending: 0, annualMiles: 0, ...household },
  filingUnit: { filingStatus, eligibleForFilingStatus: true, adults, dependents: [], ...unit },
});
const rent = { monthlyQualifyingRent: 1500, qualifyingRentMonths: 12 };

/**
 * State, topic, control, the exception, how much it moves the total and the assumed answer in words. The amounts are the
 * differences between the worked totals in docs/verification/2026/us/p1153.md. A flat city rate leaves them as they are.
 */
const questions = [
  ["US-VA", "Retirement", "vaDisabilityIncome-1", "15000", -863, "$0"],
  ["US-WV", "Retirement", "wvSurvivor-1", "first-qualified", -402, "None", { wvDisabled: false }],
  ["US-WV", "Retirement", "wvDisabled-1", "true", -337, "No", { wvSurvivor: "none" }],
  ["US-HI", "Household", "hiDisability-1", "true", -417, "No"],
  ["US-OR", "Household", "orSevereDisability-1", "true", -263, "No"],
  ["US-MN", "Home", "mnRenterDisabled", "true", -177, "No"],
  ["US-NE", "Dependent care", "neReservation", "1000", -1000, "No reservation ($0)"],
  ["US-NJ", "Home", "njTaxableRental", "false", 676, "Yes"],
  ["US-CA", "Household", "caRenterEligible", "false", 60, "Yes"],
  ["US-OH", "Retirement", "ohPriorLumpSumDistributionCredit", "true", 50, "No past claim"],
];
function start(state, more) {
  if (state === "US-NE")
    return renter(state, head, [adult(1)], { dependents: [child(4, { neQualifyingCareProgram: true })] });
  if (state === "US-OH")
    return renter(state, single, [adult(1, { age: 65, grossAnnualWages: 70000 })], {
      ohPriorLumpSumRetirementCredit: false,
    });
  return renter(state, single, [adult(1, more)], {}, state === "US-NJ" ? {} : rent);
}

const usualPremium = { annualHealthPremium: undefined };
const dollars = text => Number(text.replace(/[$,]/g, ""));
const address = (scenario, topic, destination) =>
  `${PAGE_URL}#${new URLSearchParams({
    s: "1",
    country: "US",
    year: "2026",
    draft: JSON.stringify(scenario),
    topics: JSON.stringify({ topic, advanced: [topic], units: "us", ...(destination && { destination }) }),
  })}`;

function tools(page) {
  const wage = id => page.locator(`#us-${id}`);
  const box = id => page.locator(`#us-topic-${id}`);
  const settled = () =>
    page.waitForFunction(
      () =>
        document.querySelector("#us-results:not([data-busy]) #us-home-total:not(:empty)") &&
        document.querySelector("#us-region-plot button"),
    );
  const draft = () => page.evaluate(() => JSON.parse(new URLSearchParams(location.hash.slice(1)).get("draft")));
  let selected;
  const go = async url => {
    await page.goto("about:blank");
    await page.goto(url);
    await settled();
    const controls = await page
      .locator("#us-assumed-list [data-control]")
      .evaluateAll(rows => rows.map(row => row.dataset.control));
    assert.deepEqual(controls, [...new Set(controls)], "Each assumed answer has one entry");
    await openCard(page, selected);
  };
  return {
    page,
    wage,
    box,
    settled,
    unit: async () => (await draft()).filingUnit,
    /** The full yearly total, or undefined while a question is open. */
    async total(panel = "home") {
      await settled();
      const amount = await page.textContent(`#us-${panel}-total`);
      return amount === "No total yet" ? undefined : dollars(amount.replace("−", "-"));
    },
    open: (scenario, topic, destination) => {
      selected = (destination ?? scenario.home) === "US-CA" ? "home" : cardsByTopic[topic];
      return go(address(scenario, topic, destination));
    },
    async copyAndReopen() {
      await page.click("#copy-link");
      await page.getByText("Link copied", { exact: true }).waitFor();
      await go(await page.evaluate(() => window.copied));
    },
    async reload() {
      await page.reload();
      await settled();
      await openCard(page, selected);
    },
    async enter(locator, text) {
      await locator.fill(text);
      await locator.blur();
    },
    /** Answer a question. An amount is left as typed: whatever comes next has to finish it. */
    answer: async (id, value) =>
      (await box(id).evaluate(el => el.tagName)) === "SELECT" ? box(id).selectOption(value) : box(id).fill(value),
    // The list separates state-specific answers from the assumptions common to every state.
    async assumed(panel = "home") {
      await settled();
      const name = await page
        .locator(panel === "home" ? "#us-home option:checked" : "#us-destination option:checked")
        .textContent();
      const group = page
        .locator("#us-assumed-list section")
        .filter({ has: page.getByRole("heading", { name, exact: true, includeHidden: true }) });
      const answers = await group
        .locator("button[data-control]")
        .evaluateAll(buttons => buttons.map(button => [button.dataset.control, button.getAttribute("aria-label")]));
      // #1219. Check the other blanks on these renters independently of the
      // question being replayed. Its original exact-list checks still apply.
      const { tenure, filingUnit } = await draft();
      if (tenure === "renter") {
        const rental = filingUnit.njTaxableRental;
        const extra = {
          Minnesota: ["mnDisabilityIncome-1"],
          Nebraska: panel === "home" ? ["nePtcQualifiedPaid"] : [],
          "New Jersey": ["njDisabled-1", "njPriorDisability-1", "njPropertyPayments"],
        }[name];
        if (extra) {
          if (name === "New Jersey" && rental !== false) extra.push("njTaxableRecovery");
          const ids = extra.map(key => `us-topic-${key}`);
          const added = answers.filter(([id]) => ids.includes(id));
          assert.deepEqual(added.map(([id]) => id).sort(), ids);
          for (const [id, label] of added) {
            if (id === "us-topic-njPropertyPayments") {
              assert.ok(label.endsWith(rental === false ? " $0" : " $450"), label);
            } else if (id === "us-topic-njTaxableRecovery") {
              assert.equal(
                label,
                "Schedule 1 line 8z · $0 of your NJ property tax relief is assumed taxable. Enter prior New Jersey property payments first",
              );
            } else if (id.startsWith("us-topic-nj")) assert.match(label, /\bNo\b/);
            else assert.ok(label.endsWith(" $0"), label);
          }
          return answers.filter(([id]) => !ids.includes(id));
        }
      }
      if (name !== "Oregon") return answers;
      // Full-time hours are disclosed alongside the disability question on the new page.
      const hours = answers.filter(([id]) => id.startsWith("us-topic-orWbfHours-"));
      assert.deepEqual(
        hours,
        (await draft()).filingUnit.adults.map((_, i, adults) => [
          `us-topic-orWbfHours-${i + 1}`,
          `Change ${adults.length === 1 ? "" : i ? "Your spouse · " : "You · "}Hours worked in the year Full time`,
        ]),
      );
      return answers.filter(([id]) => !id.startsWith("us-topic-orWbfHours-"));
    },
  };
}

const cases = {};

cases["review: Minnesota paid leave follows the column and respects entered withholding"] = async ({ page, open }) => {
  const s = renter(
    "US-MN",
    head,
    [adult(1, { age: 39, grossAnnualWages: 52000 })],
    {
      dependents: [child(7)],
      dependentCare: { persons: [{ personId: "dependent-1", ageAtCare: 7, netExpenses: 4600 }] },
    },
    { monthlyQualifyingRent: 1310 },
  );
  const section = page.locator('#us-assumed-list [data-state="Minnesota"]');
  for (const home of ["US-KY", "US-MN"]) {
    await open({ ...s, home }, "Home", home === "US-KY" ? "US-MN" : "US-KY");
    await assumptions(page);
    assert.match(await section.textContent(), /paid leave.*maximum employee share.*\$228\.8/i);
    assert.match(await section.textContent(), /can’t ask/);
  }
  for (const mnPaidLeaveWithheld of [0, 228.8]) {
    await open({ ...s, homeOverrides: { year: 2026, home: s.home, mnPaidLeaveWithheld } }, "Home", "US-KY");
    await assumptions(page);
    assert.doesNotMatch(await section.textContent(), /paid leave/i);
  }
};

cases["review: working-age Michigan renter sees the heating limit"] = async ({ page, open }) => {
  const s = renter("US-MI", single, [adult(1, { grossAnnualWages: 12500 })], {}, { monthlyQualifyingRent: 850 });
  await open(s, "Home", "US-KY");
  await assumptions(page);
  const section = page.locator('#us-assumed-list [data-state="Michigan"]');
  assert.match(await section.textContent(), /Home heating credit/);
  assert.match(await section.textContent(), /can’t ask/);
  for (const home of ["US-MI", "US-WA"]) {
    for (const grossAnnualWages of [145000, 10900]) {
      const scenario = renter(
        home,
        single,
        [adult(1, { age: 31, grossAnnualWages })],
        {},
        { monthlyQualifyingRent: 1137 },
      );
      await open(scenario, "Home", home === "US-MI" ? "US-WA" : "US-MI");
      await assumptions(page);
      assert.equal((await section.textContent()).includes("Home heating credit"), grossAnnualWages === 10900);
    }
  }
};

cases["review: a shared link leaves only the second child unanswered"] = async ({ page, open }) => {
  const dependents = [
    child(4, { orWfhdcHouseholdMember: false, ohDependentExemption: false, providedOverHalfOwnSupport: false }),
    child(7, { id: "dependent-2" }),
  ];
  const s = renter(
    "US-OR",
    joint,
    [adult(1, { age: 38, grossAnnualWages: 45700 }), adult(2, { age: 36, grossAnnualWages: 29200 })],
    {
      dependents,
      dependentCare: { persons: dependents.map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: 4600 })) },
    },
    { monthlyQualifyingRent: 1310 },
  );
  await open(s, "Home", "US-OH");
  await assumptions(page);
  const limits = await page.locator("#us-assumed-list .us-limits li div:not(:has(div))").allTextContents();
  for (const entry of ["support", "care household", "dependent exemption"]) {
    const matching = limits.filter(line => line.includes(entry));
    assert.equal(matching.length, 1);
    assert.match(matching[0], /^Child 2 · /);
    assert.doesNotMatch(matching[0], /Child 1/);
  }
};

cases["review: long comparison groups family facts and names each link once"] = async ({ page, open }) => {
  const dependents = [3, 8].map((age, i) => child(age, { id: "dependent-" + (i + 1) }));
  const s = renter(
    "US-NJ",
    joint,
    [1, 2].map(n =>
      adult(n, {
        age: n === 1 ? 69 : 67,
        grossAnnualWages: 20000,
        annualQualifyingPension: 9500,
        unfiledSocialSecurity: { gross: 15000 },
        ...usualPremium,
      }),
    ),
    {
      dependents,
      dependentCare: { persons: dependents.map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: 3900 })) },
    },
  );
  s.tenure = "owner";
  s.household = {};
  await open(s, "Home", "US-MI");
  await assumptions(page);
  const list = page.locator("#us-assumed-list");
  const count = Number((await page.textContent("#us-assumed-title")).match(/\d+/)[0]);
  assert.equal(count, await list.locator("li,.us-zero > *,.us-facts button").count());
  assert.ok(count <= 45, count);
  assert.equal(await list.locator(".us-limits").count(), 1);
  const names = await list
    .locator("button")
    .evaluateAll(items => items.map(item => item.getAttribute("aria-label") || item.textContent));
  assert.deepEqual(names, [...new Set(names)]);
};

const linkFor = (page, id) => page.locator(`#us-assumed-list button[data-control="us-topic-${id}"]`);
async function follow(page, id) {
  await assumptions(page);
  const button = linkFor(page, id);
  assert.equal(await button.count(), 1, id);
  await button.press("Enter");
  await page.waitForFunction(id => document.activeElement.id === "us-topic-" + id, id);
}

for (const away of [false, true]) {
  cases[`review: Michigan working-age zeros ${away ? "away" : "home"}`] = async ({
    page,
    open,
    box,
    enter,
    settled,
  }) => {
    const s = renter(away ? "US-KY" : "US-MI", single, [
      adult(1, { age: 32, grossAnnualWages: 22500, ...usualPremium }),
    ]);
    s.household = { monthlyQualifyingRent: 1275 };
    await open(s, "Home", away ? "US-MI" : "US-KY");
    for (const id of ["miOtherReceipts", "miAdditionalPremiums"]) {
      assert.match(await linkFor(page, id).getAttribute("aria-label", { timeout: 1000 }), /\$0/);
      await follow(page, id);
      await enter(box(id), "0");
      await settled();
      assert.equal(await linkFor(page, id).count(), 0);
    }
  };
}

cases["review: Michigan spouse and repeated exemption names"] = async ({ page, open, box, settled }) => {
  const s = renter(
    "US-MI",
    joint,
    [39000, 19000].map((grossAnnualWages, i) => adult(i + 1, { age: 40, grossAnnualWages, ...usualPremium })),
  );
  s.household = { monthlyQualifyingRent: 1275 };
  await open(s, "Home", "US-NJ");
  for (const [key, state] of [
    ["miSpecialExemption", "Michigan"],
    ["njDisabled", "New Jersey"],
  ])
    assert.match(await linkFor(page, key + "-2").getAttribute("aria-label"), new RegExp(state));
  await follow(page, "miSpecialExemption-1");
  await box("miSpecialExemption-1").selectOption("true");
  await settled();
  const section = page.locator('#us-assumed-list [data-state="Michigan"]');
  assert.doesNotMatch(await section.textContent(), /No disability claims/);
  assert.match(await section.textContent(), /Spouse.*No/);
};

cases["review: New York pension opens both renter answers"] = async ({ page, open, box, total, enter }) => {
  const s = renter("US-NY", single, [
    adult(1, { age: 60, grossAnnualWages: 22000, annualQualifyingPension: 31000, ...usualPremium }),
  ]);
  s.household = { monthlyQualifyingRent: 1275 };
  await open(s, "Home", "US-KY");
  const section = page.locator('#us-assumed-list [data-state="New York"]');
  assert.doesNotMatch(await section.textContent(), /property tax bill/);
  assert.match(await linkFor(page, "nyPension-1").textContent(), /\$15,500.*disability pay.*\$0/i);
  await follow(page, "nyPension-1");
  await box("nyPension-1").selectOption("ordinary");
  assert.equal(await total(), 8485);
  await follow(page, "nyDisabilityPay-1");
  await follow(page, "nyAfterBirthday-1");
  await enter(box("nyAfterBirthday-1"), "0");
  assert.equal(await total(), 9563);
};

for (const [state, words] of [
  ["MA", /over half.*upkeep/],
  ["OR", /care household/],
  ["OH", /dependent exemption/],
  ["NJ", /full-time student/],
  ["CA", /care in California/],
]) {
  cases[`review: ${state} family limits`] = async ({ page, open }) => {
    const saver = state === "NJ";
    const dependents = [3, 8].map((age, i) => child(age, { id: "dependent-" + (i + 1) }));
    const s = renter(
      "US-" + state,
      saver ? single : joint,
      saver
        ? [adult(1, { age: 24, grossAnnualWages: 24500, roth401kAnnual: 2000 })]
        : [adult(1, { age: 37, grossAnnualWages: 48600 }), adult(2, { age: 34, grossAnnualWages: 32400 })],
      saver
        ? {}
        : {
            dependents,
            dependentCare: { persons: dependents.map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: 4800 })) },
          },
    );
    s.household = { monthlyQualifyingRent: 1200 };
    await open(s, "Home", "US-KY");
    await assumptions(page);
    const limits = page.locator("#us-assumed-list .us-limits");
    assert.equal(await limits.count(), 1);
    const text = await limits.textContent();
    assert.match(text, words);
    assert.match(text, /can’t change/);
    assert.match(text, /January 1/);
    assert.match(text, /blind/);
  };
}
cases["disclosure: Hawaii and Maine share one monthly rent"] = async ({ page, open, box }) => {
  await open(renter("US-HI", single, [adult(1, { age: 30, grossAnnualWages: 25000 })]), "Home", "US-ME");
  await assumptions(page);
  const list = page.locator("#us-assumed-list");
  const rent = list.locator('button[data-control="us-topic-monthlyQualifyingRent"]');
  assert.equal(await rent.count(), 1);
  assert.match(await list.textContent(), /Hawaii assumes typical monthly rent in a taxed building/);
  assert.match(await list.textContent(), /Utilities included in rent.*15%/);
  await rent.click();
  assert.ok(await box("monthlyQualifyingRent").evaluate(el => el === document.activeElement));
};

cases["disclosure: shared Social Security answers appear once per person"] = async ({ page, open }) => {
  const people = [1, 2].map(n => adult(n, { age: 70, unfiledSocialSecurity: { gross: 20000 } }));
  await open(renter("US-NJ", joint, people, {}, rent), "Retirement", "US-MI");
  await assumptions(page);
  const list = page.locator("#us-assumed-list");
  for (const part of ["Taxable", "Nontaxable"])
    for (const n of [1, 2]) {
      const button = list.locator(`button[data-control="us-topic-socialSecurity${part}-${n}"]`);
      assert.equal(await button.count(), 1);
      assert.equal(await button.evaluate(el => el.closest("section").dataset.state), "Every state");
    }
};
// Annual totals independently worked in docs/verification/2026/us/p1144-reachable.md.
cases["2026 local estimates: Oregon pension type"] = async ({ page, open, box, total, copyAndReopen }) => {
  const retiree = adult(1, {
    age: 60,
    grossAnnualWages: 0,
    annualQualifyingPension: 165000,
    orPension: "federal",
    orPriorService: 0,
    orTotalService: 120,
  });
  await open(renter("US-OR", single, [retiree]), "Retirement");
  assert.equal(await total(), 42625);
  await box("orPension-1").selectOption("ordinary");
  assert.equal(await total(), 42869);
  await copyAndReopen();
  assert.equal(await total(), 42869);
  await assumptions(page);
  assert.match(await page.textContent("#us-assumed-list"), /No PERS benefits/);
};

cases["2026 local estimates: New Jersey student status"] = async ({ page, open, total, copyAndReopen }) => {
  const dependents = [19, 21].map((age, i) =>
    child(age, {
      id: `dependent-${i + 1}`,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
      eitcQualifyingChild: false,
    }),
  );
  const parent = adult(1, { age: 45, grossAnnualWages: 90000 });
  await open(renter("US-NJ", head, [parent], { dependents }, rent), "Dependent care");
  assert.equal(await total(), 15352);
  for (const n of [1, 2]) {
    await childDetails(page, n);
    await page.check(`#us-fullTimeStudent-${n}`);
    assert.equal(await total(), n === 1 ? 15297 : 15242);
  }
  await copyAndReopen();
  assert.equal(await total(), 15242);
  await assumptions(page);
  assert.match(await page.textContent("#us-assumed-list"), /at least half/);
};

const certificate = ["us-topic-neCertified-1", "Change Child 1: On DOR certificate Yes"];
for (const [state, topic, id, exception, change, usual, more] of questions) {
  const scenario = start(state, more);
  cases[`home change: ${id}`] = async t => {
    const { page, open, wage, box, total, answer, enter, copyAndReopen, assumed, unit } = t;
    await open(scenario, topic);
    const blank = await total();
    assert.ok(blank);
    assert.equal((await assumed()).length, 1);
    // While the wage is unfinished neither the question nor the home can change.
    await enter(wage("wages-1"), "");
    assert.ok(await box(id).isDisabled());
    assert.ok(await wage("home").isDisabled());
    assert.equal(await total(), blank);
    await enter(wage("wages-1"), String(scenario.filingUnit.adults[0].grossAnnualWages));
    await answer(id, exception);
    await wage("home").selectOption("US-TX");
    await wage("home").selectOption(state);
    await copyAndReopen();
    assert.equal((await box(id).inputValue()).replace(/,/g, ""), exception);
    if (state === "US-NE") {
      assert.deepEqual(await assumed(), [certificate]);
      assert.equal(await total(), 3968); // $4,968 less the $1,000 reservation.
      assert.equal((await unit()).neForm7203CertifiedChildIds, undefined);
      await box("neCertified-1").selectOption("yes");
      assert.deepEqual((await unit()).neForm7203CertifiedChildIds, ["dependent-1"]);
    }
    assert.deepEqual(await assumed(), []);
    assert.equal(await total(), blank + change);
    // Clearing the answer brings the assumption back.
    if (state === "US-NE") await box("neCertified-1").selectOption("");
    await answer(id, "");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => !document.querySelector("#us-unfinished"));
    assert.equal(await total(), blank);
    assert.equal((await assumed()).length, 1);
    assert.equal(JSON.stringify(await unit()).includes(id.replace(/-1$/, "")), false);
  };
  cases[`disclosure: ${id}`] = async t => {
    const { page, open, total, assumed, box, answer } = t;
    for (const away of [false, true]) {
      const panel = away ? "away" : "home";
      await open(away ? { ...scenario, home: "US-TX" } : scenario, topic, away ? state : undefined);
      await t.settled();
      assert.ok(await total(panel));
      await assumptions(page);
      const [[control, name], ...others] = await assumed(panel);
      assert.deepEqual(others, []);
      assert.equal(control, `us-topic-${id}`);
      const value =
        usual === "No reservation ($0)"
          ? "$0"
          : usual === "No past claim"
            ? "No"
            : usual === "None"
              ? "Neither"
              : usual;
      assert.ok(name.endsWith(` ${value}`), name);
      const label = await box(id).evaluate(el => el.labels[0].textContent.replace(/ \([^)]+\)$/, ""));
      assert.equal(name, `Change ${label} ${value}`);
      assert.ok(await box(id).isVisible());
      assert.equal(label.includes("assumed"), false);
      const link = page.locator(`#us-assumed-list button[data-control="${control}"]`);
      await link.click();
      assert.equal(await page.evaluate(() => document.activeElement.id), control);
      const bar = page.locator(`#us-region-plot [data-state="${state}"]`);
      assert.ok((await bar.getAttribute("data-tip")).includes(`${usual} assumed`));
      // Texas has no such question, so nothing is assumed there.
      if (away) assert.deepEqual(await assumed(), []);
      await answer(id, usual === "Yes" ? "true" : usual === "None" ? "none" : /\$0/.test(usual) ? "0" : "false");
      await page.keyboard.press("Tab");
      assert.deepEqual(await assumed(panel), []);
    }
  };
}

// A new spouse is asked again, whether or not the household was accepted between the two. Couples aren't asked about a
// late spouse.
for (const [state, topic, id, exception] of questions.filter(([, , id]) => /^(va|wvDis|hi|or)/.test(id)))
  for (const together of [false, true])
    cases[`new spouse: ${id.replace("-1", "-2")}${together ? " in one edit" : ""}`] = async t => {
      const { page, open, wage, box, total, enter, assumed, unit, copyAndReopen } = t;
      const key = id.replace("-1", "");
      const value = exception === "true" ? true : exception === "15000" ? 15000 : exception;
      // Premiums, rent, spending and miles are the page's own, as in the review of #1164 that found the $398.
      const couple = (n, spouse) => ({
        ...renter(state, joint, [adult(1, usualPremium), adult(n, { ...usualPremium, ...spouse })]),
        household: {},
      });
      const expected = {};
      for (const [name, more] of [
        ["fresh", {}],
        ["inherited", { [key]: value }],
      ]) {
        await open(couple(3, { age: 42, grossAnnualWages: 40000, ...more }), topic);
        expected[name] = await total();
      }
      assert.ok(expected.fresh > expected.inherited);
      if (key === "hiDisability") assert.deepEqual(expected, { fresh: 16749, inherited: 16351 });
      await open(couple(2, { [key]: value }), topic);
      await openCard(page, "spending");
      await enter(wage("wages-1"), "");
      assert.ok(await wage("filing").isDisabled());
      await enter(wage("wages-1"), "50000");
      if (together) await addChild(page).click();
      await wage("filing").selectOption(single);
      assert.equal((await unit()).adults.length, 1);
      if (together) assert.equal((await unit()).dependents.length, 0);
      await wage("filing").selectOption(joint);
      if (together) await removeChild(page, 1).click();
      await enter(wage("wages-2"), "40000");
      await enter(wage("age-2"), "42");
      await openCard(page, cardsByTopic[topic]);
      await copyAndReopen();
      const [, spouse] = (await unit()).adults;
      assert.deepEqual(
        [spouse.id, spouse.age, spouse.grossAnnualWages, spouse[key]],
        ["adult-3", 42, 40000, undefined],
      );
      assert.equal(await box(`${key}-2`).inputValue(), "");
      assert.equal(await total(), expected.fresh);
      const checkEarnerNotes = async panel => {
        const notes = await assumed(panel);
        assert.equal(notes.length, 2);
        for (const n of [1, 2]) {
          const [field, note] = notes[n - 1];
          const control = box(`${key}-${n}`);
          assert.ok(await control.isVisible());
          const controlLabel = await control.evaluate(
            el => el.labels[0]?.textContent?.trim().replace(/ \([^)]+\)$/, "") ?? "",
          );
          assert.equal(field, `us-topic-${key}-${n}`, `${panel} earner ${n}`);
          assert.ok(note.startsWith(`Change ${controlLabel} `), `${panel} earner ${n}: ${note}`);
        }
      };
      await checkEarnerNotes("home");
      if (!together) {
        await open({ ...couple(3, { age: 42, grossAnnualWages: 40000 }), home: "US-TX" }, topic, state);
        await page.locator("#us-results:not([data-busy]) #us-away-total:not(:empty)").waitFor();
        await checkEarnerNotes("away");
      }
    };

cases["a new child has no Nebraska reservation ($737)"] = async t => {
  const { page, open, wage, box, total, enter, unit, reload, assumed } = t;
  const nebraska = {
    ...renter("US-NE", head, [adult(1, { age: 40, grossAnnualWages: 18000 })], {
      dependents: [child(5, { neParentOrLegalGuardian: true, neQualifyingCareProgram: false })],
      neForm7203ReservedAmount: 737,
      neForm7203CertifiedChildIds: ["dependent-1"],
    }),
    tenure: "owner",
    homeOverrides: { home: "US-NE", year: 2026, annualPropertyBill: 0, nePtcQualifiedPaid: 0 },
  };
  await open(nebraska, "Dependent care");
  assert.equal(await total(), -5930);
  await removeChild(page, 1).click();
  assert.match(await page.textContent("#us-cleared"), /NE Form 7203 reservation/);
  await page.click("#us-undo-cleared");
  assert.equal(await total(), -5930);
  assert.equal((await unit()).neForm7203ReservedAmount, 737);
  await removeChild(page, 1).click();
  await reload();
  await addChild(page).click();
  await enter(wage("dependent-age-1"), "2");
  await childDetails(page);
  await page.check("#us-eitcQualifyingChild-1");
  await page.check("#us-childTaxCreditQualifyingChild-1");
  assert.equal((await unit()).dependents[0].id, "dependent-2");
  assert.equal(await box("neCertified-1").inputValue(), "");
  assert.equal((await unit()).neForm7203ReservedAmount, undefined);
  assert.equal(await box("neReservation").inputValue(), "");
  assert.equal(await total(), -5193);
  assert.deepEqual(await assumed(), [["us-topic-neReservation", "Change Child care credit reserved for you $0"]]);
  // The new reservation applies to this child without saving a certificate answer.
  await enter(box("neReservation"), "737");
  assert.equal(await total(), -5930);
  assert.deepEqual(await assumed(), [
    certificate,
    ["us-topic-neEnrolled-1", "Change Child 1: Qualifying enrollment Yes"],
  ]);
  assert.equal((await unit()).neForm7203CertifiedChildIds, undefined);
  await box("neCertified-1").selectOption("yes");
  assert.equal(await total(), -5930);
  assert.deepEqual((await unit()).neForm7203CertifiedChildIds, ["dependent-2"]);
  assert.deepEqual(await assumed(), []);
  await box("neCertified-1").selectOption("");
  await enter(box("neReservation"), "");
  assert.equal(await total(), -5193);
  // Both the bill and Form PTC payment are explicitly zero. Neither relief choice changes this total.
  assert.deepEqual(await assumed(), [["us-topic-neReservation", "Change Child care credit reserved for you $0"]]);
};

cases["an entered California Yes or No stays between single and head"] = async t => {
  const { open, wage, box, total, page, assumed } = t;
  for (const [answer, singleTotal] of [
    [false, 9271],
    [true, 9211],
  ]) {
    await open(renter("US-CA", single, [adult(1)], { caRenterEligible: answer }, rent), "Household");
    assert.equal(await total(), singleTotal);
    assert.deepEqual(await assumed(), []);
    for (const [status, amount] of [
      [head, undefined],
      [single, singleTotal],
    ]) {
      await wage("filing").selectOption(status);
      assert.equal(await box("caRenterEligible").inputValue(), String(answer));
      assert.deepEqual(await assumed(), []);
      if (amount) assert.equal(await total(), amount);
    }
  }
  // The card with a province names the same control.
  const card = page.locator("#us-pair-table .cp-total td").first();
  await box("caRenterEligible").selectOption("");
  await page.click("[data-view=pair]");
  await page.waitForFunction(() =>
    /Yes assumed\. Change “California renter’s credit housing requirements met” under Household\./.test(
      document.querySelector("#us-pair-table .cp-total td")?.textContent,
    ),
  );
  assert.match(await card.textContent(), /US\$9,211/);
};

cases["California drops a couple's No when a spouse leaves or is replaced ($4,219 and $7,405)"] = async t => {
  const { open, wage, box, total, enter, unit, reload, assumed, page } = t;
  const note = /Yes assumed\. Change “California renter’s credit housing requirements met” under Household\./;
  const couple = renter(
    "US-CA",
    joint,
    [adult(1, { age: 40, grossAnnualWages: 30000 }), adult(2, { age: 41, grossAnnualWages: 20000 })],
    { caRenterEligible: false },
    rent,
  );
  const card = page.locator("#us-pair-table .cp-total td").first();
  const expectFreshCouple = async () => {
    assert.equal((await unit()).caRenterEligible, undefined);
    assert.equal(await box("caRenterEligible").inputValue(), "");
    assert.equal(await total(), 7405);
    const notes = await assumed();
    assert.equal(notes.length, 1);
    assert.deepEqual(notes[0], [
      "us-topic-caRenterEligible",
      "Change Meets California's rules for the renter's credit Yes",
    ]);
    await page.click("[data-view=pair]");
    await page.waitForFunction(() =>
      /US\$7,405/.test(document.querySelector("#us-pair-table .cp-total td")?.textContent ?? ""),
    );
    const pairText = await card.textContent();
    assert.match(pairText, /US\$7,405/);
    assert.match(pairText, note);
    await page.click("[data-view=states]");
  };

  // Couple with No -> single -> reload ($4,219) -> add eligible spouse aged 37 earning $25,000 ($7,405).
  await open(couple, "Household");
  await wage("filing").selectOption(single);
  await reload();
  assert.equal((await unit()).caRenterEligible, undefined);
  assert.equal(await box("caRenterEligible").inputValue(), "");
  assert.equal(await total(), 4219);
  assert.deepEqual((await assumed())[0], [
    "us-topic-caRenterEligible",
    "Change Meets California's rules for the renter's credit Yes",
  ]);
  await wage("filing").selectOption(joint);
  await enter(wage("wages-2"), "25000");
  await enter(wage("age-2"), "37");
  await expectFreshCouple();

  // Replacing the spouse with a child waiting for an age across reload also drops the No ($7,405).
  await open(couple, "Household");
  await addChild(page).click();
  await wage("filing").selectOption(single);
  assert.equal((await unit()).adults.length, 1);
  await wage("filing").selectOption(joint);
  await removeChild(page, 1).click();
  await enter(wage("wages-2"), "25000");
  await enter(wage("age-2"), "37");
  await reload();
  await expectFreshCouple();
};

// #1258, head of household at $140,000. One $6,000 payment gives a $1,200 credit for two.
cases["the annual care limit follows the children after edits, Undo and reload"] = async t => {
  const { page, open, wage, box, enter, unit, total, copyAndReopen, reload } = t;
  const one = { personId: "dependent-1", ageAtCare: 4, netExpenses: 6000 };
  const family = renter(
    "US-FL",
    head,
    [adult(1, { age: 41, grossAnnualWages: 140000 })],
    {
      dependents: [child(4), child(13, { id: "dependent-2" })],
      dependentCare: { persons: [one] },
    },
    { monthlyQualifyingRent: 1350 },
  );
  await open(family, "Dependent care");
  async function checkOne() {
    assert.equal(await total(), 23701);
    assert.deepEqual((await unit()).dependentCare.persons, [one]);
    assert.equal((await unit()).dependents[1].januaryFirstBirthday, undefined);
    assert.equal(await page.locator(".us-care-person").count(), 1);
    assert.match(await page.textContent("#us-assumed-list"), /turned 13 after January 1/);
  }
  await checkOne();
  await copyAndReopen();
  await checkOne();
  await box("care-add").click();
  assert.equal(await box("care-age-2").inputValue(), "13");
  assert.equal(await box("care-expenses-2").inputValue(), "0");
  assert.equal(await total(), 23701);
  await enter(box("care-age-2"), "12");
  assert.equal(await total(), 23701);
  await reload();
  assert.equal(await box("care-age-2").inputValue(), "12");
  await page.locator(".us-care-head button").nth(1).click();
  await checkOne();
  await enter(wage("dependent-age-2"), "14");
  assert.equal(await total(), 24301);
  await enter(wage("dependent-age-2"), "13");
  await checkOne();
  await box("care-add").click();
  assert.equal(await total(), 23701);
  await enter(box("care-expenses-2"), "-10");
  await page.getByText("Enter what the care cost for the year, or remove it.", { exact: true }).waitFor();
  assert.equal(await removeChild(page, 2).isDisabled(), true);
  await page.click("#us-undo");
  await removeChild(page, 2).click();
  assert.equal(await total(), 26501);
  await page.click("#us-undo-cleared");
  assert.equal(await total(), 23701);
  await reload();
  assert.equal(await total(), 23701);
  await removeChild(page, 2).click();
  await reload();
  await addChild(page).click();
  await enter(wage("dependent-age-2"), "9");
  assert.equal(await total(), 23701);
  assert.deepEqual((await unit()).dependentCare.persons, [one]);
  await enter(box("care-excluded"), "2500");
  assert.equal(await total(), 24201);
  await box("care-excluded-clear").click();
  assert.equal(await total(), 23701);
  await box("care-clear").click();
  assert.equal(await total(), 24901);
  await reload();
  assert.equal((await unit()).dependentCare, undefined);
  assert.equal(await total(), 24901);
};

const passed = [];
const failed = [];
const browser = await chromium.launch();
try {
  // Side by side, because most of the time goes on opening the page.
  await Promise.all(
    [375, 1280].map(async width => {
      const { page, errors, close } = await openPage(browser, { width, html, colorScheme });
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
          await run(tools(page));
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
console.log(`${passed.length} assumed-answer cases passed offline at 375 and 1280 px.`);
