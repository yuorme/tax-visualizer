import assert from "node:assert/strict";
import test from "node:test";
import type { FilingUnit, UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { forWageEditor } from "../../../src/us/engine/household/dependent-answers.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { startingDraft } from "../../../src/us/ui/wages/draft.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { readFilingUnit, savedEntries, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";
import golden from "./dependent-golden.json" with { type: "json" };

// See p1230.md for the independent returns. Exercise each state on both sides of the comparison.
const data = forWageEditor(loadYear(2026));
function family(status: FilingUnit["filingStatus"], wages: number, facts: Partial<FilingUnit["dependents"][number]>) {
  const s = startingDraft().scenario;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  const unit = s.filingUnit;
  unit.filingStatus = status;
  const count = status === "married-filing-jointly" ? 2 : 1;
  unit.adults = Array.from({ length: count }, (_, i) => ({
    id: `adult-${i + 1}`,
    age: 35,
    eligibleSsn: true,
    grossAnnualWages: wages / count,
    annualHealthPremium: 0,
  }));
  unit.dependents = [
    {
      id: "dependent-1",
      age: 3,
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child",
      fullTimeStudent: false,
      permanentlyDisabled: false,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: false,
      eitcQualifyingChild: false,
      ...facts,
    },
  ];
  return s;
}

function price(s: UsScenario, state: UsScenario["home"], away: boolean) {
  const unit = s.filingUnit;
  const roster = rosterOf(unit);
  const saved = savedEntries(s);
  const defaults = new Set([
    "childTaxCreditQualifyingChild-1",
    "otherDependentCreditEligible-1",
    "eitcQualifyingChild-1",
  ]);
  const entries = withCreditDefaults(k => saved[k], defaults, roster, unit);
  const scenario = { ...s, filingUnit: readFilingUnit(unit, entries, roster), home: away ? ("US-CA" as const) : state };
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
  test(`federal residence and both filer ages, ${side}`, () => {
    const couple = family("married-filing-jointly", 150000, { monthsInHome: 5 });
    assert.equal(price(couple, "US-TX", away).total, golden.fiveMonthsTexas);
    const newborn = family("head-of-household", 25000, { age: 0, monthsInHome: 5 });
    assert.equal(price(newborn, "US-TX", away).federal, golden.newbornFederal);
    assert.equal(price(newborn, "US-MS", away).state, golden.mississippiNewborn);
    assert.equal(price(newborn, "US-AR", away).assumed("home since birth"), "Yes");
    const student = family("married-filing-jointly", 30000, {
      relationship: "sibling",
      age: 23,
      fullTimeStudent: true,
    });
    for (const [first, second] of [
      [21, 21],
      [25, 21],
      [21, 25],
    ]) {
      student.filingUnit.adults[0].age = first;
      student.filingUnit.adults[1].age = second;
      assert.equal(
        price(student, "US-TX", away).total,
        golden.studentTexas[first === second ? "neitherOlder" : "oneOlder"],
      );
    }
  });

  test(`Arkansas identification and Massachusetts release, ${side}`, () => {
    const s = family("head-of-household", 25000, { eligibleSsn: false });
    const ar = price(s, "US-AR", away);
    assert.equal(ar.state, golden.arkansasItin);
    assert.equal(ar.federal, 0);
    assert.ok(ar.assumed("line 7B"));
    s.filingUnit.dependents[0].eligibleSsn = true;
    assert.equal(price(s, "US-AR", away).state, golden.arkansasWithSsn);
    assert.equal(price(s, "US-AR", away).assumed("line 7B"), undefined);
    const couple = family("married-filing-jointly", 150000, { monthsInHome: 5 });
    const ma = price(couple, "US-MA", away);
    assert.equal(ma.assumed("signed dependency release"), "No");
    assert.equal(couple.filingUnit.maForm1, undefined);
    couple.filingUnit.maForm1 = { people: { "dependent-1": { dependency: "signed-release" } } };
    const released = price(couple, "US-MA", away);
    assert.equal(released.assumed("signed dependency release"), undefined);
    assert.equal(ma.total - released.total, golden.massachusettsRelease);
  });

  test(`new dependent claims preserve parent, single and owner returns, ${side}`, () => {
    const parent = family("head-of-household", 25000, { relationship: "other", age: 70 });
    assert.equal(price(parent, "US-AL", away).state, golden.alabamaParent);
    assert.equal(price(parent, "US-AR", away).assumed("filing status"), "Head of household");
    const resident = price(parent, "US-MA", away);
    parent.filingUnit.dependents[0].monthsInHome = 0;
    const absent = price(parent, "US-MA", away);
    assert.equal(absent.assumed("year-end residence"), "Away");
    assert.equal(absent.total - resident.total, golden.massachusettsRelease);
    const single = family("single", 25000, {});
    assert.equal(price(single, "US-MS", away).state, golden.mississippiSingle);
    assert.equal(price(single, "US-AR", away).assumed("filing status"), "Single");
    single.tenure = "owner";
    single.household = { annualTaxableSpending: 0, annualMiles: 0, homeValue: 200000 };
    const ks = price(single, "US-KS", away);
    assert.equal(ks.assumed("Kansas"), "$0");
    single.filingUnit.ksFederalEitcReceived = 20000;
    const entered = price(single, "US-KS", away);
    assert.equal(entered.assumed("Kansas"), undefined);
    assert.equal(entered.total - ks.total, golden.kansasRefund);
  });
}
