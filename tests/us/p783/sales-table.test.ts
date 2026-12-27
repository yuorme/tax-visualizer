import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { createHouseholdDefaultsResolver } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculate, candidate, scenario } from "../p5/helpers.ts";
import seniorReturns from "../p771/senior-returns.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

const resolve = createHouseholdDefaultsResolver(calculateWageBases);
function homeReturn(s: UsScenario) {
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) };
  return calculateHousehold(s, year);
}

function homeEstimate(s: UsScenario) {
  const { quantities, results } = homeReturn(s);
  const spending = quantities.annualTaxableSpending;
  const sales = results[0].tax.lines.find(line => line.id === "sales");
  assert.ok(spending.status === "available");
  assert.ok(sales?.amount !== undefined);
  return {
    spending: spending.value,
    sales: Number(sales.amount.toFixed(2)),
    total: results[0].tax.netYearlyTax?.toFixed(2),
  };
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
    const withBenefits = s.home === "US-AK" ? seniorReturns["US-AK"].retiredJointSpending : expected;
    assert.ok(Math.abs(actual.spending - withBenefits.spending) < 1e-8);
    assert.equal(actual.sales, withBenefits.sales);
    if (s.home === "US-AK") {
      // The original $30,000 CE band applies to this couple on pension income alone.
      for (const adult of s.filingUnit.adults) delete adult.socialSecurityBenefits;
      const pensionOnly = homeEstimate(s);
      assert.ok(Math.abs(pensionOnly.spending - expected.spending) < 1e-8);
      assert.equal(pensionOnly.sales, expected.sales);
    }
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

test("the joint statutory cap includes filed line 6b rounding and uses the first feasible cent", () => {
  const s = scenario([42000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: 9000, taxable: 7650 };
  assert.equal(homeEstimate(s).sales, golden.indianaOmitted.sales);
  assert.equal(homeEstimate(s).total, golden.indianaOmitted.total);
  adult.grossAnnualWages = 41000.58;
  assert.equal(homeEstimate(s).sales, 759);
  adult.grossAnnualWages = 41000.57;
  assert.equal(resolve(s, data).annualTaxableSpending.status, "missing");
  adult.socialSecurityBenefits.taxable = 7650.01;
  adult.socialSecurityBenefits.gross = 9000.02;
  assert.equal(homeEstimate(s).sales, 759);
});

test("omitted splits keep taxable dollars in the minimum and count gross only once in the maximum", () => {
  const s = scenario([40000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.socialSecurityBenefits = { gross: 8000, taxable: 0, nontaxable: 8000 };
  adult.railroadEquivalentBenefits = { gross: 3000, taxable: 2500 };
  assert.equal(homeEstimate(s).sales, 759);
  delete adult.socialSecurityBenefits;
  adult.railroadEquivalentBenefits = { gross: 9000, taxable: 7650 };
  assert.equal(homeEstimate(s).sales, 704);
});

test("railroad repayments gap the affected bars only above the annual tax threshold", () => {
  const s = scenario([19000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.railroadEquivalentBenefits = { gross: 1000, taxable: 0, nontaxable: 0 };
  assert.equal(homeEstimate(s).total, golden.indianaRailroad.low);
  adult.railroadEquivalentBenefits.nontaxable = 1000;
  assert.equal(homeEstimate(s).total, golden.indianaRailroad.high);
  delete adult.railroadEquivalentBenefits.nontaxable;
  const gap = resolve(s, data).annualTaxableSpending;
  assert.ok(gap.status === "missing" && gap.reason.includes("#788"));
  s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: 0.5 };
  assert.equal(homeEstimate(s).sales, 40.29);
  const twoStates = {
    ...data,
    jurisdictions: data.jurisdictions.filter(j => [s.home, "US-CA"].includes(j.jurisdiction)),
  };
  const away = calculateHousehold(s, twoStates).results.find(r => r.jurisdiction === "US-CA");
  assert.equal(away?.tax.lines.find(line => line.id === "sales")?.status, "missing");
  // $930 to $980 at a 7% heading. $50 × 2.1 / 7 is exactly $15.
  adult.grossAnnualWages = 99000;
  s.homeOverrides.combinedSalesPercent = 2.1;
  assert.equal(homeEstimate(s).sales, 294);
  s.homeOverrides.combinedSalesPercent = 2.101;
  assert.equal(resolve(s, data).annualTaxableSpending.status, "missing");
});

test("a spouse's negative Box 5 offsets the other spouse's benefits on a joint return", () => {
  const s = scenario([40000, 0]);
  s.home = "US-IN";
  const [first, second] = s.filingUnit.adults;
  first.socialSecurityBenefits = { gross: 12000, taxable: 4925, nontaxable: 7075 };
  second.socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: -3000 };
  assert.equal(homeEstimate(s).sales, golden.indianaJointRepayment.sales);
  assert.equal(homeEstimate(s).total, golden.indianaJointRepayment.total);
  second.socialSecurityBenefits.nontaxable = 0;
  assert.equal(homeEstimate(s).total, golden.indianaJointRepayment.withoutOffset);
  delete second.socialSecurityBenefits.nontaxable;
  assert.equal(resolve(s, data).annualTaxableSpending.status, "missing");
});

test("NJ taxes the ANCHOR recovery federally without adding it to shared spending", () => {
  const s = scenario([44000]);
  s.home = "US-NJ";
  const adult = s.filingUnit.adults[0];
  adult.njPriorDisability = false;
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: 5000, taxable: 4250, nontaxable: 750 };
  s.household.annualMortgageInterest = 17000;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 6000, propertyReliefAlreadyIncluded: false };
  const twoStates = {
    ...data,
    jurisdictions: data.jurisdictions.filter(j => [s.home, "US-IN"].includes(j.jurisdiction)),
  };
  const results = calculateHousehold(s, twoStates).results;
  const nj = results.find(j => j.jurisdiction === s.home);
  assert.ok(nj?.incomeTax.status === "complete");
  assert.equal(nj.incomeTax.value.federal.adjustedGrossIncome, 49750);
  assert.equal(nj.tax.netYearlyTax?.toFixed(2), golden.newJerseyRecovery.total);
  assert.equal(homeEstimate(s).sales, golden.newJerseyRecovery.sales);
  const destination = results.find(j => j.jurisdiction === "US-IN");
  assert.equal(destination?.tax.lines.find(line => line.id === "sales")?.amount?.toFixed(2), "732.73");
  s.household.annualMortgageInterest = 0;
  assert.equal(homeEstimate(s).sales, 693.48);
});

test("DC rental assistance enters Schedule A table income", () => {
  const s = scenario([19900]);
  s.home = "US-DC";
  s.tenure = "renter";
  s.homeOverrides = { home: s.home, year: s.year, dcScheduleH: { annualRentalSupplement: 100 } };
  assert.equal(homeEstimate(s).sales, golden.dcRentalSupplement.sales);
});

test("both care claim formats report benefits already excluded from federal wages", () => {
  const s = scenario([19900]);
  s.home = "US-IN";
  s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 100 };
  assert.equal(homeEstimate(s).sales, golden.indianaExcludedCare.sales);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = {
    qualifyingExpenses: [0],
    receivedFederalCredit: false,
    excludedDependentCareBenefits: 100,
  };
  assert.equal(homeEstimate(s).sales, golden.indianaExcludedCare.sales);
});

test("joint repayments stop at zero combined benefits for Schedule R and table income", () => {
  const s = scenario([10000, 4000]);
  s.home = "US-IN";
  const [first, second] = s.filingUnit.adults;
  first.age = 65;
  first.socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
  second.railroadEquivalentBenefits = { gross: 0, taxable: 0, nontaxable: -2000 };
  const federal = calculate(s, candidate("itemized-sales-tax"), data.federal);
  assert.equal(federal.additionalLines.elderlyCredit, golden.jointExcess.elderlyCredit);
  first.grossAnnualWages = 16000;
  assert.equal(homeEstimate(s).sales, golden.jointExcess.sales);
  second.railroadEquivalentBenefits.nontaxable = -4000;
  assert.equal(calculate(s, candidate(), data.federal).adjustedGrossIncome, 20000);
  second.railroadEquivalentBenefits.nontaxable = -4000.01;
  assert.throws(
    () => calculate(s, candidate(), data.federal),
    /Enter the part of the excess benefit repayment included in earlier years' income \(#865\)/,
  );
});

test("an omitted Box 5 can hide a material prior-year repayment even with spending entered", () => {
  const s = scenario([22000]);
  s.home = "US-IN";
  const adult = s.filingUnit.adults[0];
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: 1000, taxable: 0 };
  const repayment =
    /(to check for an excess repayment previously included in income|repayment included in earlier years' income) \(#865\)/;
  for (const spending of [undefined, 1000]) {
    s.household.annualTaxableSpending = spending;
    for (const net of [undefined, -5000]) {
      adult.socialSecurityBenefits.nontaxable = net;
      const result = homeReturn(s).results[0];
      assert.equal(result.tax.netYearlyTax, null);
      assert.ok(result.incomeTax.status === "incomplete" && result.incomeTax.gaps.some(g => repayment.test(g.reason)));
      assert.throws(() => calculate(s, candidate(), data.federal), repayment);
    }
  }
  delete s.household.annualTaxableSpending;
  adult.socialSecurityBenefits.nontaxable = 1000;
  assert.equal(homeEstimate(s).total, "5900.22");
  assert.equal(calculate(s, candidate(), data.federal).adjustedGrossIncome, 22000);
});

test("NJ uses the unrecovered row even when the two proxy recoveries would select opposite cells", () => {
  const s = scenario([18800]);
  s.home = "US-NJ";
  const adult = s.filingUnit.adults[0];
  adult.njPriorDisability = false;
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: 600, taxable: 0, nontaxable: 600 };
  s.household.annualMortgageInterest = 17000;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 40800, propertyReliefAlreadyIncluded: false };
  const estimate = homeEstimate(s);
  assert.equal(estimate.spending, golden.newJerseyCycle[0].cell / 0.0663);
  assert.equal(estimate.total, "41605.21");
  for (const expected of golden.newJerseyCycle) {
    s.household.annualTaxableSpending = expected.cell / 0.0663;
    const { incomeTax } = homeReturn(s).results[0];
    assert.ok(incomeTax.status === "complete");
    assert.equal(incomeTax.value.federal.additionalLines.schedule1Line8z.toFixed(2), expected.recovery);
  }
});
