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

// ---- The table

test("the table has one entry for each answer that the contract can save, and nothing else", () => {
  const place = (name: string) => name.replace(/(?<=^|\/)[*+](?=\/|$)/g, "@");
  assert.deepEqual([...table.keys()].map(place).toSorted(), [...leaves.keys()].toSorted());
  // Every answer that a rule names is a real one, or a section of real ones.
  for (const [name, ends] of table)
    for (const end of ends) {
      const key = /^[~!-]?([^=]*\/[^=]*)/.exec(end)?.[1];
      const isKnown = key && [...table.keys()].some(other => other === key || other.startsWith(`${key}/`));
      assert.ok(!key || isKnown, `${name} ends with ${key}, which isn't an answer`);
    }
});
