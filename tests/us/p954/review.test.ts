import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateFederalPayroll } from "../../../src/us/engine/federal/index.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete as covered, inputFor } from "../p6a-sa/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./review.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };
const options = { federalData: year.federal };
const credits = createStateCreditCalculator(options);

function owner(wages: number[]) {
  const joint = wages.length === 2;
  const s = household("US-MD", {
    wages,
    tenure: "owner",
    status: joint ? "married-filing-jointly" : "single",
    dependents: joint ? [child(5)] : [],
    overrides: { annualPropertyBill: 0, marylandLocality: joint ? "montgomery" : "allegany" },
  });
  s.filingUnit.adults[0].age = 70;
  return s;
}

function filed(s: UsScenario, preliminary: boolean, agi: number, additionalLines: Record<string, number> = {}) {
  const input = inputFor({
    jurisdiction: "US-MD",
    preliminary,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
  });
  input.data = data.jurisdictions[0];
  input.filingUnit = s.filingUnit;
  input.jurisdictionInputs.marylandLocality = s.homeOverrides?.marylandLocality;
  const federal = federalLines(input);
  Object.assign(federal, { adjustedGrossIncome: agi, earnedIncomeCredit: 0, netIncomeTax: 0, additionalLines });
  return input;
}

// These filed returns have no property, spending, fuel or state payroll charges.
function settle(input: ReturnType<typeof filed>) {
  const [base] = covered(calculateStateBase(input, options));
  const schedule = covered(calculateStateSchedule({ ...input, base }));
  const stage = { ...input, base, schedule };
  const state = marylandLocalTaxes(stage, year.federal, covered(credits(stage)));
  const local = state.returnLines.countyIncomeTax + state.returnLines.cityIncomeTax;
  const payroll = calculateFederalPayroll({ ...input, data: year.federal }).reduce((sum, line) => {
    assert.ok(line.amount !== undefined);
    return sum + line.amount;
  }, 0);
  const net =
    payroll + federalLines(input).netIncomeTax + state.netIncomeTax + local - (state.localSupplement?.amount ?? 0);
  return { base, state, local, annual: Number(net.toFixed(2)) };
}

function careOwner() {
  const row = golden.joint;
  const s = owner(row.wages);
  s.filingUnit.adults[0].socialSecurityBenefits = row.benefits;
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: row.expenses }],
  };
  return s;
}

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  for (const row of golden.filed) {
    test(`MD ${pass} uses filed gross ${row.gross} before IRA adjustments with the same AGI`, () => {
      const s = owner([row.wages]);
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 2000, nontaxable: 22000 };
      const input = filed(s, preliminary, 19000, { federalGrossIncome: row.gross });
      const { base, state, local, annual } = settle(input);
      assert.equal(annual, row.annual);
      assert.equal(base.returnLines.belowFilingThreshold, row.below);
      assert.equal(base.taxableIncome, 9400);
      assert.equal(state.taxBeforeCredits, row.schedule);
      assert.equal(state.netIncomeTax, 0);
      assert.equal(local, row.county);
    });
  }

  test(`MD ${pass} refund survives either care payer only below the filing floor`, () => {
    const row = golden.joint;
    const input = filed(careOwner(), preliminary, row.agi, {
      careExpenseBasis: row.expenses,
      dependentCareCredit: row.federalCare,
    });
    const federal = federalLines(input);
    federal.earnedIncomeCredit = row.federalEic;
    federal.netIncomeTax = row.federalNet;
    federal.taxBeforeCredits = row.federalCare;
    const { base, state, local, annual } = settle(input);
    assert.equal(annual, row.annual);
    assert.equal(base.returnLines.belowFilingThreshold, 1);
    assert.equal(state.taxBeforeCredits, 0);
    assert.equal(local, 0);
    assert.equal(state.returnLines["credit:md-eitc-reconciliation:refundable:applied"], row.stateEic);
    assert.equal(state.returnLines["credit:md-dependent-care:refundable:applied"], row.stateCare);
    assert.equal(state.localSupplement?.amount, row.supplement);

    // One more dollar of filed gross puts the return exactly at the filing floor.
    federal.additionalLines = { ...federal.additionalLines, federalGrossIncome: row.agi + 1 };
    const result = calculateStateBase(input, options);
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.path === "mdDependentCarePayer"));
  });
}

test("MD joint household retains care and EIC refunds with no preliminary payment", () => {
  const row = golden.joint;
  const r = complete(careOwner(), data);
  assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), row.annual);
  assert.equal(r.income.federal.netIncomeTax, row.federalNet);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, row.federalCare);
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  assert.equal(r.credit("md-eitc-reconciliation:refundable"), row.stateEic);
  assert.equal(r.credit("md-dependent-care:refundable"), row.stateCare);
  assert.equal(r.tax("montgomery-working-families-income-supplement"), -row.supplement);
});

test("MD omitted and unclassified pension kinds both need the one-dollar filing decision", () => {
  const row = golden.pension;
  const s = owner([row.wages]);
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = row.pension;
  for (const kind of [undefined, "unclassified", "ordinary", "railroad"] as const) {
    if (kind !== undefined) adult.mdPension = kind;
    const input = filed(s, false, row.wages + row.pension);
    if (kind === "ordinary" || kind === "railroad") {
      assert.equal(Number(complete(s, data).bar.tax.netYearlyTax?.toFixed(2)), row[kind]);
      assert.equal(settle(input).annual, row[kind]);
    } else {
      assert.ok(incomplete(s, data).some(g => g.path === "annualQualifyingPension"));
      const result = calculateStateBase(input, options);
      assert.equal(result.status, "incomplete");
      assert.ok(result.gaps.some(g => g.path === "annualQualifyingPension"));
    }
  }
});
