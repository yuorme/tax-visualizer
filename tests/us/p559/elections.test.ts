import assert from "node:assert/strict";
import test from "node:test";
import { deriveLocalIncome, localInput } from "../../../scripts/us/derive/local-income.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import packet from "../p3a/fixtures/local-income.json" with { type: "json" };
import { moved, near, year } from "../p414-west/production.ts";

for (const [flatLevy, line5a, federalTax, yearly] of [
  ["city", 671, 6664, 15327.5],
  ["county", 323, 6741, 15404.5],
  ["none", 926, 6609, 15272.5],
] as const) {
  test(`Synthetic Texas Schedule A with flat levy = ${flatLevy}`, () => {
    const local = localInput.parse(packet);
    if (flatLevy !== "none") {
      const levy = local.levies.find(l => l.key === flatLevy);
      assert.ok(levy);
      levy.statutoryBase = { kind: "per-worker", definition: "Fixed employee occupational levy" };
      levy.calculation = {
        kind: "worksheet",
        taxForEffectivePeriod: flatLevy === "city" ? 750 : 900,
        derivation: "One worker pays the flat annual fee.",
      };
    }
    const tx = year.jurisdictions.find(j => j.jurisdiction === "US-TX");
    assert.ok(tx);
    const column = { ...tx, localIncome: deriveLocalIncome(local).localIncome };
    const owner = moved("ny-owner", "US-TX");
    Object.assign(owner.filingUnit.adults[0], { grossAnnualWages: 75000, annualHealthPremium: 0 });
    Object.assign(owner.household, { annualMortgageInterest: 18000, annualTaxableSpending: 0, annualMiles: 0 });
    owner.homeOverrides = { home: owner.home, year: 2026, annualPropertyBill: 2000 };
    const [bar] = calculateHousehold(owner, { ...year, jurisdictions: [column] }).results;
    assert.ok(bar.incomeTax.status === "complete");
    const winner = bar.incomeTax.value;
    assert.equal(winner.elections.federal, "itemized-income-tax");
    near(winner.estimatedStateLocalIncomeTaxPaid.value, line5a, "Schedule A line 5a");
    near(winner.federal.taxableIncome, 75000 - 20000 - line5a, "federal taxable");
    assert.equal(winner.federal.netIncomeTax, federalTax);
    near(bar.tax.lines.find(l => l.id === "county-income")?.amount, 603, "county bill");
    near(bar.tax.lines.find(l => l.id === "city-income")?.amount, 323, "city bill");
    near(winner.score, federalTax + 926, "combined income tax");
    near(bar.tax.netYearlyTax, yearly, "yearly ledger");
  });
}

test("Hawaii Worksheet A-2 sales choice for a federal itemizer", () => {
  const owner = moved("ny-owner", "US-HI");
  Object.assign(owner.filingUnit.adults[0], { grossAnnualWages: 35000, annualHealthPremium: 0 });
  Object.assign(owner.household, { annualMortgageInterest: 18000, annualTaxableSpending: 30000, annualMiles: 0 });
  owner.homeOverrides = { home: owner.home, year: 2026, annualPropertyBill: 2000 };
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === owner.home);
  const [bar] = calculateHousehold(owner, { ...year, jurisdictions }).results;
  assert.ok(bar.incomeTax.status === "complete");
  const winner = bar.incomeTax.value;
  assert.deepEqual(winner.elections, { federal: "itemized-sales-tax", state: "itemized" });
  assert.equal(winner.federal.taxableIncome, 13650);
  assert.equal(winner.federal.netIncomeTax, 1393);
  assert.equal(winner.stateReturn.bases[0].deduction, 21350);
  assert.equal(winner.stateReturn.bases[0].taxableIncome, 12506);
  assert.equal(winner.stateTaxes[0].netIncomeTax, 118);
  assert.equal(bar.tax.netYearlyTax, 7713.5);
});
