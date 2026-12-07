import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { inputFor } from "../p6a-ne/helpers.ts";
import { input as creditInput } from "../p6c-ne/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import g from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MA") };
const id = "ma-child-family";
function scenario(wages: number[], ages: number[]) {
  return household("US-MA", {
    wages,
    status: wages.length === 2 ? "married-filing-jointly" : "head-of-household",
    dependents: ages.map(age => child(age)),
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
}
type Scenario = ReturnType<typeof scenario>;
const result = (s: Scenario) => complete(s, data);
const gap = (s: Scenario, message: RegExp) => {
  const reasons = incomplete(s, data)
    .map(g => g.reason)
    .join(" ");
  assert.match(reasons, /issues\/707/);
  assert.match(reasons, message);
};

test("MA Form 1 counts year-end qualifying persons through the federal phase-down and state surtax", () => {
  for (const { wages, age, atCare, paid, award } of g.family) {
    const s = scenario([wages], [age]);
    s.filingUnit.dependentCare = { persons: [{ personId: `child-${age}`, ageAtCare: atCare, netExpenses: paid }] };
    const r = result(s);
    assert.equal(r.line(`credit:${id}:applied`), award);
    assert.ok(r.income.stateTaxes[0].refundableCredits.some(c => c.programId === id && c.amount === award));
    if (!wages) assert.equal(r.tax("state-income"), -award);
    if (age === 13) assert.equal(r.income.federal.additionalLines.dependentCareCredit, 1050);
  }
});

test("MA restores only the excess §129 exclusion to AGI and taxable income, including an empty claim", () => {
  for (const { excluded, addback, agi, taxable, award } of g.exclusion) {
    const s = scenario([50000], [5]);
    s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: excluded };
    gap(s, /saved Form 2441/);
    s.filingUnit.maForm1 = { allQualifyingPeopleIdentified: true };
    const r = result(s);
    const base = r.income.stateReturn.bases[0];
    assert.equal(r.income.federal.adjustedGrossIncome, 50000);
    assert.equal(base.adjustedGrossIncome, agi);
    assert.equal(base.taxableIncome, taxable);
    assert.equal(base.additions, addback);
    assert.equal(base.returnLines.dependentCareWageAddback ?? 0, addback);
    assert.equal(r.credit(id), award);
  }
  const s = scenario([50000], [5]);
  s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 7501 };
  assert.ok(incomplete(s, data).some(gap => gap.reason.includes("/issues/667")));
});

test("MA uses the shared §129 limit once on joint, legacy and standalone returns in either pass", () => {
  for (const preliminary of [true, false]) {
    const i = inputFor({ jurisdiction: "US-MA", wages: [35000, 15000], preliminary });
    i.data = data.jurisdictions[0];
    const lines = i.federal.pass === "final" ? i.federal.lines : i.federal.linesBeforeIncomeTaxSalt;
    lines.additionalLines = { ...lines.additionalLines, careExcludedBenefits: 7500 };
    for (const source of ["federal", "legacy"]) {
      if (source === "legacy") {
        lines.additionalLines = {};
        i.filingUnit.paScheduleDC = {
          qualifyingExpenses: [0],
          receivedFederalCredit: false,
          excludedDependentCareBenefits: 7500,
        };
      }
      const r = calculateStateBase(i, { federalData: data.federal });
      assert.equal(r.status, "complete");
      assert.equal(r.value[0].additions, 2500);
      assert.equal(r.value[0].adjustedGrossIncome, 52500);
    }
  }
});

test("MA counts an incapable spouse, an incapable dependent, a senior and a newborn once each", () => {
  const s = scenario(g.joint.wages, g.joint.ages);
  const [baby, adult, senior] = s.filingUnit.dependents;
  baby.monthsInHome = 1;
  baby.childTaxCreditQualifyingChild = false;
  baby.eligibleSsn = false;
  baby.otherDependentCreditEligible = true;
  const persons = [adult, senior, s.filingUnit.adults[1]].map(p => ({
    personId: p.id,
    ageAtCare: p.age,
    netExpenses: 0,
    incapableOfSelfCare: true,
    residenceTestMet: true,
  }));
  s.filingUnit.dependentCare = { persons };
  gap(s, /spouse|self-care/);
  const people = {
    [adult.id]: { incapableAtYearEnd: true },
    [senior.id]: { incapableAtYearEnd: true },
    [s.filingUnit.adults[1].id]: { incapableAtYearEnd: true },
  };
  s.filingUnit.maForm1 = { people };
  assert.equal(result(s).credit(id), g.joint.award);
  persons[2].residenceTestMet = false;
  assert.equal(result(s).credit(id), 1320);
  persons[0].incapableOfSelfCare = false;
  people[adult.id].incapableAtYearEnd = false;
  assert.equal(result(s).credit(id), 880);
  persons[1].incapableOfSelfCare = false;
  people[senior.id].incapableAtYearEnd = false;
  assert.equal(result(s).credit(id), 880);
  delete s.filingUnit.dependentCare;
  delete s.filingUnit.maForm1;
  assert.equal(result(s).credit(id), 880);
});

test("MA resolves actual residence, claimed dependency, self-support and exceptional custody", () => {
  const s = scenario([50000], [12]);
  const d = s.filingUnit.dependents[0];
  d.monthsInHome = 7;
  assert.equal(result(s).credit(id), 440);
  d.monthsInHome = 6;
  assert.equal(result(s).credit(id), 0);
  d.eitcQualifyingChild = false;
  gap(s, /release/);
  const person = { personId: d.id, ageAtCare: d.age, netExpenses: 0, residenceTestMet: true };
  s.filingUnit.dependentCare = { persons: [person] };
  assert.equal(result(s).credit(id), 440);
  d.childTaxCreditQualifyingChild = false;
  assert.equal(result(s).credit(id), 0);
  d.ohDependentExemption = true;
  assert.equal(result(s).credit(id), 440);
  d.providedOverHalfOwnSupport = true;
  assert.equal(result(s).credit(id), 0);
});

test("MA disability is material only when the dependent has no independent age route", () => {
  const s = scenario([50000], [30]);
  const d = s.filingUnit.dependents[0];
  d.permanentlyDisabled = true;
  gap(s, /self-care/);
  d.age = 65;
  assert.equal(result(s).credit(id), 440);
  d.monthsInHome = 3;
  gap(s, /year-end household/);
  d.monthsInHome = 12;
  d.age = 30;
  const person = { personId: d.id, ageAtCare: d.age, netExpenses: 0, incapableOfSelfCare: false };
  s.filingUnit.dependentCare = { persons: [person] };
  gap(s, /self-care/);
  s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: false } } };
  assert.equal(result(s).credit(id), 0);
  d.otherDependentCreditEligible = false;
  person.incapableOfSelfCare = true;
  s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: true } } };
  gap(s, /custodial-parent/);
  d.providedOverHalfOwnSupport = true;
  assert.equal(result(s).credit(id), 0);
});

test("MA identifies unresolved recipients and spouses, while retaining known zeros", () => {
  const s = scenario([50000, 0], []);
  const p = { personId: "unlisted", ageAtCare: 12, netExpenses: 0, residenceTestMet: true };
  s.filingUnit.dependentCare = { persons: [p] };
  gap(s, /unlisted/);
  p.ageAtCare = 13;
  assert.equal(result(s).credit(id), 0);
  p.ageAtCare = 64;
  gap(s, /unlisted/);
  p.residenceTestMet = false;
  gap(s, /unlisted/); // A December arrival can turn 65 after care and still belong to the home at year end.
  s.filingUnit.maForm1 = { people: { unlisted: { memberAtYearEnd: false } } };
  assert.equal(result(s).credit(id), 0);
  s.filingUnit.dependentCare.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, reason: "incapable" }];
  gap(s, /spouse/);
  s.filingUnit.dependentCare.deemedEarningsMonths[0].reason = "student";
  gap(s, /spouse/);
  assert.ok(s.filingUnit.maForm1.people);
  s.filingUnit.maForm1.people["adult-1"] = { incapableAtYearEnd: false };
  assert.equal(result(s).credit(id), 0);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [100], receivedFederalCredit: false };
  gap(s, /saved Form 2441/);
});

test("MA respects a separate state return and distinguishes positive filed claims from zero federal tax", () => {
  const i = creditInput({ id, jurisdiction: "US-MA", income: 50000, tax: 0, expected: {}, net: 0, childAges: [12] });
  i.data = data.jurisdictions[0];
  assert.equal(i.federal.pass, "final");
  const lines: Record<string, number> = { ...i.federal.lines.additionalLines };
  i.federal.lines.additionalLines = lines;
  const calc = createStateCreditCalculator({ federalData: data.federal });
  lines.dependentCareCredit = 0;
  assert.equal(calc(i).status, "complete");
  for (const field of [
    "careQualifyingPersons",
    "careNetExpenses",
    "careExpenseBasis",
    "careTentativeCredit",
    "dependentCareCredit",
  ]) {
    lines[field] = 1;
    const r = calc(i);
    assert.equal(r.status, "incomplete");
    assert.match(r.gaps[0].reason, /issues\/707/);
    delete lines[field];
  }
  i.filingUnit.paScheduleDC = { qualifyingExpenses: [0], receivedFederalCredit: false };
  const saved = calc(i);
  assert.equal(saved.status, "incomplete");
  assert.match(saved.gaps[0].reason, /issues\/707/);
  i.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  const identified = calc(i);
  assert.equal(identified.status, "complete");
  assert.equal(identified.value.returnLines[`credit:${id}:applied`], 440);
  i.base.filingStatus = "married-filing-separately";
  lines.careQualifyingPersons = 1;
  const r = calc(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${id}:applied`], undefined);
});

test("MA asks about upkeep only for a potential award when ordinary support is in doubt", () => {
  const s = scenario([50000, 50000], [5]);
  s.housingSubsidyStatus = "subsidized";
  gap(s, /maintaining the home/);
  s.filingUnit.dependents[0].age = 20;
  assert.equal(result(s).credit(id), 0);
  const head = scenario([50000], [5]);
  head.housingSubsidyStatus = "subsidized";
  assert.equal(result(head).credit(id), 440);
});

test("MA isolates material conflicting exclusion entries and incomplete filed recipient lists", () => {
  const i = inputFor({ jurisdiction: "US-MA", wages: [50000] });
  i.data = data.jurisdictions[0];
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careExcludedBenefits: 5000 };
  i.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 0 };
  const calculate = () => calculateStateBase(i, { federalData: data.federal });
  assert.equal(calculate().status, "complete");
  i.federal.lines.additionalLines = { careExcludedBenefits: 5001 };
  const r = calculate();
  assert.equal(r.status, "incomplete");
  assert.match(r.gaps[0].reason, /issues\/707/);
  const stage = creditInput({
    id,
    jurisdiction: "US-MA",
    income: 50000,
    tax: 2000,
    expected: {},
    net: 0,
    childAges: [5],
  });
  stage.data = i.data;
  stage.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 0 }] };
  assert.equal(stage.federal.pass, "final");
  stage.federal.lines.additionalLines = { careQualifyingPersons: 2 };
  const incomplete = createStateCreditCalculator({ federalData: data.federal })(stage);
  assert.equal(incomplete.status, "incomplete");
  assert.match(incomplete.gaps[0].reason, /issues\/707/);
});

test("MA does not count the single filer as their own spouse or certify two disputed spouse claims", () => {
  const s = scenario([50000], []);
  s.filingUnit.dependentCare = {
    persons: [{ personId: "adult-0", ageAtCare: 40, netExpenses: 0, incapableOfSelfCare: true }],
  };
  assert.equal(result(s).credit(id), 0);
  const joint = scenario([50000, 50000], []);
  joint.filingUnit.dependentCare = {
    persons: joint.filingUnit.adults.map(a => ({
      personId: a.id,
      ageAtCare: a.age,
      netExpenses: 0,
      incapableOfSelfCare: true,
    })),
  };
  gap(joint, /spouse/);
  joint.filingUnit.maForm1 = {
    people: Object.fromEntries(joint.filingUnit.adults.map(a => [a.id, { incapableAtYearEnd: true }])),
  };
  gap(joint, /both filers/);
});
