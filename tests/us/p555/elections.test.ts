import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { moved, near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

function homeReturn(scenario: UsScenario) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === scenario.home);
  const [bar] = calculateHousehold(scenario, { ...year, jurisdictions }).results;
  assert.equal(bar.tax.eligibleForRanking, true);
  assert.ok(bar.incomeTax.status === "complete" && bar.tax.netYearlyTax !== null);
  return { winner: bar.incomeTax.value, lines: bar.tax.lines, yearly: Number(bar.tax.netYearlyTax.toFixed(2)) };
}

for (const c of golden.hawaii) {
  test(`Hawaii Worksheet A-2 uses ${c.label}`, () => {
    const owner = moved("ny-owner", "US-HI");
    Object.assign(owner.filingUnit.adults[0], { grossAnnualWages: 35000, annualHealthPremium: 0 });
    Object.assign(owner.household, {
      annualMortgageInterest: c.interest,
      annualTaxableSpending: c.spending,
      annualMiles: 0,
    });
    owner.homeOverrides = { home: "US-HI", year: 2026, annualPropertyBill: 2000 };
    const { winner, yearly } = homeReturn(owner);
    assert.equal(yearly, c.yearly);
    assert.deepEqual(winner.elections, { federal: "standard", state: "itemized" });
    assert.equal(winner.estimatedStateLocalIncomeTaxPaid.value, c.payment);
    assert.equal(winner.federal.netIncomeTax, 2023);
    const [base] = winner.stateReturn.bases;
    assert.equal(base.deduction, c.deduction);
    assert.equal(base.taxableIncome, c.taxable);
    assert.equal(winner.stateTaxes[0].taxBeforeCredits, c.tableTax);
    assert.equal(winner.stateTaxes[0].netIncomeTax, c.stateTax);
  });
}

for (const c of golden.colorado) {
  test(`Colorado flat occupational levy with ${c.interest} mortgage interest and ${c.cityTax.toFixed(2)} city tax`, () => {
    const owner = moved("ny-owner", "US-CO");
    owner.household.annualMortgageInterest = c.interest;
    if (c.localOverrides) owner.homeOverrides = { home: owner.home, year: owner.year, ...c.localOverrides };
    const { winner, lines, yearly } = homeReturn(owner);
    assert.equal(yearly, c.yearly);
    near(winner.estimatedStateLocalIncomeTaxPaid.value, c.payment, "Schedule A line 5a");
    assert.deepEqual(winner.elections, { federal: "itemized-income-tax", state: "itemized" });
    near(winner.federal.taxableIncome, c.federalTaxable, "federal taxable income");
    assert.equal(winner.federal.netIncomeTax, c.federalTax);
    const [base] = winner.stateReturn.bases;
    assert.equal(base.returnLines.stateIncomeTaxAddback, c.addback);
    assert.equal(base.taxableIncome, c.stateTaxable);
    assert.equal(winner.stateTaxes[0].netIncomeTax, c.stateTax);
    near(lines.find(line => line.id === "city-income")?.amount, c.cityTax, "occupational levy");
    near(lines.find(line => line.id === "county-income")?.amount, c.countyTax, "county tax");
    near(winner.score, c.federalTax + c.stateTax + c.cityTax + c.countyTax, "election score");
  });
}

// Exercise both levy kinds in one effective rate using Colorado's published weights and a synthetic Denver income levy.
function mixedCity() {
  const original = year.jurisdictions.find(j => j.jurisdiction === "US-CO");
  assert.ok(original);
  const column: JurisdictionData = structuredClone(original);
  const local = column.localIncome;
  assert.ok(local.status === "available" && local.population);
  const denver = local.population.areas.find(area => area.id === "denver");
  assert.ok(denver);
  denver.levies[0].statutoryBase.kind = "gross-wages";
  const owner = moved("ny-owner", "US-CO");
  owner.household.annualMortgageInterest = 17980;
  owner.homeOverrides = {
    home: owner.home,
    year: owner.year,
    cityEffectivePercentOfGross: 0.1,
    countyEffectivePercentOfGross: 0.05,
  };
  return { column, owner, denver, areas: local.population.areas };
}

test("Colorado apportions a mixed city payment by benchmark tax and population", () => {
  const { column, owner } = mixedCity();
  const [bar] = calculateHousehold(owner, { ...year, jurisdictions: [column] }).results;
  assert.ok(bar.incomeTax.status === "complete");
  const winner = bar.incomeTax.value;
  near(winner.estimatedStateLocalIncomeTaxPaid.value, 4110.245143712149, "mixed local income payment");
  assert.equal(winner.stateReturn.bases[0].returnLines.stateIncomeTaxAddback, 3961);
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), "26997.55");
});

for (const missing of ["residents", "tax", "zero benchmark"] as const) {
  test(`Colorado reports an unpriced mixed levy with ${missing}`, () => {
    const { column, owner, denver, areas } = mixedCity();
    if (missing === "residents") denver.residents = { status: "missing", unit: "count", reason: "Missing residents" };
    if (missing === "tax")
      denver.levies[0].annualTaxAtBenchmark = { status: "missing", unit: "USD/year", reason: "Missing tax" };
    if (missing === "zero benchmark") {
      for (const area of areas) {
        for (const levy of area.levies) {
          assert.ok(levy.annualTaxAtBenchmark.status === "available");
          levy.annualTaxAtBenchmark.value = 0;
        }
      }
    }
    const [bar] = calculateHousehold(owner, { ...year, jurisdictions: [column] }).results;
    assert.ok(bar.incomeTax.status === "incomplete");
    assert.ok(bar.incomeTax.gaps.some(g => g.path === "localIncome.population"));
    assert.equal(bar.tax.netYearlyTax, null);
  });
}
