import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { federalDataSchema } from "../../../src/us/data/schema.ts";
import { calculate, candidate, child, scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const data = federalDataSchema.parse(
  parse(readFileSync(new URL("../../../data/us/2026/federal.yaml", import.meta.url), "utf8")),
);
const run = (s: UsScenario) => calculate(parseScenario(s), candidate(), data);
function claim(s: UsScenario, expenses: number[], excluded = 0) {
  s.filingUnit.dependentCare = {
    persons: expenses.map((netExpenses, i) => ({ personId: `person-${i}`, ageAtCare: 5, netExpenses })),
    excludedDependentCareBenefits: excluded,
  };
  return s;
}

test("line 8 applies every published upper bound and the dollar on either side for all filing statuses", () => {
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    for (const [other, joint, before] of golden.line8UpperBounds) {
      const end = status === "married-filing-jointly" ? joint : other;
      for (const [agi, expected] of [
        [end - 1, before],
        [end, before],
        [end + 1, before - 1],
      ]) {
        const wages = status === "married-filing-jointly" ? [agi - 500, 500] : [agi];
        assert.equal(
          run(claim(scenario(wages, status), [100])).additionalLines.careTentativeCredit,
          expected,
          `${status} at ${agi}`,
        );
      }
    }
  }
  for (const [agi, credit] of [
    [85000.49, 15],
    [85000.5, 15],
    [400000, 10],
  ])
    assert.equal(run(claim(scenario([agi]), [50])).additionalLines.careTentativeCredit, credit);
  assert.equal(run(claim(scenario([85000.5]), [100])).additionalLines.careTentativeCredit, 29);
});

test("lines 2, 3 and 31 cap total net expenses once and reduce the ceiling by filed excluded benefits", () => {
  for (const { expenses, excluded, basis, credit } of golden.expenseLimits) {
    const federal = run(claim(scenario([50000]), expenses, excluded));
    assert.equal(federal.additionalLines.careExpenseBasis, basis);
    assert.equal(federal.additionalLines.dependentCareCredit, credit);
    assert.equal(federal.adjustedGrossIncome, 50000);
  }
});

test("the age at service, incapacity and qualifying-person count govern line 2", () => {
  const s = scenario([50000]);
  s.filingUnit.dependents = [
    child("teen", { age: 13, eligibleSsn: false }),
    child("newborn", { age: 0, monthsInHome: 1, eligibleSsn: false }),
  ];
  const persons = [
    { personId: "teen", ageAtCare: 12, netExpenses: 4000 },
    { personId: "newborn", ageAtCare: 0, netExpenses: 0 },
  ];
  s.filingUnit.dependentCare = { persons };
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.both);
  persons[0].ageAtCare = 13;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.newbornOnly);
  s.filingUnit.dependentCare.persons[0].incapableOfSelfCare = true;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.both);
  s.filingUnit.dependents[0].monthsInHome = 6;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.newbornOnly);
  s.filingUnit.dependents[0].monthsInHome = 7;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.both);
  s.filingUnit.dependentCare.persons[1].residenceTestMet = false;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.teenOnly);
  s.filingUnit.dependents[0].monthsInHome = 2;
  s.filingUnit.dependentCare.persons[0].residenceTestMet = true;
  assert.equal(run(s).additionalLines.dependentCareCredit, golden.qualification.teenOnly);
  const joint = scenario([25000, 25000]);
  joint.filingUnit.dependentCare = {
    persons: [{ personId: "adult-1", ageAtCare: 40, netExpenses: 3000, incapableOfSelfCare: true }],
  };
  assert.equal(run(joint).additionalLines.dependentCareCredit, golden.qualification.incapableSpouse);
  const single = scenario([50000]);
  single.filingUnit.dependentCare = {
    persons: [{ personId: "adult-0", ageAtCare: 40, netExpenses: 3000, incapableOfSelfCare: true }],
  };
  assert.equal(run(single).additionalLines.dependentCareCredit ?? 0, golden.qualification.selfCare);
  assert.throws(() =>
    parseScenario({ ...s, filingUnit: { ...s.filingUnit, dependentCare: { persons: [persons[0], persons[0]] } } }),
  );
  persons[0].ageAtCare = 2;
  assert.throws(() => parseScenario(s));
});

for (const status of ["single", "head-of-household"] as const) {
  test(`deemed earnings months require a joint return, including for ${status}`, () => {
    const s = claim(scenario([50000], status), [3000]);
    assert.ok(s.filingUnit.dependentCare);
    s.filingUnit.dependentCare.deemedEarningsMonths = [{ workerId: "adult-0", month: 2, actualEarnedIncome: 0 }];
    assert.throws(() => parseScenario(s), /one spouse on a joint return/);
  });
}

test("lines 4 and 5 use the lower spouse's earned wages and the greater of actual or deemed monthly earnings", () => {
  for (const [low, count, basis, credit] of golden.jointEarnings) {
    for (const wages of [
      [50000 - low, low],
      [low, 50000 - low],
    ]) {
      const federal = run(claim(scenario(wages), Array(count).fill(3000))).additionalLines;
      assert.equal(federal.careExpenseBasis, basis);
      assert.equal(federal.dependentCareCredit, credit);
    }
  }
  const fractional = run(claim(scenario([48999.5, 1000.5]), [3000]));
  assert.equal(fractional.additionalLines.careExpenseBasis, 1001);
  for (const [count, basis, credit] of golden.deemedMonths) {
    const s = claim(scenario([49700, 300]), Array(count).fill(3000));
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    care.deemedEarningsMonths = [{ workerId: "adult-1", month: 2, actualEarnedIncome: 100 }];
    assert.equal(run(s).additionalLines.careExpenseBasis, basis);
    assert.equal(run(s).additionalLines.dependentCareCredit, credit);
    care.deemedEarningsMonths[0].workerId = "adult-0";
    assert.equal(run(s).additionalLines.careExpenseBasis, 300);
    care.deemedEarningsMonths[0].workerId = "adult-1";
    care.deemedEarningsMonths.push({ workerId: "adult-0", month: 2, actualEarnedIncome: 0 });
    assert.throws(() => parseScenario(s));
    care.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, actualEarnedIncome: 301 }];
    assert.throws(() => run(s), /Monthly earnings/);
  }
  const s = claim(scenario([48000, 2000]), [3000]);
  Object.assign(s.filingUnit.adults[1], { traditional401kAnnual: 1000, annualQualifyingPension: 1000 });
  assert.equal(run(s).additionalLines.dependentCareCredit, 350);
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.deemedEarningsMonths = [{ workerId: "adult-1", month: 3, actualEarnedIncome: 400 }];
  assert.equal(run(s).additionalLines.dependentCareCredit, 350);
});

test("Schedule 3 applies care before education, saver and child credits in the same election", () => {
  const s = claim(scenario([34000], "head-of-household"), [1500]);
  s.filingUnit.dependents = [child("person-0", { age: 5 })];
  s.filingUnit.adults[0].roth401kAnnual = 100;
  s.filingUnit.nonrefundableEducationCredit = 350;
  const f = run(s);
  assert.deepEqual(
    {
      line18: f.taxBeforeCredits,
      care: f.additionalLines.dependentCareCredit,
      education: f.additionalLines.nonrefundableEducationCredit,
      saver: f.additionalLines.saversCredit,
      child: f.childTaxCredit,
      additionalChild: f.additionalChildTaxCredit,
    },
    golden.creditOrder,
  );
  assert.equal(f.nonrefundableCredits, 988);
  s.filingUnit.nonrefundableEducationCredit = 1000;
  assert.equal(run(s).additionalLines.nonrefundableEducationCredit, 388);
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons[0].netExpenses = 6000;
  assert.equal(run(s).additionalLines.dependentCareCredit, 988);
  const none = scenario([50000]);
  assert.deepEqual(run(none), run(claim(scenario([50000]), [])));
});
