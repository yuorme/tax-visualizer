import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = productionYear(2026);
// Signed annual dollars worked in docs/verification/2026/us/p1153.md.
const cases = [
  ["US-VA", "Retirement", "vaDisabilityIncome-1", "0", "15000", 9709, 8846],
  ["US-WV", "Retirement", "wvSurvivor-1", "none", "first-qualified", 9093, 8691],
  ["US-WV", "Retirement", "wvDisabled-1", "false", "true", 9093, 8756],
  ["US-HI", "Household", "hiDisability-1", "false", "true", 9924, 9507],
  ["US-OR", "Household", "orSevereDisability-1", "false", "true", 11220.72, 10957.72],
  ["US-MN", "Home", "mnRenterDisabled", "false", "true", 8409, 8232],
  ["US-NE", "Dependent care", "neReservation", "0", "1000", 4968, 3968],
  ["US-NJ", "Home", "njTaxableRental", "true", "false", 8588.4, 9264.4],
  ["US-CA", "Household", "caRenterEligible", "true", "false", 9211, 9271],
  ["US-OH", "Retirement", "ohPriorLumpSumDistributionCredit", "false", "true", 12044, 12094],
] as const;

function renter(home: UsScenario["home"]) {
  const s = defaultUsScenario();
  s.home = home;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, ...(home !== "US-NJ" && { monthlyQualifyingRent: 1500 }) };
  const unit = s.filingUnit;
  Object.assign(unit.adults[0], {
    grossAnnualWages: 50000,
    annualHealthPremium: 0,
    traditional401kAnnual: 0,
    roth401kAnnual: 0,
  });
  if (["US-OH", "US-OR", "US-WV"].includes(home))
    s.homeOverrides = {
      home,
      year: s.year,
      cityEffectivePercentOfGross: 0,
      ...(home === "US-OH" && { countyEffectivePercentOfGross: 0 }),
    };
  if (home === "US-OH") {
    Object.assign(unit.adults[0], { age: 65, grossAnnualWages: 70000 });
    unit.ohPriorLumpSumRetirementCredit = false;
  }
  if (home === "US-NE") {
    unit.filingStatus = "head-of-household";
    unit.dependents = [
      {
        id: "child-1",
        age: 4,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
        neQualifyingCareProgram: true,
      },
    ];
  }
  return s;
}
function saved(s: UsScenario) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(draft);
  return draft;
}
for (const [state, topic, id, usual, exception, total, other] of cases)
  for (const away of [false, true])
    test(`${id} in the ${away ? "destination" : "home"} column`, () => {
      const s = renter(state);
      if (state === "US-WV") {
        if (id === "wvSurvivor-1") s.filingUnit.adults[0].wvDisabled = false;
        else s.filingUnit.adults[0].wvSurvivor = "none";
      }
      const destination = away ? state : undefined;
      if (away) {
        s.home = "US-TX";
        delete s.homeOverrides;
      }
      const view = viewSchema.parse({ destination });
      function price(scenario: UsScenario) {
        const estimate = topicEstimate({ scenario, destination, chartMembers: [state] }, data);
        const col = away ? estimate.destination : estimate.home;
        assert.ok(col.status === "available");
        const field = fieldsFor(topic, scenario, view, estimate).find(f => f.id === id);
        assert.ok(field?.set);
        if (col.tax.status === "incomplete") assert.fail(JSON.stringify(col.tax.gaps));
        assert.equal(estimate.chart[0].total, col.tax.netYearlyTax);
        return {
          field,
          total: col.tax.netYearlyTax,
          answers: col.assumedAnswers,
          tip: estimate.chart[0].assumption,
          home: estimate.home,
          line: col.tax.lines.find(l => l.id === "state-income"),
        };
      }
      const hash = usScenarioHash(s);
      const blank = price(s);
      assert.equal(usScenarioHash(s), hash);
      assert.equal(blank.answers.length, 1);
      const [a] = blank.answers;
      assert.equal(a.control, id);
      assert.equal(a.label, blank.field.label);
      assert.ok(a.note.includes(a.label) && a.note.includes(topic));
      assert.ok(blank.tip?.includes(a.note));
      assert.ok(blank.line?.status === "estimated" && blank.line.assumption?.includes(a.note));
      assert.equal(blank.field.entered, false);
      assert.equal(blank.field.effective, `${a.effective} assumed`);
      if (!blank.field.alwaysEditable) assert.ok(a.note.includes("Advanced"));
      assert.ok(blank.field.hint?.includes(a.note));
      if (!away) assert.equal(blank.total.toFixed(2), total.toFixed(2));
      blank.field.set?.(usual);
      const answered = price(saved(s));
      assert.equal(answered.total, blank.total);
      assert.deepEqual(answered.answers, []);
      if (away) assert.deepEqual(answered.home, blank.home);
      blank.field.set?.(exception);
      if (state === "US-NE") s.filingUnit.neForm7203CertifiedChildIds = ["child-1"];
      const changed = price(saved(s));
      assert.deepEqual(changed.answers, []);
      assert.notEqual(changed.total, blank.total);
      if (!away) assert.equal(changed.total.toFixed(2), other.toFixed(2));
      blank.field.set?.("");
      delete s.filingUnit.neForm7203CertifiedChildIds;
      assert.equal(price(saved(s)).total, blank.total);
    });

function home(scenario: UsScenario) {
  const r = topicEstimate({ scenario }, data).home;
  assert.ok(r.status === "available");
  return r;
}
test("WV SCTC-A keeps disability open until the earner answers, in either spouse order", () => {
  for (const worker of [0, 1]) {
    const s = renter("US-WV");
    s.tenure = "owner";
    delete s.household.monthlyQualifyingRent;
    s.homeOverrides = {
      home: s.home,
      year: s.year,
      cityEffectivePercentOfGross: 0,
      annualPropertyBill: 900,
      propertyReliefAlreadyIncluded: true,
      wvSctcTax: 300,
    };
    const u = s.filingUnit;
    u.filingStatus = "married-filing-jointly";
    u.wvHeptcOtherIncome = 0;
    Object.assign(u.adults[0], { age: 40, grossAnnualWages: 0 });
    u.adults.push({ ...u.adults[0], id: "adult-2" });
    u.adults[worker].grossAnnualWages = 30000;
    const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === `wvDisabled-${worker + 1}`);
    assert.ok(field?.set);
    const open = () => {
      const result = home(saved(s));
      assert.equal(result.tax.status, "incomplete");
      assert.match(result.tax.gaps.map(g => g.reason).join(), /wvDisabled/);
      assert.deepEqual(result.assumedAnswers, []);
    };
    open();
    field.set("false");
    // Payroll 2,295 + net bill 900 + state 664 − SCTC-A 300. HEPTC floor 1,200 exceeds the bill.
    assert.equal(home(saved(s)).tax.netYearlyTax, 3559);
    field.set("");
    open();
    u.adults[1 - worker].wvDisabled = false;
    open();
    // Enrollment is accounted for if the other adult already qualifies.
    u.adults[1 - worker].wvDisabled = true;
    assert.equal(home(saved(s)).tax.netYearlyTax, 3559);
    delete u.adults[1 - worker].wvDisabled;
    s.homeOverrides.wvSctcTax = 0;
    assert.equal(home(saved(s)).tax.netYearlyTax, 3859);
  }
});

test("WV SCTC-A with a spouse who qualifies by age takes a blank worker as No", () => {
  const s = renter("US-WV");
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    cityEffectivePercentOfGross: 0,
    annualPropertyBill: 900,
    propertyReliefAlreadyIncluded: true,
    wvSctcTax: 300,
  };
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  u.wvHeptcOtherIncome = 0;
  const [worker] = u.adults;
  Object.assign(worker, { age: 40, grossAnnualWages: 30000 });
  u.adults.push({ ...worker, id: "adult-2", age: 66, grossAnnualWages: 0 });
  const blank = home(saved(s));
  // The spouse's age accounts for the credit, so only the worker's own question is assumed.
  assert.ok(blank.assumedAnswers.some(a => a.control === "wvDisabled-1"));
  assert.ok(!blank.assumedAnswers.some(a => a.control === "wvDisabled-2"));
  // Payroll 2,295 + net bill 900 + state tax on 30,000 − 4,000 of 664 − SCTC-A 300. No federal income tax.
  assert.equal(blank.tax.netYearlyTax, 3559);
  worker.wvDisabled = false;
  assert.equal(home(saved(s)).tax.netYearlyTax, 3559);
  // The 8,000 disability modification leaves 18,000, taxed 437.
  worker.wvDisabled = true;
  assert.equal(home(saved(s)).tax.netYearlyTax, 3332);
});

for (const [state, topic, id, , exception] of cases)
  test(`${id} survives a change of tenure and a saved link`, () => {
    let s = renter(state);
    const view = viewSchema.parse({});
    const answer = fieldsFor(topic, s, view).find(f => f.id === id);
    assert.ok(answer?.set);
    answer.set(exception);
    const entered = structuredClone(s.filingUnit);
    for (const tenure of ["owner", "renter"]) {
      const field = fieldsFor("Home", s, view).find(f => f.id === "tenure");
      assert.ok(field?.set);
      field.set(tenure);
      s = saved(s);
      assert.equal(s.tenure, tenure);
      assert.deepEqual(s.filingUnit, entered);
    }
  });

test("two successive West Virginia questions and an explicit disability owner's net bill", () => {
  const s = renter("US-WV");
  assert.deepEqual(
    home(s).assumedAnswers.map(a => a.control),
    ["wvSurvivor-1", "wvDisabled-1"],
  );
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  s.filingUnit.adults[0].wvDisabled = true;
  assert.equal(home(s).tax.netYearlyTax, null);
});
test("actual payments and evidence of an approved reservation stay open", () => {
  for (const state of ["US-HI", "US-NE"] as const) {
    const s = renter(state);
    s.tenure = "owner";
    delete s.household.monthlyQualifyingRent;
    assert.equal(home(s).tax.netYearlyTax, null);
  }
  const ne = renter("US-NE");
  ne.filingUnit.neForm7203CertifiedChildIds = ["child-1"];
  assert.equal(home(ne).tax.netYearlyTax, null);
});
test("only the unanswered earner, with no change to the senior example", () => {
  const s = renter("US-VA");
  const unit = s.filingUnit;
  unit.filingStatus = "married-filing-jointly";
  unit.adults.push({ ...unit.adults[0], id: "adult-2" });
  unit.adults[0].vaDisabilityIncome = 0;
  assert.deepEqual(
    home(s).assumedAnswers.map(a => a.control),
    ["vaDisabilityIncome-2"],
  );
  s.seniorResidence = "launch-2026";
  assert.deepEqual(home(s).assumedAnswers, []);
});
test("completed returns keep their narrower resolutions", () => {
  for (const [state] of cases) {
    const s = renter(state);
    s.filingUnit.adults[0].grossAnnualWages = 0;
    if (state === "US-NJ") s.household.monthlyQualifyingRent = 1500;
    if (state === "US-NE") s.filingUnit.dependents[0].age = 6;
    if (state === "US-MN") s.filingUnit.adults[0].legallyBlind = true;
    if (state === "US-HI") s.filingUnit.adults[0].hiPresenceMonths = 12;
    if (state === "US-OR") s.filingUnit.adults[0].grossAnnualWages = 110000;
    const result = home(s);
    assert.equal(result.tax.status, "complete", state);
    assert.deepEqual(result.assumedAnswers, [], state);
  }
  const ca = renter("US-CA");
  for (const [wage, months] of [
    [55831, 12],
    [50000, 5],
    [20000, 12],
  ]) {
    ca.filingUnit.adults[0].grossAnnualWages = wage;
    ca.household.qualifyingRentMonths = months;
    const r = home(ca);
    assert.equal(r.tax.status, "complete");
    assert.deepEqual(r.assumedAnswers, []);
  }
});
test("Ohio discloses retirement and distribution history together", () => {
  const s = renter("US-OH");
  delete s.filingUnit.ohPriorLumpSumRetirementCredit;
  const estimate = topicEstimate({ scenario: s, chartMembers: [s.home] }, data);
  assert.equal(estimate.home.status, "available");
  assert.equal(estimate.home.tax.netYearlyTax, 12044);
  assert.ok(estimate.home.ohioHistory);
  assert.equal(estimate.home.assumedAnswers[0].control, "ohPriorLumpSumDistributionCredit");
  assert.match(estimate.chart[0].assumption ?? "", /retirement credit.*distribution credit/);
});
test("a senior spouse already qualifies for the West Virginia modification", () => {
  const s = renter("US-WV");
  const unit = s.filingUnit;
  unit.filingStatus = "married-filing-jointly";
  unit.adults.push({ ...unit.adults[0], id: "adult-2", age: 65 });
  assert.deepEqual(
    home(s).assumedAnswers.map(a => a.control),
    ["wvDisabled-1"],
  );
});
function ohioColumn(scenario: UsScenario) {
  const destination = scenario.home === "US-OH" ? undefined : "US-OH";
  const estimate = topicEstimate({ scenario, destination }, data);
  const col = destination ? estimate.destination : estimate.home;
  assert.ok(col.status === "available");
  return col;
}

function distributionGap(s: UsScenario) {
  const blank = ohioColumn(s);
  assert.equal(blank.tax.status, "incomplete");
  assert.equal(blank.tax.netYearlyTax, null);
  assert.match(blank.tax.gaps.map(g => g.reason).join(), /ohPriorLumpSumDistributionCredit/);
  assert.deepEqual(blank.assumedAnswers, []);
}

for (const away of [false, true])
  for (const [status, recipient] of [
    ["single", 0],
    ["married-filing-jointly", 0],
    ["married-filing-jointly", 1],
  ] as const)
    test(`Ohio ${away ? "destination" : "home"}: ${status}, earner ${recipient + 1} elects a lump sum`, () => {
      const s = renter("US-OH");
      if (away) {
        s.home = "US-TX";
        delete s.homeOverrides;
      }
      const u = s.filingUnit;
      u.filingStatus = status;
      u.adults[0].age = 66;
      if (status === "married-filing-jointly") u.adults.push({ ...u.adults[0], id: "adult-2", grossAnnualWages: 0 });
      const a = u.adults[recipient];
      a.ohRetirementIncome = 0;
      for (const pension of [0, 100]) {
        a.annualQualifyingPension = pension;
        delete a.ohLumpSum;
        const annual = ohioColumn(s);
        assert.equal(annual.tax.status, "complete");
        assert.equal(annual.assumedAnswers[0].control, "ohPriorLumpSumDistributionCredit");
        u.ohPriorLumpSumDistributionCredit = false;
        assert.equal(ohioColumn(s).tax.netYearlyTax, annual.tax.netYearlyTax);
        u.ohPriorLumpSumDistributionCredit = true;
        const prior = ohioColumn(s);
        assert.equal(prior.tax.status, "complete");
        assert.equal((prior.tax.netYearlyTax - annual.tax.netYearlyTax).toFixed(2), "50.00");
        delete u.ohPriorLumpSumDistributionCredit;
        for (const election of ["retirement", "distribution", "both"] as const) {
          a.ohLumpSum = election;
          if (pension) distributionGap(s);
          else assert.deepEqual(ohioColumn(saved(s)), annual);
        }
      }
    });

test("Ohio line 5 needs history before awarding either spouse's life multiple", () => {
  const s = renter("US-OH");
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  const first = u.adults[0];
  Object.assign(first, {
    grossAnnualWages: 98000,
    annualQualifyingPension: 100,
    ohRetirementIncome: 0,
    ohLumpSum: "distribution",
  });
  u.adults.push({ ...first, id: "adult-2", grossAnnualWages: 0 });
  for (const [age, difference] of [
    [65, 2000],
    [66, 1920],
  ]) {
    for (const a of u.adults) {
      a.age = age;
      delete a.ohPriorDistributionRecipient;
    }
    delete u.ohPriorLumpSumDistributionCredit;
    distributionGap(s);
    u.ohPriorLumpSumDistributionCredit = false;
    const no = home(s);
    assert.equal(no.tax.status, "complete");
    u.ohPriorLumpSumDistributionCredit = true;
    for (const a of u.adults) a.ohPriorDistributionRecipient = true;
    const yes = home(s);
    assert.equal(yes.tax.status, "complete");
    assert.equal(yes.tax.netYearlyTax - no.tax.netYearlyTax, difference);
  }
});
