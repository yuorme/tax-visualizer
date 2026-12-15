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
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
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
  edit(s, { relief: "true" });
  assert.equal(complete(edit(s, { dcDisabilityClaimants: "none" }), data).tax("property"), 5000);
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
  assert.equal(complete(s, data).income.stateReturn.bases[0].adjustedGrossIncome, 80050);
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

function resolved(s: UsScenario) {
  const { quantities } = calculateHousehold(s, data);
  return resolveJurisdictionInputs({ scenario: s, quantities, data: data.jurisdictions[0] });
}

test("DC actual property payments leave the bill and H intact", () => {
  const s = owner();
  s.household.annualMortgageInterest = 25000;
  Object.assign(s.homeOverrides, { annualPropertyBill: 4000, dcIncomeTaxPaid: 0 });
  const paid = complete(s, data);
  near(paid.bar.tax.netYearlyTax, 16394.825, "paid");
  const row = check(edit(s, { dcPropertyTaxPaid: "0" }), golden.unpaid);
  assert.equal(row.tax("property"), 4000);
  assert.equal(row.income.federal.taxableIncome, 49353);
  const input = filed(s);
  for (const pass of ["preliminary", "final"] as const) {
    const base = calculateStateBase(
      pass === "final"
        ? input
        : {
            ...input,
            pass,
            federalTaxSubtraction: 0,
            federal: { pass, linesBeforeIncomeTaxSalt: input.federal.lines },
          },
    );
    assert.equal(base.status, "complete");
    assert.equal(base.value[0].taxableIncome, 49353);
  }
  assert.equal(check(edit(s, { dcPropertyTaxPaid: "2000" }), golden.partial).income.federal.taxableIncome, 47353);
  assert.equal(edit(s, { tenure: "renter" }).homeOverrides?.dcPropertyTaxPaid, 2000);
});

test("DC disability recipient confirmation and household cap", () => {
  const s = owner();
  const a = s.filingUnit.adults[0];
  a.age = 40;
  s.homeOverrides.annualPropertyBill = 5000;
  const before = filed(s);
  gap(edit(s, { dcDisabledOwner: "true" }), "dcDisabilityClaimants");
  before.jurisdictionInputs.dcDisabledOwner = true;
  assert.equal(calculateStateBase(before).status, "incomplete");
  const confirmed = complete(edit(s, { dcDisabilityClaimants: "adult:adult-0" }), data);
  near(confirmed.bar.tax.netYearlyTax, 23090.825, "disability wages");
  assert.equal(confirmed.line("dc-resident-schedule"), golden.disabled.wages);
  assert.equal(confirmed.income.stateReturn.bases[0].taxableIncome, 55050);
  assert.equal(complete(edit(s, { dcDisabilityClaimants: "none" }), data).line("dc-resident-schedule"), 3930);
  edit(s, { dcDisabilityClaimants: "" });
  a.grossAnnualWages = 100000;
  assert.equal(complete(s, data).income.stateReturn.bases[0].adjustedGrossIncome, 100000);
  a.grossAnnualWages = 99999;
  gap(s, "dcDisabilityClaimants");
  a.grossAnnualWages = 15000;
  assert.equal(complete(s, data).income.stateReturn.bases[0].taxableIncome, 0);
  Object.assign(a, {
    age: 63,
    grossAnnualWages: 0,
    annualQualifyingPension: 50000,
    dcGovernmentSurvivorBenefits: 0,
    socialSecurityBenefits: { gross: 10000, taxable: 8500, nontaxable: 1500 },
  });
  s.homeOverrides.annualPropertyBill = 4000;
  gap(s, "dcDisabilityClaimants");
  const row = check(edit(s, { dcDisabilityClaimants: "adult:adult-0" }), golden.disabled);
  assert.equal(row.line("dc-resident-schedule"), 1302);
  assert.equal(row.income.stateReturn.bases[0].taxableIncome, 25000);
  const joint = owner(true);
  edit(joint, { dcEligible: "all", dcDisabledOwner: "true" });
  const input = filed(edit(joint, { dcDisabilityClaimants: "adult:adult-1" }));
  const split = calculateStateBase(input, { filing: "separate-on-one-return" });
  assert.equal(split.status, "complete");
  assert.deepEqual(
    split.value.map(b => b.adjustedGrossIncome),
    [40025, 30025],
  );
  assert.equal(
    complete(edit(joint, { dcDisabilityClaimants: "all" }), data).income.stateReturn.bases.reduce(
      (n, b) => n + b.adjustedGrossIncome,
      0,
    ),
    60050,
  );
});

test("DC pension bounds include the gross bill, respect age and preserve explicit amounts", () => {
  const s = owner();
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 16000, grossAnnualWages: 0 });
  s.homeOverrides.annualPropertyBill = 1000;
  check(s, golden.lowPension);
  assert.equal(calculateStateBase(filed(s)).status, "complete");
  Object.assign(a, {
    annualQualifyingPension: 20000,
    socialSecurityBenefits: { gross: 24000, taxable: 3500, nontaxable: 20500 },
  });
  s.homeOverrides.annualPropertyBill = 2550;
  check(s, golden.retired);
  delete a.socialSecurityBenefits;
  Object.assign(a, { annualQualifyingPension: 150, grossAnnualWages: 60000 });
  check(s, golden.smallPension);
  assert.equal(calculateStateBase(filed(s)).status, "complete");
  Object.assign(s.homeOverrides, { annualPropertyBill: 7, propertyReliefAlreadyIncluded: false });
  gap(s, "annualPropertyBill");
  s.homeOverrides.annualPropertyBill = 6;
  assert.equal(complete(s, data).tax("property"), 6);
  a.annualQualifyingPension = 20000;
  gap(s, "annualQualifyingPension");
  a.age = 61;
  const young = filed(s);
  assert.equal(calculateStateBase(young).status, "complete");
  a.age = 62;
  assert.equal(calculateStateBase(young).status, "incomplete");
});

test("DC H inclusive award spread on household and filed claims", () => {
  const s = owner();
  Object.assign(s.filingUnit.adults[0], { age: 69, januaryFirstBirthday: true });
  s.homeOverrides.annualPropertyBill = 2416;
  check(s, golden.january);
  const input = filed(s);
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  const credits = createStateCreditCalculator({ federalData: year.federal });
  const bill = input.jurisdictionInputs.annualOwnerTax;
  assert.equal(bill.status, "available");
  for (const [value, expected] of [
    [2405, "complete"],
    [2416, "complete"],
    [2417, "incomplete"],
  ] as const) {
    const result = credits({
      ...input,
      schedule: schedule.value,
      jurisdictionInputs: { ...input.jurisdictionInputs, annualOwnerTax: { ...bill, value } },
    });
    assert.equal(result.status, expected);
  }
  const joint = owner(true);
  joint.homeOverrides.annualPropertyBill = 2405;
  assert.equal(complete(joint, data).credit("dc-schedule-h"), 0);
  s.homeOverrides.annualPropertyBill = 2416;
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 79900, annualQualifyingPension: 150 });
  gap(s, "annualQualifyingPension");
  s.filingUnit.adults[0].dcGovernmentSurvivorBenefits = 0;
  assert.equal(complete(s, data).credit("dc-schedule-h"), 0);
  s.homeOverrides.annualPropertyBill = 2417;
  gap(s, "dcScheduleH.claimantAge");
});

test("DC shared rent prices each filer separately", () => {
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [25000, 25000],
    entries: { monthlyQualifyingRent: 1400 },
  });
  s.housingSubsidyStatus = "unsubsidized";
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.adults[1].age = 69;
  gap(edit(s, { dcEligible: "all" }), "dcScheduleH.rentShare");
  check(edit(s, { dcRentShare: "200" }), golden.sharedRent);
  assert.equal(complete(edit(s, { dcClaimant: "adult:adult-0" }), data).credit("dc-schedule-h"), 0);
  check(edit(s, { dcClaimant: "adult:adult-1" }), golden.sharedRent);
  edit(s, { dcClaimant: "", dcRentShare: "1200" });
  assert.equal(complete(s, data).credit("dc-schedule-h"), 1380);
  assert.equal(complete(edit(s, { dcRentShare: "", monthlyQualifyingRent: "0" }), data).credit("dc-schedule-h"), 0);
});

test("DC clears empty claims and restores the unedited launch lease", () => {
  const s = launch("single-senior-retired", "renter");
  edit(s, { dcClaimant: `adult:${s.filingUnit.adults[0].id}` });
  assert.equal(resolved(s).dcLaunchLease, undefined);
  const cleared = edit(s, { dcClaimant: "" });
  assert.equal(cleared.homeOverrides?.dcScheduleH, undefined);
  for (const scenario of [
    cleared,
    { ...cleared, homeOverrides: { home: cleared.home, year: cleared.year, dcScheduleH: {} } },
  ]) {
    assert.equal(Number(complete(scenario, data).bar.tax.netYearlyTax?.toFixed(2)), -698.2);
  }
  edit(s, { tenure: "owner" });
  edit(s, { dcEligible: "all" });
  assert.equal(edit(s, { tenure: "renter" }).homeOverrides?.dcScheduleH, undefined);
  assert.ok(resolved(s).dcLaunchLease);
});

test("DC reverse survivor edits report the pension field", () => {
  const s = owner();
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 20000, dcGovernmentSurvivorBenefits: 10000 });
  for (const n of ["5000", "0"])
    assert.throws(() => edit(s, { "annualQualifyingPension-1": n }, "Retirement"), {
      fieldId: "annualQualifyingPension-1",
    });
  edit(s, { "annualQualifyingPension-1": "5000", "dcSurvivor-1": "3000" }, "Retirement");
  assert.equal(a.dcGovernmentSurvivorBenefits, 3000);
});

test("DC resolver rejects conflicting launch and former-home facts", () => {
  const disabled = launch("single-senior-retired", "owner");
  disabled.homeOverrides = { home: "US-DC", year: 2026, dcDisabledOwner: true };
  assert.equal(resolved(disabled).annualOwnerTax.status, "missing");
  const tenant = launch("single-senior-retired", "renter");
  tenant.housingSubsidyStatus = "subsidized";
  assert.equal(resolved(tenant).dcLaunchLease, undefined);
  delete tenant.housingSubsidyStatus;
  tenant.household.qualifyingRentMonths = 6;
  assert.equal(resolved(tenant).dcLaunchLease, undefined);
  const former = owner();
  former.tenure = "renter";
  former.household.monthlyQualifyingRent = 1200;
  former.housingSubsidyStatus = "unsubsidized";
  Object.assign(former.homeOverrides, {
    annualPropertyBill: 675,
    dcScheduleH: { finalDcRentalMonths: 6, priorDcOwnerMonths: 6 },
  });
  const input = filed(former);
  former.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.equal(resolved(former).annualOwnerTax.status, "missing");
  input.elections = { federal: "itemized-sales-tax", state: "itemized" };
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  const base = calculateStateBase(input);
  assert.equal(base.status, "incomplete");
  assert.equal(base.gaps[0].path, "annualPropertyBill");
});

test("DC J reconciles half dollars on the first spouse", () => {
  const s = owner(true);
  s.homeOverrides.dcScheduleH = { eligibleClaimantIds: ["adult-0", "adult-1"] };
  for (const a of s.filingUnit.adults) a.grossAnnualWages = 40025.5;
  const result = calculateStateBase(filed(s), { filing: "separate-on-one-return" });
  assert.equal(result.status, "complete");
  assert.deepEqual(
    result.value.map(b => b.returnLines.federalAdjustedGrossIncome),
    [40025, 40026],
  );
});

test("DC F limits Part V before restoring medical expenses", () => {
  const s = owner(true);
  for (const a of s.filingUnit.adults) Object.assign(a, { age: 70, grossAnnualWages: 120000 });
  Object.assign(s.homeOverrides, { annualPropertyBill: 0, dcIncomeTaxPaid: 40000 });
  s.household.annualUnreimbursedMedical = 33000;
  const row = complete(s, data);
  near(row.bar.tax.netYearlyTax, 64145, "Part V before F");
  assert.equal(row.income.stateReturn.bases[0].returnLines.itemizedBeforeLimitation, 16200);
  assert.equal(
    row.income.stateReturn.bases.reduce((sum, b) => sum + b.deduction, 0),
    15000,
  );
});

test("DC discloses claimant and pension assumptions and offers one disability No", () => {
  const s = owner();
  const fields = fieldsFor("Home", s, viewSchema.parse({}));
  assert.match(fields.find(f => f.id === "dcClaimant")?.hint ?? "", /\$15/);
  assert.deepEqual(fields.find(f => f.id === "dcDisabledOwner")?.choices, [["true", "Yes"]]);
  assert.match(
    fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === "annualQualifyingPension-1")?.hint ?? "",
    /survivor/i,
  );
});

function filedH(s: UsScenario, facts: NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"]) {
  const input = filed(s);
  const joint = calculateStateBase(input);
  assert.equal(joint.status, "complete");
  const base = joint.value[0];
  const schedule = calculateStateSchedule({ ...input, base });
  assert.equal(schedule.status, "complete");
  const result = createStateCreditCalculator({ federalData: year.federal })({
    ...input,
    base,
    schedule: schedule.value,
    jurisdictionInputs: { ...input.jurisdictionInputs, dcScheduleH: facts },
  });
  return result.status === "complete"
    ? (result.value.refundableCredits.find(c => c.programId === "dc-schedule-h")?.amount ?? 0)
    : result.gaps[0].path;
}

function jointLease(rent: number) {
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [25000, 25000],
    entries: { monthlyQualifyingRent: rent },
    overrides: { dcScheduleH: { eligibleClaimantIds: ["adult-0", "adult-1"] } },
  });
  s.housingSubsidyStatus = "unsubsidized";
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.adults[1].age = 69;
  assert.ok(s.homeOverrides?.dcScheduleH);
  return { ...s, homeOverrides: s.homeOverrides };
}

test("DC selected claimant needs payment eligibility even when both ages cap", () => {
  const s = owner(true);
  for (const [i, a] of s.filingUnit.adults.entries())
    Object.assign(a, { age: 69 - i, grossAnnualWages: 25000, januaryFirstBirthday: i === 0 });
  const facts = { claimantId: "adult-0" };
  s.homeOverrides.annualPropertyBill = 4000;
  s.homeOverrides.dcScheduleH = { ...facts };
  gap(s, "dcScheduleH.eligibleClaimantIds");
  check(edit(s, { dcEligible: "adult:adult-1" }), golden.ineligibleOwner);
  assert.equal(filedH(s, facts), "dcScheduleH.eligibleClaimantIds");
  check(edit(s, { dcEligible: "adult:adult-0" }), golden.eligibleOwner);
  assert.equal(filedH(s, { ...facts, eligibleClaimantIds: ["adult-0"] }), 1475);
  edit(s, { dcEligible: "adult:adult-1" });
  for (const [bill, expected] of [
    [1515, 0],
    [1516, "dcScheduleH.eligibleClaimantIds"],
    [2015, "dcScheduleH.eligibleClaimantIds"],
  ] as const) {
    s.homeOverrides.annualPropertyBill = bill;
    assert.equal(filedH(s, facts), expected);
  }
  const tenant = jointLease(4200);
  Object.assign(tenant.filingUnit.adults[0], { age: 69, januaryFirstBirthday: true });
  tenant.filingUnit.adults[1].age = 68;
  tenant.homeOverrides.dcScheduleH = { ...facts };
  gap(tenant, "dcScheduleH.eligibleClaimantIds");
  assert.equal(complete(edit(tenant, { dcEligible: "adult:adult-1" }), data).credit("dc-schedule-h"), 0);
  check(edit(tenant, { dcEligible: "adult:adult-0" }), golden.cappedSplit);
});

test("DC renter deducts a prior assessment regardless of current owner months", () => {
  const s = household("US-DC", {
    wages: [80050],
    entries: { monthlyQualifyingRent: 1600, annualCharitableGifts: 25000 },
    overrides: { dcIncomeTaxPaid: 0 },
  });
  s.filingUnit.adults[0].age = 70;
  s.housingSubsidyStatus = "unsubsidized";
  assert.ok(s.homeOverrides);
  near(complete(s, data).bar.tax.netYearlyTax, 13244.825, "no payment");
  s.homeOverrides.dcPropertyTaxPaid = 4000;
  assert.equal(resolved(s).dcPropertyTaxPaid, 4000);
  for (const claim of [undefined, { finalDcRentalMonths: 12, priorDcOwnerMonths: 0 }]) {
    s.homeOverrides.dcScheduleH = claim;
    const row = check(restoreUsScenario(s), golden.priorPayment);
    assert.equal(row.tax("property") ?? 0, 0);
    assert.equal(row.income.federal.netIncomeTax, 5245);
    assert.equal(row.line("dc-resident-schedule"), 2575);
    const input = filed(s);
    for (const base of [
      calculateStateBase(input),
      calculateStateBase({
        ...input,
        pass: "preliminary",
        federalTaxSubtraction: 0,
        federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: input.federal.lines },
      }),
    ]) {
      assert.equal(base.status, "complete");
      assert.equal(base.value[0].taxableIncome, 45753);
    }
  }
  assert.equal(edit(s, { dcPropertyTaxPaid: "0" }).homeOverrides?.dcPropertyTaxPaid, 0);
  check(edit(s, { dcPropertyTaxPaid: "4000" }), golden.priorPayment);
  assert.equal(edit(s, { priorDcOwnerMonths: "0" }).homeOverrides?.dcPropertyTaxPaid, 4000);
  assert.equal(edit(s, { tenure: "owner" }).homeOverrides?.dcPropertyTaxPaid, 4000);
});

test("DC Schedule I confirmation survives changes of tenure independently of owner relief", () => {
  const s = household("US-DC", { wages: [0], entries: { monthlyQualifyingRent: 1600 } });
  s.housingSubsidyStatus = "unsubsidized";
  Object.assign(s.filingUnit.adults[0], {
    age: 63,
    annualQualifyingPension: 50000,
    dcGovernmentSurvivorBenefits: 0,
    socialSecurityBenefits: { gross: 10000, taxable: 8500, nontaxable: 1500 },
  });
  near(complete(s, data).bar.tax.netYearlyTax, 5830, "no confirmation");
  const fields = fieldsFor("Home", s, viewSchema.parse({}));
  assert.ok(fields.some(f => f.id === "dcDisabilityClaimants"));
  assert.ok(!fields.some(f => f.id === "dcDisabledOwner"));
  gap(edit(s, { dcDisabilityClaimants: "unconfirmed" }), "dcDisabilityClaimants");
  const row = check(edit(s, { dcDisabilityClaimants: "adult:adult-0" }), golden.disabledRenter);
  assert.equal(row.line("dc-resident-schedule"), 1302);
  const input = filed(s);
  assert.equal(calculateStateBase(input).status, "complete");
  edit(s, { tenure: "owner" });
  edit(s, { annualPropertyBill: "4000", dcDisabledOwner: "true" });
  check(edit(s, { dcDisabledOwner: "" }), golden.disabled);
  check(edit(s, { tenure: "renter" }), golden.disabledRenter);
  near(complete(edit(s, { dcDisabilityClaimants: "none" }), data).bar.tax.netYearlyTax, 5830, "no exclusion");
});

test("DC stale disability IDs are removed on restore and cannot block filed income at the limit", () => {
  const s = owner();
  Object.assign(s.filingUnit.adults[0], { age: 40, grossAnnualWages: 100000 });
  s.homeOverrides.annualPropertyBill = 5000;
  const input = filed(s);
  input.jurisdictionInputs.dcDisabilityClaimants = ["removed"];
  const base = calculateStateBase(input);
  assert.equal(base.status, "complete");
  assert.equal(base.value[0].taxableIncome, 85000);
  s.homeOverrides.dcDisabilityClaimants = ["removed"];
  check(s, golden.recipientLimit);
  const restored = restoreUsScenario(s);
  assert.deepEqual(restored.homeOverrides?.dcDisabilityClaimants, []);
  s.homeOverrides.dcDisabilityClaimants = ["removed", "adult-0"];
  s.filingUnit.adults[0].grossAnnualWages = 80050;
  const current = restoreUsScenario(s);
  assert.deepEqual(current.homeOverrides?.dcDisabilityClaimants, ["adult-0"]);
  assert.equal(complete(current, data).line("dc-resident-schedule"), 3180);
});

test("DC missing rent split uses the worst best claim, including unequal shares", () => {
  const s = jointLease(4200);
  check(s, golden.cappedSplit);
  for (const amount of [0, 2100, 4200]) {
    const entered = edit(s, { dcRentShare: String(amount) });
    check(entered, golden.cappedSplit);
    assert.equal(filedH(entered, { eligibleClaimantIds: ["adult-0", "adult-1"] }), 1475);
  }
  edit(s, { dcRentShare: "" });
  gap(edit(s, { dcClaimant: "adult:adult-0" }), "dcScheduleH.rentShare");
  edit(s, { dcClaimant: "" });
  s.household.monthlyQualifyingRent = 2675;
  check(s, golden.boundedSplit);
  assert.equal(filedH(s, s.homeOverrides.dcScheduleH), 1460);
  s.household.monthlyQualifyingRent = 2674;
  gap(s, "dcScheduleH.rentShare");
  s.household.monthlyQualifyingRent = 4200;
  for (const a of s.filingUnit.adults) a.grossAnnualWages = 40025;
  gap(s, "dcScheduleH.rentShare");
  s.homeOverrides.dcScheduleH = { eligibleClaimantIds: ["adult-0"] };
  assert.equal(complete(s, data).credit("dc-schedule-h"), 1475);
});
