import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculate, candidate, child, scenario } from "../p5/helpers.ts";

const year2026 = loadYear(2026);
const federal = year2026.federal;
const state = (code: UsScenario["home"]) => {
  const found = year2026.jurisdictions.find(j => j.jurisdiction === code);
  assert.ok(found);
  return found;
};
const ndData = state("US-ND");
const inData = state("US-IN");
const miData = state("US-MI");
const ilData = state("US-IL");
const caData = state("US-CA");
const dcData = state("US-DC");
const okData = state("US-OK");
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
  const s = senior([15000]);
  const a = s.filingUnit.adults[0];
  const credit = () => calculate(s, itemized, federal).additionalLines.elderlyCredit;
  s.household.annualMortgageInterest = 8500;
  a.socialSecurityBenefits = { gross: 910, taxable: 0 };
  assert.equal(credit(), 51);
  a.socialSecurityBenefits.gross++;
  assert.throws(credit, /socialSecurityBenefits.nontaxable.*#717/);
  // Two unknown $500 statements sum to $1,000, which can drop the credit from $51 to $37.50.
  a.socialSecurityBenefits = { gross: 500, taxable: 0 };
  a.railroadEquivalentBenefits = { gross: 500, taxable: 0 };
  assert.throws(credit, /socialSecurityBenefits.nontaxable.*#717/);
  delete a.railroadEquivalentBenefits;
  a.socialSecurityBenefits = { gross: 911, taxable: 0, nontaxable: 0 };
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
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 1200, taxable: 0 };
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
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0 };
  const res = calculateHousehold(s, singleState(ndData)).results[0];
  assert.equal(res.incomeTax.status, "complete");
  assert.equal(res.incomeTax.value.elections.federal, "standard");
  assert.equal(res.incomeTax.value.federal.additionalLines.elderlyCredit, 0);
  assert.equal(res.tax.netYearlyTax, 1147.5);
});

test("state bases subtract verified taxable benefits (ND, IN, CA, DC) and gap unverified states", () => {
  // North Dakota: ND-1 line 15 (SSA) and line 8 (railroad) full subtraction, both household and standalone.
  const nd = householdScenario("US-ND", 65, 70000);
  nd.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  const ndHousehold = calculateHousehold(nd, singleState(ndData));
  const ndRes = ndHousehold.results[0];
  assert.equal(ndRes.incomeTax.status, "complete");
  assert.equal(ndRes.incomeTax.value.stateReturn.bases[0].taxableIncome, 46162);
  assert.equal(ndRes.incomeTax.value.stateTaxes[0].netIncomeTax, 0);
  assert.equal(ndRes.tax.netYearlyTax, 12470);

  // ND standalone filed-lines path with railroad equivalent benefits.
  const ndRr = structuredClone(nd);
  delete ndRr.filingUnit.adults[0].socialSecurityBenefits;
  ndRr.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  assert.equal(ndHousehold.quantities.workers.status, "complete");
  const ndBase = calculateStateBase({
    filingUnit: ndRr.filingUnit,
    workers: ndHousehold.quantities.workers.value,
    quantities: ndHousehold.quantities,
    jurisdictionInputs: ndRes.inputs,
    data: ndData,
    elections: { federal: "standard", state: "standard" },
    pass: "final",
    federal: { pass: "final", lines: ndRes.incomeTax.value.federal },
    federalTaxSubtraction: 0,
  });
  assert.equal(ndBase.status, "complete");
  assert.equal(ndBase.value[0].taxableIncome, 46162);

  // Indiana: IT-40 Schedule 2 line 5 subtracts taxable benefits; Schedule 3 line 5 still tests Federal AGI < $40k.
  const inPlain = householdScenario("US-IN", 65, 38000);
  inPlain.homeOverrides = { home: "US-IN", year: 2026, inCountyFips: "057" };
  const inWithSs = structuredClone(inPlain);
  inWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 3000, nontaxable: 7000 };
  const inPlainRes = calculateHousehold(inPlain, singleState(inData)).results[0];
  const inSsRes = calculateHousehold(inWithSs, singleState(inData)).results[0];
  assert.equal(inPlainRes.incomeTax.status, "complete");
  assert.equal(inSsRes.incomeTax.status, "complete");
  // Taxable SS is subtracted on Schedule 2, but Federal AGI $41,000 >= $40,000 removes the $500 extra age exemption.
  assert.equal(
    inSsRes.incomeTax.value.stateReturn.bases[0].adjustedGrossIncome,
    inPlainRes.incomeTax.value.stateReturn.bases[0].adjustedGrossIncome,
  );
  assert.equal(
    inSsRes.incomeTax.value.stateReturn.bases[0].exemptions,
    inPlainRes.incomeTax.value.stateReturn.bases[0].exemptions - 500,
  );

  // California: Schedule CA line 6b subtracts taxable benefits.
  const caPlain = householdScenario("US-CA", 64, 70000);
  const caWithSs = structuredClone(caPlain);
  caWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  const caPlainRes = calculateHousehold(caPlain, singleState(caData)).results[0];
  const caSsRes = calculateHousehold(caWithSs, singleState(caData)).results[0];
  assert.equal(caPlainRes.incomeTax.status, "complete");
  assert.equal(caSsRes.incomeTax.status, "complete");
  assert.equal(
    caSsRes.incomeTax.value.stateTaxes[0].netIncomeTax,
    caPlainRes.incomeTax.value.stateTaxes[0].netIncomeTax,
  );

  // DC: D-40 Schedule I Calculation B subtracts taxable benefits (no Schedule H awarded at $70k).
  // DC AGI stays $70,000; only the $312 federal Schedule 1-A phaseout at $80,200 AGI adds $20 DC tax.
  const dcPlain = householdScenario("US-DC", 65, 70000);
  const dcWithSs = structuredClone(dcPlain);
  dcWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  const dcPlainRes = calculateHousehold(dcPlain, singleState(dcData)).results[0];
  const dcSsRes = calculateHousehold(dcWithSs, singleState(dcData)).results[0];
  assert.equal(dcPlainRes.incomeTax.status, "complete");
  assert.equal(dcSsRes.incomeTax.status, "complete");
  assert.equal(dcSsRes.incomeTax.value.stateReturn.bases[0].adjustedGrossIncome, 70000);
  assert.equal(dcSsRes.incomeTax.value.stateTaxes[0].netIncomeTax, 2673);

  // Unverified income-tax state (IL): taxable benefits raise a linked coverage gap.
  const ilWithSs = householdScenario("US-IL", 64, 70000);
  ilWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200, nontaxable: 1800 };
  const ilRes = calculateHousehold(ilWithSs, singleState(ilData)).results[0];
  assert.equal(ilRes.incomeTax.status, "incomplete");
  assert.match(ilRes.incomeTax.gaps[0].reason, /#717/);
});

test("Oklahoma Form 538-S counts Social Security and railroad benefits, and other benefits-sensitive credits gap", () => {
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    const okPlain = householdScenario("US-OK", 64, 19000);
    const okWithBenefits = structuredClone(okPlain);
    okWithBenefits.filingUnit.adults[0][kind] = { gross: 3000, taxable: 0, nontaxable: 3000 };
    const plainRes = calculateHousehold(okPlain, singleState(okData)).results[0];
    const benefitRes = calculateHousehold(okWithBenefits, singleState(okData)).results[0];
    assert.equal(plainRes.incomeTax.status, "complete");
    assert.equal(benefitRes.incomeTax.status, "complete");
    assert.equal(plainRes.incomeTax.value.stateTaxes[0].netIncomeTax, 271);
    assert.equal(benefitRes.incomeTax.value.stateTaxes[0].netIncomeTax, 311);

    // Unknown nontaxable spanning the $20,000 Form 538-S cap gaps; below cap across the range stays $40.
    const okUnknown = structuredClone(okPlain);
    okUnknown.filingUnit.adults[0][kind] = { gross: 3000, taxable: 0 };
    const unknownRes = calculateHousehold(okUnknown, singleState(okData)).results[0];
    assert.equal(unknownRes.incomeTax.status, "incomplete");
    assert.match(unknownRes.incomeTax.gaps[0].reason, /#717/);

    const okBelowCap = householdScenario("US-OK", 64, 16000);
    okBelowCap.filingUnit.adults[0][kind] = { gross: 3000, taxable: 0 };
    const belowRes = calculateHousehold(okBelowCap, singleState(okData)).results[0];
    assert.equal(belowRes.incomeTax.status, "complete");
    assert.ok(
      belowRes.incomeTax.value.stateTaxes[0].refundableCredits.some(
        c => c.programId === "ok-sales-relief" && c.amount === 40,
      ),
    );
  }

  // Michigan MI-1040CR homestead credit gaps when benefits could change Total Household Resources.
  const miWithSs = householdScenario("US-MI", 64, 19000);
  miWithSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 3000, taxable: 0, nontaxable: 3000 };
  const miRes = calculateHousehold(miWithSs, singleState(miData)).results[0];
  assert.equal(miRes.incomeTax.status, "incomplete");
  assert.match(miRes.incomeTax.gaps[0].reason, /#717/);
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
