import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateIncomeTax } from "../../../src/us/contracts/stages.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { seniorReturn } from "../../../src/us/engine/federal/seniors.ts";
import { selectElection } from "../../../src/us/engine/household/elections.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { calculate, candidate, child, complete, near, scenario } from "../p5/helpers.ts";

const year2026 = loadYear(2026);
const federal = year2026.federal;
const state = (code: UsScenario["home"]) => {
  const found = year2026.jurisdictions.find(j => j.jurisdiction === code);
  assert.ok(found);
  return found;
};
const ndData = state("US-ND");
const txData = state("US-TX");
const itemized = candidate("itemized-sales-tax");

function senior(wages: number[]) {
  const s = scenario(wages);
  s.filingUnit.adults[0].age = 65;
  return s;
}

const singleState = (data: (typeof year2026.jurisdictions)[number]) => ({ ...year2026, jurisdictions: [data] });

function householdScenario(home: UsScenario["home"], age: number, wages: number): UsScenario {
  return {
    country: "US",
    year: 2026,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age, eligibleSsn: true, grossAnnualWages: wages, annualHealthPremium: 0 }],
      dependents: [],
    },
    tenure: "renter",
    housingSubsidyStatus: "unsubsidized",
    household: { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 500, qualifyingRentMonths: 12 },
  };
}

test("single golden uses the filed nontaxable portion after repayments, before multiplying by 15%", () => {
  const s = senior([15000]);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 900, taxable: 0, nontaxable: 500 };
  const result = calculate(parseScenario(s), itemized, federal);
  assert.equal(result.adjustedGrossIncome, 15000);
  assert.equal(result.additionalLines.elderlyCredit, 112.5);
});

test("joint golden includes both kinds on both spouses, including the spouse under 65 and uncapped two-senior", () => {
  const s = senior([10000, 4000]);
  const [older, younger] = s.filingUnit.adults;
  younger.age = 62;
  older.socialSecurityBenefits = { gross: 120, taxable: 0, nontaxable: 120 };
  older.railroadEquivalentBenefits = { gross: 80, taxable: 0, nontaxable: 80 };
  younger.socialSecurityBenefits = { gross: 300, taxable: 0, nontaxable: 300 };
  younger.railroadEquivalentBenefits = { gross: 500, taxable: 0, nontaxable: 500 };
  for (const [age, expected] of [
    [62, 300],
    [65, 201],
  ] as const) {
    younger.age = age;
    const r = calculate(parseScenario(s), itemized, federal);
    assert.equal(r.adjustedGrossIncome, 14000);
    assert.equal(r.additionalLines.elderlyCredit, expected);
  }
  // Uncapped joint case with two qualifying spouses both receiving the same benefit type.
  const uncapped = senior([12000, 8000]);
  uncapped.filingUnit.adults[1].age = 65;
  uncapped.filingUnit.adults[0].socialSecurityBenefits = { gross: 1200, taxable: 0, nontaxable: 1200 };
  uncapped.filingUnit.adults[1].socialSecurityBenefits = { gross: 800, taxable: 0, nontaxable: 800 };
  const r = calculate(parseScenario(uncapped), itemized, federal);
  assert.equal(r.regularIncomeTax, 803);
  assert.equal(r.additionalLines.elderlyCredit, 75);
});

test("elimination golden and the dollar immediately below line 19's stopping point", () => {
  const s = senior([15000]);
  for (const [benefits, expected] of [
    [1249, 0.15],
    [1250, 0],
    [1251, 0],
  ]) {
    s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: benefits, taxable: 0, nontaxable: benefits };
    assert.equal(calculate(s, itemized, federal).additionalLines.elderlyCredit, expected);
  }
});

test("line 6b portions enter AGI once and stay out of earned income for both SSA and railroad", () => {
  const s = senior([35000, 22000]);
  s.filingUnit.adults[1].socialSecurityBenefits = { gross: 4000, taxable: 3400, nontaxable: 600 };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 2000, taxable: 1700, nontaxable: 300 };
  const r = calculate(s, itemized, federal);
  assert.equal(r.adjustedGrossIncome, 62100);
  assert.equal(r.additionalLines.earnedIncome, 57000);
  assert.equal(r.additionalLines.elderlyCredit, 0);
  assert.throws(() => calculate(s, itemized), /#717/);
});

test("an unknown portion only gaps if the applied credit can change, summing all unknown statements", () => {
  // A positive filed line 6b rules out a combined excess repayment while leaving line 13a unknown.
  const s = senior([14999]);
  const a = s.filingUnit.adults[0];
  const credit = () => calculate(s, itemized, federal).additionalLines.elderlyCredit;
  s.household.annualMortgageInterest = 8500;
  a.socialSecurityBenefits = { gross: 911, taxable: 1 };
  assert.equal(credit(), 51);
  a.socialSecurityBenefits.gross++;
  assert.throws(credit, /socialSecurityBenefits.nontaxable.*#717/);
  // Two unknown $500 statements sum to $1,000, which can drop the credit from $51 to $37.50.
  a.socialSecurityBenefits = { gross: 501, taxable: 1 };
  a.railroadEquivalentBenefits = { gross: 500, taxable: 0 };
  assert.throws(credit, /socialSecurityBenefits.nontaxable.*#717/);
  delete a.railroadEquivalentBenefits;
  a.socialSecurityBenefits = { gross: 912, taxable: 1, nontaxable: 0 };
  assert.equal(credit(), 51);
  delete a.socialSecurityBenefits.nontaxable;
  assert.equal(calculate(s, candidate(), federal).additionalLines.elderlyCredit, 0);
  a.railroadEquivalentBenefits = { gross: 1250, taxable: 0, nontaxable: 1250 };
  assert.equal(credit(), 0);
  delete a.railroadEquivalentBenefits;
  a.grossAnnualWages = 17500;
  assert.equal(credit(), 0);
});

test("statutory 85% and provisional-income lower bounds resolve missing nontaxable amounts", () => {
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    // 85% ceiling alone: AGI $17,100 -> creditBase $200, while taxable $1,500 guarantees > $264.70 nontaxable
    // even when gross ($24,000) is below the modeled provisional-income level.
    const cap = senior([15600]);
    cap.filingUnit.adults[0][kind] = { gross: 24800, taxable: 1500 };
    assert.equal(calculate(parseScenario(cap), itemized, federal).additionalLines.elderlyCredit, 0);
    cap.filingUnit.adults[0][kind] = { gross: 24000, taxable: 1500 };
    assert.equal(calculate(parseScenario(cap), itemized, federal).additionalLines.elderlyCredit, 0);

    // Provisional-income lower bound: AGI $16,900 -> creditBase $300 (> $264.71 from 85% cap alone),
    // while modeled IRC §86 with $15,400 wages and $26,000 gross guarantees >= $23,700 nontaxable.
    const provisional = senior([15400]);
    provisional.filingUnit.adults[0][kind] = { gross: 26000, taxable: 1500 };
    assert.equal(calculate(parseScenario(provisional), itemized, federal).additionalLines.elderlyCredit, 0);

    // If modeled income cannot reach the entered taxable amount, fall back to the 85% ceiling only (still gaps).
    const unmodeled = senior([15400]);
    unmodeled.filingUnit.adults[0][kind] = { gross: 24800, taxable: 1500 };
    assert.throws(() => calculate(parseScenario(unmodeled), itemized, federal), /#717/);
  }
});

test("the filed whole-dollar taxable amount includes an exact half-dollar from the §86 worksheet", () => {
  const s = senior([15400]);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 25198, taxable: 1500 };
  const result = calculate(parseScenario(s), itemized, federal);
  assert.equal(result.adjustedGrossIncome, 16900);
  assert.equal(result.additionalLines.elderlyCredit, 0);

  // $1,499.25 does not round up to $1,500, so only the 85% cap is supported by the modeled income.
  s.filingUnit.adults[0].socialSecurityBenefits.gross--;
  assert.throws(() => calculate(parseScenario(s), itemized, federal), /nontaxable.*#717/);
});

test("the statement contract rejects missing taxable, negative, or overlapping amounts", () => {
  const s = senior([15000]);
  const a = s.filingUnit.adults[0];
  for (const statement of [
    { gross: 10000 } as unknown as NonNullable<typeof a.socialSecurityBenefits>,
    { gross: 100, taxable: -1 },
    { gross: 100, taxable: 101 },
    { gross: 100, taxable: 85, nontaxable: 15.01 },
  ]) {
    a.socialSecurityBenefits = statement;
    assert.throws(() => parseScenario(s));
  }
});

test("line 21 uses remaining tax after the dependent care credit, both binding and exhausting", () => {
  const s = senior([15000]);
  s.filingUnit.dependents = [child("kid")];
  s.filingUnit.dependentCare = { persons: [{ personId: "kid", ageAtCare: 10, netExpenses: 3000 }] };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 1201, taxable: 1 };
  const exhausted = calculate(parseScenario(s), itemized, federal);
  assert.equal(exhausted.regularIncomeTax, 903);
  assert.equal(exhausted.additionalLines.dependentCareCredit, 903);
  assert.equal(exhausted.additionalLines.elderlyCredit, 0);

  // Form 2441 reduces remaining liability to $103, binding below the $112.50 Schedule R credit.
  s.filingUnit.dependentCare = { persons: [{ personId: "kid", ageAtCare: 10, netExpenses: 1600 }] };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 500, taxable: 0, nontaxable: 500 };
  const binding = calculate(parseScenario(s), itemized, federal);
  assert.equal(binding.regularIncomeTax, 903);
  assert.equal(binding.additionalLines.dependentCareCredit, 800);
  assert.equal(binding.additionalLines.elderlyCredit, 103);
});

test("losing itemized candidate with missing nontaxable amount does not block a provably optimal standard return", () => {
  const s = householdScenario("US-ND", 65, 15000);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1001, taxable: 1 };
  const res = calculateHousehold(s, singleState(ndData)).results[0];
  assert.equal(res.incomeTax.status, "complete");
  assert.equal(res.incomeTax.value.elections.federal, "standard");
  assert.equal(res.incomeTax.value.federal.additionalLines.elderlyCredit, 0);
  assert.equal(res.tax.netYearlyTax, 1147.5);
});

test("Texas election replay leaves standard complete when the best feasible Schedule R credit cannot win", () => {
  const s = householdScenario("US-TX", 65, 17200);
  s.filingUnit.adults[0].eligibleSsn = false;
  s.household.monthlyQualifyingRent = 0;
  s.household.annualUnreimbursedMedical = 18565;
  // $300 gross gives a material credit range with only the 85% lower bound available.
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 300, taxable: 200 };
  // Exercise election selection directly because Texas senior comparison coverage is tracked in #696.
  const {
    quantities,
    results: [{ inputs }],
  } = calculateHousehold(s, singleState(txData));
  const workers = complete(quantities.workers);
  const itemizedInput = { scenario: s, filingUnit: s.filingUnit, workers, data: federal, candidate: itemized };
  assert.equal(calculateFederal(itemizedInput).status, "incomplete");
  const bestItemized = complete(calculateFederal(itemizedInput, "low"));
  const worstItemized = complete(calculateFederal(itemizedInput, "high"));
  near(bestItemized.additionalLines.elderlyCredit, (50 - (199.5 / 0.85 - 200)) * 0.15);
  assert.ok(bestItemized.netIncomeTax > 11.7);
  assert.equal(worstItemized.netIncomeTax, 14);

  const result = complete(
    selectElection({
      scenario: s,
      workers,
      quantities,
      jurisdictionInputs: inputs,
      data: txData,
      federalData: federal,
      eligibleGeneralSalesTax: inputs.eligibleGeneralSalesTax,
      localIncomeTax: 0,
      paymentEvidence: [],
    }),
  );
  assert.equal(result.elections.federal, "standard");
  assert.equal(result.federal.netIncomeTax, 0);
  assert.equal(result.federal.additionalLines.elderlyCredit, 0);
  assert.equal(result.stateTaxes[0].netIncomeTax, 0);

  // The old zero endpoint gave a $7.50 credit and priced the itemized candidate below the review's $7 benchmark.
  s.filingUnit.adults[0].socialSecurityBenefits.nontaxable = 0;
  const invalid = calculateFederal(itemizedInput);
  assert.equal(invalid.status, "incomplete");
  assert.match(invalid.gaps[0].reason, /combined Box 5/);
  // Exercise that counterfactual directly on Schedule R. At $200 net, §86 allows only $170 on line 6b.
  const worksheet = seniorReturn(s.filingUnit, federal, worstItemized.adjustedGrossIncome, workers);
  assert.ok(worksheet);
  assert.equal(worksheet.elderlyCredit(worstItemized.taxBeforeCredits), 7.5);
  assert.equal(worstItemized.taxBeforeCredits - worksheet.elderlyCredit(worstItemized.taxBeforeCredits), 6.5);
  // Hold AGI and the zero Schedule R benefit line fixed on a valid return.
  s.filingUnit.adults[0].grossAnnualWages += 200;
  s.filingUnit.adults[0].socialSecurityBenefits.taxable = 0;
  assert.equal(calculate(s, itemized, federal).netIncomeTax, 6.5);
});

function filedStateInput(s: UsScenario) {
  const data = state(s.home);
  const {
    quantities,
    results: [result],
  } = calculateHousehold(s, singleState(data));
  const { elections, stateReturn, federal } = complete(result.incomeTax);
  const [base] = stateReturn.bases;
  return {
    data,
    quantities,
    filingUnit: s.filingUnit,
    workers: complete(quantities.workers),
    jurisdictionInputs: result.inputs,
    elections,
    base,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federal },
    federalTaxSubtraction: base.federalTaxSubtraction,
  };
}

test("taxable benefits gap for income-tax bases and pass through no-income-tax and gross-wage states", () => {
  for (const [home, issue] of [
    ["US-IL", undefined],
    ["US-ND", undefined],
    ["US-CA", undefined],
    ["US-DC", undefined],
    ["US-TX", undefined],
    ["US-AK", undefined],
    ["US-FL", undefined],
    ["US-PA", undefined],
  ] as const) {
    const s = householdScenario(home, 64, 70000);
    const filed = filedStateInput(s);
    s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
    const household = calculateHousehold(s, singleState(filed.data)).results[0].incomeTax;
    const lines = calculate(s, candidate(filed.elections.federal), federal);
    assert.equal(lines.adjustedGrossIncome, 80200);
    const base = calculateStateBase({ ...filed, federal: { pass: "final", lines } }, { federalData: federal });
    if (issue) {
      for (const result of [household, base]) {
        assert.equal(result.status, "incomplete", home);
        assert.ok(
          result.gaps.some(gap => gap.reason.includes(issue)),
          home,
        );
      }
    } else {
      assert.equal(complete(household).stateReturn.bases[0].taxableIncome, filed.base.taxableIncome, home);
      assert.equal(complete(base)[0].taxableIncome, filed.base.taxableIncome, home);
    }
  }
});

test("credits gap on positive household-income awards with the applicable issue link", () => {
  const credits = createStateCreditCalculator({ federalData: federal });
  for (const [home, wages, programId, amount, issue, wageOnlyClaim] of [
    ["US-OK", 19000, "ok-sales-relief", 40, "#724"],
    ["US-OK", 25000, "ok-sales-relief", 0, undefined, "ordinary"],
    ["US-NY", 7000, "ny-real-property-credit", 70, undefined],
    ["US-DC", 19000, "dc-schedule-h", 390, undefined],
  ] as const) {
    const s = householdScenario(home, 64, wages);
    s.household.monthlyQualifyingRent = 400;
    if (home === "US-NY")
      Object.assign(s.filingUnit, { nyTaxableRental: true, nyResidenceMonths: 12, nyRealPropertyValue: 0 });
    if (home === "US-OK") {
      s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
      if (wageOnlyClaim) s.filingUnit.okSalesClaim = wageOnlyClaim;
    }
    const filed = filedStateInput(s);
    const schedule = complete(calculateStateSchedule(filed));
    const award = (tax: StateIncomeTax) => tax.refundableCredits.find(c => c.programId === programId)?.amount;
    assert.equal(award(complete(credits({ ...filed, schedule }))), amount);
    for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
      if (home === "US-OK") s.filingUnit.okSalesClaim = "ordinary";
      s.filingUnit.adults[0][kind] = { gross: 3000, taxable: 0, nontaxable: 3000 };
      const household = calculateHousehold(s, singleState(filed.data)).results[0].incomeTax;
      const standalone = credits({ ...filed, schedule });
      if (issue) {
        // $19,000 plus gross benefits exceeds the 538-S ordinary limit, even with zero taxable benefits.
        assert.equal(award(complete(household).stateTaxes[0]), 0);
        assert.equal(award(complete(standalone)), 0);
        const archived = structuredClone(filed.data);
        const set = archived.incomeTax.credits;
        assert.equal(set.status, "available");
        const old = set.programs.find(p => p.id === programId);
        assert.ok(old);
        old.program = "ok-sales-tax-relief-receipts";
        for (const result of [
          calculateHousehold(s, singleState(archived)).results[0].incomeTax,
          credits({ ...filed, data: archived, schedule }),
        ]) {
          assert.equal(result.status, "incomplete", kind);
          assert.ok(
            result.gaps.some(gap => gap.path === programId && gap.reason.includes(issue)),
            kind,
          );
        }
      } else {
        assert.equal(award(complete(household).stateTaxes[0]), amount);
        assert.equal(award(complete(standalone)), amount);
      }
      delete s.filingUnit.adults[0][kind];
    }
  }
});

test("the earlier senior program still calculates wage-only returns", () => {
  const archive = structuredClone(federal);
  assert.ok(archive.incomeTax.status === "available");
  const rule = archive.incomeTax.programs.find(rule => rule.id === "federal-senior-return");
  assert.ok(rule);
  rule.program = "us-federal-senior-return-v1";
  const s = senior([15000]);
  assert.equal(calculate(s, itemized, archive).additionalLines.elderlyCredit, 187.5);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 500, taxable: 0, nontaxable: 500 };
  assert.throws(() => calculate(s, itemized, archive), /#717/);
});
