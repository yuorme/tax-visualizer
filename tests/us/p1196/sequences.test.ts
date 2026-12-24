import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { adult, care, child, household, nmRows, Page, person } from "./page.ts";

// Each fixed sequence from docs/us-ui-plan.md, appendix E. The amounts in the names are the yearly tax errors that the
// current page made in the reviews of #1115, #1120, #1122, #1164 and #1169.

const wages = person("adult-1", "grossAnnualWages");
const bill = "nmComparisonPropertyBill";
const nmBill = household({ nmComparisonPropertyBill: 3300, filingUnit: { adults: [adult("adult-1", { age: 70 })] } });

/** The household must end as `before` with these changes, valid, and reopen from its link and both saves. */
function ends(page: Page, before: UsScenario, edit: (after: UsScenario) => void = () => {}) {
  const after = structuredClone(before);
  edit(after);
  assert.deepEqual(page.household, after);
  assert.deepEqual(new Page({ hash: page.link }).household, after);
  const open = structuredClone(page.open);
  page.reload();
  assert.deepEqual(page.household, after);
  assert.deepEqual(page.open, open);
}

// ---- Counted too early (rule 1)

test("the first digit of 2,300 is never the bill", () => {
  const page = new Page(nmBill).type(bill, "2,300");
  ends(page, nmBill);
  assert.deepEqual(page.errors, [""], "not left yet");
  page.leave(bill);
  ends(page, nmBill);
  assert.deepEqual(page.errors, ["Enter a number."]);
  assert.equal(page.read(bill), "2,300");
  ends(page.enter(bill, "2300"), nmBill, after => {
    after.nmComparisonPropertyBill = 2300;
  });
  assert.deepEqual(page.open, {});
});

test("Idaho months keep 12 while 13 is refused", () => {
  const before = household({ home: "US-ID", filingUnit: { adults: [adult("adult-1", { idFoodMonths: 12 })] } });
  const page = new Page(before).enter(person("adult-1", "idFoodMonths"), "13");
  ends(page, before);
  assert.deepEqual(page.errors, ["Enter 12 or less."]);
});

test("grouped wages count once, as a whole", () => {
  const page = new Page(household()).type(wages, "85,000");
  ends(page, household());
  ends(page.leave(wages), household(), after => {
    after.filingUnit.adults[0].grossAnnualWages = 85_000;
  });
});

// ---- Stranded group (rule 1)

test("Social Security waits for its taxable part", () => {
  const page = new Page(nmBill);
  page.enter(person("adult-1", "socialSecurityBenefits/gross"), "20000");
  ends(page, nmBill);
  assert.deepEqual(page.errors, ["Finish this entry."]);
  page.enter(bill, "2300").enter(person("adult-1", "socialSecurityBenefits/taxable"), "1500.50");
  ends(page, nmBill, after => {
    after.nmComparisonPropertyBill = 2300;
    after.filingUnit.adults[0].socialSecurityBenefits = { gross: 20_000, taxable: 1500.5 };
  });
  page.clear(person("adult-1", "socialSecurityBenefits"));
  ends(page, nmBill, after => {
    after.nmComparisonPropertyBill = 2300;
  });
});

test("a new spouse joins when every box is filled", () => {
  const page = new Page(nmBill);
  const id = page.addSpouse();
  page.enter(person(id, "grossAnnualWages"), "40000").enter(bill, "2300");
  const afterBill = { ...nmBill, nmComparisonPropertyBill: 2300 };
  ends(page, afterBill);
  page.enter(person(id, "age"), "42");
  ends(page, afterBill, after => {
    after.filingUnit.filingStatus = "married-filing-jointly";
    after.filingUnit.adults.push(adult(id, { age: 42, grossAnnualWages: 40_000 }));
  });
  page.do({ type: "setStatus", status: "single" });
  ends(page, afterBill, after => {
    after.filingUnit.filingStatus = "single";
  });
});

test("days before their fee wait for it", () => {
  const before = household({ filingUnit: { dependents: [child("child-1", 14)] } });
  const page = new Page(before);
  const row = page.addRow(nmRows("child-1"));
  ends(page.enter(`${row}/days`, "5"), before);
  assert.deepEqual(page.errors, ["Finish this entry."]);
  ends(page.enter(`${row}/dailyFee`, "8.25"), before, after => {
    after.filingUnit.nmPitRc = { qualifyingCare: { "child-1": [{ days: 5, dailyFee: 8.25 }] } };
  });
});

// ---- Several care statements (rules 1 and 2)

const statements = (first: number, second: number) => [
  { days: first, dailyFee: 1 },
  { days: second, dailyFee: 8 },
];
const fullYear = household({
  filingUnit: { dependents: [child("child-1", 14)], nmPitRc: { qualifyingCare: { "child-1": statements(300, 10) } } },
});
const withDays = (first: number, second: number) => (after: UsScenario) => {
  after.filingUnit.nmPitRc = { qualifyingCare: { "child-1": statements(first, second) } };
};

test("300 + 10 days become 100 + 20 in either order ($176)", () => {
  for (const order of [
    [1, 0],
    [0, 1],
  ]) {
    const page = new Page(fullYear);
    const rows = page.rows(nmRows("child-1"));
    for (const i of order) page.enter(`${rows[i]}/days`, ["20", "100"][i]);
    ends(page, fullYear, withDays(20, 100));
    assert.deepEqual(page.open, {});
  }
});

test("an unfinished third row leaves the first row's edit alone ($112, $120)", () => {
  const page = new Page(fullYear);
  const [first] = page.rows(nmRows("child-1"));
  const third = page.addRow(nmRows("child-1"));
  page.enter(`${third}/days`, "5").enter(`${first}/days`, "20");
  ends(page, fullYear, withDays(20, 10));
  page.enter(`${first}/days`, "").enter(`${first}/dailyFee`, "");
  ends(page, fullYear, after => {
    after.filingUnit.nmPitRc = { qualifyingCare: { "child-1": [{ days: 10, dailyFee: 8 }] } };
  });
  assert.equal(page.read(`${third}/days`), "5");
});

// ---- Invalid household or link (rule 2)

test("360 + 10 days are refused, and 355 + 10 count", () => {
  const page = new Page(fullYear);
  const [first] = page.rows(nmRows("child-1"));
  page.enter(`${first}/days`, "360");
  ends(page, fullYear);
  assert.match(page.errors[0], /add up to 370 days and 2026 has 365/);
  ends(page.enter(`${first}/days`, "355"), fullYear, withDays(355, 10));
});

test("a link from before the 365-day limit opens, and only its own days must fit", () => {
  const before = structuredClone(fullYear);
  withDays(360, 10)(before);
  const page = new Page(before).enter(wages, "30000");
  ends(page, before, after => {
    after.filingUnit.adults[0].grossAnnualWages = 30_000;
  });
  const [first] = page.rows(nmRows("child-1"));
  page.enter(`${first}/dailyFee`, "2");
  assert.equal(page.errors.length, 1);
  page.do({ type: "undo", group: page.group(`${first}/days`) }).remove(first);
  assert.deepEqual(page.unit.nmPitRc?.qualifyingCare, { "child-1": [{ days: 10, dailyFee: 8 }] });
});

test("parts above their total wait until the total allows them", () => {
  for (const [home, total, part, answers] of [
    ["US-IN", "annualQualifyingPension", "inPension/military", { annualQualifyingPension: 10_000 }],
    ["US-NE", "annualHealthPremium", "neEligibleHealthPremium", { annualHealthPremium: 10_000 }],
  ] as const) {
    const before = household({ home, filingUnit: { adults: [adult("adult-1", { age: 70, ...answers })] } });
    const page = new Page(before).enter(person("adult-1", part), "12000");
    ends(page, before);
    assert.match(page.errors[0], /cannot exceed/);
    page.enter(person("adult-1", total), "12500");
    assert.deepEqual(page.open, {});
    assert.equal(page.read(person("adult-1", part)), "12000");
    assert.equal(page.read(person("adult-1", total)), "12500");
  }
});

test("four children with 300 fee rows each don't fit in a link", () => {
  const ids = ["child-1", "child-2", "child-3", "child-4"];
  const rows = (count: number) => Array.from({ length: count }, () => ({ days: 1, dailyFee: 12.25 }));
  const claims = (last: number) => Object.fromEntries(ids.map((id, i) => [id, rows(i < 3 ? 300 : last)]));
  const filingUnit = { dependents: ids.map(id => child(id, 5)) };
  let count = 0;
  let page = new Page(household({ filingUnit }));
  for (let step = 128; step >= 1; step /= 2)
    try {
      page = new Page(household({ filingUnit: { ...filingUnit, nmPitRc: { qualifyingCare: claims(count + step) } } }));
      count += step;
    } catch (error) {
      assert.ok(error instanceof RangeError);
    }
  assert.ok(count > 0 && count < 255);
  const before = structuredClone(page.household);
  const row = page.addRow(nmRows("child-4"));
  page.enter(`${row}/days`, "1").enter(`${row}/dailyFee`, "12.25");
  assert.deepEqual(page.household, before);
  assert.deepEqual(page.errors, ["This household is too large for its link. Remove some entries."]);
  // Removing another row makes room, and the waiting one counts.
  page.remove(page.rows(nmRows("child-1"))[0]);
  assert.deepEqual(page.open, {});
  assert.equal(page.rows(nmRows("child-4")).length, count + 1);
});

// ---- Wrong owner (rule 3)

const siblings = household({
  filingUnit: {
    dependents: [child("child-1", 11), child("child-2", 14)],
    dependentCare: { persons: [{ personId: "care-person-1", ageAtCare: 14, netExpenses: 0 }] },
    nmPitRc: {
      custodialYearEndAges: { "care-person-1": 14 },
      qualifyingCare: {
        "child-2": statements(300, 10),
        "care-person-1": [
          { days: 10, dailyFee: 2 },
          { days: 5, dailyFee: 3 },
          { days: 10, dailyFee: 8 },
        ],
      },
    },
  },
});

test("a removed child's unfinished days don't move to another child ($280, $288, $420)", () => {
  for (const edit of [
    (page: Page) => page.enter(`${page.rows(nmRows("child-2"))[0]}/days`, "360"),
    (page: Page) => page.enter(`${page.addRow(nmRows("child-2"))}/days`, "100"),
  ]) {
    const page = edit(new Page(siblings))
      .enter(wages, "")
      .remove("filingUnit/dependents/child-2")
      .enter(wages, "25000");
    ends(page, siblings, after => {
      after.filingUnit.dependents.pop();
      delete after.filingUnit.nmPitRc?.qualifyingCare?.["child-2"];
    });
    assert.deepEqual(page.open, {});
  }
});

test("a child living elsewhere leaves with their statements ($572)", () => {
  const page = new Page(siblings).enter(`${nmRows("care-person-1")}/row-3/days`, "360");
  page.remove(care("care-person-1"));
  ends(page, siblings, after => {
    delete after.filingUnit.dependentCare;
    after.filingUnit.nmPitRc = { qualifyingCare: { "child-2": statements(300, 10) } };
  });
  assert.deepEqual(page.open, {});
  const id = page.add("care");
  assert.notEqual(id, "care-person-1");
  page.enter(care(id, "ageAtCare"), "9").enter(care(id, "netExpenses"), "0");
  assert.equal(page.unit.nmPitRc?.qualifyingCare?.[id], undefined);
});

test("a replacement child starts without the first one's answers ($155, $220)", () => {
  const before = household({
    home: "US-ID",
    filingUnit: {
      dependents: [child("dependent-1", 0, { idFoodMonths: 0, hiPresenceMonths: 2, hiGestationPresence: false })],
    },
  });
  const page = new Page(before).enter(wages, "").remove("filingUnit/dependents/dependent-1");
  const id = page.add("dependent");
  page.enter(person(id, "age"), "6").enter(wages, "25000");
  ends(page, before, after => {
    after.filingUnit.dependents = [child(id, 6, { eitcQualifyingChild: false, childTaxCreditQualifyingChild: false })];
  });
  assert.notEqual(id, "dependent-1");
});

test("a replacement child isn't on the Nebraska certificate, also after a reload ($737)", () => {
  const before = household({
    home: "US-NE",
    filingUnit: { dependents: [child("dependent-1", 5)], neForm7203ReservedAmount: 737 },
  });
  const certificate = "filingUnit/neForm7203CertifiedChildIds";
  const page = new Page(before).enter(`${certificate}/dependent-1`, "yes");
  ends(page, before, after => {
    after.filingUnit.neForm7203CertifiedChildIds = ["dependent-1"];
  });
  page.remove("filingUnit/dependents/dependent-1").reload();
  const id = page.add("dependent");
  page.enter(person(id, "age"), "2");
  assert.notEqual(id, "dependent-1");
  assert.equal(page.read(`${certificate}/${id}`), "no");
  // The certificate still names the child who left, as Form 7203 does.
  assert.deepEqual(page.unit.neForm7203CertifiedChildIds, ["dependent-1"]);
});

test("a replacement spouse isn't certified in Hawaii ($398)", () => {
  const couple = [adult("adult-1"), adult("adult-2", { hiDisability: true })];
  const before = household({
    home: "US-HI",
    tenure: "renter",
    nmCoveredQuarters: { "adult-2": 4 },
    filingUnit: { adults: couple },
  });
  const page = new Page(before).enter(wages, "").do({ type: "setStatus", status: "single" });
  const id = page.addSpouse();
  page.enter(person(id, "grossAnnualWages"), "40000").enter(person(id, "age"), "42").enter(wages, "25000");
  assert.notEqual(id, "adult-2");
  ends(page, before, after => {
    delete after.nmCoveredQuarters;
    after.filingUnit.adults[1] = adult(id, { age: 42, grossAnnualWages: 40_000 });
  });
});

// ---- Old answers came back (rule 3)

const billCases = [
  ["US-MA", "maEligiblePropertyTax", "maComparisonPropertyBill"],
  ["US-RI", "riEligibleTax", "riComparisonPropertyBill"],
  ["US-ME", "meDeferredTax", undefined],
] as const;
for (const [home, amount, compared] of billCases)
  test(`${home} amounts end with their bill, however it goes ($2,890, $715, $2,000)`, () => {
    const field = `filingUnit/${amount}`;
    const atHome = "homeOverrides/annualPropertyBill";
    const owner = (bill?: number, share?: number) =>
      household({
        home,
        ...(bill !== undefined && { homeOverrides: { home, year: 2026, annualPropertyBill: bill } }),
        filingUnit: { adults: [adult("adult-1", { age: 70 })], ...(share !== undefined && { [amount]: share }) },
      });
    const before = owner(3300, 1000);
    const paths: [string, (page: Page) => Page][] = [
      ["replace", page => page],
      ["clear", page => page.enter(atHome, "")],
      ["move", page => page.do({ type: "move", home: "US-FL" }).do({ type: "move", home })],
      ["rent", page => page.do({ type: "setTenure", tenure: "renter" }).do({ type: "setTenure", tenure: "owner" })],
    ];
    for (const [name, leaves] of paths) {
      const page = leaves(new Page(before));
      if (name !== "replace") ends(page, owner());
      ends(page.enter(atHome, "2300"), owner(2300));
    }
    // An amount entered for an estimated bill stays when the bill arrives, and so does one typed with the new bill.
    ends(new Page(before).enter(atHome, "").enter(field, "500").enter(atHome, "2300"), owner(2300, 500));
    ends(new Page(before).type(field, "500").enter(atHome, "2300"), owner(2300, 500));
    // Finishing the same bill again keeps them.
    ends(new Page(before).enter(atHome, "3300"), before);
    if (!compared) return;
    const away = household({ [compared]: 3300, filingUnit: { [amount]: 1000 } });
    ends(new Page(away).enter(compared, "2300"), household({ [compared]: 2300 }));
    ends(new Page(away).enter(compared, ""), household());
    ends(new Page(away).do({ type: "move", home }), household({ home }));
    ends(new Page(away).do({ type: "move", home: "US-TX" }), { ...away, home: "US-TX" });
  });

test("a rejected amount can't bring back the cleared one, or stay as its first digit", () => {
  const before = household({ maComparisonPropertyBill: 3300, filingUnit: { maEligiblePropertyTax: 2300 } });
  const field = "filingUnit/maEligiblePropertyTax";
  const page = new Page(before).enter("maComparisonPropertyBill", "").enter("maComparisonPropertyBill", "4000");
  const after = household({ maComparisonPropertyBill: 4000 });
  ends(page.enter(field, "1,500"), after);
  assert.equal(page.read(field), "1,500");
  ends(page.do({ type: "undo", group: page.group(field) }), after);
  assert.equal(page.read(field), "");
});

test("a box of the old bill can't write to the new one", () => {
  const page = new Page(household({ maComparisonPropertyBill: 3300 }));
  const field = "filingUnit/maEligiblePropertyTax";
  const group = page.group(field);
  page
    .enter("maComparisonPropertyBill", "4000")
    .do({ type: "type", group, field, text: "900" })
    .do({ type: "leave", group });
  ends(page, household({ maComparisonPropertyBill: 4000 }));
  assert.deepEqual(page.open, {});
});

test("care for a removed child doesn't return as another person's ($1,050)", () => {
  const before = household({
    filingUnit: {
      dependents: [child("child-1", 8)],
      dependentCare: { persons: [{ personId: "child-1", ageAtCare: 8, netExpenses: 3000 }] },
    },
  });
  for (const spouse of [false, true]) {
    const page = new Page(before);
    const id = page.addSpouse();
    page.enter(care("child-1", "netExpenses"), "5000").remove("filingUnit/dependents/child-1");
    // A late event from the box that has gone.
    const late = { group: "person/child-1", field: care("child-1", "netExpenses") };
    page.do({ type: "type", ...late, text: "5000" }).do({ type: "leave", group: late.group });
    if (spouse) page.enter(person(id, "grossAnnualWages"), "40000").enter(person(id, "age"), "40");
    else page.do({ type: "setStatus", status: "head-of-household" });
    ends(
      page,
      household({
        filingUnit: { adults: [adult("adult-1"), ...(spouse ? [adult(id, { grossAnnualWages: 40_000 })] : [])] },
      }),
    );
  }
});

const maine = household({
  home: "US-ME",
  filingUnit: {
    dependents: [child("child-1", 8), child("child-2", 8)],
    dependentCare: {
      persons: [
        { personId: "child-1", ageAtCare: 8, netExpenses: 3000 },
        { personId: "child-2", ageAtCare: 8, netExpenses: 3000 },
      ],
    },
  },
});
const star5 = "filingUnit/meCareProviderExpenses/star5";
const reply = (page: Page, total: number, revision = page.state.snapshot.revision) =>
  page.do({
    type: "reply",
    request: { revision, view: "US-ME" },
    view: "US-ME",
    maineCare: { total, possibleQuality: total },
  });

test("Maine's split uses the care total after a child moves out ($3,000 of expenses)", () => {
  const page = reply(new Page(maine), 6000).enter(wages, "");
  const old = page.state.snapshot.revision;
  page.enter(person("child-2", "monthsInHome"), "5").enter(star5, "2500");
  const moved = structuredClone(maine);
  moved.filingUnit.dependents[1].monthsInHome = 5;
  ends(page, moved);
  assert.equal(page.read(star5), "2500");
  reply(page, 6000, old);
  assert.deepEqual(page.household, moved, "the late reply is for the household before the move");
  reply(page, 3000).enter(wages, "25000");
  ends(page, moved, after => {
    after.filingUnit.meCareProviderExpenses = { regular: 500, star5: 2500 };
  });
});

test("a reply for another compared state is late too", () => {
  const page = new Page(maine);
  const { revision } = page.state.snapshot;
  page.do({
    type: "reply",
    request: { revision, view: "US-NH" },
    view: "US-ME",
    maineCare: { total: 1, possibleQuality: 1 },
  });
  assert.equal(page.state.reply, undefined);
});

// ---- Missing became No (rule 4)

test("erased New Mexico days are unanswered, not No (-$5,849)", () => {
  const before = household({ filingUnit: { dependents: [child("child-1", 14)] } });
  const page = new Page(before);
  const row = page.addRow(nmRows("child-1"));
  page.type(`${row}/days`, "5").enter(`${row}/days`, "");
  ends(page, before);
  assert.deepEqual(page.open, {});
  const [first, second] = page.reload(new Page(fullYear).link).rows(nmRows("child-1"));
  page.enter(`${first}/days`, "").enter(`${first}/dailyFee`, "").remove(second);
  ends(page, before);
  const choice = "filingUnit/nmPitRc/qualifyingCare";
  ends(page.enter(choice, "none"), before, after => {
    after.filingUnit.nmPitRc = { qualifyingCare: {} };
  });
  assert.equal(page.read(choice), "none");
});

test("No qualifying days drops the refused rows ($288)", () => {
  const page = new Page(fullYear);
  const [first] = page.rows(nmRows("child-1"));
  page.enter(`${first}/days`, "360").type(`${page.addRow(nmRows("child-1"))}/days`, "4");
  page.enter("filingUnit/nmPitRc/qualifyingCare", "none");
  ends(page, fullYear, after => {
    after.filingUnit.nmPitRc = { qualifyingCare: {} };
  });
  assert.deepEqual(page.open, {});
});

// ---- Lost when the page changed (rule 5)

test("finished entries outlast an unfinished box, a move and a change of view ($1,000, $288, $863)", () => {
  const before = household({ home: "US-CA", tenure: "renter" });
  const page = new Page(before).enter(wages, "").enter("filingUnit/caRenterEligible", "no");
  page.enter(person("adult-1", "vaDisabilityIncome"), "15000");
  page.do({ type: "move", home: "US-TX" }).enter(wages, "50000").do({ type: "move", home: "US-CA" });
  ends(page, before, after => {
    after.filingUnit.caRenterEligible = false;
    Object.assign(after.filingUnit.adults[0], { grossAnnualWages: 50_000, vaDisabilityIncome: 15_000 });
  });
});

test("changing the view leaves every entry alone", () => {
  const page = new Page(nmBill).type(bill, "2300");
  const { revision } = page.state.snapshot;
  const before = structuredClone(page.state);
  page.do({ type: "reply", request: { revision, view: "West" }, view: "Midwest" });
  assert.deepEqual(page.state, before);
});

test("an unfinished DC lease goes with the move", () => {
  const before = household({ home: "US-DC", tenure: "renter" });
  const lease = (key: string) => `homeOverrides/dcScheduleH/${key}`;
  const page = new Page(before).enter(lease("finalDcRentalMonths"), "12").enter(lease("priorDcOwnerMonths"), "1");
  assert.deepEqual(page.errors, ["DC housing months exceed the year."]);
  ends(page.do({ type: "move", home: "US-VA" }), { ...before, home: "US-VA" });
  assert.deepEqual(page.open, {});
});

test("DC's payer split counts as one answer and ends with a payer", () => {
  const before = household({
    home: "US-DC",
    tenure: "renter",
    filingUnit: { adults: [adult("adult-1"), adult("adult-2")] },
  });
  const split = "homeOverrides/dcScheduleH";
  const page = new Page(before);
  page.type(`${split}/eligibleClaimantIds/adult-1`, "yes").type(`${split}/eligibleClaimantIds/adult-2`, "yes");
  page.type(`${split}/rentShare/id`, "adult-2").enter(`${split}/rentShare/monthly`, "");
  ends(page, before);
  page.enter(`${split}/rentShare/monthly`, "700");
  ends(page, before, after => {
    const dcScheduleH = { eligibleClaimantIds: ["adult-1", "adult-2"], rentShare: { id: "adult-2", monthly: 700 } };
    after.homeOverrides = { home: "US-DC", year: 2026, dcScheduleH };
  });
  page.do({ type: "setStatus", status: "single" });
  assert.deepEqual(page.household.homeOverrides?.dcScheduleH, { eligibleClaimantIds: ["adult-1"] });
});

// ---- Rewritten (rule 6)

const texas = (age: number, ageAtCare: number) =>
  household({
    home: "US-TX",
    filingUnit: {
      dependents: [child("child-1", age)],
      dependentCare: { persons: [{ personId: "child-1", ageAtCare, netExpenses: 3000 }] },
    },
  });

test("age 13, 14, 13 leaves the age during care at 12 ($1,050)", () => {
  const age = person("child-1", "age");
  const page = new Page(texas(13, 12)).enter(wages, "").enter(age, "14");
  ends(page, texas(13, 12));
  assert.ok(page.errors.includes("Age during care must agree with year-end age."));
  ends(page.enter(age, "13").enter(wages, "25000"), texas(13, 12));
  assert.deepEqual(page.open, {});
});

test("a refused age during care of 11.5 isn't replaced ($1,050)", () => {
  const page = new Page(texas(12, 12))
    .enter(care("child-1", "ageAtCare"), "11.5")
    .enter(person("child-1", "age"), "13");
  ends(page, texas(12, 12));
  assert.deepEqual(page.errors, ["Enter a whole number."]);
  assert.equal(page.read(care("child-1", "ageAtCare")), "11.5");
  ends(page.enter(care("child-1", "ageAtCare"), "12"), texas(13, 12));
});

test("Maine's split outlasts a change that is undone ($210, $262)", () => {
  const before = structuredClone(maine);
  before.filingUnit.meCareProviderExpenses = { regular: 0, star5: 6000 };
  const page = new Page(before).enter(wages, "").enter(person("child-2", "monthsInHome"), "5");
  page.enter(person("child-2", "monthsInHome"), "12").enter(wages, "25000");
  ends(page, before);
});

test("a care bill and Maine's split can change together ($210)", () => {
  const before = structuredClone(maine);
  before.filingUnit.meCareProviderExpenses = { regular: 6000, star5: 0 };
  const page = reply(new Page(before), 6000).enter(care("child-1", "netExpenses"), "2000").enter(star5, "4000");
  reply(page, 5000);
  ends(page, before, after => {
    const claim = after.filingUnit.dependentCare;
    if (claim) claim.persons[0].netExpenses = 2000;
    after.filingUnit.meCareProviderExpenses = { regular: 1000, star5: 4000 };
  });
});

test("ages of a child living elsewhere wait for each other ($480)", () => {
  const before = household({
    filingUnit: {
      dependentCare: { persons: [{ personId: "care-person-1", ageAtCare: 9, netExpenses: 0 }] },
      nmPitRc: { qualifyingCare: { "care-person-1": [{ days: 150, dailyFee: 8 }] } },
    },
  });
  const page = new Page(before).enter(care("care-person-1", "netExpenses"), "");
  page.enter("filingUnit/nmPitRc/custodialYearEndAges/care-person-1", "11");
  page.enter(care("care-person-1", "ageAtCare"), "11");
  ends(page, before);
  ends(page.enter(care("care-person-1", "netExpenses"), "0"), before, after => {
    const { dependentCare, nmPitRc } = after.filingUnit;
    if (dependentCare) dependentCare.persons[0].ageAtCare = 11;
    if (nmPitRc) nmPitRc.custodialYearEndAges = { "care-person-1": 11 };
  });
});

// ---- Lost on reload (rule 7)

test("a finished second child counts while the first has no age, and both outlast a reload", () => {
  const page = new Page(nmBill);
  const first = page.add("dependent");
  const second = page.add("dependent");
  page.enter(person(first, "monthsInHome"), "7").enter(person(second, "age"), "6");
  const starting = { eitcQualifyingChild: false, childTaxCreditQualifyingChild: false };
  const edit = (after: UsScenario) => {
    after.filingUnit.dependents = [child(second, 6, starting)];
  };
  ends(page, nmBill, edit);
  page.reload().enter(person(first, "age"), "4");
  ends(page, nmBill, after => {
    edit(after);
    after.filingUnit.dependents.push(child(first, 4, { ...starting, monthsInHome: 7 }));
  });
});

test("wages and a bill finished beside a new child are saved together ($7,691, $10,086)", () => {
  const page = new Page(nmBill);
  const id = page.add("dependent");
  page.leave(person(id, "age")).enter(wages, "50000").enter(bill, "2300").reload();
  ends(page, nmBill, after => {
    after.nmComparisonPropertyBill = 2300;
    after.filingUnit.adults[0].grossAnnualWages = 50_000;
  });
  assert.deepEqual(Object.keys(page.open), [`person/${id}`]);
});

// ---- Typed taken for assumed (rule 8)

test("a typed age during care stays when the year-end age changes, also after a reload ($210)", () => {
  const before = household({ home: "US-AR", filingUnit: { dependents: [child("child-1", 5)] } });
  for (const typed of [false, true]) {
    const page = new Page(before).do({ type: "add", what: "care", person: "child-1" });
    page.enter(care("child-1", "netExpenses"), "3000");
    assert.equal(page.read(care("child-1", "ageAtCare")), "5");
    if (typed) page.enter(care("child-1", "ageAtCare"), "5");
    // Both the reload and the link must remember which it was.
    for (const again of [page, new Page({ hash: page.link })]) {
      again.reload().enter(person("child-1", "age"), "6");
      ends(again, before, after => {
        after.filingUnit.dependents[0].age = 6;
        const statement = { personId: "child-1", ageAtCare: typed ? 5 : 6, netExpenses: 3000 };
        after.filingUnit.dependentCare = { persons: [statement] };
      });
    }
  }
});

test("a link without the list treats its ages as typed", () => {
  const page = new Page(texas(12, 12)).enter(person("child-1", "age"), "13");
  ends(page, texas(13, 12));
});

// ---- Found by the random test

test("somebody who was added stays unfinished while every box is blank", () => {
  const page = new Page(nmBill);
  const spouse = page.addSpouse();
  page.enter(person(spouse, "eligibleSsn"), "");
  const other = page.add("care");
  page.leave(care(other, "netExpenses"));
  ends(page, nmBill);
  assert.deepEqual(page.errors, ["Finish this entry.", "Finish this entry."]);
});

test("an unfinished comparison bill ends when the owner starts renting", () => {
  const page = new Page(household()).type(bill, "2300");
  const group = page.group(bill);
  page.do({ type: "setTenure", tenure: "renter" }).do({ type: "type", group, field: bill, text: "13" });
  page.do({ type: "leave", group });
  ends(page, household({ tenure: "renter" }));
  assert.deepEqual(page.open, {});
});
