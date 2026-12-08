import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, household, near, year } from "../p414-midwest/production.ts";

const foundNd = year.jurisdictions.find(j => j.jurisdiction === "US-ND");
if (!foundNd) throw new Error("Missing US-ND data");
const ndData = foundNd;
const nd = { ...year, jurisdictions: [ndData] };

function filedRun(s: UsScenario) {
  const {
    quantities,
    results: [row],
  } = calculateHousehold(s, nd);
  assert.equal(row.incomeTax.status, "complete");
  const { elections, federal } = row.incomeTax.value;
  assert.equal(quantities.workers.status, "complete");
  const workers = quantities.workers.value;
  const baseInput = {
    data: ndData,
    quantities,
    filingUnit: s.filingUnit,
    workers,
    jurisdictionInputs: row.inputs,
    elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federal },
    federalTaxSubtraction: 0,
  };
  const baseResult = calculateStateBase(baseInput, { federalData: year.federal });
  assert.equal(baseResult.status, "complete");
  const [base] = baseResult.value;
  const scheduleResult = calculateStateSchedule({ ...baseInput, base });
  assert.equal(scheduleResult.status, "complete");
  const creditsResult = calculateStateCredits({ ...baseInput, base, schedule: scheduleResult.value });
  assert.equal(creditsResult.status, "complete");
  return { base, schedule: scheduleResult.value, credits: creditsResult.value };
}

test("ND-1 line 15 subtracts taxable Social Security on a single return (household and filed-lines)", () => {
  const s = household("US-ND", { wages: [80000], status: "single", adultAge: 65 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  const { income, tax, bar } = complete(s, nd);
  assert.equal(income.federal.adjustedGrossIncome, 97000);
  assert.equal(income.federal.taxableIncome, 74170);
  near(income.federal.netIncomeTax, 11031, "federal income tax");
  const [base] = income.stateReturn.bases;
  assert.equal(base.returnLines.ndFederalTaxableIncome, 74170);
  assert.equal(base.returnLines.ndRailroadBenefitsExclusion, 0);
  assert.equal(base.returnLines.ndSocialSecurityExclusion, 17000);
  assert.equal(base.subtractions, 17000);
  assert.equal(base.taxableIncome, 57170);
  assert.equal(tax("state-income"), 148);
  near(bar.tax.netYearlyTax, 17299, "yearly tax");

  const filed = filedRun(s);
  assert.equal(filed.base.returnLines.ndSocialSecurityExclusion, 17000);
  assert.equal(filed.base.taxableIncome, 57170);
  assert.equal(filed.credits.netIncomeTax, 148);
});

test("ND-1 line 15 takes ND tax to zero via the zero-rate bracket and floors line 18 at zero", () => {
  // Dropping into the 0% bracket ($58,270 -> $41,270 <= $49,575)
  const bracketZero = household("US-ND", { wages: [65000], status: "single", adultAge: 65 });
  bracketZero.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  const r1 = complete(bracketZero, nd);
  assert.equal(r1.income.stateReturn.bases[0].returnLines.ndFederalTaxableIncome, 58270);
  assert.equal(r1.income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 17000);
  assert.equal(r1.income.stateReturn.bases[0].taxableIncome, 41270);
  assert.equal(r1.tax("state-income"), 0);
  near(r1.income.federal.netIncomeTax, 7533, "federal income tax");
  near(r1.bar.tax.netYearlyTax, 12505.5, "yearly tax");
  assert.equal(filedRun(bracketZero).credits.netIncomeTax, 0);

  // Exceeding line 1b ($5,850 - $15,000 -> $0 floor)
  const floorZero = household("US-ND", { wages: [15000], status: "single", adultAge: 65 });
  floorZero.filingUnit.adults[0].socialSecurityBenefits = { gross: 25000, taxable: 15000, nontaxable: 10000 };
  const r2 = complete(floorZero, nd);
  assert.equal(r2.income.stateReturn.bases[0].returnLines.ndFederalTaxableIncome, 5850);
  assert.equal(r2.income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 15000);
  assert.equal(r2.income.stateReturn.bases[0].taxableIncome, 0);
  assert.equal(r2.tax("state-income"), 0);
  near(r2.income.federal.netIncomeTax, 588, "federal income tax");
  near(r2.bar.tax.netYearlyTax, 1735.5, "yearly tax");
  assert.equal(filedRun(floorZero).base.taxableIncome, 0);
});

test("ND-1 line 8 subtracts Railroad Tier 1 benefits on a joint return without entering marriage qualified income", () => {
  const s = household("US-ND", { wages: [90000, 55000], status: "married-filing-jointly", adultAge: 65 });
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
  for (let i = 0; i < 2; i++) {
    const { income, credit, tax, bar } = complete(s, nd);
    assert.equal(income.federal.adjustedGrossIncome, 162000);
    assert.equal(income.federal.taxableIncome, 115940);
    near(income.federal.netIncomeTax, 14930.8, "federal income tax");
    const [base] = income.stateReturn.bases;
    assert.equal(base.returnLines.ndFederalTaxableIncome, 115940);
    assert.equal(base.returnLines.ndRailroadBenefitsExclusion, 17000);
    assert.equal(base.returnLines.ndSocialSecurityExclusion, 0);
    assert.equal(base.taxableIncome, 98940);
    assert.equal(credit("nd-marriage-credit"), 111);
    assert.equal(tax("state-income"), 203);
    near(bar.tax.netYearlyTax, 26226.3, "yearly tax");

    const filed = filedRun(s);
    assert.equal(filed.base.returnLines.ndRailroadBenefitsExclusion, 17000);
    assert.equal(filed.base.taxableIncome, 98940);
    assert.equal(filed.credits.netIncomeTax, 203);
    s.filingUnit.adults.reverse();
  }
});

test("ND-1 allocates combined SSA-1099 and RRB-1099 by gross ratio and rounds lines 8 and 15 separately", () => {
  const s = household("US-ND", { wages: [100000, 60000], status: "married-filing-jointly", adultAge: 65 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 1001, nontaxable: 0 };
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 10000, taxable: 0, nontaxable: 0 };
  s.filingUnit.adults[1].annualQualifyingPension = 5000;
  s.filingUnit.adults[1].ndPensionExclusions = { railroad: 5000 };

  const { income, credit, tax, bar } = complete(s, nd);
  const [base] = income.stateReturn.bases;
  assert.equal(base.returnLines.ndFederalTaxableIncome, 120421);
  // $1,001 * (10,000 / 20,000) = $500.50 each -> line 8 = round(5000 + 500.5) = 5501, line 15 = round(500.5) = 501.
  assert.equal(base.returnLines.ndRailroadBenefitsExclusion, 5501);
  assert.equal(base.returnLines.ndSocialSecurityExclusion, 501);
  assert.equal(base.subtractions, 6002);
  assert.equal(base.taxableIncome, 114419);
  assert.equal(credit("nd-marriage-credit"), 209);
  assert.equal(tax("state-income"), 408);
  near(income.federal.netIncomeTax, 15916.6464, "federal income tax");
  near(bar.tax.netYearlyTax, 28564.6464, "yearly tax");

  const filed = filedRun(s);
  assert.equal(filed.base.returnLines.ndRailroadBenefitsExclusion, 5501);
  assert.equal(filed.base.returnLines.ndSocialSecurityExclusion, 501);
  assert.equal(filed.credits.netIncomeTax, 408);
});

test("unclassified older saved pension skips the gap inside the zero-rate band and gaps when ND tax can change", () => {
  // Single: $20,000 wages + $15,000 unclassified pension + $10,000 taxable SS.
  // Standard line 1b = $20,850, line 15 = $10,000 -> $10,850; itemized line 1b = $39,000 -> $29,000 <= $49,550.
  const s = household("US-ND", { wages: [20000], status: "single", adultAge: 65 });
  s.filingUnit.adults[0].annualQualifyingPension = 15000;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 10000, nontaxable: 10000 };
  const zero = complete(s, nd);
  assert.equal(zero.tax("state-income"), 0);
  assert.equal(filedRun(s).credits.netIncomeTax, 0);

  // Excess exclusions are still rejected even when ND tax would be zero.
  s.filingUnit.adults[0].ndPensionExclusions = { military: 15001 };
  const excess = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(
    excess.status === "incomplete" &&
      excess.gaps.some(g => g.path === "ndPensionExclusions" && g.reason.includes("#703")),
  );
  delete s.filingUnit.adults[0].ndPensionExclusions;

  // Raising wages so remaining taxable income exceeds $49,550 gaps because classification can change ND tax.
  s.filingUnit.adults[0].grossAnnualWages = 65000;
  const positive = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(
    positive.status === "incomplete" &&
      positive.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );

  // Joint return with unclassified pension inside the MFJ zero-rate band completes with $0 marriage credit and $0 ND tax.
  const joint = household("US-ND", { wages: [15000, 15000], status: "married-filing-jointly", adultAge: 65 });
  joint.filingUnit.adults[1].annualQualifyingPension = 10000;
  joint.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 10000, taxable: 5000, nontaxable: 5000 };
  const jr = complete(joint, nd);
  assert.equal(jr.income.stateReturn.bases[0].taxableIncome, 0);
  assert.equal(jr.credit("nd-marriage-credit"), 0);
  assert.equal(jr.tax("state-income"), 0);
});

test("marriage-credit worksheet keeps the #703 gap only when exempt military/peace-officer readings differ", () => {
  // Readings differ ($148 printed vs $13 statutory) with SS benefits present -> gap fires.
  const disputed = household("US-ND", { wages: [90000, 40000], status: "married-filing-jointly", adultAge: 65 });
  disputed.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  disputed.filingUnit.adults[1].annualQualifyingPension = 30000;
  disputed.filingUnit.adults[1].ndPensionExclusions = { military: 20000 };
  const row = calculateHousehold(disputed, nd).results[0];
  assert.ok(
    row.incomeTax.status === "incomplete" &&
      row.incomeTax.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Readings agree at the $319 cap -> no gap.
  const capped = household("US-ND", { wages: [85000, 70000], status: "married-filing-jointly", adultAge: 65 });
  capped.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  capped.filingUnit.adults[1].annualQualifyingPension = 10000;
  capped.filingUnit.adults[1].ndPensionExclusions = { military: 2000 };
  const cappedResult = complete(capped, nd);
  assert.equal(cappedResult.credit("nd-marriage-credit"), 319);

  // Line 14 + line 15 reduce ND taxable income below $82,875 -> both readings give $0, no gap.
  const belowThreshold = household("US-ND", { wages: [75000, 40000], status: "married-filing-jointly", adultAge: 65 });
  belowThreshold.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  belowThreshold.filingUnit.adults[1].annualQualifyingPension = 30000;
  belowThreshold.filingUnit.adults[1].ndPensionExclusions = { military: 20000 };
  const belowResult = complete(belowThreshold, nd);
  assert.equal(belowResult.income.stateReturn.bases[0].taxableIncome, 77920);
  assert.equal(belowResult.credit("nd-marriage-credit"), 0);
  assert.equal(belowResult.tax("state-income"), 0);
});

test("legacy ND base program still rejects taxable benefits with #703 while other states keep #724", () => {
  const legacyNd = structuredClone(ndData);
  assert.equal(legacyNd.incomeTax.base.status, "available");
  legacyNd.incomeTax.base.programs[0].program = "federal-taxable-income-with-modifications";
  const s = household("US-ND", { wages: [60000], status: "single", adultAge: 64 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const legacyResult = calculateHousehold(s, { ...year, jurisdictions: [legacyNd] }).results[0].incomeTax;
  assert.ok(legacyResult.status === "incomplete" && legacyResult.gaps.some(g => g.reason.includes("#703")));
});

test("joint Social Security combines both spouses before rounding line 15, and unclassified pension boundary is exact", () => {
  // Both spouses receive $100.50 taxable SS -> combined $201 (not round($100.50)*2 = $202).
  const couple = household("US-ND", { wages: [70000, 60000], status: "married-filing-jointly", adultAge: 65 });
  couple.filingUnit.adults[0].socialSecurityBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  couple.filingUnit.adults[1].socialSecurityBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  const cr = complete(couple, nd);
  assert.equal(cr.income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 201);

  // Filed-lines exact zero-rate ceiling boundary for single ($49,550 passes; $49,551 gaps).
  const single = household("US-ND", { wages: [60000], status: "single", adultAge: 65 });
  const {
    quantities,
    results: [row],
  } = calculateHousehold(single, nd);
  assert.equal(row.incomeTax.status, "complete");
  assert.equal(quantities.workers.status, "complete");
  const { elections, federal } = row.incomeTax.value;
  const workers = quantities.workers.value;
  single.filingUnit.adults[0].annualQualifyingPension = 10000;
  const makeBaseInput = (taxableIncome: number) => ({
    data: ndData,
    quantities,
    filingUnit: single.filingUnit,
    workers,
    jurisdictionInputs: row.inputs,
    elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: { ...federal, taxableIncome } },
    federalTaxSubtraction: 0,
  });
  const atCeiling = calculateStateBase(makeBaseInput(49550), { federalData: year.federal });
  assert.equal(atCeiling.status, "complete");
  const aboveCeiling = calculateStateBase(makeBaseInput(49551), { federalData: year.federal });
  assert.ok(
    aboveCeiling.status === "incomplete" &&
      aboveCeiling.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
});
