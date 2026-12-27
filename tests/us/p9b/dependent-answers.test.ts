import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { FilingUnit, UsScenario } from "../../../src/us/contracts/household.ts";
import { forWageEditor } from "../../../src/us/engine/household/dependent-answers.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { startingDraft } from "../../../src/us/ui/wages/draft.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { readFilingUnit, savedEntries, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";
import golden from "./dependent-golden.json" with { type: "json" };

// See p1230.md for the independent returns. Exercise each state on both sides of the comparison.
let data: ReturnType<typeof forWageEditor>;

test.beforeEach(() => {
  data = forWageEditor(productionYear(2026));
});

function family(status: FilingUnit["filingStatus"], wages: number[], ages: number[]) {
  const s = startingDraft().scenario;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  const unit = s.filingUnit;
  unit.filingStatus = status;
  unit.adults = wages.map((grossAnnualWages, i) => ({
    id: `adult-${i + 1}`,
    age: 35,
    eligibleSsn: true,
    grossAnnualWages,
    annualHealthPremium: 0,
  }));
  unit.dependents = ages.map((age, i) => ({
    id: `dependent-${i + 1}`,
    age,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
    eitcQualifyingChild: false,
  }));
  return s;
}

function readClaims(s: UsScenario) {
  const unit = s.filingUnit;
  const roster = rosterOf(unit);
  const saved = savedEntries(s);
  const defaults = new Set(
    unit.dependents.flatMap((_, i) =>
      ["childTaxCreditQualifyingChild", "otherDependentCreditEligible", "eitcQualifyingChild"]
        .map(k => `${k}-${i + 1}`)
        .filter(key => saved[key] !== true),
    ),
  );
  return readFilingUnit(
    unit,
    withCreditDefaults(k => saved[k], defaults, roster, unit),
    roster,
  );
}

function price(s: UsScenario, state: UsScenario["home"], away: boolean) {
  const scenario = { ...s, filingUnit: readClaims(s), home: away ? ("US-CA" as const) : state };
  const result = wageComparison({ scenario, destination: away ? state : "US-CA" }, data);
  const column = away ? result.destination : result.home;
  assert.equal(column.status, "available");
  assert.equal(column.tax.status, "complete", state);
  const line = (id: string) => column.tax.lines.find(l => l.id === id)?.amount;
  const assumed = (label: string) => column.assumedAnswers.find(a => a.label.includes(label))?.effective;
  return { total: column.tax.netYearlyTax, federal: line("federal-income"), state: line("state-income"), assumed };
}

for (const away of [false, true]) {
  const side = away ? "away" : "home";
  test(`Mississippi single and newborn head, ${side}`, () => {
    const single = price(family("single", [25000], [3]), "US-MS", away);
    assert.equal(single.state, golden.mississippiSingle);
    assert.equal(single.assumed("separate state choice is not covered"), "Single");
    const s = family("head-of-household", [25000], [0]);
    s.filingUnit.dependents[0].monthsInHome = 4;
    const newborn = price(s, "US-MS", away);
    assert.equal(newborn.federal, golden.newbornFederal);
    assert.equal(newborn.state, golden.mississippiNewborn);
    assert.equal(newborn.assumed("other newborn living arrangements are not covered"), "Yes");
  });

  test(`Mississippi head with a resident child and a claimed parent elsewhere, ${side}`, () => {
    const s = family("head-of-household", [25000], [4, 71]);
    s.filingUnit.adults[0].age = 42;
    const parent = s.filingUnit.dependents[1];
    parent.relationship = "other";
    parent.monthsInHome = 0;
    parent.otherDependentCreditEligible = true;
    const ms = price(s, "US-MS", away);
    assert.equal(ms.state, golden.mississippiChildAndParent);
    assert.equal(ms.assumed("You maintain the shared home"), "Yes");
  });

  test(`Massachusetts subsidized home upkeep, ${side}`, () => {
    const s = family("married-filing-jointly", [21000, 12000], [4]);
    s.housingSubsidyStatus = "subsidized";
    const ma = () => price(s, "US-MA", away);
    const assumed = ma();
    assert.equal(assumed.assumed("other cost splits are not covered"), "Yes");
    assert.equal(s.filingUnit.maForm1, undefined);
    s.filingUnit.maForm1 = { paidOverHalfHomeUpkeep: true };
    assert.equal(ma().total, assumed.total);
    assert.equal(ma().assumed("upkeep"), undefined);
    s.filingUnit.maForm1.paidOverHalfHomeUpkeep = false;
    assert.equal(ma().total - assumed.total, golden.massachusettsUpkeep);
    assert.equal(ma().assumed("upkeep"), undefined);
  });

  test(`Kansas and Wisconsin owner receipts, ${side}`, () => {
    const s = family("single", [25000], [4]);
    s.tenure = "owner";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, homeValue: 200000 };
    for (const [state, key, label, amount] of [
      ["US-KS", "ksFederalEitcReceived", "Kansas", golden.kansasRefund],
      ["US-WI", "wiAdditionalHomesteadIncome", "Wisconsin", golden.wisconsinReceipts],
    ] as const) {
      const estimate = () => price(s, state, away);
      const blank = estimate();
      assert.equal(blank.assumed(label), "$0");
      s.filingUnit[key] = 0;
      assert.equal(estimate().assumed(label), undefined);
      assert.equal(estimate().total, blank.total);
      s.filingUnit[key] = 20000;
      assert.equal(estimate().total - blank.total, amount);
    }
  });

  test(`Wisconsin renter heat, ${side}`, () => {
    const s = family("married-filing-jointly", [12500, 12500], [4]);
    s.household.monthlyQualifyingRent = 500;
    const wi = () => price(s, "US-WI", away);
    const blank = wi();
    assert.equal(blank.assumed("includes heat"), "Yes");
    s.filingUnit.wiRentIncludesHeat = false;
    assert.equal(wi().assumed("includes heat"), undefined);
    assert.equal(blank.total - wi().total, golden.wisconsinSeparateHeat);
  });
}

// Independent 2026 federal calculations and California exemption amounts in p1230.md.
for (const { wages, ages, ctc, actc, eitc, federal } of [
  { wages: [60000, 40000], ages: [4, 8], ctc: 4400, actc: 0, eitc: 0, federal: 3243 },
  { wages: [60000, 40000], ages: [16, 17], ctc: 2700, actc: 0, eitc: 0, federal: 4943 },
  { wages: [10000, 10000], ages: [8], ctc: 0, actc: 1700, eitc: 4427, federal: -6127 },
]) {
  test(`joint renters with children aged ${ages.join(" and ")} at home and compared`, () => {
    const scenario = family("married-filing-jointly", wages, ages);
    if (ages[0] === 4) {
      const before = wageComparison({ scenario, destination: "US-TX" }, data);
      for (const side of [before.home, before.destination]) {
        assert.equal(side.status, "available");
        assert.equal(side.tax.lines.find(l => l.id === "federal-income")?.amount, 7643);
      }
    }
    scenario.filingUnit = readClaims(scenario);
    for (const home of ["US-CA", "US-TX"] as const) {
      scenario.home = home;
      const destination = home === "US-CA" ? "US-TX" : "US-CA";
      const result = wageComparison({ scenario, destination }, data);
      for (const side of [result.home, result.destination]) {
        assert.equal(side.status, "available");
        assert.equal(side.tax.status, "complete");
        assert.equal(side.tax.lines.find(l => l.id === "federal-income")?.amount, federal);
      }
      assert.equal(result.states.length, 2);
      for (const state of result.states) {
        assert.equal(state.status, "complete");
        const credit = (id: string) => state.credits.find(c => c.id === id)?.amount ?? 0;
        assert.equal(credit("federal-child-tax-credit"), ctc);
        assert.equal(credit("federal-additional-child-tax-credit"), actc);
        assert.equal(credit("federal-earned-income-credit"), eitc);
        if (state.jurisdiction === "US-CA" && ctc) assert.equal(state.ledger.state.amount, 964);
      }
    }
  });
}
