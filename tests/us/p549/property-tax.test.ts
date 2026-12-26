import assert from "node:assert/strict";
import test from "node:test";
import residences from "../../../data/us/2026/publication/senior-residences.json" with { type: "json" };
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import { near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

function owner(
  code: "MT" | "WY" | "NY",
  wages: number,
  homeValue: number,
  interest: number,
  bill: number,
  options: { net?: boolean; age?: number; medical?: number; dependent?: ReturnType<typeof child> } = {},
) {
  const { net = false, age = 40, medical, dependent } = options;
  const s = scenario([wages], dependent ? "head-of-household" : "single");
  if (dependent) s.filingUnit.dependents.push(dependent);
  s.home = `US-${code}`;
  if (code === "NY") Object.assign(s.filingUnit, { nyResidenceMonths: 12, nyRealPropertyValue: homeValue });
  if (code === "MT" && age === 64) s.seniorResidence = "launch-2026"; // Zero 2EC receipts unless specified below.
  s.filingUnit.adults[0].age = age;
  s.household = {
    homeValue,
    annualUnreimbursedMedical: medical,
    annualMortgageInterest: interest,
    annualMiles: 0,
    annualTaxableSpending: 0,
  };
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: bill,
    propertyReliefAlreadyIncluded: net,
    ...(code === "NY" && { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 }),
  };
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home);
  assert.equal(jurisdictions.length, 1);
  return calculateHousehold(s, { ...year, jurisdictions }).results[0];
}

for (const code of ["MT", "WY"] as const) {
  const c = golden[code];
  const program = code === "MT" ? "mt-property-tax-assistance" : "wy-property-tax-refund";
  for (const net of [false, true]) {
    test(`${code} owner entering the ${net ? "net" : "gross"} property bill`, () => {
      const bill = net ? c.netBill : c.bill;
      const bar = owner(code, c.wages, c.homeValue, c.interest, bill, { net });
      const best = complete(bar.incomeTax);
      near(bar.tax.netYearlyTax, c.yearlyTax, "yearly tax");
      assert.equal(best.elections.federal, "itemized-income-tax");
      near(best.federal.allowedSalt, c.allowedSalt, "allowed SALT");
      near(best.federal.taxableIncome, c.federalTaxable, "federal taxable income");
      assert.equal(best.federal.netIncomeTax, c.federalTax);
      assert.equal(best.stateReturn.bases[0].taxableIncome, c.stateTaxable);
      near(best.estimatedStateLocalIncomeTaxPaid.value, c.incomeTaxPaid, "state income-tax payment");
      near(best.stateTaxes[0].returnLines[`credit:${program}:applied`], net ? 0 : c.relief, "property relief");
      near(bar.tax.lines.find(l => l.id === "property")?.amount, bill, "property ledger");
      near(best.stateTaxes[0].netIncomeTax, c.incomeTaxPaid - (net ? 0 : c.relief), "state ledger");
    });
  }
}

test("Montana PTAP covers both upper homestead rate tiers", () => {
  const best = complete(owner("MT", 14000, 2000000, 15000, 15000).incomeTax);
  near(best.stateTaxes[0].returnLines["credit:mt-property-tax-assistance:applied"], 1643.0672268907563, "PTAP");
});

test("Wyoming refund changes the election when gross property tax would favor itemizing", () => {
  const best = complete(owner("WY", 40000, 300000, 15900, 304).incomeTax);
  assert.equal(best.elections.federal, "standard");
  assert.equal(best.federal.taxableIncome, 23900);
});

test("Montana last dollar of single-filer PTAP eligibility changes both deductions", () => {
  for (const [wages, relief] of [
    [29037, 1150],
    [29038, 0],
  ]) {
    const best = complete(owner("MT", wages, 300000, 15000, 3800).incomeTax);
    near(best.stateTaxes[0].returnLines["credit:mt-property-tax-assistance:applied"], relief, "PTAP");
    near(best.federal.allowedSalt - best.estimatedStateLocalIncomeTaxPaid.value, 3800 - relief, "line 5b");
    assert.equal(best.stateReturn.bases[0].taxableIncome, wages - 15000 - (3800 - relief));
  }
});

test("Wyoming net property deduction preserves the one-dollar federal table boundary", () => {
  for (const [wages, tax] of [
    [39999, 2497],
    [40000, 2503],
  ]) {
    const best = complete(owner("WY", wages, 300000, 17024, 304).incomeTax);
    assert.equal(best.federal.taxableIncome, wages - 17024 - 76);
    assert.equal(best.federal.netIncomeTax, tax);
  }
});

test("Montana Schedule I restores the deducted expense used on Schedule 2EC", () => {
  const bar = owner("MT", 28000, 300000, 15000, 3800, { age: 64 });
  const best = complete(bar.incomeTax);
  assert.equal(best.federal.allowedSalt, 3261);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 1150);
  assert.equal(best.stateReturn.bases[0].returnLines.propertyExpenseAddback, 2650);
  assert.equal(best.stateReturn.bases[0].taxableIncome, 13000);
  assert.equal(best.stateTaxes[0].taxBeforeCredits, 611);
  near(bar.tax.netYearlyTax, 5226, "yearly tax");
});

test("Montana Schedule I restores only property taxes included in capped federal SALT", () => {
  const best = complete(owner("MT", 33000, 300000, 0, 50000, { age: 64 }).incomeTax);
  assert.equal(best.federal.allowedSalt, 40400);
  assert.equal(best.stateReturn.bases[0].returnLines.propertyExpenseAddback, 40400);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 1150);
});

const halfDollar = golden.MT2EC;
for (const { homeValue, bill, relief } of [
  ...halfDollar.grossEntries,
  { homeValue: halfDollar.grossEntries[0].homeValue, bill: halfDollar.netBill, relief: 0 },
]) {
  test(`Montana half-dollar Schedule 2EC expense from a $${bill} bill`, () => {
    const { wages, interest, age } = halfDollar;
    const bar = owner("MT", wages, homeValue, interest, bill, { net: relief === 0, age });
    const best = complete(bar.incomeTax);
    const base = best.stateReturn.bases[0];
    const ledger = best.stateTaxes[0].returnLines;
    assert.equal(ledger["credit:mt-elderly-homeowner-renter-credit:applied"], halfDollar.credit);
    assert.equal(base.returnLines.propertyExpenseAddback, halfDollar.addback);
    assert.equal(ledger["credit:mt-property-tax-assistance:applied"], relief);
    assert.equal(base.taxableIncome, halfDollar.stateTaxable);
    near(bar.tax.netYearlyTax, halfDollar.yearlyTax, "yearly tax");
  });
}

test("Montana includes the state EITC in Schedule 2EC income for the expense addback", t => {
  // The p549 worksheet assumes last year's federal and state EITCs were received during this claim year.
  t.mock.property(residences.workingAgeClaims["US-MT"], "mtRefundsReceived", 2168 + 434);
  const dependent = child("child", {
    age: 18,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
  });
  const bar = owner("MT", 38000, 300000, 28000, 1390, { net: true, age: 64, dependent });
  const best = complete(bar.incomeTax);
  assert.equal(best.federal.earnedIncomeCredit, 2168);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-earned-income-credit:applied"], 434);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 0);
  assert.equal(best.stateReturn.bases[0].returnLines.propertyExpenseAddback, 0);
  near(bar.tax.netYearlyTax, 2423, "yearly tax");
});

test("Montana retains fractional cents below the Schedule 2EC half-dollar boundary", () => {
  const { wages, age, interest } = halfDollar;
  const best = complete(owner("MT", wages, 129277, interest, 1110, { age }).incomeTax);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 0);
  assert.equal(best.stateReturn.bases[0].returnLines.propertyExpenseAddback, 0);
});

test("Montana preliminary Schedule A uses the bill after PTAP", () => {
  const bar = owner("MT", 28000, 300000, 13190, 3800);
  const best = complete(bar.incomeTax);
  near(best.estimatedStateLocalIncomeTaxPaid.value, 572, "Schedule A line 5a");
  assert.equal(best.stateReturn.bases[0].returnLines.stateIncomeTaxAddback, 312);
  near(bar.tax.netYearlyTax, 6509, "yearly tax");
});

test("Montana preliminary credits calculate PTAP and 2EC from the original bill", () => {
  const bar = owner("MT", 28000, 300000, 15000, 1500, { age: 64 });
  const best = complete(bar.incomeTax);
  near(best.estimatedStateLocalIncomeTaxPaid.value, 611, "payment before the $276 credit");
  assert.equal(best.elections.federal, "itemized-income-tax");
  assert.equal(best.stateReturn.bases[0].returnLines.propertyExpenseAddback, 1046);
  assert.equal(best.stateTaxes[0].returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 276);
  near(bar.tax.netYearlyTax, 4653.052631578948, "yearly tax");
});

test("New York IT-196 line 6 subtracts IT-214 and federal Schedule A keeps the full bill", () => {
  const bar = owner("NY", 18000, 85000, 6250, 2500, { medical: 9000 });
  const best = complete(bar.incomeTax);
  const base = best.stateReturn.bases[0];
  assert.equal(base.returnLines.realEstateTaxDeduction, 2450);
  assert.equal(base.deduction, 15900);
  assert.equal(base.taxableIncome, 2100);
  assert.equal(best.stateTaxes[0].returnLines.incomeTaxAfterCredits, -13);
  near(best.estimatedStateLocalIncomeTaxPaid.value, 145.96, "line 5a");
  near(best.federal.allowedSalt, 2645.96, "federal SALT");
  near(bar.tax.netYearlyTax, 4002.96, "yearly tax");
});

test("New York applies the IT-214 home-value ceiling when itemizing with federal standard", () => {
  for (const [value, property] of [
    [85000, 2450],
    [85001, 2500],
  ]) {
    const best = complete(owner("NY", 18000, value, 5250, 2500, { medical: 9000 }).incomeTax);
    assert.deepEqual(best.elections, { federal: "standard", state: "itemized" });
    assert.equal(best.stateReturn.bases[0].returnLines.realEstateTaxDeduction, property);
    assert.equal(best.stateReturn.bases[0].deduction, 7200 + 5250 + property);
  }
});
