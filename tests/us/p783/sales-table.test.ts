import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { createHouseholdDefaultsResolver } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const data = loadYear(2026);
const resolve = createHouseholdDefaultsResolver(calculateWageBases);
function homeEstimate(s: UsScenario) {
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const { quantities, results } = calculateHousehold(s, year);
  const spending = quantities.annualTaxableSpending;
  const sales = results[0].tax.lines.find(line => line.id === "sales");
  assert.ok(spending.status === "available");
  assert.ok(sales?.amount !== undefined);
  return { spending: spending.value, sales: Number(sales.amount.toFixed(2)) };
}

for (const expected of golden.retiredJoint) {
  test(`${expected.home} retired joint household with two benefit statements`, () => {
    const s = scenario([0, 0]);
    s.home = jurisdictionSchema.parse(expected.home);
    Object.assign(s.filingUnit.adults[0], {
      age: 68,
      annualQualifyingPension: 18000,
      socialSecurityBenefits: { gross: 24000, taxable: 6660, nontaxable: 17340 },
    });
    Object.assign(s.filingUnit.adults[1], {
      age: 66,
      annualQualifyingPension: 12000,
      socialSecurityBenefits: { gross: 16000, taxable: 4440, nontaxable: 11560 },
    });
    const actual = homeEstimate(s);
    assert.ok(Math.abs(actual.spending - expected.spending) < 1e-8);
    assert.equal(actual.sales, expected.sales);
  });
}

for (const { railroadNontaxable, sales } of golden.indianaBoundary) {
  test(`Indiana uses net railroad benefits at the income cutoff (${railroadNontaxable})`, () => {
    const s = scenario([37000]);
    s.home = "US-IN";
    Object.assign(s.filingUnit.adults[0], {
      annualHealthPremium: 700,
      traditional401kAnnual: 300,
      annualQualifyingPension: 4000,
      socialSecurityBenefits: { gross: 3000, taxable: 2550, nontaxable: 450 },
      railroadEquivalentBenefits: { gross: 16000, taxable: 5950, nontaxable: railroadNontaxable },
    });
    assert.equal(homeEstimate(s).sales, sales);
  });
}

test("Minnesota includes the federally taxable part of a prior-year property tax refund in AGI", () => {
  const s = scenario([19900]);
  s.home = "US-MN";
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    mnPriorYearPropertyTaxRefund: { amountReceived: 11000, federallyTaxableAmount: 100 },
  };
  assert.equal(homeEstimate(s).sales, golden.minnesotaRecovery.sales);
});

test("an omitted benefit split can resolve the spending row until the possible net reaches the next row", () => {
  const s = scenario([19000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.railroadEquivalentBenefits = { gross: 999.99, taxable: 0 };
  assert.equal(homeEstimate(s).sales, 408);
  adult.socialSecurityBenefits = { gross: 0.01, taxable: 0 };
  assert.equal(resolve(s, data).annualTaxableSpending.status, "missing");
  adult.railroadEquivalentBenefits.nontaxable = 0;
  assert.equal(homeEstimate(s).sales, 408);
  delete adult.railroadEquivalentBenefits.nontaxable;
  s.household.annualTaxableSpending = 1000;
  assert.equal(homeEstimate(s).sales, 70);
});
