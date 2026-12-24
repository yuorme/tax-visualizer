import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./housing.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
const credits = createStateCreditCalculator({ federalData: year.federal });
const assessment = "nm-workers-compensation-assessment";
const senior = "credit:nm-senior-property-rebate:applied";
const countyLine = "credit:nm-county-low-income-property-rebate:applied";
const comprehensive = "credit:nm-low-income-comprehensive-rebate:applied";

function renter(monthly: number) {
  const s = household("US-NM", {
    wages: [16000],
    adultAge: 65,
    entries: { monthlyQualifyingRent: monthly, qualifyingRentMonths: 12 },
  });
  s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
  return s;
}

function owner(bill: number, included = false) {
  const s = household("US-NM", {
    wages: [17000],
    adultAge: 90,
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: included },
  });
  s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
  s.filingUnit.nmRebateCounty = false;
  return s;
}

// Re-enter with fixed filed lines. The household keeps the ordinary income result
// even when the payroll line has to withhold the total.
function stages(s: UsScenario, model = data) {
  const {
    results: [bar],
    quantities,
  } = calculateHousehold(s, model);
  assert.equal(quantities.workers.status, "complete");
  assert.equal(bar.incomeTax.status, "complete");
  const income = bar.incomeTax.value;
  const input = {
    data: model.jurisdictions[0],
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    quantities,
    workers: quantities.workers.value,
    elections: income.elections,
    base: income.stateReturn.bases[0],
    federal: { pass: "final" as const, lines: income.federal },
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  const filed = { ...input, schedule: schedule.value };
  const result = credits(filed);
  assert.equal(result.status, bar.tax.status);
  if (result.status === "complete") {
    assert.equal(result.value.netIncomeTax, income.stateTaxes[0].netIncomeTax);
  } else {
    assert.equal(result.gaps[0].path, assessment);
    assert.equal(bar.tax.lines.find(l => l.id === assessment)?.status, "missing");
    assert.equal(bar.tax.netYearlyTax, null);
  }
  return { tax: bar.tax, lines: income.stateTaxes[0].returnLines, filed };
}

for (const row of golden.rent) {
  test(`NM subsidy and dates at $${row.monthly} monthly rent`, () => {
    const s = renter(row.monthly);
    const { tax, lines } = stages(s);
    assert.equal(lines[comprehensive], 219);
    assert.equal(lines[senior], row.line17);
    const expected = row.monthly === 588 ? 766.5 : row.spread <= 15 ? row.full : null;
    assert.equal(tax.eligibleForRanking, expected !== null);
    assert.equal(tax.netYearlyTax, expected);
    s.nmCoveredQuarters = { "adult-0": 4 };
    assert.equal(stages(s).tax.netYearlyTax, row.full);
    s.nmCoveredQuarters = { "adult-0": 0 };
    s.housingSubsidyStatus = "subsidized";
    s.filingUnit.nmPitRcRent = 7200;
    const zero = stages(s);
    assert.equal(zero.lines[senior], 250);
    assert.equal(zero.tax.netYearlyTax, row.zero);
    assert.equal(row.full - zero.tax.netYearlyTax, row.spread);
    delete s.nmCoveredQuarters;
    assert.equal(stages(s).tax.netYearlyTax, row.zero + 9);
  });
}

for (const row of golden.property) {
  test(`NM valuation relief and dates on a $${row.gross} gross bill`, () => {
    const s = owner(row.gross);
    const { tax, lines } = stages(s);
    assert.equal(lines[comprehensive], 195);
    assert.equal(lines[senior], 0);
    const expected = row.gross === 7 ? 1117 : row.spread <= 15 ? row.full : null;
    assert.equal(tax.eligibleForRanking, expected !== null);
    assert.equal(tax.netYearlyTax, expected);
    s.nmCoveredQuarters = { "adult-0": 4 };
    assert.equal(stages(s).tax.netYearlyTax, row.full);
    const final = owner(row.final, true);
    final.nmCoveredQuarters = { "adult-0": 0 };
    const zero = stages(final);
    assert.equal(zero.lines[comprehensive], 195);
    assert.equal(zero.tax.netYearlyTax, row.zero);
    assert.equal(row.full - zero.tax.netYearlyTax, row.spread);
    assert.equal(stages(owner(row.gross, true)).tax.netYearlyTax, row.full);
  });
}

test("The filed AGI floor and an explicit subsidy answer can independently rule out rent uncertainty", () => {
  const s = renter(576);
  const { filed } = stages(s);
  const above = credits({
    ...filed,
    federal: { pass: "final", lines: { ...filed.federal.lines, adjustedGrossIncome: 16001 } },
  });
  assert.equal(above.status, "complete");
  assert.equal(above.value.returnLines[senior], 0);
  s.housingSubsidyStatus = "unsubsidized";
  assert.equal(stages(s).tax.netYearlyTax, 779);
});

test("County and bill move together, including an interior half-dollar rebate", () => {
  const s = owner(12);
  s.filingUnit.nmRebateCounty = true;
  // At $12 the net payment is $6. At $0.50 the $1 award leaves -$0.50.
  assert.equal(stages(s).tax.netYearlyTax, 1116);
  const smaller = owner(11);
  smaller.filingUnit.nmRebateCounty = true;
  assert.equal(stages(smaller).tax.netYearlyTax, 1119.5);
});

test("The weighted rebate keeps a $15 gross bill within range with confirmed dates", () => {
  const s = owner(15);
  s.nmCoveredQuarters = { "adult-0": 4 };
  const { filed } = stages(s);
  delete s.filingUnit.nmRebateCounty;
  const bar = calculateHousehold(s, data).results[0];
  const award = 8 * (1073006 / 2125498);
  assert.equal(bar.tax.eligibleForRanking, true);
  assert.equal(bar.tax.netYearlyTax, 1129.5 - award);
  assert.equal(bar.tax.lines.find(l => l.id === assessment)?.amount, 9);
  assert.equal(bar.incomeTax.status, "complete");
  assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines[countyLine], award);
  const result = credits(filed);
  assert.equal(result.status, "complete");
  assert.equal(result.value.returnLines[countyLine], award);
});

test("Weighted county leaves only date uncertainty while missing receipts can still block both stages", () => {
  const county = owner(14, true);
  delete county.filingUnit.nmRebateCounty;
  const weighted = stages(county);
  assert.equal(weighted.tax.eligibleForRanking, true);
  assert.equal(weighted.lines[countyLine], 7 * (1073006 / 2125498));
  assert.equal(weighted.tax.netYearlyTax, 1128.5 - 7 * (1073006 / 2125498));
  county.filingUnit.nmRebateCounty = false;
  assert.equal(stages(county).tax.eligibleForRanking, true);

  // Isolate section 4 as in the PIT-CG worksheet tests. On the full personal
  // schedule line 14 already withholds for either blank before payroll runs.
  const isolated = structuredClone(data);
  const programs = isolated.jurisdictions[0].incomeTax.credits;
  assert.equal(programs.status, "available");
  programs.programs = programs.programs.filter(p => p.id !== "nm-low-income-comprehensive-rebate");
  for (const key of ["additionalHouseholdIncome", "pensionBasis"] as const) {
    const s = owner(14, true);
    s.filingUnit.nmRebateCounty = true;
    delete s.filingUnit.nmPitRc?.[key];
    const full = calculateHousehold(s, data).results[0].incomeTax;
    assert.equal(full.status, "incomplete");
    assert.equal(full.gaps[0].path, `nmPitRc.${key}`);
    assert.equal(stages(s, isolated).tax.netYearlyTax, 1312, key);
    s.nmCoveredQuarters = { "adult-0": 0 };
    assert.equal(stages(s, isolated).tax.netYearlyTax, 1307.5);
  }

  const care = household("US-NM", { wages: [30161], status: "head-of-household", dependents: [child(5)] });
  care.filingUnit.adults[0].annualHealthPremium = 1;
  const period = { days: 3, dailyFee: 8 };
  care.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, qualifyingCare: { custodial: [period] } };
  assert.equal(stages(care).tax.eligibleForRanking, true);
  period.days = 4;
  assert.equal(stages(care).tax.eligibleForRanking, false);
  period.days = 2;
  assert.equal(stages(care).tax.eligibleForRanking, true);
});

test("Pension classification bounds survive until the worker assessment is priced", () => {
  const s = household("US-NM", { wages: [80000], adultAge: 70 });
  const adult = s.filingUnit.adults[0];
  const result = () => calculateHousehold(s, data).results[0].tax;
  adult.annualQualifyingPension = 100;
  assert.equal(result().eligibleForRanking, true);
  adult.annualQualifyingPension = 200;
  assert.equal(result().netYearlyTax, 15746.5);
  adult.nmPension = "ordinary";
  assert.equal(result().netYearlyTax, 15751);
  adult.nmPension = "railroad";
  s.nmCoveredQuarters = { "adult-0": 0 };
  assert.equal(result().netYearlyTax, 15733);
});
