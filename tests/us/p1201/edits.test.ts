import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { clearedAnswers, undoableChange } from "../../../src/us/ui/cleared.ts";
import { rememberClaimant, removePeople } from "../../../src/us/ui/people.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
type State = UsScenario["home"];
function owner(home: State, bill = 3300, wages = 0, age = 70) {
  const s = defaultUsScenario();
  s.home = home;
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  s.homeOverrides = { home, year: s.year, annualPropertyBill: bill };
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages: wages, annualHealthPremium: 0 });
  return s;
}
function edit(s: UsScenario, id: string, value: string, destination?: State) {
  applyTopicPending("Home", s, viewSchema.parse({ destination }), new Map([[id, value]]));
}
function total(s: UsScenario, state = s.home) {
  const scenario = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(scenario);
  const { chart } = topicEstimate({ scenario, chartMembers: [state] }, data, ["US-DC"]);
  assert.notEqual(chart[0].total, null);
  return Number(chart[0].total?.toFixed(2));
}

// Signed annual totals and credit arithmetic in docs/verification/2026/us/p1201.md and p1113.md.
for (const [state, wages, bill, details, personal, start, wrong, right, fallback] of [
  [
    "US-MA",
    0,
    4000,
    { maEligiblePropertyTax: 0, maAssessedValue: 300000, maWaterSewer: 0 },
    { maAdditionalIncome: 10700 },
    3300,
    4000,
    1110,
    2110,
  ],
  [
    "US-RI",
    0,
    1200,
    { riEligibleTax: 0, riLandRent: 0 },
    { riPropertyClaim: "eligible", riAdditionalIncome: 10000, riAdditionalMember: false },
    3300,
    1200,
    485,
    3055.8,
  ],
  ["US-ME", 40000, 4600, { meEligiblePropertyTax: 2300 }, { meDisabledVeteran: false }, 8500, 9800, 8500, 7500],
  ["US-IL", 40000, 5000, { ilEligiblePropertyTax: 1000 }, {}, 9753, 11453, 11253, 9353],
  ["US-ME", 40000, 1600, { meDeferredTax: 2000 }, { meDisabledVeteran: false }, 7200, 5500, 7500, 7500],
  [
    "US-PA",
    0,
    4000,
    { qualifyingPropertyTaxPaid: 0 },
    { householdIncomeLine13: 10000, permanentlyDisabledUnableToWork: false },
    3300,
    4000,
    2845,
    1845,
  ],
] as const) {
  test(`${state} bill, estimate, move and ownership round trip keep the person's answers`, () => {
    const base = owner(state, 3300, wages);
    if (state === "US-PA") base.pa1000 = { ...personal, ...details };
    else Object.assign(base.filingUnit, personal, details);
    assert.equal(total(base), start);
    const stale = structuredClone(base);
    assert.ok(stale.homeOverrides);
    stale.homeOverrides.annualPropertyBill = bill;
    assert.equal(total(stale), wrong);
    for (const action of ["same", "replace", "clear", "move", "rent"]) {
      let s = structuredClone(base);
      if (action === "move") s = changeHome(changeHome(s, "US-NV"), state);
      else if (action === "rent") {
        edit(s, "tenure", "renter");
        edit(s, "tenure", "owner");
      } else edit(s, "annualPropertyBill", action === "same" ? "3300" : action === "clear" ? "" : String(bill));
      if (action === "same") {
        assert.deepEqual(s, base);
        assert.deepEqual(clearedAnswers(base, s), []);
        continue;
      }
      const holder = s.pa1000 ?? s.filingUnit;
      for (const key of Object.keys(details)) assert.ok(!(key in holder), key);
      for (const [key, value] of Object.entries(personal)) assert.equal(Reflect.get(holder, key), value, key);
      assert.equal(total(s), action === "replace" ? right : fallback, action);
      assert.ok(clearedAnswers(base, s).length >= Object.keys(details).length);
    }
  });
}

for (const renter of [false, true]) {
  test(`PA ${renter ? "renter" : "owner"} moves clear the old PA-1000 property in either direction`, () => {
    const s = owner("US-PA", 3000, 10000);
    const person = { householdIncomeLine13: 10000 };
    if (renter) {
      edit(s, "tenure", "renter");
      Object.assign(s.household, { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 });
      s.pa1000 = { ...person, qualifyingRentPaid: 300, landlordPaidTaxOrPilt: true };
    } else s.pa1000 = { ...person, qualifyingPropertyTaxPaid: 300, supplementalCityResident: true };
    const away = changeHome(s, "US-TX");
    assert.deepEqual(away.pa1000, person);
    // A comparison can also have its own PA answers before the move home.
    away.pa1000 = s.pa1000;
    assert.deepEqual(changeHome(away, "US-NV").pa1000, s.pa1000);
    const back = changeHome(away, "US-PA");
    assert.deepEqual(back.pa1000, person);
    if (!renter) edit(back, "annualPropertyBill", "1200");
    assert.equal(total(back), renter ? 463.55 : 1663.55);
  });
}

test("NJ relief No names the embedded payment and Undo restores the original bill on reload", () => {
  const s = owner("US-NJ", 3000, 10000);
  edit(s, "relief", "true");
  const fresh = structuredClone(s);
  edit(s, "njEmbeddedRelief", "650");
  const before = structuredClone(s);
  edit(s, "relief", "false");
  assert.equal(s.homeOverrides?.njEmbeddedRelief, undefined);
  const undo = undoableChange({ draft: { scenario: before } }, s);
  assert.ok(undo);
  assert.match(undo.message, /NJ relief included in the bill/);
  assert.equal(total(undo.snapshot.draft.scenario), 2430.72);
  edit(s, "relief", "true");
  assert.deepEqual(s, fresh);
  assert.equal(total(s), 1816.83);
});

test("Ohio prior credit No names the recipient even without a carryforward and offers Undo", () => {
  const fresh = owner("US-OH", 0, 20000, 67);
  const unit = fresh.filingUnit;
  unit.filingStatus = "married-filing-jointly";
  unit.adults[0].annualQualifyingPension = 20000;
  unit.adults.push({ id: "second", age: 67, grossAnnualWages: 0, annualHealthPremium: 0, eligibleSsn: true });
  for (const retirement of [true, false]) {
    const key = retirement ? "ohPriorLumpSumRetirementCredit" : "ohPriorLumpSumDistributionCredit";
    const recipient = retirement ? "ohPriorRetirementRecipient" : "ohPriorDistributionRecipient";
    for (const carry of retirement ? [75, 0, undefined] : [undefined]) {
      const before = structuredClone(fresh);
      before.filingUnit[key] = true;
      before.filingUnit.adults[1][recipient] = true;
      if (carry !== undefined) before.filingUnit.ohAnnualLumpSumCarryforward = carry;
      const s = structuredClone(before);
      applyTopicPending("Retirement", s, viewSchema.parse({}), new Map([[key, "false"]]));
      assert.equal(s.filingUnit.adults[1][recipient], undefined);
      assert.equal(s.filingUnit.ohAnnualLumpSumCarryforward, undefined);
      const undo = undoableChange({ draft: { scenario: before } }, s);
      assert.ok(undo);
      assert.match(undo.message, retirement ? /OH retirement credit recipient/ : /OH distribution credit recipient/);
      assert.equal(undo.message.includes("OH annual carryforward"), carry !== undefined);
      if (carry === 75) assert.equal(total(undo.snapshot.draft.scenario), 2296.45);
    }
  }
});

test("MI rental history offers Undo only when it drops a previous payment", () => {
  const s = owner("US-MI");
  edit(s, "tenure", "renter");
  for (const rent of [undefined, 0]) {
    const before = structuredClone(s);
    before.filingUnit.miNoMove = false;
    if (rent !== undefined) before.filingUnit.miPreviousMonthlyRent = rent;
    const next = structuredClone(before);
    applyTopicPending("Retirement", next, viewSchema.parse({}), new Map([["miNoMove", "true"]]));
    const undo = undoableChange({ draft: { scenario: before } }, next);
    if (rent === undefined) assert.equal(undo, undefined);
    else assert.match(undo?.message ?? "", /MI previous monthly rent/);
  }
});

test("saved MA share after an age change, a different state's bill, and a new adjustment entered before its bill", () => {
  const s = owner("US-NV");
  const destination = "US-MA";
  s.maComparisonPropertyBill = 3300;
  s.riComparisonPropertyBill = 1000;
  Object.assign(s.filingUnit, { maAdditionalIncome: 10700, maEligiblePropertyTax: 0, riEligibleTax: 750 });
  assert.equal(total(s, destination), 3300);
  s.filingUnit.adults[0].age = 35;
  const amount = () =>
    fieldsFor("Home", s, viewSchema.parse({ destination })).find(f => f.id === "maEligiblePropertyTax");
  assert.equal(amount()?.entry, "0");
  assert.ok(amount()?.set);
  edit(s, "maComparisonPropertyBill", "4000", destination);
  assert.equal(amount(), undefined);
  s.filingUnit.adults[0].age = 70;
  assert.equal(total(s, destination), 1110);
  assert.equal(s.filingUnit.riEligibleTax, 750);
  assert.equal(s.riComparisonPropertyBill, 1000);
  edit(s, "maComparisonPropertyBill", "", destination);
  edit(s, "maEligiblePropertyTax", "500", destination);
  edit(s, "maComparisonPropertyBill", "5000", destination);
  assert.equal(s.filingUnit.maEligiblePropertyTax, 500);
  assert.equal(total(s, destination), 5000);
  const moved = changeHome(s, destination);
  assert.equal(moved.filingUnit.maEligiblePropertyTax, undefined);
  assert.equal(moved.filingUnit.riEligibleTax, 750);
  assert.equal(total(moved), 2110);
});

test("KS and IN match fresh bills even when a replacement looks like a conversion", () => {
  const ks = owner("US-KS", 3000, 10000);
  Object.assign(ks.homeOverrides ?? {}, {
    propertyReliefAlreadyIncluded: true,
    ksRefundAdvance: 500,
    ksHomestead: { eligibleGeneralPropertyTax: 1200 },
  });
  const stale = structuredClone(ks);
  assert.ok(stale.homeOverrides);
  stale.homeOverrides.annualPropertyBill = 2500;
  assert.equal(Math.round(total(stale)), 2865);
  const fresh = owner("US-KS", 2500, 10000);
  assert.ok(fresh.homeOverrides);
  fresh.homeOverrides.propertyReliefAlreadyIncluded = true;
  edit(ks, "annualPropertyBill", "2500");
  assert.deepEqual(ks, fresh);
  assert.equal(total(ks), total(fresh));
  assert.equal(Math.round(total(ks)), 1390);

  const lake = owner("US-IN", 3000, 10000);
  assert.equal(Math.round(total(lake)), 4001);
  assert.ok(lake.homeOverrides);
  lake.homeOverrides.inLakeResidentialCreditClaimed = true;
  edit(lake, "annualPropertyBill", "3000");
  assert.equal(Math.round(total(lake)), 3818);
  edit(lake, "annualPropertyBill", "3001");
  assert.deepEqual(lake, owner("US-IN", 3001, 10000));
});

test("Ohio only removes the sole leaver's election and annual carryforward", () => {
  const fresh = owner("US-OH", 0, 20000, 67);
  fresh.filingUnit.adults[0].annualQualifyingPension = 20000;
  assert.equal(total(fresh), 3897.33);
  for (const carry of [0, 75]) {
    const stale = structuredClone(fresh);
    stale.filingUnit.ohPriorLumpSumRetirementCredit = true;
    stale.filingUnit.ohAnnualLumpSumCarryforward = carry;
    assert.equal(total(stale), 4097.34 - carry);
    for (const recipient of ["staying", "leaving", "both", "unknown"]) {
      const s = structuredClone(stale);
      const u = s.filingUnit;
      u.filingStatus = "married-filing-jointly";
      u.adults.push({ id: "spouse", age: 67, grossAnnualWages: 0, annualHealthPremium: 0, eligibleSsn: true });
      if (recipient === "staying" || recipient === "both") u.adults[0].ohPriorRetirementRecipient = true;
      if (recipient === "leaving" || recipient === "both") u.adults[1].ohPriorRetirementRecipient = true;
      const before = structuredClone(s);
      if (recipient === "leaving") assert.equal(total(s), 2371.45 - carry);
      removePeople(s, ["spouse"]);
      if (recipient === "leaving") {
        assert.deepEqual(parseScenario(s), parseScenario(fresh));
        assert.equal(total(s), total(fresh));
        assert.equal(clearedAnswers(before, s).length, 2);
      } else {
        assert.equal(u.ohPriorLumpSumRetirementCredit, true);
        assert.equal(u.ohAnnualLumpSumCarryforward, carry);
        assert.equal(total(s), total(stale));
      }
    }
  }
});

test("PA-1000 ages cannot keep a former spouse's senior rebate in either role", () => {
  const fresh = owner("US-PA", 4000, 10000, 35);
  fresh.pa1000 = { householdIncomeLine13: 10000 };
  assert.equal(total(fresh), 4503.55);
  for (const roles of [{ coResidentSpouseAge: 70 }, { claimantAge: 70, coResidentSpouseAge: 35 }]) {
    const s = structuredClone(fresh);
    s.pa1000 = { ...s.pa1000, ...roles };
    assert.equal(total(s), 3348.55);
    s.filingUnit.filingStatus = "married-filing-jointly";
    s.filingUnit.adults.push({ id: "spouse", age: 70, grossAnnualWages: 0, annualHealthPremium: 0, eligibleSsn: true });
    assert.equal(total(s), 3014.58);
    removePeople(s, ["spouse"]);
    assert.deepEqual(s, fresh);
    assert.equal(total(s), 4503.55);
  }
});

test("PA-1000 binds a legacy age to an id before ages coincide or swap", () => {
  for (const legacy of [false, true])
    for (const stays of [false, true]) {
      const s = owner("US-PA", 4000, 10000, 35);
      const u = s.filingUnit;
      u.filingStatus = "married-filing-jointly";
      u.adults.push({ ...u.adults[0], id: "second", age: 70, grossAnnualWages: 0 });
      const holder = legacy ? s.homeOverrides : s;
      assert.ok(holder);
      holder.pa1000 = {
        claimantAge: stays ? 35 : 70,
        coResidentSpouseAge: stays ? 70 : 35,
        householdIncomeLine13: 10000,
        permanentlyDisabledUnableToWork: false,
      };
      for (const [a, b] of [
        [35, 71],
        [35, 35],
        [70, 35],
      ]) {
        const updated = structuredClone(u);
        updated.adults[0].age = a;
        updated.adults[1].age = b;
        rememberClaimant(s, updated);
        u.adults = updated.adults;
      }
      const reopened = parseScenario(s);
      removePeople(reopened, ["second"]);
      const claim = reopened.pa1000 ?? reopened.homeOverrides?.pa1000;
      assert.deepEqual(claim, {
        householdIncomeLine13: 10000,
        ...(stays && { claimantId: "adult-1", claimantAge: 35, permanentlyDisabledUnableToWork: false }),
      });
    }
});

function child(id: string, monthsInHome: number) {
  return {
    id,
    monthsInHome,
    age: 3,
    relationship: "child" as const,
    eligibleSsn: true,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    permanentlyDisabled: false,
    fullTimeStudent: false,
    neQualifyingCareProgram: true,
  };
}

test("an NE reservation cannot attach to a later child after the only certified child leaves", () => {
  const fresh = owner("US-NE", 0, 18000);
  fresh.filingUnit.filingStatus = "head-of-household";
  const s = structuredClone(fresh);
  const u = s.filingUnit;
  u.dependents.push(child("old", 12));
  u.neForm7203CertifiedChildIds = ["old"];
  u.neForm7203ReservedAmount = 737;
  assert.equal(total(s), -5930);
  removePeople(s, ["old"]);
  assert.deepEqual(s, fresh);
  u.dependents.push(child("new", 12));
  fresh.filingUnit.dependents.push(child("new", 12));
  assert.equal(total(s), total(fresh));
  assert.equal(total(s), -5193);
  u.neForm7203CertifiedChildIds = ["new"];
  assert.equal(u.neForm7203ReservedAmount, undefined);
});

test("a remaining Nebraska sibling cannot inherit the only named child's reservation", () => {
  const fresh = owner("US-NE", 0, 18000);
  fresh.filingUnit.filingStatus = "head-of-household";
  fresh.filingUnit.dependents.push(child("sibling", 12));
  const s = structuredClone(fresh);
  const u = s.filingUnit;
  u.dependents.unshift(child("old", 12));
  u.neForm7203CertifiedChildIds = ["old"];
  u.neForm7203ReservedAmount = 737;
  const before = structuredClone(s);
  removePeople(s, ["old"]);
  assert.deepEqual(s, fresh);
  assert.ok(clearedAnswers(before, s).includes("NE Form 7203 reservation"));
  assert.equal(total(s), -5193);
  u.neForm7203CertifiedChildIds = ["sibling"];
  assert.equal(u.neForm7203ReservedAmount, undefined);
  u.neForm7203ReservedAmount = 737;
  assert.equal(total(s), -5930);
});

test("a new RI dependent with zero whole months cannot inherit a partial month", () => {
  const fresh = owner("US-RI", 950, 15000);
  Object.assign(fresh.filingUnit, { riPropertyClaim: "eligible", riAdditionalMember: false, riAdditionalIncome: 0 });
  const s = structuredClone(fresh);
  const u = s.filingUnit;
  u.dependents.push(child("old", 0));
  u.riPartialMonthMember = true;
  assert.equal(total(s), -4772.82);
  removePeople(s, ["old"]);
  assert.deepEqual(s, fresh);
  assert.equal(total(s), total(fresh));
  u.dependents.push(child("new", 0));
  assert.equal(u.riPartialMonthMember, undefined);
  u.riPartialMonthMember = false;
  assert.equal(total(s), -4622.82);
});
