import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { child, complete } from "../p5/helpers.ts";
import { data, inputFor } from "../p6a-w/helpers.ts";
import { moved, near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

function stage(suite: string) {
  const file = new URL(`../${suite}/inputs/2026/west/OR.yaml`, import.meta.url);
  return jurisdictionDataSchema.parse(parse(readFileSync(file, "utf8")));
}
const base = stage("p6a-w");
const credits = stage("p6c-w");
const column = {
  ...base,
  incomeTax: {
    base: base.incomeTax.base,
    schedule: stage("p6b").incomeTax.schedule,
    federalSubtraction: stage("p6d").incomeTax.federalSubtraction,
    credits: credits.incomeTax.credits,
  },
  employeePayroll: stage("p7").employeePayroll,
  housingCredits: credits.housingCredits,
};

function family(wages: number, dependents = [child("child", { age: 2 })], interest?: number) {
  const s = moved("tx-renting-family", "US-OR");
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: wages, traditional401kAnnual: 0, annualHealthPremium: 0 });
  s.filingUnit.adults[1].grossAnnualWages = 0;
  s.filingUnit.dependents = dependents;
  s.household.annualTaxableSpending = 0;
  s.homeOverrides = {
    home: "US-OR",
    year: 2026,
    combinedSalesPercent: 0,
    countyEffectivePercentOfGross: 0,
    cityEffectivePercentOfGross: 0,
  };
  if (interest !== undefined) {
    s.tenure = "owner";
    s.homeOverrides.annualPropertyBill = 0;
    s.household.annualMortgageInterest = interest;
    s.household.annualCharitableGifts = 2000;
  }
  const [bar] = calculateHousehold(s, { ...year, jurisdictions: [column] }).results;
  const income = complete(bar.incomeTax);
  assert.equal(bar.tax.eligibleForRanking, true);
  const [state] = income.stateTaxes;
  return {
    income,
    base: income.stateReturn.bases[0],
    state,
    yearly: bar.tax.netYearlyTax,
    eic: state.returnLines["credit:or-earned-income-credit:applied"],
    kids: state.returnLines["credit:or-kids-credit:applied"],
  };
}

for (const g of golden.owners) {
  test(`OR-A election at $${g.interest} of mortgage interest`, () => {
    const or = family(29275, undefined, g.interest);
    assert.deepEqual(or.income.elections, { federal: "standard", state: "itemized" });
    assert.equal(or.base.subtractions, 0);
    assert.equal(or.base.deduction, g.deduction);
    assert.equal(or.base.taxableIncome, g.taxable);
    assert.equal(or.eic, 753);
    assert.equal(or.kids, 620);
    assert.equal(or.state.netIncomeTax, g.stateTax);
    near(or.yearly, g.yearly, "yearly tax");
  });
}

for (const [interest, itemized] of [
  [3965, 5819],
  [3966, 5820],
  [3967, 5821],
]) {
  test(`OR-40 line 18 compares $${itemized} of itemized deductions with $5,820 standard`, () => {
    for (const stateElection of ["standard", "itemized"] as const) {
      const input = inputFor({
        jurisdiction: "US-OR",
        wages: [29275, 0],
        mortgage: interest,
        gifts: 2000,
        stateElection,
      });
      const result = calculateStateBase(input, { federalData: data.federal });
      const standard = stateElection === "standard";
      if (standard ? itemized > 5820 : itemized < 5820) {
        assert.equal(result.status, "incomplete");
        assert.deepEqual(
          result.gaps.map(gap => gap.path),
          ["elections.state"],
        );
      } else {
        const [base] = complete(result);
        assert.equal(base.deduction, standard ? 5820 : itemized);
        assert.equal(base.subtractions, standard ? 2000 : 0);
        assert.equal(base.taxableIncome, standard ? 21455 : 29275 - itemized);
      }
    }
  });
}

const released = child("released", { age: 2, childTaxCreditQualifyingChild: false });

test("federal itemization precludes code 363 even when Oregon takes standard", () => {
  const input = inputFor({
    jurisdiction: "US-OR",
    wages: [29275, 0],
    mortgage: 3965,
    gifts: 2000,
    federalElection: "itemized-income-tax",
    stateElection: "standard",
  });
  const [base] = complete(calculateStateBase(input, { federalData: data.federal }));
  assert.equal(base.subtractions, 0);
  assert.equal(base.taxableIncome, 23455);
});

test("the custodial parent retains one EITC child and the Kids Credit after release", () => {
  const g = golden.released;
  const or = family(20000, [released]);
  assert.equal(or.income.federal.earnedIncomeCredit, 4427);
  assert.equal(or.income.federal.additionalChildTaxCredit, 0);
  assert.equal(or.base.deduction, g.deduction);
  assert.equal(or.base.taxableIncome, g.taxable);
  assert.equal(or.eic, g.eic);
  assert.equal(or.kids, g.kids);
  assert.equal(or.state.netIncomeTax, g.stateTax);
  near(or.yearly, g.yearly, "yearly tax");
});

test("the youngest claimed dependent determines the rate, including an ITIN newborn claimed through ODC", () => {
  const relative = child("relative", {
    age: 3,
    relationship: "sibling",
    eitcQualifyingChild: false,
    otherDependentCreditEligible: true,
    childTaxCreditQualifyingChild: false,
    eligibleSsn: false,
  });
  assert.equal(family(20000, [released, relative]).eic, 620);
  assert.equal(family(20000, [released, { ...relative, age: 0, monthsInHome: 1 }]).eic, 753);
});

test("both EIC rates round an exact half dollar up on a joint return", () => {
  const ordinary = family(2400, [released]);
  assert.equal(ordinary.income.federal.earnedIncomeCredit, 825);
  assert.equal(ordinary.eic, 116);
  const enhanced = family(36000);
  assert.equal(enhanced.income.federal.earnedIncomeCredit, 3650);
  assert.equal(enhanced.eic, 621);
});
