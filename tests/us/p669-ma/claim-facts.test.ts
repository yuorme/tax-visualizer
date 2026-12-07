import assert from "node:assert/strict";
import test from "node:test";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { inputFor } from "../p6a-ne/helpers.ts";
import { input as creditInput } from "../p6c-ne/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import g from "./claim-facts-golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MA") };
const credit = "ma-child-family";
const line = `credit:${credit}:applied`;
const statuses = ["dependent", "section-21-only", "signed-release", "released-to-other-parent", "ineligible"] as const;
const switches = [undefined, false, true] as const;
function scenario(wages: number[], age?: number) {
  return household("US-MA", {
    wages,
    status: wages.length === 2 ? "married-filing-jointly" : "single",
    dependents: age === undefined ? [] : [child(age)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
}
function award(s: ReturnType<typeof scenario>) {
  return complete(parseScenario(JSON.parse(JSON.stringify(s))), data).line(line);
}
function gap(s: ReturnType<typeof scenario>, detail: RegExp) {
  assert.ok(incomplete(parseScenario(s), data).some(g => g.reason.includes("/issues/707") && detail.test(g.reason)));
}

for (const f of g.noncustodial)
  test(`MA signed release, stepchild ${f.age}, incapacity ${f.incapable}, wages ${f.wages}`, () => {
    const s = scenario([f.wages], f.age);
    const d = s.filingUnit.dependents[0];
    Object.assign(d, { relationship: "stepchild", eitcQualifyingChild: false, monthsInHome: f.months });
    s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: f.incapable } } };
    assert.ok(s.filingUnit.maForm1.people);
    const facts = s.filingUnit.maForm1.people[d.id];
    if (f.award) gap(s, /release/);
    else assert.equal(award(s), 0);
    for (const status of statuses) {
      facts.dependency = status;
      assert.equal(award(s), status === "signed-release" ? f.award : 0);
    }
  });

test("MA an older noncustodial child's unknown incapacity is material even without residence", () => {
  const s = scenario([50000], 15);
  const d = s.filingUnit.dependents[0];
  Object.assign(d, { monthsInHome: 0, eitcQualifyingChild: false, permanentlyDisabled: true });
  gap(s, /self-care/);
  for (const incapable of switches) {
    s.filingUnit.maForm1 = { people: { [d.id]: { dependency: "signed-release", incapableAtYearEnd: incapable } } };
    if (incapable === undefined) gap(s, /self-care/);
    else assert.equal(award(s), incapable ? g.rate : 0);
  }
  d.age = 5;
  for (const incapable of switches) {
    s.filingUnit.maForm1 = { people: { [d.id]: { dependency: "signed-release", incapableAtYearEnd: incapable } } };
    assert.equal(award(s), g.rate);
  }
});

test("MA a short-stay senior's December membership decides the age route even with no care", () => {
  const f = g.senior;
  const s = scenario([50000], f.age);
  const d = s.filingUnit.dependents[0];
  d.relationship = "other";
  d.monthsInHome = 0;
  assert.equal(award(s), 0);
  d.monthsInHome = f.months;
  for (const member of switches) {
    s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: member } } };
    if (member === undefined) gap(s, /year-end household/);
    else assert.equal(award(s), member ? f.member : f.notMember);
  }
  for (const incapable of switches) {
    s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: true, incapableAtYearEnd: incapable } } };
    assert.equal(award(s), f.member);
  }
});

test("MA an unlisted recipient's actual dependency and December birthday decide the count", () => {
  const s = scenario([50000]);
  s.filingUnit.dependentCare = { persons: [{ personId: "visitor", ageAtCare: 12, netExpenses: 3000 }] };
  s.filingUnit.maForm1 = { people: { visitor: { dependency: "dependent" } } };
  assert.ok(s.filingUnit.maForm1.people);
  const facts = s.filingUnit.maForm1.people.visitor;
  gap(s, /unlisted/);
  for (const age of [12, 13]) {
    facts.ageAtYearEnd = age;
    for (const status of statuses) {
      facts.dependency = status;
      assert.equal(award(s), age === 12 && (status === "dependent" || status === "signed-release") ? g.rate : 0);
    }
  }
  facts.incapableAtYearEnd = true;
  facts.dependency = "section-21-only";
  for (const age of [undefined, 12, 13]) {
    facts.ageAtYearEnd = age;
    assert.equal(award(s), g.rate);
  }
  for (const resident of switches) {
    facts.principalHomeOverHalfYear = resident;
    assert.equal(award(s), resident === false ? 0 : g.rate);
    facts.dependency = "released-to-other-parent";
    assert.equal(award(s), 0);
    facts.dependency = "section-21-only";
  }
});

test("MA care during the year and permanent disability do not decide a supplied year-end fact", () => {
  const s = scenario([50000], 30);
  const d = s.filingUnit.dependents[0];
  for (const permanent of [false, true]) {
    d.permanentlyDisabled = permanent;
    for (const incapable of [false, true]) {
      s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: incapable } } };
      assert.equal(award(s), incapable ? g.rate : 0);
    }
  }
});

test("MA distinguishes a student's unspecified deemed month from possible year-end incapacity", () => {
  const s = scenario(g.spouses.wages);
  const adult = s.filingUnit.adults[1];
  s.filingUnit.dependentCare = { persons: [], deemedEarningsMonths: [{ workerId: adult.id, month: 2 }] };
  adult.careFullTimeStudent = true;
  assert.equal(award(s), 0);
  adult.careFullTimeStudent = false;
  gap(s, /spouse/);
  for (const resident of switches)
    for (const incapable of switches) {
      s.filingUnit.maForm1 = {
        people: { [adult.id]: { principalHomeOverHalfYear: resident, incapableAtYearEnd: incapable } },
      };
      if (incapable === false || resident === false) assert.equal(award(s), 0);
      else if (incapable && resident) assert.equal(award(s), g.spouses.oneAllowed);
      else gap(s, /spouse/);
    }
  delete s.filingUnit.dependentCare;
  assert.equal(award(s), g.spouses.oneAllowed);
});

test("MA prices an assessed two-filer claim and a failed upkeep test before asking about the spouse oval", () => {
  const s = scenario(g.spouses.wages);
  const people = Object.fromEntries(
    s.filingUnit.adults.map(a => [a.id, { incapableAtYearEnd: true, principalHomeOverHalfYear: true }]),
  );
  s.filingUnit.maForm1 = { people };
  gap(s, /both filers/);
  for (const [count, amount] of [g.spouses.noClaim, g.spouses.oneAllowed, g.spouses.twoAllowed].entries()) {
    s.filingUnit.maForm1.assessedSpouseCount = count;
    assert.equal(award(s), amount);
  }
  delete s.filingUnit.maForm1.assessedSpouseCount;
  s.filingUnit.maForm1.paidOverHalfHomeUpkeep = false;
  assert.equal(award(s), 0);
});

function stage() {
  const i = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    income: 50000,
    tax: 0,
    expected: {},
    net: 0,
    childAges: [5],
  });
  i.data = data.jurisdictions[0];
  return i;
}
const calculate = createStateCreditCalculator({ federalData: data.federal });
function stageAward(i: ReturnType<typeof stage>) {
  const r = calculate(i);
  assert.equal(r.status, "complete", JSON.stringify(r));
  return r.value.returnLines[line];
}

test("MA upkeep on a claimable filer is material only for a potentially positive award", () => {
  const i = stage();
  i.filingUnit.adults[0].claimableAsDependent = true;
  for (const upkeep of switches) {
    i.filingUnit.maForm1 = { paidOverHalfHomeUpkeep: upkeep };
    if (upkeep === undefined) {
      const r = calculate(i);
      assert.equal(r.status, "incomplete");
      assert.match(r.gaps[0].reason, /maintaining the home.*issues\/707/);
    } else assert.equal(stageAward(i), upkeep ? g.rate : 0);
  }
  i.filingUnit.dependents = [];
  for (const upkeep of switches) {
    i.filingUnit.maForm1 = { paidOverHalfHomeUpkeep: upkeep };
    assert.equal(stageAward(i), 0);
  }
  const s = scenario([50000], 5);
  s.housingSubsidyStatus = "subsidized";
  for (const upkeep of switches) {
    s.filingUnit.maForm1 = { paidOverHalfHomeUpkeep: upkeep };
    if (upkeep === undefined) gap(s, /maintaining the home/);
    else assert.equal(award(s), upkeep ? g.rate : 0);
  }
});

test("MA saved identities join the household roster once for both paid and unpaid recipients", () => {
  const f = g.saved;
  const s = scenario([f.wages], f.childAge);
  const id = s.filingUnit.dependents[0].id;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [0], receivedFederalCredit: false };
  gap(s, /saved Form 2441/);
  s.filingUnit.maForm1 = { filedCarePersonIds: [id] };
  assert.equal(award(s), f.samePerson);
  s.filingUnit.maForm1 = {
    filedCarePersonIds: ["visitor"],
    people: { visitor: { dependency: "signed-release", ageAtYearEnd: 5 } },
  };
  assert.equal(award(s), f.additionalPerson);
  delete s.filingUnit.maForm1;
  s.filingUnit.paScheduleDC.qualifyingExpenses = [f.expenses];
  gap(s, /saved Form 2441/);
  s.filingUnit.maForm1 = { filedCarePersonIds: [id] };
  assert.equal(award(s), f.samePerson);
  s.filingUnit.maForm1 = {
    filedCarePersonIds: ["other"],
    people: { other: { dependency: "signed-release", ageAtYearEnd: 5 } },
  };
  assert.equal(award(s), f.additionalPerson);
  assert.ok(s.filingUnit.maForm1.people);
  s.filingUnit.maForm1.people.other.dependency = "released-to-other-parent";
  assert.equal(award(s), f.samePerson);
});

test("MA filed-only state stage resolves overlaps, release, and zero before requiring recipient identity", () => {
  const i = stage();
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1, careNetExpenses: g.saved.expenses };
  const facts: NonNullable<FilingUnit["maForm1"]> = {
    people: { visitor: { dependency: "signed-release", ageAtYearEnd: 5 } },
  };
  i.filingUnit.maForm1 = facts;
  for (const ids of [undefined, ["child-0"], ["visitor"]]) {
    facts.filedCarePersonIds = ids;
    if (!ids) assert.equal(calculate(i).status, "incomplete");
    else assert.equal(stageAward(i), g.saved.additionalPerson);
    facts.paidOverHalfHomeUpkeep = false;
    assert.equal(stageAward(i), 0);
    delete facts.paidOverHalfHomeUpkeep;
  }
  assert.ok(facts.people);
  facts.people.visitor.dependency = "ineligible";
  assert.equal(stageAward(i), g.saved.samePerson);
  delete facts.filedCarePersonIds;
  i.filingUnit.dependentCare = { persons: [{ personId: "visitor", ageAtCare: 45, netExpenses: 0 }] };
  assert.equal(calculate(i).status, "incomplete");
});

test("MA reconciles only material W-2 differences in each state pass, including older saves", () => {
  for (const preliminary of [true, false])
    for (const f of g.exclusions) {
      const i = inputFor({ jurisdiction: "US-MA", wages: [50000], preliminary });
      i.data = data.jurisdictions[0];
      i.filingUnit.paScheduleDC = {
        qualifyingExpenses: [0],
        receivedFederalCredit: false,
        excludedDependentCareBenefits: f.entered,
      };
      const federal = i.federal.pass === "final" ? i.federal.lines : i.federal.linesBeforeIncomeTaxSalt;
      federal.additionalLines = { careExcludedBenefits: f.filed };
      for (const source of [undefined, "household", "filed"] as const) {
        i.filingUnit.maForm1 = { exclusionSource: source };
        const r = calculateStateBase(i, { federalData: data.federal });
        if (!source && f.householdAddition !== f.filedAddition) {
          assert.equal(r.status, "incomplete");
          assert.match(r.gaps[0].reason, /issues\/707/);
        } else {
          assert.equal(r.status, "complete");
          assert.equal(r.value[0].additions, source === "filed" ? f.filedAddition : f.householdAddition);
        }
      }
    }
});

test("MA independently tests state-only incapacity and section 21 dependency", () => {
  const s = scenario([50000], 30);
  const d = s.filingUnit.dependents[0];
  d.otherDependentCreditEligible = false;
  const people: NonNullable<NonNullable<FilingUnit["maForm1"]>["people"]> = { [d.id]: { incapableAtYearEnd: true } };
  s.filingUnit.maForm1 = { people };
  gap(s, /custodial-parent/);
  for (const dependency of statuses) {
    people[d.id].dependency = dependency;
    assert.equal(award(s), dependency === "ineligible" || dependency === "released-to-other-parent" ? 0 : g.rate);
  }
  s.filingUnit.dependents = [];
  people[d.id] = { ageAtYearEnd: 30, dependency: "dependent", principalHomeOverHalfYear: true };
  gap(s, /unlisted/);
  for (const incapable of [false, true]) {
    people[d.id].incapableAtYearEnd = incapable;
    assert.equal(award(s), incapable ? g.rate : 0);
  }
});

test("MA release fixes a child's claim across every residence and membership answer", () => {
  const s = scenario([50000], 5);
  const d = s.filingUnit.dependents[0];
  for (const member of switches)
    for (const resident of switches) {
      s.filingUnit.maForm1 = {
        people: {
          [d.id]: { dependency: "signed-release", memberAtYearEnd: member, principalHomeOverHalfYear: resident },
        },
      };
      assert.equal(award(s), g.rate);
    }
});

test("MA resolves a filed recipient count alongside a saved zero-dollar care claim", () => {
  const i = stage();
  i.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [0] };
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1 };
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.match(r.gaps[0].reason, /issues\/707/);
  i.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  assert.equal(stageAward(i), g.rate);
});

test("MA uses the reconciled exclusion for its federal-limit plausibility check", () => {
  const i = inputFor({ jurisdiction: "US-MA", wages: [50000] });
  i.data = data.jurisdictions[0];
  i.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 8000 };
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careExcludedBenefits: 6000 };
  for (const source of [undefined, "household", "filed"] as const) {
    i.filingUnit.maForm1 = { exclusionSource: source };
    const r = calculateStateBase(i, { federalData: data.federal });
    if (source === "filed") {
      assert.equal(r.status, "complete");
      assert.equal(r.value[0].additions, 1000);
    } else {
      assert.equal(r.status, "incomplete");
      assert.match(r.gaps[0].reason, /issues\/667/);
    }
  }
});

test("MA stores both DOR fringe-benefit limits, including the separate-return amount", () => {
  const set = data.jurisdictions[0].incomeTax.base;
  assert.equal(set.status, "available");
  const rule = set.programs.find(p => p.id === "ma-wage-base");
  assert.ok(rule);
  assert.deepEqual(
    ["dependent-care-exclusion-maximum", "dependent-care-exclusion-maximum-separate"].map(k => rule.params[k]),
    [5000, 2500].map(value => ({
      status: "available",
      value,
      unit: "USD/year",
      evidence: {
        sources: value === 2500 ? ["p669-ma-fringe"] : ["p4-ne-ma-conformity-2026", "p669-ma-fringe"],
        vintage: "2026",
        basis: "published",
        estimated: false,
      },
    })),
  );
});

test("MA a named filed-only recipient outside both rosters still needs actual state facts", () => {
  const i = stage();
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1 };
  i.filingUnit.maForm1 = { filedCarePersonIds: ["visitor"] };
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.match(r.gaps[0].reason, /unlisted.*issues\/707/);
  i.filingUnit.maForm1.people = { visitor: { dependency: "released-to-other-parent" } };
  assert.equal(stageAward(i), g.rate);
});

test("MA applies the selected state filing status and upkeep before the assessed spouse count", () => {
  const i = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    status: "married-filing-jointly",
    income: 50000,
    tax: 0,
    expected: {},
    net: 0,
  });
  i.data = data.jurisdictions[0];
  for (const count of [undefined, 0, 1, 2]) {
    i.filingUnit.maForm1 = { assessedSpouseCount: count };
    i.base.filingStatus = "single";
    assert.equal(stageAward(i), 0);
    i.base.filingStatus = "married-filing-jointly";
    i.filingUnit.maForm1.paidOverHalfHomeUpkeep = false;
    assert.equal(stageAward(i), 0);
  }
});

test("MA a dependent who moved out before year end fails the incapacity route after seven months at home", () => {
  const s = scenario([50000], 30);
  const d = s.filingUnit.dependents[0];
  d.monthsInHome = 7;
  for (const member of switches) {
    s.filingUnit.maForm1 = {
      people: { [d.id]: { dependency: "dependent", incapableAtYearEnd: true, memberAtYearEnd: member } },
    };
    assert.equal(award(s), member === false ? 0 : g.rate);
  }
});

test("MA both sources agree on the household wage addition for a saved fully reimbursed claim", () => {
  const s = scenario([50000], 5);
  s.filingUnit.paScheduleDC = {
    receivedFederalCredit: false,
    qualifyingExpenses: [0],
    excludedDependentCareBenefits: 7500,
  };
  for (const source of [undefined, "household", "filed"] as const) {
    s.filingUnit.maForm1 = { exclusionSource: source, filedCarePersonIds: ["child-5"] };
    const r = complete(parseScenario(s), data);
    assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 52500);
    assert.equal(r.line(line), g.rate);
  }
});

test("MA an affirmative saved receipt distinguishes an unattributed federal claim from zero expenses", () => {
  const i = stage();
  i.filingUnit.paScheduleDC = { qualifyingExpenses: [0], receivedFederalCredit: true };
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.match(r.gaps[0].reason, /saved Form 2441.*issues\/707/);
  i.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  assert.equal(stageAward(i), g.rate);
});

test("MA preserves the complete state count across anonymous federal claims, including zero-dollar saved people", () => {
  const s = scenario([50000], 5);
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [0], receivedFederalCredit: false };
  const i = stage();
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 2 };
  for (const completeRoster of [undefined, true] as const) {
    s.filingUnit.maForm1 = i.filingUnit.maForm1 = { allQualifyingPeopleIdentified: completeRoster };
    if (completeRoster) {
      assert.equal(award(s), g.rate);
      assert.equal(stageAward(i), g.rate);
    } else {
      gap(s, /saved Form 2441/);
      assert.equal(calculate(i).status, "incomplete");
    }
    s.filingUnit.maForm1.paidOverHalfHomeUpkeep = false;
    assert.equal(award(s), 0);
    assert.equal(stageAward(i), 0);
  }
  s.filingUnit.dependents = [];
  s.filingUnit.maForm1 = {};
  gap(s, /saved Form 2441/);
  s.filingUnit.maForm1.allQualifyingPeopleIdentified = true;
  assert.equal(award(s), 0);
});
