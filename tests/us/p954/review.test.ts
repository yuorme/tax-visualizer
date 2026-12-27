import assert from "node:assert/strict";
import test from "node:test";
import { format } from "node:util";

import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateFederalPayroll } from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines, makeBase } from "../../../src/us/engine/state/base/shared.ts";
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
function settle(input: ReturnType<typeof filed>, base = covered(calculateStateBase(input, options))[0]) {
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
  return { base, state, local, annual: (Math.sign(net) * Math.round(Math.abs(net) * 100)) / 100 };
}

function careOwner(ira = 0) {
  const row = golden.joint;
  const s = owner([row.wages[0] + ira, row.wages[1]]);
  s.filingUnit.adults[0].socialSecurityBenefits = row.benefits;
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: row.expenses }],
  };
  return s;
}

function filedCare(preliminary: boolean, ira = 0) {
  const row = golden.joint;
  const input = filed(careOwner(ira), preliminary, row.agi, {
    careExpenseBasis: row.expenses,
    dependentCareCredit: row.federalCare,
  });
  const federal = federalLines(input);
  federal.earnedIncomeCredit = row.federalEic;
  federal.netIncomeTax = row.federalNet;
  federal.taxBeforeCredits = row.federalCare;
  return input;
}

// Supply each hand-computed Worksheet 13D endpoint directly to the schedule,
// credits and county stages. The base input has no field for payer shares.
function careEndpoint(input: ReturnType<typeof filed>, below: boolean, line14: number) {
  const care = federalLines(input).additionalLines.careExpenseBasis;
  const benefits = input.filingUnit.adults[0].socialSecurityBenefits?.taxable ?? 0;
  const subtractions = Math.round(benefits) + care + line14;
  const base = makeBase(
    input,
    {
      adjustedGrossIncome: Math.round(federalLines(input).adjustedGrossIncome) - subtractions,
      additions: 0,
      subtractions,
      deduction: 6850,
      exemptions: 10600,
    },
    {
      belowFilingThreshold: Number(below),
      filingThreshold: 33850,
      dependentCareSubtraction: care,
      twoIncomeSubtraction: line14,
    },
  );
  return settle(input, base);
}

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

test("MD entered rates are fixed on both sides of the filing floor even if gross is omitted", () => {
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
  assert.equal(settle(input).annual, 1545);
  facts.cityEffectivePercentOfGross = rate(0.03);
  assert.equal(settle(input).annual, 1546);
  assert.equal(stateBaseCandidates(input, options).status, "complete");
  // At the threshold AGI suffices, even with different wage and gross amounts.
  federalLines(input).adjustedGrossIncome = 18150;
  const result = calculateStateBase(input, options);
  assert.equal(result.status, "complete");
  assert.equal(result.value[0].returnLines.belowFilingThreshold, 0);
});

test("MD omitted gross still distinguishes $15 and $16 of calculated Allegany tax", () => {
  const s = owner([20000]);
  for (const [agi, levy] of [
    [8070, 15],
    [8090, 16],
  ]) {
    const input = filed(s, false, agi);
    if (levy === 15) assert.equal(settle(input).annual, 1530);
    else missingGross(input);
    federalLines(input).additionalLines = { federalGrossIncome: 20000 };
    assert.equal(settle(input).local, levy);
  }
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

// Reproduce the review on either revision with the same inputs. See p954-md-filing.md.
test("MD review replay agrees across filed passes", t => {
  function report(...values: unknown[]) {
    if (process.env.MD_REPLAY) t.diagnostic(format(...values));
  }

  function result(input: ReturnType<typeof filed>) {
    const base = calculateStateBase(input, options);
    return base.status === "complete" ? settle(input, base.value[0]).annual : base.gaps.map(g => g.path).join();
  }

  function household(s: ReturnType<typeof owner>) {
    const { tax, incomeTax } = calculateHousehold(s, data).results[0];
    if (incomeTax.status === "incomplete") return incomeTax.gaps.map(g => g.path).join();
    return tax.status === "complete" ? tax.netYearlyTax.toFixed(2) : tax.gaps.map(g => g.path).join();
  }

  function filedRows(preliminary: boolean) {
    const rows = [];
    for (const row of golden.filed) {
      const s = owner([row.wages]);
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 2000, nontaxable: 22000 };
      const input = filed(s, preliminary, 19000);
      const omitted = result(input);
      federalLines(input).additionalLines = { federalGrossIncome: row.gross };
      rows.push(["Allegany", row.wages, { omitted, supplied: result(input) }]);
    }
    for (const ira of [0, 1]) {
      const input = filedCare(preliminary, ira);
      const omitted = result(input);
      const federal = federalLines(input);
      federal.additionalLines = { ...federal.additionalLines, federalGrossIncome: golden.joint.agi + ira };
      rows.push([
        "Montgomery IRA",
        ira,
        {
          omitted,
          supplied: result(input),
          endpoints: [0, 1200].map(line => careEndpoint(input, ira === 0, line).annual),
        },
      ]);
    }
    return rows;
  }

  const first = filedRows(true);
  const last = filedRows(false);
  assert.deepEqual(first, last);
  for (const row of first) report("preliminary", ...row);
  for (const row of last) report("final", ...row);

  const original = careOwner();
  original.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 6924.5, nontaxable: 17075.5 };
  report("Montgomery original input", household(original), "Worksheet 1 input", household(careOwner()));

  for (const kind of [undefined, "unclassified", "railroad", "ordinary"] as const) {
    const s = owner([golden.pension.wages]);
    const adult = s.filingUnit.adults[0];
    adult.annualQualifyingPension = golden.pension.pension;
    if (kind) adult.mdPension = kind;
    report(
      "Allegany pension",
      kind ?? "omitted",
      household(s),
      ...[true, false].map(preliminary => result(filed(s, preliminary, 18150))),
    );
  }

  // Read-only controls for the separately tracked above-floor payer question.
  for (const care of [801, 2000]) {
    const s = careOwner(1);
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 7572.5, nontaxable: 16427.5 };
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: care }] };
    const input = filed(s, false, 41422.5, { careExpenseBasis: care, dependentCareCredit: 156 });
    Object.assign(federalLines(input), { earnedIncomeCredit: 2787, taxBeforeCredits: 156, netIncomeTax: -4487 });
    report(
      "No IRA, care",
      care,
      household(s),
      [2000 - care, 1200].map(line => careEndpoint(input, false, line).annual),
    );
  }
});
