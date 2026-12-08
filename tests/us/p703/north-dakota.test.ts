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

test("ND-1 line 15 subtracts taxable Social Security on single senior returns (household and filed-lines)", () => {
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

  // Age-67 enhanced-senior-deduction recipient: AGI $110,200, enhanced $3,888, line 1b $88,162, line 15 $10,200.
  const senior = household("US-ND", { wages: [100000], status: "single", adultAge: 67 });
  senior.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  const sr = complete(senior, nd);
  assert.equal(sr.income.federal.adjustedGrossIncome, 110200);
  assert.equal(sr.income.federal.additionalLines.enhancedSeniorDeduction, 3888);
  assert.equal(sr.income.stateReturn.bases[0].returnLines.ndFederalTaxableIncome, 88162);
  assert.equal(sr.income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 10200);
  assert.equal(sr.income.stateReturn.bases[0].taxableIncome, 77962);
  assert.equal(sr.tax("state-income"), 554);
  const srFiled = filedRun(senior);
  assert.equal(srFiled.base.returnLines.ndSocialSecurityExclusion, 10200);
  assert.equal(srFiled.base.taxableIncome, 77962);
  assert.equal(srFiled.credits.netIncomeTax, 554);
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

test("ND-1 allocates unequal SSA-1099 and RRB-1099 gross shares and rounds lines 8 and 15 separately", () => {
  const s = household("US-ND", { wages: [100000, 60000], status: "married-filing-jointly", adultAge: 65 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 30000, taxable: 751.5, nontaxable: 29248.5 };
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 10000, taxable: 250.5, nontaxable: 9749.5 };
  s.filingUnit.adults[1].annualQualifyingPension = 5000;
  s.filingUnit.adults[1].ndPensionExclusions = { railroad: 5000 };

  const { income, credit, tax, bar } = complete(s, nd);
  const [base] = income.stateReturn.bases;
  assert.equal(base.returnLines.ndFederalTaxableIncome, 120422);
  // $1,002 * (30,000 / 40,000) = $751.50 -> line 15 = $752; $5,000 + $1,002 * (10,000 / 40,000) = $5,250.50 -> line 8 = $5,251.
  assert.equal(base.returnLines.ndRailroadBenefitsExclusion, 5251);
  assert.equal(base.returnLines.ndSocialSecurityExclusion, 752);
  assert.equal(base.subtractions, 6003);
  assert.equal(base.taxableIncome, 114419);
  assert.equal(credit("nd-marriage-credit"), 209);
  assert.equal(tax("state-income"), 408);
  near(income.federal.netIncomeTax, 15916.8928, "federal income tax");
  near(bar.tax.netYearlyTax, 28564.8928, "yearly tax");

  const filed = filedRun(s);
  assert.equal(filed.base.returnLines.ndRailroadBenefitsExclusion, 5251);
  assert.equal(filed.base.returnLines.ndSocialSecurityExclusion, 752);
  assert.equal(filed.credits.netIncomeTax, 408);
});

test("unclassified older saved pension compares real schedule liability across admissible classifications", () => {
  // Single age 64, $65,679 wages, $1 unclassified pension, $10k/$8.5k SSA -> $49,579–$49,580 row ($0 ND tax).
  const rowZero = household("US-ND", { wages: [65679], status: "single", adultAge: 64 });
  rowZero.filingUnit.adults[0].annualQualifyingPension = 1;
  rowZero.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const rz = complete(rowZero, nd);
  assert.equal(rz.tax("state-income"), 0);
  near(rz.bar.tax.netYearlyTax, 12513.4435, "yearly tax at $65,679 wages");
  assert.equal(filedRun(rowZero).credits.netIncomeTax, 0);

  // Single age 64, $66,124 wages, $1 unclassified pension, $10k/$8.5k SSA -> $50,024–$50,025 row ($9 ND tax).
  const rowNine = household("US-ND", { wages: [66124], status: "single", adultAge: 64 });
  rowNine.filingUnit.adults[0].annualQualifyingPension = 1;
  rowNine.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const r9 = complete(rowNine, nd);
  assert.equal(r9.tax("state-income"), 9);
  near(r9.bar.tax.netYearlyTax, 12655.486, "yearly tax at $66,124 wages");
  assert.equal(filedRun(rowNine).credits.netIncomeTax, 9);

  // Single age 64, $66,099 wages, $1 unclassified pension -> $50,000 ($9) vs $49,999 ($8) crosses table row -> gaps.
  const crossesRow = household("US-ND", { wages: [66099], status: "single", adultAge: 64 });
  crossesRow.filingUnit.adults[0].annualQualifyingPension = 1;
  crossesRow.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const crossed = calculateHousehold(crossesRow, nd).results[0].incomeTax;
  assert.ok(
    crossed.status === "incomplete" &&
      crossed.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );

  // Excess exclusions are still rejected even when ND tax would be zero.
  const excessCase = household("US-ND", { wages: [20000], status: "single", adultAge: 65 });
  excessCase.filingUnit.adults[0].annualQualifyingPension = 15000;
  excessCase.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 10000, nontaxable: 10000 };
  assert.equal(complete(excessCase, nd).tax("state-income"), 0);
  excessCase.filingUnit.adults[0].ndPensionExclusions = { military: 15001 };
  const excess = calculateHousehold(excessCase, nd).results[0].incomeTax;
  assert.ok(
    excess.status === "incomplete" &&
      excess.gaps.some(g => g.path === "ndPensionExclusions" && g.reason.includes("#703")),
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

test("election replay resolves preliminary marriage-credit differences when final elections and tax agree", () => {
  // Joint age-66 ND owners, $85,900/$50,400 wages, spouse 2 $10,000 military pension and $1,000/$850 SSA,
  // $40,399 net property tax: both preliminary payments ($1/$2) hit the $40,400 SALT cap and both replays
  // select itemized-income-tax with $21 final credit, $1 ND tax, and $61,703.95 yearly tax.
  const owner = household("US-ND", {
    wages: [85900, 50400],
    status: "married-filing-jointly",
    adultAge: 66,
    tenure: "owner",
    overrides: { annualPropertyBill: 40399, propertyReliefAlreadyIncluded: true },
  });
  owner.filingUnit.adults[1].annualQualifyingPension = 10000;
  owner.filingUnit.adults[1].ndPensionExclusions = { military: 10000 };
  owner.filingUnit.adults[1].socialSecurityBenefits = { gross: 1000, taxable: 850, nontaxable: 150 };
  const or = complete(owner, nd);
  assert.equal(or.income.elections.federal, "itemized-income-tax");
  assert.equal(or.credit("nd-marriage-credit"), 21);
  assert.equal(or.tax("state-income"), 1);
  near(or.bar.tax.netYearlyTax, 61703.95, "yearly tax when preliminary credits converge under SALT cap");

  // Losing itemized election hits the benefit-reallocation marriage gap, while standard wins under both readings.
  const losingItemized = household("US-ND", {
    wages: [59058, 48751],
    status: "married-filing-jointly",
    adultAge: 64,
  });
  losingItemized.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 4250, nontaxable: 750 };
  losingItemized.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 10000, taxable: 3502, nontaxable: 6498 };
  losingItemized.filingUnit.adults[1].socialSecurityBenefits = { gross: 5000, taxable: 4250, nontaxable: 750 };
  const lr = complete(losingItemized, nd);
  assert.equal(lr.income.elections.federal, "standard");
  assert.equal(lr.income.stateReturn.bases[0].returnLines.ndRailroadBenefitsExclusion, 6001);
  assert.equal(lr.income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 6001);
  assert.equal(lr.income.stateReturn.bases[0].taxableIncome, 75609);
  assert.equal(lr.tax("state-income"), 0);
  near(lr.bar.tax.netYearlyTax, 18266.3885, "yearly tax when losing itemized election hits benefit gap");
});

test("marriage-credit worksheet separates printed benefit reallocation from statutory qualifying income", () => {
  // Joint age-64 wages $90,000/$50,000; spouse 1 $10k/$8k SSA, spouse 2 $10k/$2k Tier 1 -> lines 8 and 15 are $5,000 each.
  // Printed worksheet leaves lower spouse at $47,000 ($0 credit, $488 ND tax); NDCC §57-38-01.28(4)(a) leaves $50,000
  // ($14 credit, $474 ND tax) -> must gap in both household and filed-lines paths.
  const s = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly", adultAge: 64 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8000, nontaxable: 2000 };
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 10000, taxable: 2000, nontaxable: 8000 };
  const householdResult = calculateHousehold(s, nd).results[0].incomeTax;
  assert.ok(
    householdResult.status === "incomplete" &&
      householdResult.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Also verify the filed-lines path directly: base completes at $107,800 taxable, schedule $488, credits gap.
  const plain = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly", adultAge: 64 });
  const {
    quantities,
    results: [plainRow],
  } = calculateHousehold(plain, nd);
  assert.equal(plainRow.incomeTax.status, "complete");
  assert.equal(quantities.workers.status, "complete");
  const baseInput = {
    data: ndData,
    quantities,
    filingUnit: s.filingUnit,
    workers: quantities.workers.value,
    jurisdictionInputs: plainRow.inputs,
    elections: plainRow.incomeTax.value.elections,
    pass: "final" as const,
    federal: {
      pass: "final" as const,
      lines: {
        ...plainRow.incomeTax.value.federal,
        adjustedGrossIncome: 150000,
        taxableIncome: 117800,
      },
    },
    federalTaxSubtraction: 0,
  };
  const baseResult = calculateStateBase(baseInput, { federalData: year.federal });
  assert.equal(baseResult.status, "complete");
  const [base] = baseResult.value;
  assert.equal(base.returnLines.ndRailroadBenefitsExclusion, 5000);
  assert.equal(base.returnLines.ndSocialSecurityExclusion, 5000);
  assert.equal(base.taxableIncome, 107800);
  const scheduleResult = calculateStateSchedule({ ...baseInput, base });
  assert.equal(scheduleResult.status, "complete");
  assert.equal(scheduleResult.value.scheduleTax, 488);
  const creditsResult = calculateStateCredits({ ...baseInput, base, schedule: scheduleResult.value });
  assert.ok(
    creditsResult.status === "incomplete" &&
      creditsResult.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );
});

test("peace-officer pensions and Tier 1 with disputed pensions apply line 9 and the #703 marriage gap", () => {
  // Single with SSA + peace-officer pension -> line 9 reduces ND taxable income in both paths.
  const peaceWithSs = household("US-ND", { wages: [70000], status: "single", adultAge: 65 });
  peaceWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  peaceWithSs.filingUnit.adults[0].annualQualifyingPension = 10000;
  peaceWithSs.filingUnit.adults[0].ndPensionExclusions = { peaceOfficer: 10000 };
  const pr = complete(peaceWithSs, nd);
  assert.equal(pr.income.stateReturn.bases[0].subtractions, 18500);
  assert.equal(pr.income.stateReturn.bases[0].taxableIncome, 46660);
  assert.equal(pr.tax("state-income"), 0);
  assert.equal(filedRun(peaceWithSs).base.subtractions, 18500);

  // Joint peace-officer pension WITHOUT taxable benefits -> #703 marriage-credit gap fires.
  const peaceNoBenefits = household("US-ND", { wages: [90000, 40000], status: "married-filing-jointly", adultAge: 65 });
  peaceNoBenefits.filingUnit.adults[1].annualQualifyingPension = 30000;
  peaceNoBenefits.filingUnit.adults[1].ndPensionExclusions = { peaceOfficer: 20000 };
  const pnb = calculateHousehold(peaceNoBenefits, nd).results[0].incomeTax;
  assert.ok(
    pnb.status === "incomplete" && pnb.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Joint peace-officer pension WITH SSA -> #703 marriage-credit gap fires.
  peaceNoBenefits.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const pwb = calculateHousehold(peaceNoBenefits, nd).results[0].incomeTax;
  assert.ok(
    pwb.status === "incomplete" && pwb.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Joint Tier 1 WITH disputed military pension -> #703 marriage-credit gap fires.
  const tier1Disputed = household("US-ND", { wages: [90000, 40000], status: "married-filing-jointly", adultAge: 65 });
  tier1Disputed.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  tier1Disputed.filingUnit.adults[1].annualQualifyingPension = 30000;
  tier1Disputed.filingUnit.adults[1].ndPensionExclusions = { military: 20000 };
  const t1d = calculateHousehold(tier1Disputed, nd).results[0].incomeTax;
  assert.ok(
    t1d.status === "incomplete" && t1d.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Readings agree at the $319 cap -> no gap.
  const capped = household("US-ND", { wages: [85000, 70000], status: "married-filing-jointly", adultAge: 65 });
  capped.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  capped.filingUnit.adults[1].annualQualifyingPension = 10000;
  capped.filingUnit.adults[1].ndPensionExclusions = { military: 2000 };
  assert.equal(complete(capped, nd).credit("nd-marriage-credit"), 319);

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

test("joint Social Security and Railroad benefits combine spouses before whole-dollar rounding in both paths", () => {
  // Both spouses receive $100.50 taxable SS -> combined $201 (not round($100.50)*2 = $202).
  const ssCouple = household("US-ND", { wages: [70000, 60000], status: "married-filing-jointly", adultAge: 65 });
  ssCouple.filingUnit.adults[0].socialSecurityBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  ssCouple.filingUnit.adults[1].socialSecurityBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  assert.equal(complete(ssCouple, nd).income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 201);
  assert.equal(filedRun(ssCouple).base.returnLines.ndSocialSecurityExclusion, 201);

  // Spouse 1 has $100.50 railroad pension and spouse 2 has $100.50 taxable Tier 1 -> combined line 8 = $201 (not $202).
  const rrbCouple = household("US-ND", { wages: [70000, 60000], status: "married-filing-jointly", adultAge: 65 });
  rrbCouple.filingUnit.adults[0].annualQualifyingPension = 100.5;
  rrbCouple.filingUnit.adults[0].ndPensionExclusions = { railroad: 100.5 };
  rrbCouple.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  assert.equal(complete(rrbCouple, nd).income.stateReturn.bases[0].returnLines.ndRailroadBenefitsExclusion, 201);
  // Mixed SSA + RRB Tier 1 + fractional railroad pension combines railroad pension and Tier 1 before rounding line 8.
  const mixedFrac = household("US-ND", { wages: [70000, 60000], status: "married-filing-jointly", adultAge: 65 });
  mixedFrac.filingUnit.adults[0].socialSecurityBenefits = { gross: 600, taxable: 301.5, nontaxable: 298.5 };
  mixedFrac.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 200, taxable: 100.5, nontaxable: 99.5 };
  mixedFrac.filingUnit.adults[1].annualQualifyingPension = 100.5;
  mixedFrac.filingUnit.adults[1].ndPensionExclusions = { railroad: 100.5 };
  assert.equal(complete(mixedFrac, nd).income.stateReturn.bases[0].returnLines.ndRailroadBenefitsExclusion, 201);
  assert.equal(complete(mixedFrac, nd).income.stateReturn.bases[0].returnLines.ndSocialSecurityExclusion, 302);
  assert.equal(filedRun(mixedFrac).base.returnLines.ndRailroadBenefitsExclusion, 201);
});

test("archived ND base programs preserve prior behavior while v3 handles taxable benefits and unclassified pensions", () => {
  for (const legacyProgram of ["federal-taxable-income-with-modifications", "nd-resident-income-v2"] as const) {
    const legacyNd = structuredClone(ndData);
    assert.equal(legacyNd.incomeTax.base.status, "available");
    legacyNd.incomeTax.base.programs[0].program = legacyProgram;
    const s = household("US-ND", { wages: [60000], status: "single", adultAge: 64 });
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    const legacyResult = calculateHousehold(s, { ...year, jurisdictions: [legacyNd] }).results[0].incomeTax;
    assert.ok(legacyResult.status === "incomplete" && legacyResult.gaps.some(g => g.reason.includes("#703")));
  }

  // Archived v2 base still gaps on an unclassified pension inside the zero-tax band.
  const v2Nd = structuredClone(ndData);
  assert.equal(v2Nd.incomeTax.base.status, "available");
  assert.equal(v2Nd.incomeTax.credits.status, "available");
  v2Nd.incomeTax.base.programs[0].program = "nd-resident-income-v2";
  v2Nd.incomeTax.credits.programs[0].program = "nd-marriage-penalty-worksheet-v2";
  const v2Year = { ...year, jurisdictions: [v2Nd] };
  const unclassified = household("US-ND", { wages: [20000], status: "single", adultAge: 64 });
  unclassified.filingUnit.adults[0].annualQualifyingPension = 1000;
  const v2Result = calculateHousehold(unclassified, v2Year).results[0].incomeTax;
  assert.ok(
    v2Result.status === "incomplete" &&
      v2Result.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
  assert.equal(complete(unclassified, nd).tax("state-income"), 0);

  // Archived v2 credit still awards positive marriage credit ($287 schedule less $111 credit = $176).
  const v2CreditCouple = household("US-ND", { wages: [90000, 55000], status: "married-filing-jointly", adultAge: 65 });
  const v2CreditResult = complete(v2CreditCouple, v2Year);
  assert.equal(v2CreditResult.credit("nd-marriage-credit"), 111);
  assert.equal(v2CreditResult.tax("state-income"), 176);

  // Archived v2 credit rejects an unclassified pension even when ND taxable income is below $82,875.
  const v2UnclassifiedCredit = household("US-ND", {
    wages: [20000, 20000],
    status: "married-filing-jointly",
    adultAge: 64,
  });
  v2UnclassifiedCredit.filingUnit.adults[1].annualQualifyingPension = 1000;
  const v3LowFiled = filedRun(v2UnclassifiedCredit);
  const {
    quantities: lowQ,
    results: [lowRow],
  } = calculateHousehold(v2UnclassifiedCredit, nd);
  assert.equal(lowRow.incomeTax.status, "complete");
  assert.equal(lowQ.workers.status, "complete");
  const v2LowCredits = calculateStateCredits({
    data: v2Nd,
    quantities: lowQ,
    filingUnit: v2UnclassifiedCredit.filingUnit,
    workers: lowQ.workers.value,
    jurisdictionInputs: lowRow.inputs,
    elections: lowRow.incomeTax.value.elections,
    federal: { pass: "final", lines: lowRow.incomeTax.value.federal },
    base: v3LowFiled.base,
    schedule: v3LowFiled.schedule,
  });
  assert.ok(
    v2LowCredits.status === "incomplete" &&
      v2LowCredits.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );

  // Sol 5: archived v2 gaps without an initial winner on age-66 owners with no benefits; v3 resolves via replay.
  const v2ReplayOwner = household("US-ND", {
    wages: [85900, 50400],
    status: "married-filing-jointly",
    adultAge: 66,
    tenure: "owner",
    overrides: { annualPropertyBill: 40399, propertyReliefAlreadyIncluded: true },
  });
  v2ReplayOwner.filingUnit.adults[1].annualQualifyingPension = 10000;
  v2ReplayOwner.filingUnit.adults[1].ndPensionExclusions = { military: 10000 };
  const v2ReplayResult = calculateHousehold(v2ReplayOwner, v2Year).results[0].incomeTax;
  assert.ok(
    v2ReplayResult.status === "incomplete" &&
      v2ReplayResult.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );
  const v3ReplayResult = complete(v2ReplayOwner, nd);
  assert.equal(v3ReplayResult.income.elections.federal, "itemized-income-tax");
  assert.equal(v3ReplayResult.credit("nd-marriage-credit"), 21);
  assert.equal(v3ReplayResult.tax("state-income"), 1);
  near(v3ReplayResult.bar.tax.netYearlyTax, 61601.95, "v3 yearly tax for age-66 owners without benefits");

  // Archived v2 replay still completes when an initial winner (standard) dominates a disputed itemized election.
  const v2WinnerReplay = household("US-ND", {
    wages: [60000, 45000],
    status: "married-filing-jointly",
    adultAge: 64,
  });
  v2WinnerReplay.filingUnit.adults[1].annualQualifyingPension = 10000;
  v2WinnerReplay.filingUnit.adults[1].ndPensionExclusions = { military: 10000 };
  const v2WinResult = complete(v2WinnerReplay, v2Year);
  assert.equal(v2WinResult.income.elections.federal, "standard");
  assert.equal(v2WinResult.tax("state-income"), 0);
});

test("partial pension exclusions at marriage-credit boundaries trigger a gap in all paths", () => {
  // Sol 1: Joint age-64 renters, $68,880/$49,373 wages, $4 pension on higher earner.
  // Ordinary and fully exempt give $63 ND tax ($18,942.3545 yearly); a $3 exclusion gives $64 ($18,943.3545 yearly).
  const baseScenario = (exclusions?: { military?: number }) => {
    const s = household("US-ND", { wages: [68880, 49373], status: "married-filing-jointly", adultAge: 64 });
    s.filingUnit.adults[0].annualQualifyingPension = 4;
    if (exclusions !== undefined) s.filingUnit.adults[0].ndPensionExclusions = exclusions;
    return s;
  };
  for (const [label, exclusions, expectedCredit, expectedNd, expectedYearly] of [
    ["ordinary", {}, 1, 63, 18942.3545],
    ["fully exempt", { military: 4 }, 1, 63, 18942.3545],
    ["partially exempt ($3)", { military: 3 }, 0, 64, 18943.3545],
  ] as const) {
    const s = baseScenario(exclusions);
    const r = complete(s, nd);
    assert.equal(r.credit("nd-marriage-credit"), expectedCredit, label);
    assert.equal(r.tax("state-income"), expectedNd, label);
    near(r.bar.tax.netYearlyTax, expectedYearly, label);
    assert.equal(filedRun(s).credits.netIncomeTax, expectedNd, `${label} filed-lines`);
  }

  // Unclassified $4 pension must gap in household, standalone base (credits in outcomeKey), and standalone credits.
  const unclassified = baseScenario();
  const hh = calculateHousehold(unclassified, nd).results[0].incomeTax;
  assert.ok(
    hh.status === "incomplete" && hh.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
  const ordinary = baseScenario({});
  const {
    quantities,
    results: [ordRow],
  } = calculateHousehold(ordinary, nd);
  assert.equal(ordRow.incomeTax.status, "complete");
  assert.equal(quantities.workers.status, "complete");
  const ordFiled = filedRun(ordinary);
  const standaloneInput = {
    data: ndData,
    quantities,
    filingUnit: unclassified.filingUnit,
    workers: quantities.workers.value,
    jurisdictionInputs: ordRow.inputs,
    elections: ordRow.incomeTax.value.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: ordRow.incomeTax.value.federal },
    federalTaxSubtraction: 0,
  };
  const standaloneBase = calculateStateBase(standaloneInput, { federalData: year.federal });
  assert.ok(
    standaloneBase.status === "incomplete" &&
      standaloneBase.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
  const standaloneCredits = calculateStateCredits({
    ...standaloneInput,
    base: ordFiled.base,
    schedule: ordFiled.schedule,
  });
  assert.ok(
    standaloneCredits.status === "incomplete" &&
      standaloneCredits.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
});

test("losing election with an unclassified pension does not suppress a determinable standard return", () => {
  // Sol 2: Joint age-64 renters, $60,000/$30,049 wages, $1 unclassified pension on spouse 1.
  const joint = household("US-ND", { wages: [60000, 30049], status: "married-filing-jointly", adultAge: 64 });
  joint.filingUnit.adults[0].annualQualifyingPension = 1;
  const jr = complete(joint, nd);
  assert.equal(jr.income.elections.federal, "standard");
  assert.equal(jr.credit("nd-marriage-credit"), 0);
  assert.equal(jr.tax("state-income"), 0);
  near(jr.bar.tax.netYearlyTax, 13337.7485, "Sol 2 yearly tax");
  assert.equal(filedRun(joint).credits.netIncomeTax, 0);

  // Hydrogen 1: Single age-64 renter, $65,649 wages, $1 unclassified pension, $10,000/$8,500 SSA.
  const single = household("US-ND", { wages: [65649], status: "single", adultAge: 64 });
  single.filingUnit.adults[0].annualQualifyingPension = 1;
  single.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  const sr = complete(single, nd);
  assert.equal(sr.income.elections.federal, "standard");
  assert.equal(sr.tax("state-income"), 0);
  near(sr.income.federal.netIncomeTax, 7489, "Hydrogen 1 federal tax");
  near(sr.bar.tax.netYearlyTax, 12511.1485, "Hydrogen 1 yearly tax");
  assert.equal(filedRun(single).credits.netIncomeTax, 0);
});

test("marriage worksheet scores each unclassified pension on its own taxable base and applied credit cap", () => {
  // Sol 3: Joint age-64 renters, $66,828/$49,373 wages, $1 unclassified pension on lower earner.
  const sol3 = household("US-ND", { wages: [66828, 49373], status: "married-filing-jointly", adultAge: 64 });
  sol3.filingUnit.adults[1].annualQualifyingPension = 1;
  const r3 = complete(sol3, nd);
  assert.equal(r3.credit("nd-marriage-credit"), 1);
  assert.equal(r3.tax("state-income"), 23);
  near(r3.bar.tax.netYearlyTax, 18499.3765, "Sol 3 yearly tax");
  const f3 = filedRun(sol3);
  assert.equal(f3.credits.nonrefundableCredits.find(c => c.programId === "nd-marriage-credit")?.amount, 1);
  assert.equal(f3.credits.netIncomeTax, 23);

  // Hydrogen 2: Joint age-64 renters, $65,700/$49,848 wages, $1 unclassified pension on lower earner ($11 capped to $10).
  const hyd2 = household("US-ND", { wages: [65700, 49848], status: "married-filing-jointly", adultAge: 64 });
  hyd2.filingUnit.adults[1].annualQualifyingPension = 1;
  const r2 = complete(hyd2, nd);
  assert.equal(r2.credit("nd-marriage-credit"), 10);
  assert.equal(r2.tax("state-income"), 0);
  near(r2.bar.tax.netYearlyTax, 18342.422, "Hydrogen 2 yearly tax");
  const f2 = filedRun(hyd2);
  assert.equal(f2.credits.nonrefundableCredits.find(c => c.programId === "nd-marriage-credit")?.amount, 10);
  assert.equal(f2.credits.netIncomeTax, 0);

  // Differing uncapped entitlements ($11 ordinary vs $10 exempt) both capped to $10 liability -> complete in both paths.
  const cappedDiff = household("US-ND", { wages: [65690, 49848], status: "married-filing-jointly", adultAge: 64 });
  cappedDiff.filingUnit.adults[1].annualQualifyingPension = 1;
  const rc = complete(cappedDiff, nd);
  assert.equal(rc.credit("nd-marriage-credit"), 10);
  assert.equal(rc.tax("state-income"), 0);
  assert.equal(filedRun(cappedDiff).credits.netIncomeTax, 0);
});

test("single-benefit-type joint returns use each recipient's own taxable amount on the marriage worksheet", () => {
  // Sol 4: SSA-only return with unequal taxable shares ($8,500/$1,700 on $10,000 gross each).
  const ssaOnly = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly", adultAge: 64 });
  ssaOnly.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  ssaOnly.filingUnit.adults[1].socialSecurityBenefits = { gross: 10000, taxable: 1700, nontaxable: 8300 };
  const rs = complete(ssaOnly, nd);
  assert.equal(rs.credit("nd-marriage-credit"), 14);
  assert.equal(rs.tax("state-income"), 474);
  near(rs.bar.tax.netYearlyTax, 26568, "Sol 4 SSA-only yearly tax");
  const fs = filedRun(ssaOnly);
  assert.equal(fs.base.returnLines.ndSocialSecurityExclusion, 10200);
  assert.equal(fs.credits.nonrefundableCredits.find(c => c.programId === "nd-marriage-credit")?.amount, 14);
  assert.equal(fs.credits.netIncomeTax, 474);

  // Mirror RRB Tier 1-only return with unequal taxable shares ($8,500/$1,700 on $10,000 gross each).
  const rrbOnly = household("US-ND", { wages: [90000, 50000], status: "married-filing-jointly", adultAge: 64 });
  rrbOnly.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  rrbOnly.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 10000, taxable: 1700, nontaxable: 8300 };
  const rr = complete(rrbOnly, nd);
  assert.equal(rr.credit("nd-marriage-credit"), 14);
  assert.equal(rr.tax("state-income"), 474);
  near(rr.bar.tax.netYearlyTax, 26568, "RRB-only yearly tax");
  const fr = filedRun(rrbOnly);
  assert.equal(fr.base.returnLines.ndRailroadBenefitsExclusion, 10200);
  assert.equal(fr.credits.netIncomeTax, 474);
});

test("unclassified pension checks keep military and peace-officer classifications and election replay checks elections and tax splits", () => {
  // Ordinary and railroad both yield $0 credit ($24 ND tax), while military/peace-officer dispute the credit inside the same $50 table row.
  const milDispute = household("US-ND", { wages: [66829, 49373], status: "married-filing-jointly", adultAge: 64 });
  milDispute.filingUnit.adults[1].annualQualifyingPension = 1;
  const hhDispute = calculateHousehold(milDispute, nd).results[0].incomeTax;
  assert.ok(
    hhDispute.status === "incomplete" &&
      hhDispute.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
  );
  const ordSame = structuredClone(milDispute);
  ordSame.filingUnit.adults[1].ndPensionExclusions = {};
  assert.equal(complete(ordSame, nd).tax("state-income"), 24);
  const rrSame = structuredClone(milDispute);
  rrSame.filingUnit.adults[1].ndPensionExclusions = { railroad: 1 };
  assert.equal(complete(rrSame, nd).tax("state-income"), 24);
  const {
    quantities: dq,
    results: [dRow],
  } = calculateHousehold(ordSame, nd);
  assert.equal(dRow.incomeTax.status, "complete");
  assert.equal(dq.workers.status, "complete");
  const dFiled = filedRun(ordSame);
  const dInput = {
    data: ndData,
    quantities: dq,
    filingUnit: milDispute.filingUnit,
    workers: dq.workers.value,
    jurisdictionInputs: dRow.inputs,
    elections: dRow.incomeTax.value.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: dRow.incomeTax.value.federal },
    federalTaxSubtraction: 0,
  };
  assert.equal(calculateStateBase(dInput, { federalData: year.federal }).status, "incomplete");
  assert.equal(calculateStateCredits({ ...dInput, base: dFiled.base, schedule: dFiled.schedule }).status, "incomplete");

  // Fractional spouse exclusions distinguish military (line 14) from peace-officer (line 9) rounding individually.
  for (const kind of ["peaceOfficer", "military"] as const) {
    const frac = household("US-ND", { wages: [70000, 45199], status: "married-filing-jointly", adultAge: 64 });
    frac.filingUnit.adults[0].annualQualifyingPension = 100.4;
    frac.filingUnit.adults[0].ndPensionExclusions = { [kind]: 100.4 };
    frac.filingUnit.adults[1].annualQualifyingPension = 0.4;
    const r = calculateHousehold(frac, nd).results[0].incomeTax;
    assert.ok(
      r.status === "incomplete" && r.gaps.some(g => g.path === "annualQualifyingPension" && g.reason.includes("#703")),
      `fractional ${kind} must gap`,
    );
  }

  // Election replay rejects tied scores when federal/state tax split differs ($10,673/$6 vs $10,679/$0, both score $10,679).
  const taxSplitTie = household("US-ND", {
    wages: [80075, 45000],
    status: "married-filing-jointly",
    adultAge: 64,
    tenure: "owner",
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    entries: { annualMortgageInterest: 39949 },
  });
  taxSplitTie.filingUnit.adults[1].annualQualifyingPension = 9975;
  taxSplitTie.filingUnit.adults[1].ndPensionExclusions = { military: 9975 };
  const tst = calculateHousehold(taxSplitTie, nd).results[0].incomeTax;
  assert.ok(
    tst.status === "incomplete" && tst.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );

  // Election replay rejects tied score/federal/ND taxes when federal election differs (itemized-sales-tax vs itemized-income-tax).
  const electionTie = household("US-ND", {
    wages: [78275, 45000],
    status: "married-filing-jointly",
    adultAge: 64,
    tenure: "owner",
    entries: { annualTaxableSpending: undefined },
    overrides: { annualPropertyBill: 40399, propertyReliefAlreadyIncluded: true },
  });
  electionTie.filingUnit.adults[1].annualQualifyingPension = 9974;
  electionTie.filingUnit.adults[1].ndPensionExclusions = { military: 9974 };
  const et = calculateHousehold(electionTie, nd).results[0].incomeTax;
  assert.ok(
    et.status === "incomplete" && et.gaps.some(g => g.path === "nd-marriage-credit" && g.reason.includes("#703")),
  );
});
