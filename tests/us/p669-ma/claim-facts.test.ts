import assert from "node:assert/strict";
import test from "node:test";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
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
  for (const months of [0, f.months]) {
    d.monthsInHome = months;
    for (const member of switches) {
      s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: member } } };
      if (member === undefined) gap(s, /year-end household/);
      else assert.equal(award(s), member ? f.member : f.notMember);
    }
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
  gap(s, /unlisted/);
  facts.memberAtYearEnd = false;
  assert.equal(award(s), 0);
  facts.memberAtYearEnd = true;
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

test("MA keeps the spouse gap for an unlabelled deemed month even when the spouse is a full-time student", () => {
  const s = scenario(g.spouses.wages);
  const adult = s.filingUnit.adults[1];
  const month: { workerId: string; month: number; reason?: "student" | "incapable" } = {
    workerId: adult.id,
    month: 2,
  };
  s.filingUnit.dependentCare = { persons: [], deemedEarningsMonths: [month] };
  adult.careFullTimeStudent = true;
  gap(s, /spouse/);
  month.reason = "student";
  gap(s, /spouse/);
  s.filingUnit.maForm1 = { people: { [adult.id]: { incapableAtYearEnd: false } } };
  assert.equal(award(s), 0);
  delete s.filingUnit.maForm1;
  delete month.reason;
  for (const student of [true, false]) {
    adult.careFullTimeStudent = student;
    delete s.filingUnit.maForm1;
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
  people[d.id].incapableAtYearEnd = false;
  assert.equal(award(s), 0);
  people[d.id].incapableAtYearEnd = true;
  gap(s, /unlisted/);
  for (const member of [false, true]) {
    people[d.id].memberAtYearEnd = member;
    assert.equal(award(s), member ? g.rate : 0);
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

test("MA a dependent after seven months at home needs December membership for the incapacity route", () => {
  const s = scenario([50000], 30);
  const d = s.filingUnit.dependents[0];
  d.monthsInHome = 7;
  for (const member of switches) {
    s.filingUnit.maForm1 = {
      people: { [d.id]: { dependency: "dependent", incapableAtYearEnd: true, memberAtYearEnd: member } },
    };
    if (member === undefined) gap(s, /year-end household/);
    else assert.equal(award(s), member ? g.rate : 0);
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

test("MA requires year-end incapacity confirmation when a dependent or spouse had care-time incapacity", () => {
  const f = g.recovery;
  const s = scenario([f.wages], f.dependentAge);
  const d = s.filingUnit.dependents[0];
  s.filingUnit.dependentCare = {
    persons: [{ personId: d.id, ageAtCare: f.dependentAge, netExpenses: f.carePaid, incapableOfSelfCare: true }],
  };
  gap(s, /self-care/);
  s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: false } } };
  const recovered = complete(parseScenario(s), data);
  assert.equal(recovered.line(line), f.recoveredAward);
  assert.equal(recovered.income.federal.additionalLines.dependentCareCredit, f.federalCredit);
  assert.equal(recovered.bar.tax.netYearlyTax, f.recoveredTax);
  s.filingUnit.maForm1 = { people: { [d.id]: { incapableAtYearEnd: true } } };
  const incapable = complete(parseScenario(s), data);
  assert.equal(incapable.line(line), f.incapableAward);
  assert.equal(incapable.income.federal.additionalLines.dependentCareCredit, f.federalCredit);
  assert.equal(incapable.bar.tax.netYearlyTax, f.incapableTax);

  const joint = scenario(g.spouses.wages);
  const spouse = joint.filingUnit.adults[1];
  joint.filingUnit.dependentCare = {
    persons: [
      {
        personId: spouse.id,
        ageAtCare: spouse.age,
        netExpenses: f.carePaid,
        incapableOfSelfCare: true,
        residenceTestMet: true,
      },
    ],
  };
  gap(joint, /spouse/);
  joint.filingUnit.maForm1 = { people: { [spouse.id]: { incapableAtYearEnd: false } } };
  assert.equal(award(joint), g.spouses.noClaim);
  joint.filingUnit.maForm1 = { people: { [spouse.id]: { incapableAtYearEnd: true } } };
  assert.equal(award(joint), g.spouses.oneAllowed);
});

test("MA treats mismatched filed Form 2441 totals and standalone Part III exclusions as unnamed recipients", () => {
  const f = g.filedTotals;
  const i = stage();
  assert.equal(i.federal.pass, "final");
  i.filingUnit.dependentCare = {
    persons: [{ personId: "child-0", ageAtCare: f.childAge, netExpenses: f.householdExpenses }],
  };
  i.federal.lines.additionalLines = { careQualifyingPersons: 1, careNetExpenses: f.filedExpenses };
  const mismatch = calculate(i);
  assert.equal(mismatch.status, "incomplete");
  assert.match(mismatch.gaps[0].reason, /saved Form 2441.*issues\/707/);
  i.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  assert.equal(stageAward(i), f.samePerson);
  i.filingUnit.maForm1 = { allQualifyingPeopleIdentified: true };
  assert.equal(stageAward(i), f.samePerson);
  i.filingUnit.maForm1 = {
    filedCarePersonIds: ["parent-65"],
    people: {
      "parent-65": {
        dependency: "dependent",
        ageAtYearEnd: 65,
        incapableAtYearEnd: true,
        principalHomeOverHalfYear: true,
        memberAtYearEnd: true,
      },
    },
  };
  assert.equal(stageAward(i), f.withParent);

  const part3 = stage();
  part3.filingUnit.dependents = [];
  assert.equal(part3.federal.pass, "final");
  part3.federal.lines.additionalLines = { careExcludedBenefits: f.part3Exclusion };
  const missingPart3 = calculate(part3);
  assert.equal(missingPart3.status, "incomplete");
  assert.match(missingPart3.gaps[0].reason, /saved Form 2441.*issues\/707/);
  part3.filingUnit.maForm1 = { allQualifyingPeopleIdentified: true };
  assert.equal(stageAward(part3), f.noPeople);
  part3.filingUnit.maForm1 = {
    filedCarePersonIds: ["child-5"],
    people: {
      "child-5": {
        dependency: "dependent",
        ageAtYearEnd: f.childAge,
        principalHomeOverHalfYear: true,
        memberAtYearEnd: true,
      },
    },
  };
  assert.equal(stageAward(part3), f.unnamedChild);
});

test("MA preserves an attested complete state roster when a federal-only ID is added", () => {
  const f = g.completeRosterWithFiledId;
  const s = scenario([f.wages], f.childAge);
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [f.savedExpenses], receivedFederalCredit: false };
  s.filingUnit.maForm1 = { allQualifyingPeopleIdentified: true };
  assert.equal(award(s), f.award);
  s.filingUnit.maForm1.filedCarePersonIds = ["released-child"];
  assert.equal(award(s), f.award);
  delete s.filingUnit.maForm1.allQualifyingPeopleIdentified;
  gap(s, /unlisted/);
  s.filingUnit.maForm1 = {
    allQualifyingPeopleIdentified: true,
    filedCarePersonIds: ["released-child"],
    people: { "released-child": { dependency: "signed-release", ageAtYearEnd: f.childAge } },
  };
  assert.equal(award(s), f.addedAward);
});

test("MA requires December membership confirmation for a seven-month senior stay", () => {
  const f = g.partialYearSenior;
  const s = scenario([f.wages], f.age);
  const d = s.filingUnit.dependents[0];
  d.relationship = "other";
  d.monthsInHome = f.months;
  gap(s, /year-end household/);
  s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: false } } };
  assert.equal(award(s), f.left);
  s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: true } } };
  assert.equal(award(s), f.stayed);
  d.monthsInHome = 12;
  delete s.filingUnit.maForm1;
  assert.equal(award(s), f.stayed);
  s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: false } } };
  assert.equal(award(s), f.left);
});

test("MA honors memberAtYearEnd false for an ordinary child under 13 and an incapable spouse", () => {
  for (const months of [7, 8]) {
    const s = scenario([50000], 5);
    const d = s.filingUnit.dependents[0];
    d.monthsInHome = months;
    assert.equal(award(s), g.rate);
    s.filingUnit.maForm1 = { people: { [d.id]: { memberAtYearEnd: false } } };
    assert.equal(award(s), 0);
  }
  const joint = scenario(g.spouses.wages);
  const spouse = joint.filingUnit.adults[1];
  joint.filingUnit.maForm1 = {
    people: { [spouse.id]: { incapableAtYearEnd: true, principalHomeOverHalfYear: true, memberAtYearEnd: false } },
  };
  assert.equal(award(joint), g.spouses.noClaim);
  assert.ok(joint.filingUnit.maForm1.people);
  joint.filingUnit.maForm1.people[spouse.id].memberAtYearEnd = true;
  assert.equal(award(joint), g.spouses.oneAllowed);
});

test("MA requires year-end incapacity for a listed adult dependent named only in filed care IDs", () => {
  const i = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    income: 50000,
    tax: 0,
    expected: {},
    net: 0,
    childAges: [30],
    childrenQualify: false,
    otherDependents: [true],
  });
  i.data = data.jurisdictions[0];
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1 };
  i.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  const missingIncapacity = calculate(i);
  assert.equal(missingIncapacity.status, "incomplete");
  assert.match(missingIncapacity.gaps[0].reason, /self-care.*issues\/707/);
  i.filingUnit.maForm1.people = { "child-0": { incapableAtYearEnd: false } };
  assert.equal(stageAward(i), 0);
  i.filingUnit.maForm1.people = { "child-0": { incapableAtYearEnd: true } };
  assert.equal(stageAward(i), g.rate);

  const teen = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    income: 50000,
    tax: 0,
    expected: {},
    net: 0,
    childAges: [15],
  });
  teen.data = data.jurisdictions[0];
  assert.equal(teen.federal.pass, "final");
  teen.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 15, netExpenses: 0 }] };
  teen.federal.lines.additionalLines = { careQualifyingPersons: 1, careNetExpenses: 1000 };
  teen.filingUnit.maForm1 = { filedCarePersonIds: ["child-0"] };
  const missingTeen = calculate(teen);
  assert.equal(missingTeen.status, "incomplete");
  assert.match(missingTeen.gaps[0].reason, /self-care.*issues\/707/);
});

test("MA rejects an explicit empty filedCarePersonIds contradicting a federal qualifying-person count", () => {
  const i = stage();
  assert.equal(i.federal.pass, "final");
  i.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 100 }] };
  i.federal.lines.additionalLines = { careQualifyingPersons: 1 };
  i.filingUnit.maForm1 = { filedCarePersonIds: [] };
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.match(r.gaps[0].reason, /saved Form 2441.*issues\/707/);

  const s = scenario([50000], 5);
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 100 }] };
  assert.equal(award(s), g.rate);
  s.filingUnit.maForm1 = { filedCarePersonIds: [] };
  gap(s, /saved Form 2441/);
});

test("MA requires recipient identity for independently filed Form 2441 lines even when all totals match", () => {
  const f = g.matchingFiledTotals;
  const i = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    income: f.wages,
    tax: 2000,
    expected: {},
    net: 0,
    childAges: [f.childAge],
    childMonths: [0],
    childrenQualify: false,
    otherDependents: [true],
  });
  i.data = data.jurisdictions[0];
  i.filingUnit.dependentCare = {
    persons: [{ personId: "child-0", ageAtCare: f.childAge, netExpenses: f.carePaid, residenceTestMet: true }],
  };
  assert.equal(i.federal.pass, "final");
  i.federal.lines.taxBeforeCredits = 3823;
  i.federal.lines.additionalLines = {
    careQualifyingPersons: 1,
    careNetExpenses: f.carePaid,
    careExcludedBenefits: 0,
    careEarnedIncomeLimit: f.wages,
    careExpenseBasis: f.carePaid,
    careTentativeCredit: f.federalCredit,
    dependentCareCredit: f.federalCredit,
  };
  const release = { "child-0": { dependency: "signed-release" as const } };
  for (const calc of [calculate, calculateStateCredits]) {
    i.filingUnit.maForm1 = { people: release };
    const missingId = calc(i);
    assert.equal(missingId.status, "incomplete");
    assert.match(missingId.gaps[0].reason, /saved Form 2441.*issues\/707/);

    i.filingUnit.maForm1 = { people: release, filedCarePersonIds: ["child-0"] };
    const same = calc(i);
    assert.equal(same.status, "complete");
    assert.equal(same.value.returnLines[line], f.samePerson);

    i.filingUnit.maForm1 = { people: release, allQualifyingPeopleIdentified: true };
    const attested = calc(i);
    assert.equal(attested.status, "complete");
    assert.equal(attested.value.returnLines[line], f.samePerson);

    i.filingUnit.maForm1 = {
      filedCarePersonIds: ["parent-65"],
      people: {
        ...release,
        "parent-65": {
          dependency: "dependent",
          ageAtYearEnd: 65,
          incapableAtYearEnd: true,
          principalHomeOverHalfYear: true,
          memberAtYearEnd: true,
        },
      },
    };
    const withParent = calc(i);
    assert.equal(withParent.status, "complete");
    assert.equal(withParent.value.returnLines[line], f.withParent);
  }

  // Inconsistent filed expense basis through the standalone calculator without federalData still gaps.
  i.filingUnit.maForm1 = { people: release };
  i.federal.lines.additionalLines = { ...i.federal.lines.additionalLines, careExpenseBasis: f.carePaid * 2 };
  const inconsistent = calculateStateCredits(i);
  assert.equal(inconsistent.status, "incomplete");
  assert.match(inconsistent.gaps[0].reason, /saved Form 2441.*issues\/707/);

  // The household pipeline computes Form 2441 from dependentCare directly and carries those identities forward.
  const s = scenario([f.wages], f.childAge);
  const d = s.filingUnit.dependents[0];
  Object.assign(d, { monthsInHome: 0, eitcQualifyingChild: false });
  s.filingUnit.dependentCare = {
    persons: [{ personId: d.id, ageAtCare: f.childAge, netExpenses: f.carePaid, residenceTestMet: true }],
  };
  s.filingUnit.maForm1 = { people: { [d.id]: { dependency: "signed-release" } } };
  assert.equal(award(s), f.samePerson);
});

test("MA reads December household membership consistently for under-a-month stays and unlisted §21 recipients", () => {
  const f = g.underOneMonthSenior;
  const senior = scenario([f.wages], f.age);
  const parent = senior.filingUnit.dependents[0];
  Object.assign(parent, { relationship: "other", monthsInHome: f.months });
  gap(senior, /year-end household/);
  senior.filingUnit.maForm1 = { people: { [parent.id]: { memberAtYearEnd: false } } };
  const absent = complete(parseScenario(senior), data);
  assert.equal(absent.line(line), f.notMemberAward);
  assert.equal(absent.bar.tax.netYearlyTax, f.notMemberTax);
  senior.filingUnit.maForm1 = { people: { [parent.id]: { memberAtYearEnd: true } } };
  const present = complete(parseScenario(senior), data);
  assert.equal(present.line(line), f.memberAward);
  assert.equal(present.bar.tax.netYearlyTax, f.memberTax);

  // A 30-year-old §21-only recipient with incapacity and seven months of residence asks across both entry paths.
  const unlisted = scenario([f.wages]);
  unlisted.filingUnit.dependentCare = {
    persons: [
      { personId: "rel-30", ageAtCare: 30, netExpenses: 100, incapableOfSelfCare: true, residenceTestMet: true },
    ],
  };
  unlisted.filingUnit.maForm1 = {
    people: { "rel-30": { dependency: "section-21-only", ageAtYearEnd: 30, incapableAtYearEnd: true } },
  };
  gap(unlisted, /unlisted/);
  assert.ok(unlisted.filingUnit.maForm1.people);
  unlisted.filingUnit.maForm1.people["rel-30"].memberAtYearEnd = false;
  assert.equal(award(unlisted), 0);
  unlisted.filingUnit.maForm1.people["rel-30"].memberAtYearEnd = true;
  assert.equal(award(unlisted), g.rate);

  const listed = scenario([f.wages], 30);
  const dep = listed.filingUnit.dependents[0];
  Object.assign(dep, { monthsInHome: 7, otherDependentCreditEligible: false });
  listed.filingUnit.maForm1 = {
    people: { [dep.id]: { dependency: "section-21-only", incapableAtYearEnd: true } },
  };
  gap(listed, /year-end household/);
  assert.ok(listed.filingUnit.maForm1.people);
  listed.filingUnit.maForm1.people[dep.id].memberAtYearEnd = false;
  assert.equal(award(listed), 0);
  listed.filingUnit.maForm1.people[dep.id].memberAtYearEnd = true;
  assert.equal(award(listed), g.rate);
});

test("MA student-labelled deemed months do not settle December incapacity for the spouse", () => {
  const f = g.studentDeemedMonths;
  const s = scenario(f.wages, f.childAge);
  const childDep = s.filingUnit.dependents[0];
  const spouse = s.filingUnit.adults[1];
  spouse.careFullTimeStudent = true;
  s.filingUnit.dependentCare = {
    persons: [{ personId: childDep.id, ageAtCare: f.childAge, netExpenses: f.carePaid }],
    deemedEarningsMonths: f.months.map(month => ({ workerId: spouse.id, month, reason: "student" as const })),
  };
  gap(s, /spouse/);

  s.filingUnit.maForm1 = { people: { [spouse.id]: { incapableAtYearEnd: false } } };
  const capable = complete(parseScenario(s), data);
  assert.equal(capable.line(line), f.capableAward);
  assert.equal(capable.income.federal.additionalLines.dependentCareCredit, f.federalCredit);
  assert.equal(capable.bar.tax.netYearlyTax, f.capableTax);

  s.filingUnit.maForm1 = { people: { [spouse.id]: { incapableAtYearEnd: true, principalHomeOverHalfYear: true } } };
  const incapable = complete(parseScenario(s), data);
  assert.equal(incapable.line(line), f.incapableAward);
  assert.equal(incapable.income.federal.additionalLines.dependentCareCredit, f.federalCredit);
  assert.equal(incapable.bar.tax.netYearlyTax, f.incapableTax);

  s.filingUnit.maForm1 = { people: { [spouse.id]: { principalHomeOverHalfYear: false } } };
  assert.equal(award(s), f.capableAward);
  s.filingUnit.maForm1 = { people: { [spouse.id]: { memberAtYearEnd: false } } };
  assert.equal(award(s), f.capableAward);
});

test("MA permanently disabled §152 dependent qualifies through §6(x)(iii) without the §21 half-year test", () => {
  const f = g.disabledSection152;
  const s = scenario([f.wages], f.age);
  const parent = s.filingUnit.dependents[0];
  Object.assign(parent, { relationship: "other", monthsInHome: f.months, permanentlyDisabled: true });
  gap(s, /self-care/);

  s.filingUnit.maForm1 = { people: { [parent.id]: { incapableAtYearEnd: true } } };
  gap(s, /year-end household/);

  s.filingUnit.maForm1 = { people: { [parent.id]: { incapableAtYearEnd: true, memberAtYearEnd: true } } };
  const qualifying = complete(parseScenario(s), data);
  assert.equal(qualifying.line(line), f.memberAward);
  assert.equal(qualifying.bar.tax.netYearlyTax, f.memberTax);

  s.filingUnit.maForm1 = { people: { [parent.id]: { incapableAtYearEnd: true, memberAtYearEnd: false } } };
  const absent = complete(parseScenario(s), data);
  assert.equal(absent.line(line), f.notMemberAward);
  assert.equal(absent.bar.tax.netYearlyTax, f.notMemberTax);

  s.filingUnit.maForm1 = { people: { [parent.id]: { incapableAtYearEnd: false, memberAtYearEnd: true } } };
  assert.equal(award(s), f.notMemberAward);

  // Without §152 dependency, the §21-only route still requires more than half the year in the home.
  s.filingUnit.maForm1 = {
    people: { [parent.id]: { dependency: "section-21-only", incapableAtYearEnd: true, memberAtYearEnd: true } },
  };
  assert.equal(award(s), 0);

  // An unlisted §152 dependent who lived under half the year needs an explicit permanent-disability answer.
  const unlisted = scenario([f.wages]);
  unlisted.filingUnit.maForm1 = {
    people: {
      "parent-60": {
        dependency: "dependent",
        ageAtYearEnd: f.age,
        principalHomeOverHalfYear: false,
        incapableAtYearEnd: true,
        memberAtYearEnd: true,
      },
    },
  };
  gap(unlisted, /unlisted/);
  assert.ok(unlisted.filingUnit.maForm1.people);
  unlisted.filingUnit.maForm1.people["parent-60"].permanentlyDisabled = false;
  assert.equal(award(unlisted), 0);
  unlisted.filingUnit.maForm1.people["parent-60"].permanentlyDisabled = true;
  assert.equal(award(unlisted), f.memberAward);
});

test("MA complete attestation ignores filed care IDs on a listed adult dependent", () => {
  const i = creditInput({
    id: credit,
    jurisdiction: "US-MA",
    income: 50000,
    tax: 0,
    expected: {},
    net: 0,
    childAges: [30],
    childrenQualify: false,
    otherDependents: [true],
  });
  i.data = data.jurisdictions[0];
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1 };
  i.filingUnit.maForm1 = { allQualifyingPeopleIdentified: true, filedCarePersonIds: ["child-0"] };
  assert.equal(stageAward(i), 0);
  delete i.filingUnit.maForm1.allQualifyingPeopleIdentified;
  const missingIncapacity = calculate(i);
  assert.equal(missingIncapacity.status, "incomplete");
  assert.match(missingIncapacity.gaps[0].reason, /self-care.*issues\/707/);
});
