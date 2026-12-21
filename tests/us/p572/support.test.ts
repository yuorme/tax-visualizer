import assert from "node:assert/strict";
import test from "node:test";
import { filingUnitSchema } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import * as midwest from "../p6c-mw/helpers.ts";
import { pilot } from "../p8b/production.ts";
import { child, complete, household, moved } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

function unclaimed(age: number, providedOverHalfOwnSupport: boolean) {
  return child(age, {
    providedOverHalfOwnSupport,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
}

function yearly(actual: number | null, expected: number) {
  assert.equal(actual?.toFixed(2), expected.toFixed(2));
}

test("saved filing units allow omitted support and EITC-only children, and reject conflicting dependent claims", () => {
  const unit = household("US-OR", { wages: [20000], dependents: [child(2)] }).filingUnit;
  assert.equal(filingUnitSchema.parse(unit).dependents[0].providedOverHalfOwnSupport, undefined);
  const dependent = unclaimed(2, true);
  assert.deepEqual(filingUnitSchema.parse({ ...unit, dependents: [dependent] }).dependents, [dependent]);
  for (const key of ["childTaxCreditQualifyingChild", "otherDependentCreditEligible"]) {
    const result = filingUnitSchema.safeParse({ ...unit, dependents: [{ ...dependent, [key]: true }] });
    assert.equal(result.success, false);
    assert.deepEqual(result.error.issues[0].path, ["dependents", 0, "providedOverHalfOwnSupport"]);
  }
});

for (const g of golden.oregon) {
  test(`Oregon Kids Credit and ordinary EIC for an unclaimed two-year-old, self-support ${g.selfSupport}`, () => {
    const or = complete(
      household("US-OR", {
        status: "married-filing-jointly",
        wages: [20000, 0],
        dependents: [unclaimed(2, g.selfSupport)],
        overrides: { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 },
      }),
    );
    assert.equal(or.income.federal.earnedIncomeCredit, 4427);
    assert.equal(or.line("credit:or-earned-income-credit:applied"), 620);
    assert.equal(or.line("credit:or-kids-credit:applied"), g.kids);
    assert.equal(or.tax("state-income"), g.state);
    yearly(or.bar.tax.netYearlyTax, g.yearly);
  });
}

test("Oregon counts the eligible sibling even when the first child provides over half their support", () => {
  const or = complete(
    household("US-OR", {
      status: "married-filing-jointly",
      wages: [20000, 0],
      dependents: [unclaimed(2, true), unclaimed(1, false)],
    }),
  );
  assert.equal(or.line("credit:or-kids-credit:applied"), 1050);
});

for (const g of golden.kentucky) {
  test(`Kentucky family size for an unclaimed 22-year-old student, self-support ${g.selfSupport}`, () => {
    const ky = complete(
      household("US-KY", {
        wages: [20000],
        dependents: [{ ...unclaimed(22, g.selfSupport), fullTimeStudent: true }],
      }),
    );
    assert.equal(ky.line("ky-schedule"), 582);
    assert.equal(ky.line("credit:ky-family-size:applied"), g.familyCredit);
    assert.equal(ky.tax("state-income"), g.state);
    yearly(ky.bar.tax.netYearlyTax, g.yearly);
  });
}

test("Kentucky excludes a self-supporting 17-year-old nonstudent from family size even when they qualify for EITC", () => {
  const ky = complete(household("US-KY", { wages: [20000], dependents: [unclaimed(17, true)] }));
  assert.equal(ky.income.federal.earnedIncomeCredit, 4427);
  assert.equal(ky.line("credit:ky-family-size:applied"), 175);
  assert.equal(ky.tax("state-income"), 407);
});

test("Kentucky rounds a family-of-one credit of $175.50 up on whole-dollar wages", () => {
  const ky = complete(
    household("US-KY", {
      wages: [20074],
      dependents: [{ ...unclaimed(22, true), fullTimeStudent: true }],
    }),
  );
  assert.equal(ky.line("ky-schedule"), 585);
  assert.equal(ky.line("credit:ky-family-size:applied"), 176);
});

for (const g of golden.newYork) {
  test(`New York IT-213 for a resident 16-year-old with only the EITC flag, self-support ${g.selfSupport}`, () => {
    const s = moved("tx-renting-family", "US-TX");
    s.filingUnit.dependents = [{ ...unclaimed(16, g.selfSupport), monthsInHome: 11 }];
    const bar = calculateHousehold(s, pilot).results.find(r => r.jurisdiction === "US-NY");
    assert.ok(bar);
    assert.equal(bar.incomeTax.status, "complete");
    const [ny] = bar.incomeTax.value.stateTaxes;
    assert.equal(ny.returnLines["credit:ny-empire-child:applied"], g.empire);
    assert.equal(ny.netIncomeTax, g.state);
    yearly(bar.tax.netYearlyTax, g.yearly);
  });
}

for (const g of golden.illinois) {
  test(`Illinois child credit and EITC for an unclaimed five-year-old, self-support ${g.selfSupport}`, () => {
    const input = midwest.input({
      id: "IL-support",
      jurisdiction: "US-IL",
      programs: ["federal-eitc-match-expanded", "state-eitc-match-with-young-child"],
      income: 20000,
      tax: 50,
      federalEitc: 4427,
      expected: {},
      net: g.net,
    });
    input.filingUnit.dependents = [unclaimed(5, g.selfSupport)];
    const il = midwest.complete(midwest.calculate(input));
    assert.equal(il.returnLines["credit:il-eitc:applied"], g.eitc);
    assert.equal(il.returnLines["credit:il-child-credit:applied"], g.childCredit);
    assert.equal(il.netIncomeTax, g.net);
  });
}

test("Oklahoma's frozen EITC retains a self-supporting qualifying child under the shared residence predicate", () => {
  const scenario = household("US-OK", { wages: [20000], dependents: [unclaimed(8, true)] });
  scenario.filingUnit.okSalesClaim = "ordinary";
  scenario.filingUnit.okEitcReceived = { federal: 4427, oklahoma: 174 };
  const ok = complete(scenario);
  assert.equal(ok.line("credit:ok-eitc:applied"), 174);
});

test("Minnesota uses the EITC child definition for both its young and older child amounts", () => {
  for (const [age, credit] of [
    [17, 2188],
    [18, 1408],
  ]) {
    const input = midwest.input({
      id: "MN-support",
      jurisdiction: "US-MN",
      programs: ["mn-child-and-working-family-credit"],
      income: 20000,
      tax: 0,
      expected: {},
      net: -credit,
    });
    input.filingUnit.dependents = [unclaimed(age, true)];
    const mn = midwest.complete(midwest.calculate(input));
    assert.equal(mn.returnLines["credit:mn-child-working-family:applied"], credit);
  }
});
