import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete, scenario } from "../p5/helpers.ts";
import { near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

function owner(code: "MT" | "WY", wages: number, homeValue: number, interest: number, bill: number, net = false) {
  const s = scenario([wages]);
  s.home = `US-${code}`;
  s.household = { homeValue, annualMortgageInterest: interest, annualMiles: 0, annualTaxableSpending: 0 };
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: net };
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
      const bar = owner(code, c.wages, c.homeValue, c.interest, bill, net);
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
