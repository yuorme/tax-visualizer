import assert from "node:assert/strict";
import test from "node:test";
import { usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Box } from "../../../src/us/ui/answers/store.ts";
import { table } from "../../../src/us/ui/answers/table.ts";
import { openedScenario } from "../../../src/us/ui/wages/draft.ts";
import { leaves } from "./contract.ts";
import { adult, care, child, ends, household, Page, person } from "./page.ts";

// One test for each finding of the two reviews of #1197, in their order. `A3` is finding 3 of arm A.

const wages = person("adult-1", "grossAnnualWages");
const pension = person("adult-1", "annualQualifyingPension");
const homeBill = "homeOverrides/annualPropertyBill";
type Home = UsScenario["home"];
type Overrides = Partial<NonNullable<UsScenario["homeOverrides"]>>;
type Adult = Parameters<typeof adult>[1];
/** A home with these answers about it. */
const at = (home: Home, answers: Overrides) => ({ home, homeOverrides: { home, year: 2026 as const, ...answers } });
const single = (answers: Adult) => ({ adults: [adult("adult-1", answers)] });
const couple = [adult("adult-1"), adult("adult-2")];
const tenure = (to: UsScenario["tenure"]) => ({ type: "setTenure", tenure: to }) as const;
const goSingle = { type: "setStatus", status: "single" } as const;
const isSingle = (after: UsScenario) => {
  after.filingUnit.adults.pop();
  after.filingUnit.filingStatus = "single";
};
const claim = {
  dependents: [child("dependent-2", 7)],
  dependentCare: { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses: 3000 }] },
};
const withCare = household({ home: "US-TX", filingUnit: claim });
/** Add a spouse and fill in their boxes. */
function join(page: Page) {
  const spouse = page.addSpouse();
  page.type(person(spouse, "grossAnnualWages"), "25000").enter(person(spouse, "age"), "40");
  return spouse;
}

// ---- Arm A

test("A2: a box of a removed care statement can't write to the next one", () => {
  const page = new Page(withCare);
  const old = page.box(care("dependent-2", "netExpenses"));
  page.remove(care("dependent-2")).do({ type: "add", what: "care", person: "dependent-2" });
  page.enter(care("dependent-2", "netExpenses"), "80").late(old, "3000");
  ends(page, withCare, after => {
    after.filingUnit.dependentCare = { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses: 80 }] };
  });
});

test("A2: leaving a box that has gone doesn't count the half of an age", () => {
  const page = new Page(withCare);
  const old = page.box(care("dependent-2", "netExpenses"));
  page.remove(care("dependent-2")).type(person("dependent-2", "age"), "1").late(old, "3000");
  ends(page, withCare, after => {
    delete after.filingUnit.dependentCare;
  });
  assert.deepEqual(page.errors, [""]);
  assert.equal(page.read(person("dependent-2", "age")), "1");
});

test("A2: a box of the last household can't write to the adult-1 of another link", () => {
  const other = household({ filingUnit: single({ grossAnnualWages: 60_000 }) });
  const page = new Page(household());
  const old = page.box(wages);
  ends(page.openLink(new Page(other).link).late(old, "9"), other);
});

test("A2: a DC claimant who has left isn't saved", () => {
  const before = household({ home: "US-DC", tenure: "renter", filingUnit: { adults: couple } });
  const claimant = "homeOverrides/dcScheduleH/claimantId";
  const page = new Page(before).type(claimant, "adult-2").do(goSingle);
  assert.deepEqual(page.open, {});
  ends(page.leave(claimant), before, isSingle);
});

test("A3: a share typed before its bill was cleared goes with that bill, and a later one stays", () => {
  const before = household(at("US-MA", { annualPropertyBill: 3300 }));
  const share = "filingUnit/maEligiblePropertyTax";
  const page = new Page(before).type(share, "0").type(homeBill, "").leave(homeBill).enter(homeBill, "5100");
  const now = { home: "US-MA" as const, year: 2026 as const, annualPropertyBill: 5100 };
  ends(page, before, after => {
    after.homeOverrides = now;
  });
  const later = new Page(before).type(share, "0").type(homeBill, "").type(homeBill, "5100").enter(share, "500");
  ends(later, before, after => {
    after.homeOverrides = now;
    after.filingUnit.maEligiblePropertyTax = 500;
  });
});

test("A3: another pension isn't a railroad pension because the last one was", () => {
  const filingUnit = single({ annualQualifyingPension: 25_000, caPension: "railroad" });
  const before = household({ home: "US-CA", filingUnit });
  ends(new Page(before).enter(pension, "").enter(pension, "35000"), before, after => {
    after.filingUnit.adults = [adult("adult-1", { annualQualifyingPension: 35_000 })];
  });
});

const caRenter = household({ home: "US-CA", tenure: "renter", filingUnit: { caRenterEligible: true } });
test("A3, B2: California's renter answer is for this rental", () => {
  ends(new Page(caRenter).do(tenure("owner")).do(tenure("renter")), caRenter, after => {
    delete after.filingUnit.caRenterEligible;
  });
});

test("A4: clearing the Nebraska certificate leaves it unanswered, not No", () => {
  const before = household({ home: "US-NE", filingUnit: { dependents: [child("dependent-2", 4)] } });
  const certificate = "filingUnit/neForm7203CertifiedChildIds/dependent-2";
  const page = new Page(before).enter(certificate, "no");
  assert.deepEqual(page.unit.neForm7203CertifiedChildIds, []);
  ends(page.clear(certificate), before);
  assert.equal(page.read(certificate), "");
});

test("A4: an id that anything names is never given out, however long it is", () => {
  const before = household({
    home: "US-NE",
    filingUnit: {
      dependents: [child("dependent-1000000000", 4)],
      neForm7203CertifiedChildIds: ["dependent-1000000000", "dependent-999999999"],
    },
  });
  const page = new Page(before);
  const added = page.add("dependent");
  assert.ok(!JSON.stringify(before).includes(`"${added}"`));
  ends(page.enter(person(added, "age"), "3"), before, after => {
    const { ...replacement } = child(added, 3, { eitcQualifyingChild: false, childTaxCreditQualifyingChild: false });
    after.filingUnit.dependents.push(replacement);
  });
});

test("A5: Indiana's portion of a pension in cents opens from both older formats and takes edits", () => {
  const before = household({
    home: "US-IN",
    filingUnit: single({ annualQualifyingPension: 1000.4, inPension: { military: 1000.4 } }),
  });
  for (const stored of [{ hash: usScenarioHash(before) }, { device: JSON.stringify(before) }]) {
    const page = new Page(stored);
    // Whole dollars would put the portion above the pension, so the page keeps the cents.
    assert.deepEqual(page.household, before);
    ends(page.enter(wages, "30000"), before, after => {
      after.filingUnit.adults[0].grossAnnualWages = 30_000;
    });
  }
});

/** Reload a tab whose saved copy was changed on the way. */
function damaged(page: Page, damage: (tab: ReturnType<Page["saved"]>) => void) {
  const tab = page.saved();
  damage(tab);
  return new Page({ tab: JSON.stringify(tab) });
}
test("A5, B minor: a damaged save opens without its unfinished entries", () => {
  const typed = () => new Page(household()).type(wages, "5");
  const group = "person/adult-1";
  const cases: [string, Parameters<typeof damaged>[1]][] = [
    [
      "a box of another group",
      ({ drafts }) => Object.assign(drafts.open[group].text, { [care("x", "netExpenses")]: "5" }),
    ],
    ["a typed box without text", ({ drafts }) => drafts.open[group].touched.push(person("adult-1", "age"))],
    ["a box that doesn't exist", ({ drafts }) => Object.assign(drafts.open[group].text, { "filingUnit/nothing": "5" })],
    ["no boxes", ({ drafts }) => Object.assign(drafts.open[group], { text: {}, touched: [] })],
    ["another version", ({ drafts }) => Object.assign(drafts, { revision: "other-1" })],
  ];
  for (const [name, damage] of cases) {
    const page = damaged(typed(), damage);
    assert.deepEqual(page.open, {}, name);
    assert.match(page.state.notice, /dropped/, name);
    ends(page.enter(wages, "30000"), household(), after => {
      after.filingUnit.adults[0].grossAnnualWages = 30_000;
    });
  }
});

test("A5: a counter that is too low doesn't give out an unfinished child's id", () => {
  const page = new Page(household());
  const first = page.add("dependent");
  const after = damaged(page, ({ snapshot, drafts }) => {
    snapshot.nextId = 1;
    drafts.nextId = 1;
  });
  assert.equal(Object.keys(after.open).length, 1);
  assert.notEqual(after.add("dependent"), first);
});

test("B minor: a save with an unknown starting value still takes answers", () => {
  const page = damaged(new Page(household()), ({ snapshot }) => snapshot.assumed.push("filingUnit/nothing", wages));
  assert.deepEqual(page.state.snapshot.assumed, [wages]);
  ends(page.enter(wages, "30000"), household(), after => {
    after.filingUnit.adults[0].grossAnnualWages = 30_000;
  });
});

test("A, other checks: taxable Social Security above the page's limit waits, also when it's tried again", () => {
  const before = household({ filingUnit: single({ age: 70 }) });
  const [gross, taxable] = ["gross", "taxable"].map(key => person("adult-1", `socialSecurityBenefits/${key}`));
  const page = new Page(before);
  const reply = (rate: number) => {
    const request = { revision: page.state.snapshot.revision, view: "US-ME" };
    page.do({ type: "reply", request, view: "US-ME", limits: { socialSecurityMaxTaxableRate: rate } });
  };
  reply(0.85);
  ends(page.type(gross, "10000").enter(taxable, "10000"), before);
  // The reload forgot the limit, as the page does until it calculates again.
  reply(0.85);
  assert.deepEqual(page.household, before);
  assert.match(page.errors[0], /^Taxable Social Security benefits cannot exceed 85% of gross benefits \(\$8,500\.00\)/);
  ends(page.enter(taxable, "8500"), before, after => {
    after.filingUnit.adults[0].socialSecurityBenefits = { gross: 10_000, taxable: 8500 };
  });
});

// ---- Arm B

test("B2: California's renter answer is for this filing status", () => {
  const page = new Page(caRenter);
  const spouse = join(page);
  ends(page, caRenter, after => {
    delete after.filingUnit.caRenterEligible;
    after.filingUnit.adults.push(adult(spouse));
    after.filingUnit.filingStatus = "married-filing-jointly";
  });
});

const exempt: [Home, Adult][] = [
  ["US-NY", { nyPension: "ordinary", nyExemptPension: 20_000 }],
  ["US-KY", { kyExemptPension: 500 }],
  ["US-HI", { hiExemptPension: 500 }],
  ["US-OH", { ohRetirementIncome: 500 }],
  ["US-DC", { dcGovernmentSurvivorBenefits: 500 }],
  ["US-ID", { idPension: "railroad", idRailroadNet: 500 }],
];
test("B3: a pension can be cleared, and what was said about it goes with it", () => {
  for (const [home, answers] of exempt) {
    const adults = (more: Adult) => single({ age: 67, ...more });
    const before = household({ home, filingUnit: adults({ annualQualifyingPension: 20_000, ...answers }) });
    const page = new Page(before).clear(pension);
    ends(page, before, after => {
      after.filingUnit.adults = adults({}).adults;
    });
    ends(page.enter(pension, "60000"), before, after => {
      after.filingUnit.adults = adults({ annualQualifyingPension: 60_000 }).adults;
    });
  }
});

test("B3: another amount is another pension in New York, Kansas and Indiana", () => {
  const cases: [Home, Adult][] = [
    ["US-NY", { nyPension: "ordinary", nyExemptPension: 20_000 }],
    ["US-KS", { ksPension: "public" }],
    ["US-IN", { inPension: { military: 500 } }],
  ];
  for (const [home, answers] of cases) {
    const before = household({ home, filingUnit: single({ annualQualifyingPension: 20_000, ...answers }) });
    ends(new Page(before).enter(pension, "60000"), before, after => {
      after.filingUnit.adults = [adult("adult-1", { annualQualifyingPension: 60_000 })];
    });
  }
});

test("B4: older Pennsylvania and New Hampshire answers outlast the first edit", () => {
  const pa1000 = { claimantAge: 70, qualifyingPropertyTaxPaid: 900 };
  const pa = household(at("US-PA", { annualPropertyBill: 3000, pa1000 }));
  const moved = new Page(pa);
  ends(
    moved.enter("pa1000/householdIncomeLine13", "9000"),
    household(at("US-PA", { annualPropertyBill: 3000 })),
    after => {
      after.pa1000 = { ...pa1000, householdIncomeLine13: 9000 };
    },
  );
  const parcel = {
    assessedValueAfterExemptions: 200_000,
    qualifyingHomesteadPercent: 100,
    equalizationRatio: 0.851,
    stateEducationTaxPerThousand: 1.5,
  };
  const nh = household(at("US-NH", { annualPropertyBill: 3000, nhHomesteadRelief: parcel }));
  const page = new Page(nh).enter("nhHomesteadRelief/qualifyingHomesteadPercent", "90");
  ends(page, household(at("US-NH", { annualPropertyBill: 3000 })), after => {
    after.nhHomesteadRelief = { ...parcel, qualifyingHomesteadPercent: 90 };
  });
});

test("an older answer about both veterans goes to each of them, or to the only one", () => {
  for (const [adults, isVeteran] of [
    [couple, false],
    [[adult("adult-1")], true],
  ] as const) {
    const before = household({ home: "US-VT", filingUnit: { adults: [...adults], vtVeteran: isVeteran } });
    ends(
      new Page(before).enter(wages, "30000"),
      household({ home: "US-VT", filingUnit: { adults: [...adults] } }),
      after => {
        for (const one of after.filingUnit.adults) one.vtVeteran = isVeteran;
        after.filingUnit.adults[0].grossAnnualWages = 30_000;
      },
    );
  }
});

test("Kansas's older receipt moves to the shared answer when its bill goes", () => {
  const before = household(at("US-KS", { annualPropertyBill: 3300, ksHomestead: { federalEitcReceived: 800 } }));
  ends(new Page(before), before);
  ends(new Page(before).clear(homeBill), before, after => {
    delete after.homeOverrides;
    after.filingUnit.ksFederalEitcReceived = 800;
  });
});

test("B5: a Nebraska link in cents opens as the page opens it, and takes edits and moves", () => {
  const answers = { annualHealthPremium: 1200.25, neRetiredPublicSafety: true, neEligibleHealthPremium: 1200.25 };
  const before = household({ home: "US-NE", filingUnit: single(answers) });
  assert.deepEqual(openedScenario(before), before);
  const page = new Page({ hash: usScenarioHash(before) });
  ends(page, before);
  ends(page.enter(wages, "30000").do({ type: "move", home: "US-TX" }), before, after => {
    after.filingUnit.adults[0].grossAnnualWages = 30_000;
    after.home = "US-TX";
  });
});

test("B6: Pennsylvania's line 14 is for this bill", () => {
  const before = household({
    ...at("US-PA", { annualPropertyBill: 300 }),
    pa1000: { claimantAge: 70, qualifyingPropertyTaxPaid: 300 },
  });
  const isGone = (after: UsScenario) => {
    after.pa1000 = { claimantAge: 70 };
  };
  ends(new Page(before).enter(homeBill, "2300"), before, after => {
    isGone(after);
    after.homeOverrides = { home: "US-PA", year: 2026, annualPropertyBill: 2300 };
  });
  const away = new Page(before).do({ type: "move", home: "US-TX" }).do({ type: "move", home: "US-PA" });
  ends(away, before, after => {
    isGone(after);
    delete after.homeOverrides;
  });
});

test("B, should fix: an unfinished entry can't name somebody who left", () => {
  const before = household({ home: "US-DC", tenure: "renter", filingUnit: { adults: couple } });
  const insured = "filingUnit/ohMedicalPremiums/longTermCareInsuredId";
  ends(new Page(before).type(insured, "adult-2").do(goSingle), before, isSingle);
  const page = new Page(before).type(insured, "adult-2").do(goSingle);
  assert.deepEqual(page.open, {});
  join(page);
  assert.equal(page.unit.ohMedicalPremiums, undefined);
});

test("B, should fix: an unfinished month of deemed earnings doesn't wait for the next spouse", () => {
  const months = "filingUnit/dependentCare/deemedEarningsMonths";
  for (const worker of ["adult-1", "adult-2"]) {
    const page = new Page(household({ home: "US-TX", filingUnit: { ...claim, adults: couple } }));
    const row = page.addRow(months);
    page.type(`${row}/workerId`, worker).enter(`${row}/month`, "13");
    assert.equal(page.errors.length, 1);
    page.do(goSingle);
    assert.deepEqual(page.open, {});
    join(page);
    assert.equal(page.unit.dependentCare?.deemedEarningsMonths, undefined);
  }
});

test("B, should fix: a late Missouri pension after a move doesn't block that adult's wages", () => {
  const before = household({ home: "US-MO", filingUnit: single({ annualQualifyingPension: 9000 }) });
  const page = new Page(before);
  const old: Box = page.box("homeOverrides/moPensions/adult-1/public");
  page.do({ type: "move", home: "US-KS" }).late(old, "500");
  assert.deepEqual(page.open, {});
  ends(page.enter(wages, "30000"), before, after => {
    after.home = "US-KS";
    after.filingUnit.adults[0].grossAnnualWages = 30_000;
  });
});

test("B, should fix: a part and then an answer for the whole don't stick", () => {
  const before = household({ home: "US-IN", filingUnit: single({ annualQualifyingPension: 9000 }) });
  const page = new Page(before).type(wages, "").type(person("adult-1", "inPension/military"), "500");
  page.enter(person("adult-1", "inPension"), "unclassified");
  assert.equal(page.errors.length, 1);
  ends(page.enter(wages, "30000"), before, after => {
    Object.assign(after.filingUnit.adults[0], { grossAnnualWages: 30_000, inPension: "unclassified" });
  });
});

test("a filed certificate still names a child who left, and nothing unfinished does", () => {
  const before = household({
    home: "US-NE",
    filingUnit: { dependents: [child("dependent-2", 4)], neForm7203CertifiedChildIds: ["dependent-2"] },
  });
  const certificate = "filingUnit/neForm7203CertifiedChildIds/dependent-2";
  const page = new Page(before).type(certificate, "no").remove("filingUnit/dependents/dependent-2");
  assert.deepEqual(page.open, {});
  ends(page, before, after => {
    after.filingUnit.dependents = [];
  });
});

test("a launch example's pension class goes back to unknown, not to blank", () => {
  const filingUnit = single({ age: 70, annualQualifyingPension: 9000, vaPension: "ordinary" });
  const before = household({ home: "US-VA", seniorResidence: "launch-2026", filingUnit });
  ends(new Page(before).clear(person("adult-1", "vaPension")), before, after => {
    after.filingUnit.adults[0].vaPension = "unclassified";
  });
});

// Four that the wider random test found.
test("a refused answer for the whole isn't lost when a part is left blank after it", () => {
  const before = household({ home: "US-IN", filingUnit: single({}) });
  const whole = person("adult-1", "inPension");
  const page = new Page(before).enter(whole, "unclassified").enter(`${whole}/survivor`, "");
  assert.equal(page.open["person/adult-1"].text[whole], "unclassified");
  assert.equal(page.errors.length, 1);
  ends(page, before);
});

test("an entry refused because of a care claim outlasts a change to that claim", () => {
  const page = new Page(withCare).do({ type: "move", home: "US-PA" });
  const before = page.household;
  const limit = "filingUnit/paScheduleDC/earnedIncomeLimit";
  page.enter(limit, "500").enter(care("dependent-2", "netExpenses"), "3300");
  assert.equal(page.read(limit), "500");
  assert.equal(page.errors.length, 1);
  ends(page, before, after => {
    after.filingUnit.dependentCare = { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses: 3300 }] };
  });
});

test("a payment doesn't outlast the undone statement it waited for", () => {
  const before = household({ home: "US-DC", filingUnit: { dependents: [child("dependent-2", 7)] } });
  const page = new Page(before).do({ type: "add", what: "care", person: "dependent-2" });
  page.type(`${page.addRow(care("dependent-2", "netExpenses"))}/amountPaid`, "500");
  page.undo(care("dependent-2", "netExpenses"));
  assert.deepEqual(page.open, {});
  ends(page, before);
});

test("the last payment of a care statement goes only with the statement", () => {
  const payment = { qualifiedDcFacility: true, serviceMonth: 2, amountPaid: 500 };
  const persons = [{ personId: "dependent-2", ageAtCare: 7, netExpenses: [payment] }];
  const filingUnit = { dependents: [child("dependent-2", 7)], dependentCare: { persons } };
  const before = household({ home: "US-DC", filingUnit });
  const page = new Page(before);
  page.remove(page.rows(care("dependent-2", "netExpenses"))[0]);
  assert.notEqual(page.state.notice, "");
  ends(page, before);
  ends(page.remove(care("dependent-2")), before, after => {
    delete after.filingUnit.dependentCare;
  });
});

// ---- Round 2

/** Send every event that a box can send, one at a time. None of them may change anything. */
function isGone(page: Page, name: string, box: Box) {
  const { state } = page;
  const events = ["leave", "undo", "clear", "remove"] as const;
  for (const type of events) assert.equal(page.do({ type, box }).state, state, `${name}: ${type}`);
  assert.equal(page.do({ type: "type", box, text: "500" }).state, state, `${name}: type`);
  assert.equal(page.do({ type: "add", what: "row", box }).state, state, `${name}: add a row`);
}

test("R1: a late class of the last pension doesn't exempt the next one", () => {
  const filingUnit = single({ age: 68, grossAnnualWages: 31_000, annualQualifyingPension: 17_000 });
  const before = household({ home: "US-NY", tenure: "renter", filingUnit });
  const kind = person("adult-1", "nyPension");
  const page = new Page(before).enter(kind, "exempt");
  const old = page.box(kind);
  page.clear(pension).type(pension, "54000").type(kind, "ordinary").leave(kind);
  isGone(page, "class", old);
  ends(page, before, after => {
    Object.assign(after.filingUnit.adults[0], { annualQualifyingPension: 54_000, nyPension: "ordinary" });
  });
});

const split = "homeOverrides/dcScheduleH";
const payer = (id: string) => `${split}/eligibleClaimantIds/${id}`;
const lease = (monthly?: number) => ({
  finalDcRentalMonths: 12,
  eligibleClaimantIds: ["adult-1", "adult-2"],
  ...(monthly && { rentShare: { id: "adult-1", monthly } }),
});
const dcRent = (monthly?: number) =>
  household({
    ...at("US-DC", { dcScheduleH: lease(monthly) }),
    tenure: "renter",
    housingSubsidyStatus: "unsubsidized",
    household: { monthlyQualifyingRent: 1400 },
    filingUnit: { adults: couple },
  });
test("R1: a late share of the rent isn't for the next two payers", () => {
  const page = new Page(dcRent(1250));
  const old = page.box(`${split}/rentShare/monthly`);
  page.enter(payer("adult-2"), "no").enter(payer("adult-2"), "yes");
  // `ends` would reload the page, and no box outlives that.
  assert.deepEqual(page.household, dcRent());
  page.type(`${split}/rentShare/id`, "adult-1").enter(`${split}/rentShare/monthly`, "700");
  isGone(page, "share", old);
  ends(page, dcRent(700));
});

test("R1: no event reaches what has replaced its owner", () => {
  const nm = "filingUnit/nmPitRc/qualifyingCare/dependent-2";
  const payment = { qualifiedDcFacility: true, serviceMonth: 2, amountPaid: 500 };
  const cases: [name: string, before: UsScenario, field: string | ((page: Page) => string), (page: Page) => Page][] = [
    ["person", withCare, "filingUnit/dependents/dependent-2", page => page.remove("filingUnit/dependents/dependent-2")],
    [
      "statement",
      withCare,
      care("dependent-2", "netExpenses"),
      page => page.remove(care("dependent-2")).do({ type: "add", what: "care", person: "dependent-2" }),
    ],
    [
      "payment",
      household({
        home: "US-DC",
        filingUnit: {
          ...claim,
          dependentCare: { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses: [payment] }] },
        },
      }),
      page => page.rows(care("dependent-2", "netExpenses"))[0],
      page => page.remove(care("dependent-2")).do({ type: "add", what: "care", person: "dependent-2" }),
    ],
    [
      "row",
      household({
        filingUnit: { ...claim, nmPitRc: { qualifyingCare: { "dependent-2": [{ days: 1, dailyFee: 2 }] } } },
      }),
      page => `${page.rows(nm)[0]}/days`,
      page => page.remove(page.rows(nm)[0]),
    ],
    [
      "bill",
      household(at("US-MA", { annualPropertyBill: 3300 })),
      "filingUnit/maEligiblePropertyTax",
      page => page.enter(homeBill, "4000"),
    ],
    [
      "pension",
      household({ home: "US-VA", filingUnit: single({ annualQualifyingPension: 9000 }) }),
      person("adult-1", "vaPension"),
      page => page.enter(pension, "12000").enter(pension, "9000"),
    ],
    [
      "pension that has gone",
      household({ home: "US-CA", filingUnit: single({ annualQualifyingPension: 9000 }) }),
      person("adult-1", "caPension"),
      page => page.clear(pension).enter(pension, "9000"),
    ],
    [
      "class",
      household({ home: "US-NY", filingUnit: single({ annualQualifyingPension: 9000, nyPension: "ordinary" }) }),
      person("adult-1", "nyExemptPension"),
      page => page.enter(person("adult-1", "nyPension"), "exempt").enter(person("adult-1", "nyPension"), "ordinary"),
    ],
    [
      "claimant",
      dcRent(),
      `${split}/claimantId`,
      page => {
        page.do(goSingle);
        join(page);
        return page;
      },
    ],
    [
      "subsidy",
      household({ ...at("US-DC", { dcScheduleH: { annualRentalSupplement: 500 } }), tenure: "renter" }),
      `${split}/annualRentalSupplement`,
      page => page.enter("housingSubsidyStatus", "unsubsidized").enter("housingSubsidyStatus", "subsidized"),
    ],
    [
      "home",
      household({ home: "US-OH" }),
      "homeOverrides/ohMunicipalRatePercent",
      page => page.do({ type: "move", home: "US-TX" }).do({ type: "move", home: "US-OH" }),
    ],
    ["tenure", caRenter, "filingUnit/caRenterEligible", page => page.do(tenure("owner")).do(tenure("renter"))],
    ["household", withCare, wages, page => page.openLink(new Page(household()).link).openLink(new Page(withCare).link)],
  ];
  for (const [name, before, field, replace] of cases) {
    const page = new Page(before);
    const old = page.box(typeof field === "string" ? field : field(page));
    // It counts until its owner goes, also after another change.
    page.enter("household/annualMiles", "100");
    assert.deepEqual(page.box(old.field), old, name);
    isGone(replace(page), name, old);
  }
});

test("R1: a box outlasts the end of somebody else's statement, but not of its own unfinished one", () => {
  const both = [child("dependent-2", 7), child("dependent-3", 9)];
  const persons = both.map(({ id, age }) => ({ personId: id, ageAtCare: age, netExpenses: 3000 }));
  const before = household({ home: "US-TX", filingUnit: { dependents: both, dependentCare: { persons } } });
  const page = new Page(before);
  const [first, second] = both.map(({ id }) => page.box(care(id, "netExpenses")));
  page.remove(care("dependent-2")).late(second, "80");
  isGone(page, "first statement", first);
  ends(page, before, after => {
    after.filingUnit.dependentCare = { persons: [{ ...persons[1], netExpenses: 80 }] };
  });
  // The second time, the household never had the statement.
  const again = () =>
    page.do({ type: "add", what: "care", person: "dependent-2" }).box(care("dependent-2", "netExpenses"));
  const old = again();
  page.undo(old.field);
  again();
  isGone(page, "undone statement", old);
  assert.equal(page.read(old.field), "");
});

const maineCare = (answers: Partial<UsScenario["filingUnit"]> = {}) =>
  household({
    home: "US-ME",
    filingUnit: {
      adults: [adult("adult-1", { grossAnnualWages: 57_000 })],
      dependents: [
        child("dependent-2", 7),
        child("dependent-3", 26, { permanentlyDisabled: true, relationship: "other" }),
      ],
      dependentCare: { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses: 2700 }] },
      meCareProviderExpenses: { regular: 2700, star5: 0 },
      meAdultCareExpenses: [2600],
      ...answers,
    },
  });
test("R2: Maine's care for adults ends with an adult, and not with a child's statement", () => {
  const before = maineCare();
  const withoutClaim = (after: UsScenario) => {
    delete after.filingUnit.dependentCare;
    delete after.filingUnit.meCareProviderExpenses;
  };
  ends(new Page(before).remove(care("dependent-2")), before, withoutClaim);
  ends(new Page(before).remove("filingUnit/dependents/dependent-2"), before, after => {
    withoutClaim(after);
    after.filingUnit.dependents.shift();
  });
  const page = new Page(before);
  const spouse = join(page);
  const joint = structuredClone(before);
  joint.filingUnit.adults.push(adult(spouse));
  joint.filingUnit.filingStatus = "married-filing-jointly";
  ends(page, joint);
  // Either of these could be the adult whom the amount is for.
  ends(page.do(goSingle), before, after => {
    after.filingUnit.filingStatus = "single";
    delete after.filingUnit.meAdultCareExpenses;
  });
  ends(new Page(before).remove("filingUnit/dependents/dependent-3"), before, after => {
    after.filingUnit.dependents.pop();
    delete after.filingUnit.meAdultCareExpenses;
  });
});

test("R2: what isn't about the care statements outlasts the last of them", () => {
  const months = [{ workerId: "adult-1", month: 3, reason: "student" as const }];
  const kept = {
    caServiceLocation: "mixed" as const,
    orStudentCare: true,
    orCareAlsoClaimedAsMedical: false,
    excludedDependentCareBenefits: 0,
    deemedEarningsMonths: months,
  };
  const nmPitRc = { qualifyingCare: { "dependent-2": [{ days: 5, dailyFee: 8 }] }, additionalHouseholdIncome: 0 };
  const dependentCare = { ...claim.dependentCare, ...kept };
  const before = household({
    filingUnit: { ...claim, adults: couple, dependentCare, nmPitRc: { ...nmPitRc, allPaymentsInCareClaim: true } },
  });
  ends(new Page(before).remove(care("dependent-2")), before, after => {
    Object.assign(after.filingUnit, { dependentCare: { persons: [], ...kept }, nmPitRc });
  });
});

const older = (qualifyingExpenses: number[], excludedDependentCareBenefits?: number) =>
  household({
    home: "US-PA",
    filingUnit: {
      adults: [adult("adult-1", { grossAnnualWages: 57_000 })],
      dependents: [child("dependent-2", 7)],
      paScheduleDC: {
        qualifyingExpenses,
        receivedFederalCredit: true,
        ...(excludedDependentCareBenefits !== undefined && { excludedDependentCareBenefits }),
      },
    },
  });
const paid = care("dependent-2", "netExpenses");
const addCare = { type: "add", what: "care", person: "dependent-2" } as const;
const replaced =
  (netExpenses: number, more = {}) =>
  (after: UsScenario) => {
    delete after.filingUnit.paScheduleDC;
    after.filingUnit.dependentCare = { persons: [{ personId: "dependent-2", ageAtCare: 7, netExpenses }], ...more };
  };
test("R3: $0 doesn't replace an older care claim with expenses", () => {
  const before = older([2700]);
  const page = new Page(before).do(addCare).enter(paid, "0");
  ends(page, before);
  assert.deepEqual(page.errors, ["Enter care expenses above $0, or clear the older care claim."]);
  assert.equal(page.read(paid), "0");
  ends(new Page(before).do(addCare).enter(paid, ""), before);
  ends(page.enter(paid, "3000"), before, replaced(3000));
  // Once somebody has cleared it, the $0 that waited counts.
  const cleared = new Page(before).do(addCare).enter(paid, "0").clear("filingUnit/paScheduleDC");
  ends(cleared, before, replaced(0));
});
test("R3: an older claim's own zeros are answers", () => {
  ends(new Page(older([0])).do(addCare).enter(paid, "0"), older([0]), replaced(0));
  const benefits = { excludedDependentCareBenefits: 0 };
  ends(new Page(older([2700], 0)).do(addCare).enter(paid, "3000"), older([2700], 0), replaced(3000, benefits));
  ends(new Page(older([2700])).do(addCare).enter(paid, "3000"), older([2700]), replaced(3000));
});
test("R3: Maine's split of an older claim's bills ends with that claim", () => {
  const { paScheduleDC } = older([2700]).filingUnit;
  const before = maineCare({ dependentCare: undefined, paScheduleDC });
  const isReplaced = (after: UsScenario) => {
    replaced(3000)(after);
    delete after.filingUnit.meCareProviderExpenses;
  };
  ends(new Page(before).do(addCare).enter(paid, "3000"), before, isReplaced);
});

test("R3: an answer or Clear in the new box replaces the older one, and a zero is an answer", () => {
  const kansas = (receipt?: number, shared?: number) =>
    household({
      ...at("US-KS", {
        annualPropertyBill: 3300,
        ...(receipt !== undefined && { ksHomestead: { federalEitcReceived: receipt } }),
      }),
      ...(shared !== undefined && { filingUnit: { ksFederalEitcReceived: shared } }),
    });
  const box = "filingUnit/ksFederalEitcReceived";
  for (const before of [kansas(800), kansas(800, 0), kansas(0, 800)]) {
    ends(new Page(before).enter(box, "0"), kansas(undefined, 0));
    ends(new Page(before).enter(box, "800"), kansas(undefined, 800));
    ends(new Page(before).clear(box), kansas());
    // The older one counts while both are there, so it's the one that stays.
    const receipt = before.homeOverrides?.ksHomestead?.federalEitcReceived;
    ends(
      new Page(before).clear(homeBill),
      household({ home: "US-KS", filingUnit: { ksFederalEitcReceived: receipt } }),
    );
  }
  const refund = (answers: Overrides) => household(at("US-KS", { annualPropertyBill: 3300, ...answers }));
  const awarded = "homeOverrides/ksPriorYearRefundAwarded";
  ends(new Page(refund({ ksPriorYearRefundReceived: false })).clear(awarded), refund({}));

  const dc = (dcScheduleH?: NonNullable<Overrides["dcScheduleH"]>) =>
    household({ ...at("US-DC", { dcScheduleH }), ...(!dcScheduleH && { homeOverrides: undefined }) });
  ends(new Page(dc({ claimantAge: 70 })).clear(`${split}/claimantId`), JSON.parse(JSON.stringify(dc())));
  ends(new Page(dc({ claimantAge: 70 })).enter(`${split}/claimantId`, "adult-1"), dc({ claimantId: "adult-1" }));

  const vermont = (vtVeteran?: boolean) =>
    household({ home: "US-VT", filingUnit: { adults: couple, ...(vtVeteran !== undefined && { vtVeteran }) } });
  ends(new Page(vermont(true)).clear(person("adult-1", "vtVeteran")), vermont());
  ends(new Page(vermont(true)).enter(person("adult-1", "vtVeteran"), "no"), vermont(), after => {
    after.filingUnit.adults[0].vtVeteran = false;
  });
});

test("a saved starting value that a link can't name doesn't stop the next answers", () => {
  const premium = person("adult-1", "annualHealthPremium");
  const before = household({ filingUnit: single({ annualHealthPremium: 1200 }) });
  const page = damaged(new Page(before), ({ snapshot }) => snapshot.assumed.push(premium, wages));
  assert.deepEqual(page.state.snapshot.assumed, [wages]);
  ends(page.enter(wages, "30000").do({ type: "move", home: "US-TX" }), before, after => {
    after.filingUnit.adults[0].grossAnnualWages = 30_000;
    after.home = "US-TX";
  });
});

test("the military part of a South Carolina pension is for this amount, also with the same class typed again", () => {
  const answers = { annualQualifyingPension: 9000, scPension: "ordinary" as const };
  const before = household({ home: "US-SC", filingUnit: single({ ...answers, scMilitaryPortion: 500 }) });
  const page = new Page(before).type(pension, "12000").enter(person("adult-1", "scPension"), "ordinary");
  ends(page, before, after => {
    after.filingUnit.adults = single({ ...answers, annualQualifyingPension: 12_000 }).adults;
  });
});

test("a counter that is too low doesn't give an unfinished row's id to a finished one", () => {
  const list = "filingUnit/nmPitRc/qualifyingCare/dependent-2";
  const row = { days: 5, dailyFee: 8 };
  const page = new Page(household({ filingUnit: { dependents: claim.dependents } }));
  page.type(`${page.addRow(list)}/days`, "7");
  for (const _ of "12") {
    const added = page.addRow(list);
    page.type(`${added}/days`, "5").enter(`${added}/dailyFee`, "8");
  }
  const after = damaged(page, ({ snapshot, drafts }) => {
    Object.assign(snapshot, { nextId: 1, rows: {} });
    drafts.nextId = 1;
  });
  const [waiting] = Object.keys(after.open).map(group => group.slice("row/".length));
  assert.equal(after.read(`${waiting}/days`), "7");
  assert.ok(!after.rows(list).includes(waiting));
  after.enter(`${waiting}/dailyFee`, "1");
  assert.deepEqual(after.unit.nmPitRc?.qualifyingCare?.["dependent-2"], [row, row, { days: 7, dailyFee: 1 }]);
});

// ---- The table

test("the table has one entry for each answer that the contract can save, and nothing else", () => {
  const place = (name: string) => name.replace(/(?<=^|\/)[*+](?=\/|$)/g, "@");
  assert.deepEqual([...table.keys()].map(place).toSorted(), [...leaves.keys()].toSorted());
  // Every answer that a rule names is a real one, or a section of real ones.
  for (const [name, ends] of table)
    for (const end of ends) {
      const key = /^[~!^-]?([^=]*\/[^=]*)/.exec(end)?.[1];
      const isKnown = key && [...table.keys()].some(other => other === key || other.startsWith(`${key}/`));
      assert.ok(!key || isKnown, `${name} ends with ${key}, which isn't an answer`);
    }
});
