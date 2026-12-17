import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { complete, incomplete } from "../p414-south-central/production.ts";
import { careEndpoint, careOwner, data, filed, filedCare, options, owner, settle } from "./returns.ts";
import golden from "./review.json" with { type: "json" };

function missingGross(input: ReturnType<typeof filed>) {
  for (const result of [calculateStateBase(input, options), stateBaseCandidates(input, options)]) {
    assert.equal(result.status, "incomplete");
    assert.ok(
      result.gaps.some(g => g.path === "federalGrossIncome"),
      JSON.stringify(result.gaps),
    );
  }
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

      federalLines(input).additionalLines = {};
      if (row.wages === 19000) missingGross(input);
      else assert.equal(settle(input).annual, row.annual);
    });
  }

  test(`MD ${pass} omitted gross cannot hide the Montgomery filing and payer decisions`, () => {
    const input = filedCare(preliminary, 1);
    missingGross(input);
    const federal = federalLines(input);
    federal.additionalLines = { ...federal.additionalLines, federalGrossIncome: golden.joint.agi + 1 };
    const result = calculateStateBase(input, options);
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.path === "mdDependentCarePayer"));
    assert.equal(careEndpoint(input, false, 0).annual, -2870.48);
    assert.equal(careEndpoint(input, false, 1200).annual, -2959.48);
  });

  test(`MD ${pass} refund survives either care payer only below the filing floor`, () => {
    const row = golden.joint;
    const input = filedCare(preliminary);
    const federal = federalLines(input);
    const { base, state, local, annual } = settle(input);
    assert.equal(annual, row.annual);
    assert.equal(base.returnLines.belowFilingThreshold, 1);
    assert.equal(state.taxBeforeCredits, 0);
    assert.equal(local, 0);
    assert.equal(state.returnLines["credit:md-eitc-reconciliation:refundable:applied"], row.stateEic);
    assert.equal(state.returnLines["credit:md-dependent-care:refundable:applied"], row.stateCare);
    assert.equal(state.localSupplement?.amount, row.supplement);

    for (const line14 of [0, 1200]) {
      assert.equal(careEndpoint(input, true, line14).annual, row.annual);
    }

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
  assert.equal(r.income.federal.adjustedGrossIncome, row.agi);
  assert.equal(r.income.federal.earnedIncomeCredit, row.federalEic);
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

test("MD omitted gross considers ordinary pensions, recoveries and railroad exclusions before rounding", () => {
  const s = owner([17150]);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 1000;
  a.mdPension = "ordinary";
  missingGross(filed(s, false, 18149));
  a.mdPension = "railroad";
  assert.equal(settle(filed(s, false, 18149)).local, 0);
  delete a.annualQualifyingPension;
  delete a.mdPension;
  missingGross(filed(s, false, 18149, { federalIncomeWages: 18150 }));
  missingGross(filed(s, false, 18149, { schedule1Line8z: 999.5 }));
  assert.equal(settle(filed(s, false, 18149, { schedule1Line8z: 999.49 })).local, 0);
});

test("MD omitted gross distinguishes a material statewide charge from a fixed or immaterial result", () => {
  const s = owner([20000]);
  const input = filed(s, false, 17000);
  const facts = input.jurisdictionInputs;
  delete facts.marylandLocality;
  const rate = (value: number) => ({
    status: "available" as const,
    origin: "User-entered" as const,
    estimated: false as const,
    unit: "percent" as const,
    value,
  });
  facts.countyEffectivePercentOfGross = rate(0.05);
  facts.cityEffectivePercentOfGross = rate(0.025);
  // A senior owes no state tax here. Both local rates together give $15.
  assert.equal(settle(input).annual, 1530);
  facts.cityEffectivePercentOfGross = rate(0.03);
  missingGross(input);
  // At the threshold AGI suffices, even with different wage and gross amounts.
  federalLines(input).adjustedGrossIncome = 18150;
  const result = calculateStateBase(input, options);
  assert.equal(result.status, "complete");
  assert.equal(result.value[0].returnLines.belowFilingThreshold, 0);
});

test("MD missing gross checks the payer uncertainty even when the largest subtraction clears all tax", () => {
  // $33,850 wages less $13,400 IRA deductions. If filing is required, line 14
  // changes taxable income from $1,000 to $0 and the refundable EIC by $21.
  const s = careOwner(1);
  delete s.filingUnit.adults[0].socialSecurityBenefits;
  const input = filed(s, false, 20450, { careExpenseBasis: 2000, dependentCareCredit: 0 });
  Object.assign(federalLines(input), { earnedIncomeCredit: 3993, taxBeforeCredits: 0, netIncomeTax: -5693 });
  missingGross(input);
});
