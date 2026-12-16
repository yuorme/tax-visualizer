import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { materialSalesRange } from "../../../src/us/engine/household/sales-table.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const data = loadYear(2026);

function column(s: UsScenario, jurisdiction: UsScenario["home"]) {
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === jurisdiction || j.jurisdiction === s.home);
  const comparison = calculateHousehold(s, { ...data, jurisdictions });
  const result = comparison.results.find(r => r.jurisdiction === jurisdiction);
  assert.ok(result);
  return result;
}

test("Indiana's lower §86 tier places the entire omitted split in the $640 sales cell", () => {
  const s = scenario([26000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.age = 62;
  for (const nontaxable of [3998, 4000, undefined]) {
    adult.socialSecurityBenefits = { gross: 6000, taxable: 2000, nontaxable };
    const { tax } = column(s, s.home);
    assert.equal(tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2), golden.indiana.sales);
    assert.equal(tax.netYearlyTax?.toFixed(2), golden.indiana.annual);
  }
});

function texasHome(interest: number) {
  const s = scenario([40996]);
  s.filingUnit.adults[0].age = 62;
  s.household.annualMortgageInterest = interest;
  return s;
}

test("Alaska prices both itemized elections and discloses the no-repayment spending assumption", () => {
  const s = texasHome(17951);
  const adult = s.filingUnit.adults[0];
  const benefits = { gross: 9004, taxable: 7653 };
  for (const row of golden.alaska) {
    adult.socialSecurityBenefits = { ...benefits, nontaxable: row.split };
    const { tax, incomeTax } = column(s, "US-AK");
    assert.equal(tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2), row.sales);
    assert.ok(incomeTax.status === "complete");
    assert.equal(incomeTax.value.elections.federal, row.election);
    assert.equal(incomeTax.value.federal.netIncomeTax, row.federal);
    assert.equal(tax.netYearlyTax?.toFixed(2), row.annual);
  }
  adult.socialSecurityBenefits = benefits;
  const { tax } = column(s, "US-AK");
  assert.equal(tax.netYearlyTax?.toFixed(2), golden.alaska[1].annual);
  const sales = tax.lines.find(l => l.id === "sales");
  assert.ok(sales?.status === "estimated");
  assert.match(sales.evidence.map(e => e.derivation).join(" "), /no additional repayments/i);
});

test("Alaska still gaps when both cells elect standard and annual tax differs by over $15", () => {
  const s = texasHome(0);
  const adult = s.filingUnit.adults[0];
  for (const [i, row] of golden.alaska.entries()) {
    adult.socialSecurityBenefits = { gross: 9004, taxable: 7653, nontaxable: row.split };
    assert.equal(column(s, "US-AK").tax.netYearlyTax?.toFixed(2), golden.alaskaStandard[i]);
  }
  adult.socialSecurityBenefits = { gross: 9004, taxable: 7653 };
  const { tax } = column(s, "US-AK");
  assert.equal(tax.netYearlyTax, null);
  assert.ok(tax.gaps.some(g => g.reason.includes("spending")));
});

test("the first feasible cent in the lower tier includes an exact half-dollar on line 6b", () => {
  const s = scenario([25998]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: 6000, taxable: 1500 };
  // $25,998 + $4,002 net is exactly $30,000 table income. The worksheet gives $1,499.50.
  assert.equal(
    column(s, s.home)
      .tax.lines.find(l => l.id === "sales")
      ?.amount?.toFixed(2),
    golden.indiana.sales,
  );
  adult.grossAnnualWages = 25998.01;
  // The extra wage cent permits two fewer cents of net benefits, reaching the lower $564 cell.
  assert.equal(column(s, s.home).tax.netYearlyTax, null);
  adult.socialSecurityBenefits.taxable = 1500.01;
  assert.equal(
    column(s, s.home)
      .tax.lines.find(l => l.id === "sales")
      ?.amount?.toFixed(2),
    golden.indiana.sales,
  );
});

test("the home election keeps an entered Schedule A payment fixed across sales cells", () => {
  const s = texasHome(17952);
  s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: 1.82, annualPropertyBill: 2788 };
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const actual = { salesTaxOverride: { home: s.home, year: s.year, eligibleGeneralSalesTax: 0 } };
  const adult = s.filingUnit.adults[0];
  for (const [i, split] of [1350, 1351, undefined].entries()) {
    adult.socialSecurityBenefits = { gross: 9004, taxable: 7653, nontaxable: split };
    const modeled = calculateHousehold(s, year).results[0].tax;
    const fixed = calculateHousehold(s, year, actual).results[0].tax;
    assert.equal(modeled.netYearlyTax?.toFixed(2), golden.texasModeled[i]);
    assert.equal(fixed.netYearlyTax?.toFixed(2) ?? null, golden.texasFixed[i]);
  }
});

test("check interior cells and the inclusive threshold when credits change the annual total", () => {
  const cells = [100, 110, 120];
  // A 5% heading and destination rate make the shopper tax equal to the printed cell.
  const prices = { 100: 1000, 110: 1005, 120: 980 };
  assert.equal(materialSalesRange(cells, prices, 0.05, 5), false);
  prices[110] = 1005.01;
  assert.equal(materialSalesRange(cells, prices, 0.05, 5), true);
  assert.equal(materialSalesRange(cells, { ...prices, 110: null }, 0.05, 5), true);
});

test("a taxable NJ recovery can introduce two spending cells after the first lookup", () => {
  const s = scenario([43500]);
  s.home = "US-NJ";
  s.filingUnit.adults[0].njPriorDisability = false;
  s.filingUnit.adults[0].age = 62;
  s.household.annualMortgageInterest = 17022;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: false };
  const jurisdictions = structuredClone(
    data.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === "US-AK"),
  );
  const rate = jurisdictions.find(j => j.jurisdiction === "US-AK")?.sales.combinedRate;
  assert.ok(rate?.status === "available");
  rate.value = 2;
  for (const [i, nontaxable] of [749.99, 750, undefined].entries()) {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 4250, nontaxable };
    const alaska = calculateHousehold(s, { ...data, jurisdictions }).results.find(j => j.jurisdiction === "US-AK");
    assert.equal(alaska?.tax.netYearlyTax?.toFixed(2), golden.newJerseyRecovery[i]);
  }
});
