import assert from "node:assert/strict";
import test from "node:test";
import { restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, near, year } from "../p414-south-central/production.ts";
import golden from "./dc-golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
const profiles = loadProfiles(2026).profiles;
function launch(id: string, tenure: UsScenario["tenure"]) {
  const profile = profiles.find(p => p.id === id);
  assert.ok(profile);
  return profileScenario(profile, tenure, "US-DC");
}
function owner(joint = false) {
  const s = household("US-DC", {
    wages: joint ? [40025, 40025] : [80050],
    status: joint ? "married-filing-jointly" : "single",
    tenure: "owner",
    overrides: { annualPropertyBill: 2550 },
  });
  for (const [i, a] of s.filingUnit.adults.entries()) a.age = joint && i === 0 ? 69 : 70;
  assert.ok(s.homeOverrides);
  return { ...s, homeOverrides: s.homeOverrides };
}
function edit(s: UsScenario, changes: Record<string, string>, topic: "Home" | "Retirement" = "Home") {
  applyTopicPending(topic, s, viewSchema.parse({ topic }), new Map(Object.entries(changes)));
  return restoreUsScenario(JSON.parse(JSON.stringify(s)));
}
function gap(s: UsScenario, path: string) {
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.incomeTax.status, "incomplete");
  const { gaps } = bar.incomeTax;
  assert.ok(
    gaps.some(g => g.path === path),
    JSON.stringify(gaps),
  );
}
function check(s: UsScenario, expected: { credit: number; total: number }) {
  const row = complete(s, data);
  assert.equal(row.credit("dc-schedule-h"), expected.credit);
  near(row.bar.tax.netYearlyTax, expected.total, "signed tax");
  return row;
}
function filed(s: UsScenario) {
  const {
    quantities,
    results: [result],
  } = calculateHousehold(s, data);
  assert.equal(quantities.workers.status, "complete");
  assert.equal(result.incomeTax.status, "complete");
  const { stateReturn, elections, federal } = result.incomeTax.value;
  return {
    filingUnit: s.filingUnit,
    workers: quantities.workers.value,
    quantities,
    data: data.jurisdictions[0],
    jurisdictionInputs: result.inputs,
    elections,
    base: stateReturn.bases[0],
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federal },
    federalTaxSubtraction: 0,
  };
}

test("DC saved claim", () => {
  const initial = owner(true);
  initial.homeOverrides.dcScheduleH = { claimantId: "adult-1", eligibleClaimantIds: ["adult-0", "adult-1"] };
  initial.filingUnit.adults.pop();
  initial.filingUnit.filingStatus = "single";
  initial.filingUnit.adults[0].grossAnnualWages = 80050;
  const s = restoreUsScenario(initial);
  assert.ok(s.homeOverrides);
  gap(s, golden.removed.gap);
  gap(edit(s, { dcClaimant: "adult:adult-0" }), "dcScheduleH.eligibleClaimantIds");
  assert.equal(complete(edit(s, { dcEligible: "adult:adult-0" }), data).credit("dc-schedule-h"), 0);
  const joint = owner(true);
  joint.homeOverrides.dcScheduleH = {
    claimantAge: 70,
    claimantId: "adult-0",
    eligibleClaimantIds: ["adult-0", "adult-1"],
  };
  gap(restoreUsScenario(joint), golden.savedAge.gap);
  check(edit(joint, { dcClaimant: "adult:adult-0" }), golden.younger);
  check(edit(joint, { dcClaimant: "adult:adult-1" }), golden.older);
  joint.homeOverrides.dcScheduleH = { claimantAge: 70, eligibleClaimantIds: ["adult-1"] };
  check(restoreUsScenario(joint), golden.older);
  for (const facts of [
    { taxablePrivateRental: false },
    { annualRentalSupplement: 1475 },
    { eligibleClaimantIds: [] },
    {},
  ]) {
    const renter = household("US-DC", {
      wages: [80050],
      entries: { monthlyQualifyingRent: 0 },
      overrides: { dcScheduleH: { ...facts, claimantAge: 70 } },
    });
    gap(renter, golden.savedAge.gap);
    gap(edit(renter, { tenure: "owner" }), golden.savedAge.gap);
  }
  s.filingUnit.adults[0].grossAnnualWages = 92101;
  s.homeOverrides.dcScheduleH = { claimantId: "removed" };
  assert.equal(complete(s, data).credit("dc-schedule-h"), 0);
  s.homeOverrides.dcScheduleH.claimantAge = 70;
  gap(s, golden.savedAge.gap);
});

test("DC claimant awards", () => {
  const s = owner(true);
  gap(s, golden.removed.gap);
  check(edit(s, { dcEligible: "all" }), golden.older);
  check(edit(s, { dcEligible: "adult:adult-0" }), golden.younger);
  check(edit(s, { dcEligible: "none" }), golden.younger);
  const single = owner();
  const a = single.filingUnit.adults[0];
  a.age = 69;
  assert.equal(complete(single, data).credit("dc-schedule-h"), 0);
  a.januaryFirstBirthday = true;
  gap(single, golden.savedAge.gap);
  for (const [income, bill, credit] of [
    [50000, 4000, 1475],
    [80050, 150, 0],
    [92101, 4000, 0],
  ]) {
    a.grossAnnualWages = income;
    single.homeOverrides.annualPropertyBill = bill;
    assert.equal(complete(single, data).credit("dc-schedule-h"), credit);
  }
  a.age = 70;
  a.grossAnnualWages = 92100;
  assert.equal(complete(single, data).credit("dc-schedule-h"), 1237);
});

test("DC owner bill", () => {
  const s = owner();
  const net = check(s, golden.net);
  assert.equal(net.tax("property"), 2550);
  const direct = filed(s);
  direct.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  const credits = createStateCreditCalculator({ federalData: year.federal });
  const schedule = calculateStateSchedule(direct);
  assert.equal(schedule.status, "complete");
  const result = credits({ ...direct, schedule: schedule.value });
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, golden.gross.gap);
  direct.elections = { federal: "itemized-income-tax", state: "itemized" };
  const itemized = calculateStateBase(direct);
  assert.equal(itemized.status, "incomplete");
  assert.equal(itemized.gaps[0].path, golden.gross.gap);
  const o = s.homeOverrides;
  o.propertyReliefAlreadyIncluded = false;
  gap(s, golden.gross.gap);
  o.annualPropertyBill = 15;
  check(s, golden.smallBill);
  o.annualPropertyBill = 16;
  gap(s, golden.gross.gap);
  o.annualPropertyBill = 0;
  assert.equal(complete(s, data).tax("property"), 0);
  s.filingUnit.adults[0].age = 40;
  o.annualPropertyBill = 5000;
  assert.equal(complete(s, data).tax("property"), 5000);
  gap(edit(s, { dcDisabledOwner: "true" }), golden.gross.gap);
  assert.equal(complete(edit(s, { relief: "true" }), data).tax("property"), 5000);
  const parcel = launch("single-senior-retired", "owner");
  const { quantities } = calculateHousehold(parcel, data);
  const inputs = resolveJurisdictionInputs({ scenario: parcel, quantities, data: data.jurisdictions[0] });
  assert.equal(inputs.seniorLaunchParcel, true);
  parcel.household.homeValue = 715500;
  gap(parcel, golden.gross.gap);
  parcel.home = "US-VA";
  parcel.homeOverrides = { home: "US-VA", year: 2026, annualPropertyBill: 1234 };
  gap(parcel, golden.gross.gap);
  delete parcel.household.homeValue;
  const destination = () =>
    resolveJurisdictionInputs({ scenario: parcel, quantities, data: data.jurisdictions[0] }).annualOwnerTax;
  const bill = destination();
  assert.equal(bill.status, "available");
  assert.equal(bill.value, 2550);
  delete parcel.seniorResidence;
  assert.equal(destination().status, "missing");
});

test("DC final lease", () => {
  const s = owner();
  edit(s, { tenure: "renter" });
  edit(s, { subsidy: "unsubsidized" });
  gap(s, "quantities.monthlyQualifyingRent");
  check(edit(s, { monthlyQualifyingRent: "1200" }), golden.lease);
  gap(edit(s, { priorDcRentalMonths: "0" }), "dcScheduleH.finalDcRentalMonths");
  gap(edit(s, { finalDcRentalMonths: "6" }), "dcScheduleH.priorDcOwnerMonths");
  assert.equal(complete(edit(s, { priorDcOwnerMonths: "0" }), data).credit("dc-schedule-h"), 0);
  check(edit(s, { priorDcRentalMonths: "6" }), golden.lease);
  edit(s, { priorDcRentalMonths: "0", priorDcOwnerMonths: "6" });
  gap(s, golden.gross.gap);
  edit(s, { annualPropertyBill: "675" });
  gap(edit(s, { relief: "false" }), golden.gross.gap);
  gap(edit(s, { relief: "true", subsidy: "subsidized" }), "quantities.housingSubsidyStatus");
  gap(edit(s, { dcTaxableRental: "true" }), "quantities.housingSubsidyStatus");
  const mixed = check(edit(s, { annualRentalSupplement: "100" }), golden.former);
  assert.equal(mixed.tax("property"), 675);
  assert.equal(complete(edit(s, { dcTaxableRental: "false" }), data).credit("dc-schedule-h"), 0);
  edit(s, { dcTaxableRental: "", annualRentalSupplement: "1475" });
  assert.equal(complete(s, data).credit("dc-schedule-h"), 0);
  edit(s, { annualRentalSupplement: "", monthlyQualifyingRent: "1000" });
  assert.equal(complete(s, data).credit("dc-schedule-h"), 0);
  edit(s, { priorDcOwnerMonths: "0", finalDcRentalMonths: "0", monthlyQualifyingRent: "1200" });
  assert.equal(complete(s, data).credit("dc-schedule-h"), 0);
  assert.equal(s.homeOverrides?.annualPropertyBill, undefined);
  const example = launch("single-senior-retired", "renter");
  const lease = complete(example, data).bar.inputs.dcLaunchLease;
  assert.equal(lease?.status, "available");
  assert.equal(lease.value, 1200);
  gap(edit(example, { monthlyQualifyingRent: "1200" }), "quantities.housingSubsidyStatus");
  assert.equal(complete(edit(example, { subsidy: "unsubsidized" }), data).credit("dc-schedule-h"), 1475);
});

test("DC retirement income", () => {
  const s = owner();
  const a = s.filingUnit.adults[0];
  a.grossAnnualWages = 60050;
  a.annualQualifyingPension = 20000;
  gap(s, golden.unclassified.gap);
  a.age = 61;
  gap(s, golden.unclassified.gap);
  edit(s, { "dcSurvivor-1": "10000" }, "Retirement");
  for (const [age, expected] of [
    [61, golden.age61],
    [62, golden.age62],
  ] as const) {
    a.age = age;
    const row = complete(s, data);
    const [base] = row.income.stateReturn.bases;
    assert.equal(base.adjustedGrossIncome, expected.agi);
    assert.equal(base.taxableIncome, expected.taxable);
    assert.equal(row.income.federal.adjustedGrossIncome, 80050);
  }
  a.age = 70;
  assert.equal(complete(s, data).credit("dc-schedule-h"), 149);
  const input = filed(s);
  delete a.dcGovernmentSurvivorBenefits;
  assert.equal(calculateStateBase(input).status, "incomplete");
  a.dcGovernmentSurvivorBenefits = 20001;
  assert.throws(() => parseScenario(s), /cannot exceed/);
  assert.equal(calculateStateBase(input).status, "incomplete");
  a.dcGovernmentSurvivorBenefits = 0;
  assert.equal(complete(s, data).income.stateReturn.bases[0].adjustedGrossIncome, 80050);
  const example = launch("single-senior-retired", "owner");
  const retired = example.filingUnit.adults[0];
  retired.dcGovernmentSurvivorBenefits = 10000;
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    delete retired.socialSecurityBenefits;
    retired[kind] = { gross: 24000, taxable: 3500, nontaxable: 20500 };
    const row = complete(example, data);
    assert.equal(row.income.stateReturn.bases[0].adjustedGrossIncome, 10000);
    assert.equal(row.credit("dc-schedule-h"), 1475);
  }
  edit(example, { "annualQualifyingPension-1": "" }, "Retirement");
  assert.equal(retired.dcGovernmentSurvivorBenefits, undefined);
});

test("DC Calculation J", () => {
  const s = owner(true);
  s.homeOverrides.dcScheduleH = { eligibleClaimantIds: ["adult-0", "adult-1"] };
  const second = s.filingUnit.adults[1];
  Object.assign(second, {
    grossAnnualWages: 20025,
    annualQualifyingPension: 15000,
    dcGovernmentSurvivorBenefits: 5000,
    socialSecurityBenefits: { gross: 5882.35, taxable: 5000, nontaxable: 882.35 },
  });
  const input = filed(s);
  const options = { filing: "separate-on-one-return" as const, deductionAllocation: golden.split.deduction };
  const split = calculateStateBase(input, options);
  assert.equal(split.status, "complete");
  assert.deepEqual(
    split.value.map(b => b.adjustedGrossIncome),
    golden.split.agi,
  );
  assert.deepEqual(
    split.value.map(b => b.taxableIncome),
    golden.split.taxable,
  );
  assert.deepEqual(
    split.value.map(b => b.returnLines.federalAdjustedGrossIncome),
    [40025, 40025],
  );
  assert.deepEqual(
    split.value.map(b => b.subtractions),
    [0, 10000],
  );
  const row = complete(s, data);
  assert.equal(row.income.stateReturn.filing, "separate-on-one-return");
  assert.equal(row.credit("dc-schedule-h"), 149);
  assert.equal(calculateStateBase(input, { ...options, deductionAllocation: [0, 45301] }).status, "incomplete");
  assert.equal(calculateStateBase(input, { deductionAllocation: golden.split.deduction }).status, "incomplete");
  const single = filed(owner());
  assert.equal(calculateStateBase(single, options).status, "incomplete");
  single.federal.lines.additionalLines = { additionalStandardDeduction: 2050 };
  assert.equal(calculateStateBase(single).status, "incomplete");
  const half = owner();
  half.filingUnit.adults[0].grossAnnualWages = 75025;
  assert.equal(complete(half, data).income.stateReturn.bases[0].deduction, 23049);
  input.elections = { federal: "itemized-income-tax", state: "itemized" };
  Object.assign(input.federal.lines, { deduction: 50000, allowedSalt: 5000 });
  const itemized = calculateStateBase(input, { ...options, deductionAllocation: [30000, 29550] });
  assert.equal(itemized.status, "complete");
  assert.equal(itemized.value[0].returnLines.combinedDeduction, 59550);
});

test("DC actual payment", () => {
  const s = owner();
  s.filingUnit.adults[0].age = 69;
  s.household.annualMortgageInterest = 25000;
  const estimated = complete(s, data);
  assert.equal(estimated.income.estimatedStateLocalIncomeTaxPaid.value, 2644);
  const actual = complete(edit(s, { dcIncomeTaxPaid: "4000" }), data);
  assert.equal(actual.income.estimatedStateLocalIncomeTaxPaid.estimated, false);
  assert.equal(actual.income.federal.taxableIncome, golden.actualPayment.taxable);
  assert.equal(actual.income.federal.netIncomeTax, golden.actualPayment.federal);
  assert.equal(actual.tax("state-income"), 2644);
  near(actual.bar.tax.netYearlyTax, golden.actualPayment.total, "paid");
  assert.equal(complete(edit(s, { dcIncomeTaxPaid: "0" }), data).income.federal.taxableIncome, 46803);
  s.household.annualTaxableSpending = 100000;
  assert.equal(complete(s, data).income.elections.federal, "itemized-sales-tax");
  s.home = "US-VA";
  assert.throws(() => parseScenario({ ...s, homeOverrides: { ...s.homeOverrides, home: "US-VA" } }), /DC home/);
});

test("DC launch returns", () => {
  for (const [id, tenure, tax, credit, total] of golden.launch) {
    assert.ok(typeof id === "string" && (tenure === "owner" || tenure === "renter") && typeof total === "number");
    const row = complete(launch(id, tenure), data);
    assert.equal(row.credit("dc-schedule-h"), credit);
    assert.equal(row.line("dc-resident-schedule") ?? 0, tax);
    assert.equal(Number(row.bar.tax.netYearlyTax?.toFixed(2)), total, id);
    assert.equal(row.tax("property"), tenure === "owner" ? 2550 : 0);
  }
});
