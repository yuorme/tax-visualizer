import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { blockers, checkJurisdiction, editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, loadStatus } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { calculate as federalReturn } from "../p5/helpers.ts";
import { child, complete, household, near, year } from "../p414-south-central/production.ts";
import golden from "./dc-renter.json" with { type: "json" };

const launch = loadProfiles(2026);
const dcOnly = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
const rentEdit = launch.editableInputs.edits.find(e => e.id === "rent");
assert.ok(rentEdit, "rent edit must exist in profiles.yaml");

const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const cents = (n: number | null) => Number(n?.toFixed(2));
const credits = createStateCreditCalculator({ federalData: year.federal });

function studentLease(monthlyQualifyingRent = 840) {
  const s = household("US-DC", {
    wages: [50015, 10],
    status: "married-filing-jointly",
    dependents: [child(8)],
    entries: { monthlyQualifyingRent, qualifyingRentMonths: 12 },
    overrides: { dcScheduleH: { eligibleClaimantIds: ["adult-0"] } },
  });
  s.filingUnit.adults[1].careFullTimeStudent = true;
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-8", ageAtCare: 8, netExpenses: 1300 }],
    deemedEarningsMonths: [1, 2, 3, 4, 5].map(month => ({
      workerId: "adult-1",
      month,
      reason: "student",
      ...(month < 5 && { actualEarnedIncome: 0 }),
    })),
  };
  return s;
}

function pensionWithCare() {
  const s = household("US-DC", {
    wages: [25000, 26775],
    status: "married-filing-jointly",
    dependents: [child(4)],
    entries: { monthlyQualifyingRent: 1200, qualifyingRentMonths: 12 },
    overrides: {
      dcScheduleH: { eligibleClaimantIds: ["adult-0", "adult-1"], rentShare: { id: "adult-0", monthly: 600 } },
    },
  });
  Object.assign(s.filingUnit.adults[1], { age: 62, annualQualifyingPension: 250 });
  s.filingUnit.dependentCare = {
    persons: [
      {
        personId: "child-4",
        ageAtCare: 4,
        netExpenses: [{ serviceMonth: 8, qualifiedDcFacility: true, amountPaid: 1 }],
      },
    ],
  };
  return s;
}

function assertGap(s: UsScenario, path: string) {
  for (const variant of [s, saved(s)]) {
    const bar = calculateHousehold(variant, dcOnly).results[0];
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.ok(
      bar.incomeTax.gaps.some(g => g.path === path),
      `expected gap ${path}, got ${JSON.stringify(bar.incomeTax.gaps)}`,
    );
  }
}

function filedInput(s: UsScenario, overrideData = dcOnly) {
  const calc = calculateHousehold(s, overrideData);
  const [result] = calc.results;
  assert.equal(calc.quantities.workers.status, "complete");
  return {
    filingUnit: s.filingUnit,
    workers: calc.quantities.workers.value,
    quantities: calc.quantities,
    data: overrideData.jurisdictions[0],
    jurisdictionInputs: result.inputs,
    elections: { federal: "standard" as const, state: "standard" as const },
    pass: "final" as const,
    federal: {
      pass: "final" as const,
      lines: federalReturn(s, undefined, year.federal),
    },
    federalTaxSubtraction: 0,
  };
}

function filedReturn(s: UsScenario, overrideData = dcOnly, additionalLines?: Record<string, number>) {
  const baseInput = filedInput(s, overrideData);
  if (additionalLines) baseInput.federal.lines = { ...baseInput.federal.lines, additionalLines };
  return priceFiled(baseInput);
}

function priceFiled(baseInput: ReturnType<typeof filedInput>) {
  const base = calculateStateBase(baseInput);
  assert.equal(base.status, "complete");
  const schedule = calculateStateSchedule({ ...baseInput, base: base.value[0] });
  assert.equal(schedule.status, "complete");
  return credits({ ...baseInput, base: base.value[0], schedule: schedule.value });
}

function filedScheduleH(s: UsScenario, overrideData = dcOnly) {
  const out = filedReturn(s, overrideData);
  return out.status === "complete"
    ? (out.value.refundableCredits.find(c => c.programId === "dc-schedule-h")?.amount ?? 0)
    : out.gaps[0].path;
}

function dcRenter(
  wages: number,
  monthlyRent?: number,
  options: {
    age?: number;
    months?: number;
    subsidy?: UsScenario["housingSubsidyStatus"];
    pension?: number;
    januaryFirstBirthday?: boolean;
    dcScheduleH?: NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"];
  } = {},
) {
  const s = household("US-DC", {
    wages: [wages],
    tenure: "renter",
    entries: {
      ...(monthlyRent !== undefined && { monthlyQualifyingRent: monthlyRent }),
      ...(options.months !== undefined && { qualifyingRentMonths: options.months }),
    },
    ...(options.dcScheduleH && { overrides: { dcScheduleH: options.dcScheduleH } }),
  });
  const adult = s.filingUnit.adults[0];
  if (options.age !== undefined) adult.age = options.age;
  if (options.pension !== undefined) adult.annualQualifyingPension = options.pension;
  if (options.januaryFirstBirthday) adult.januaryFirstBirthday = true;
  if (options.subsidy !== undefined) s.housingSubsidyStatus = options.subsidy;
  return parseScenario(s);
}

test("DC combined household range includes student pay, federal care, line 21 and H", () => {
  const s = studentLease();
  const expected = golden.combinedRanges.student;
  for (const [i, total] of [expected.high, expected.low].entries()) {
    const known = saved(s);
    const months = known.filingUnit.dependentCare?.deemedEarningsMonths;
    assert.ok(months && known.homeOverrides?.dcScheduleH);
    months[4].actualEarnedIncome = i ? 0 : 10;
    known.homeOverrides.dcScheduleH.taxablePrivateRental = !!i;
    known.homeOverrides.dcScheduleH.annualRentalSupplement = 0;
    const row = complete(known, dcOnly);
    near(row.bar.tax.netYearlyTax, total, "student endpoints");
    assert.equal(row.income.federal.additionalLines.careExpenseBasis, expected.basis[i]);
    assert.equal(row.credit("dc-dependent-care"), expected.line21[i]);
    assert.equal(row.credit("dc-schedule-h"), i ? 15 : 0);
  }
  assertGap(s, "deemedEarningsMonths");
  s.housingSubsidyStatus = "unsubsidized";
  near(complete(s, dcOnly).bar.tax.netYearlyTax, expected.high - 15, "only care uncertain");
});

test("DC combined filed range includes pension and ELC even with zero H", () => {
  const s = pensionWithCare();
  const expected = golden.combinedRanges.pensionElc;
  for (const [benefits, birthMonth, net] of [
    [0, 9, expected.high],
    [250, 10, expected.low],
  ]) {
    const known = saved(s);
    known.filingUnit.adults[1].dcGovernmentSurvivorBenefits = benefits;
    known.filingUnit.dependents[0].dcChildCare = {
      birthMonth,
      claimedByAnotherTaxpayer: false,
      receivedDistrictSubsidy: false,
    };
    const out = filedReturn(known);
    assert.equal(out.status, "complete");
    assert.equal(out.value.netIncomeTax, net);
    assert.equal(filedScheduleH(known), 0);
    delete known.filingUnit.dependents[0].dcChildCare;
    assert.equal(filedScheduleH(known), 0);
  }
  assertGap(s, "annualQualifyingPension");
  assert.equal(filedScheduleH(s), "annualQualifyingPension");
  s.housingSubsidyStatus = "unsubsidized";
  assert.equal(filedScheduleH(s), "annualQualifyingPension");
  assert.ok(s.homeOverrides?.dcScheduleH);
  s.homeOverrides.dcScheduleH.taxablePrivateRental = false;
  assert.equal(filedScheduleH(s), "annualQualifyingPension");
});

test("DC combined household cutoff at $15.00 and $15.01 with care, lease and former bill", () => {
  const s = studentLease(838);
  assert.ok(s.homeOverrides?.dcScheduleH);
  Object.assign(s.homeOverrides.dcScheduleH, { finalDcRentalMonths: 6, priorDcOwnerMonths: 6 });
  Object.assign(s.homeOverrides, {
    annualPropertyBill: 1,
    propertyReliefAlreadyIncluded: false,
    dcDisabledOwner: true,
    dcDisabilityClaimants: [],
  });
  s.household.qualifyingRentMonths = 6;
  near(complete(saved(s), dcOnly).bar.tax.netYearlyTax, golden.combinedRanges.studentBill.high, "exact $15");
  s.homeOverrides.annualPropertyBill = 1.01;
  assertGap(s, "annualPropertyBill");
  s.homeOverrides.annualPropertyBill = 0;
  s.housingSubsidyStatus = "unsubsidized";
  const months = s.filingUnit.dependentCare?.deemedEarningsMonths;
  assert.ok(months);
  months[4].actualEarnedIncome = 0;
  near(complete(saved(s), dcOnly).bar.tax.netYearlyTax, golden.combinedRanges.studentBill.low, "low endpoint");
});

function formerOwner() {
  const s = dcRenter(80050, 1006, {
    age: 70,
    months: 6,
    dcScheduleH: { finalDcRentalMonths: 6, priorDcOwnerMonths: 6 },
  });
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  s.homeOverrides.annualPropertyBill = 2;
  return { ...s, homeOverrides: s.homeOverrides };
}

test("DC combined filed cutoff at $15.00 and $15.01 with Schedule H and former bill", () => {
  const direct = filedInput(formerOwner());
  direct.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  const bill = direct.jurisdictionInputs.annualOwnerTax;
  assert.equal(bill.status, "available");
  const high = priceFiled(direct);
  assert.equal(high.status, "complete");
  assert.equal(high.value.netIncomeTax, golden.combinedRanges.filedBill.highDC);
  direct.jurisdictionInputs.annualOwnerTax = { ...bill, value: 2.01 };
  const over = priceFiled(direct);
  assert.equal(over.status, "incomplete");
  assert.equal(over.gaps[0].path, "annualPropertyBill");
  direct.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
  assert.equal(priceFiled(direct).status, "complete");
});

test("DC combined household inputs preserve the gross former bill for a filed D-40", () => {
  const s = formerOwner();
  const high = filedReturn(s);
  assert.equal(high.status, "complete");
  assert.equal(high.value.netIncomeTax, golden.combinedRanges.filedBill.highDC);
  s.homeOverrides.annualPropertyBill = 2.01;
  assert.equal(filedScheduleH(s), "annualPropertyBill");
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(filedScheduleH(s), 0);
  s.homeOverrides.annualPropertyBill = 0;
  s.housingSubsidyStatus = "unsubsidized";
  const low = filedReturn(s);
  assert.equal(low.status, "complete");
  assert.equal(low.value.netIncomeTax, golden.combinedRanges.filedBill.lowDC);
});

test("DC combined household range includes disability payroll and H", () => {
  const s = dcRenter(50015, 840, { months: 12, pension: 10 });
  s.filingUnit.adults[0].disabilityLine1h = 10;
  assertGap(s, "disabilityPayrollExempt");
  s.filingUnit.adults[0].disabilityPayrollExempt = true;
  near(complete(s, dcOnly).bar.tax.netYearlyTax, golden.combinedRanges.disability.exempt, "exempt payroll");
  s.housingSubsidyStatus = "unsubsidized";
  near(complete(s, dcOnly).bar.tax.netYearlyTax, golden.combinedRanges.disability.low, "exempt and H");
});

test("DC combined household compares IRS sales cells and H using one signed total", () => {
  const s = dcRenter(19000, 238.33, { months: 12 });
  delete s.household.annualTaxableSpending;
  s.homeOverrides = { home: "US-DC", year: s.year, combinedSalesPercent: 0.6 };
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 1000, taxable: 0 };
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 0 };
  const high = complete(saved(s), dcOnly);
  near(high.tax("sales"), golden.combinedRanges.sales.high, "higher cell");
  s.household.monthlyQualifyingRent = 238.75;
  assertGap(s, "annualTaxableSpending");
  s.filingUnit.adults[0].railroadEquivalentBenefits.nontaxable = 0;
  s.housingSubsidyStatus = "unsubsidized";
  const low = complete(saved(s), dcOnly);
  near(low.tax("sales"), golden.combinedRanges.sales.low, "lower cell");
  assert.equal(low.credit("dc-schedule-h"), 3);
  near((high.bar.tax.netYearlyTax ?? 0) - (low.bar.tax.netYearlyTax ?? 0), 16, "sales and H");
});

test("DC combined household includes the zero ELC endpoint when the default pays", () => {
  const s = pensionWithCare();
  s.filingUnit.dependents[0].age = 2;
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons[0].ageAtCare = 2;
  assertGap(s, "annualQualifyingPension");
  assert.equal(filedScheduleH(s), "annualQualifyingPension");
  s.filingUnit.adults[1].dcGovernmentSurvivorBenefits = 0;
  assert.equal(complete(s, dcOnly).credit("dc-keeping-child-care-affordable-credit"), 1);
});

test("DC combined filed range includes partial line 21 and ELC with fixed pension and H", () => {
  const s = pensionWithCare();
  s.filingUnit.adults[1].dcGovernmentSurvivorBenefits = 0;
  const partial = { careQualifyingPersons: 1, careNetExpenses: 130 };
  const result = filedReturn(s, dcOnly, partial);
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, "dcChildCare");
  assert.equal(filedReturn(s, dcOnly, { ...partial, careNetExpenses: 125 }).status, "complete");
  assert.equal(filedReturn(s, dcOnly, { ...partial, careTentativeCredit: 0 }).status, "complete");
});

test("DC combined owner range includes January age and ELC on both paths", () => {
  const s = household("US-DC", {
    wages: [80050],
    tenure: "owner",
    dependents: [child(4)],
    overrides: { annualPropertyBill: 2416 },
  });
  Object.assign(s.filingUnit.adults[0], { age: 69, januaryFirstBirthday: true });
  s.filingUnit.dependentCare = pensionWithCare().filingUnit.dependentCare;
  assertGap(s, "dcScheduleH.claimantAge");
  assert.equal(filedScheduleH(s), "dcScheduleH.claimantAge");
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 2415;
  assert.equal(filedScheduleH(s), 0);
  assert.equal(complete(s, dcOnly).credit("dc-schedule-h"), 0);
});

test("US-DC publication check clears qualifyingRentMonths and leaves only #928 housingSubsidyStatus plus #736", () => {
  const result = checkJurisdiction(year, launch, "US-DC");
  const grouped = blockers(result.findings, launch, "US-DC");
  assert.deepEqual(
    grouped.map(b => ({ check: b.check, path: b.path, issues: b.issues, profiles: b.profiles })),
    [
      {
        check: "complete",
        path: "quantities.housingSubsidyStatus",
        issues: [928],
        profiles: [
          "hoh-child-care/renter",
          "hoh-eitc-two-children/renter",
          "hoh-one-child/renter",
          "mfj-eitc-two-children/renter",
          "single-eitc/renter",
          "single/renter",
        ],
      },
    ],
  );
  assert.deepEqual(
    result.findings.filter(f => f.view === "edit:rent"),
    [],
  );
  const status = loadStatus(2026).jurisdictions["US-DC"];
  assert.deepEqual(
    status.blockers.map(b => [b.check, b.path, b.issues]),
    [
      ["acceptance", "launch-profiles", [736]],
      ["complete", "quantities.housingSubsidyStatus", [928]],
    ],
  );
});

test("US-DC single/renter edit:rent matches independent totals across full-year, interrupted, exempt and subsidized paths", () => {
  const single = launch.profiles.find(p => p.id === "single");
  assert.ok(single);
  const claim = single.caseFacts?.find(f => f.jurisdiction === "US-DC" && f.tenure === "renter" && f.edit === "rent");
  assert.ok(claim?.homeOverrides);
  const base = profileScenario(single, "renter", "US-DC");
  const edited = editedScenario(
    { ...base, homeOverrides: { ...base.homeOverrides, ...claim.homeOverrides } },
    rentEdit,
  );
  assert.ok(!("invalid" in edited));

  const row = complete(edited, dcOnly);
  assert.equal(row.bar.inputs.annualQualifyingRent.status, "available");
  assert.equal(row.bar.inputs.annualQualifyingRent.value, 18000);
  assert.equal(row.bar.inputs.annualQualifyingRent.origin, "User-entered");
  assert.equal(row.credit("dc-schedule-h"), golden.editRent.fullYear.credit);
  assert.equal(cents(row.bar.tax.netYearlyTax), golden.editRent.fullYear.total);

  // Interrupted DC tenancy (no earlier DC rental or owner months): $1,404 swing to $0.
  const interrupted = saved(edited);
  assert.ok(interrupted.homeOverrides?.dcScheduleH);
  interrupted.homeOverrides.dcScheduleH.priorDcRentalMonths = 0;
  interrupted.homeOverrides.dcScheduleH.priorDcOwnerMonths = 0;
  const zeroYear = complete(interrupted, dcOnly);
  assert.equal(zeroYear.credit("dc-schedule-h"), golden.editRent.interrupted.credit);
  assert.equal(cents(zeroYear.bar.tax.netYearlyTax), golden.editRent.interrupted.total);

  // Tax-exempt / public housing: ineligible ($0).
  const exempt = saved(edited);
  assert.ok(exempt.homeOverrides?.dcScheduleH);
  exempt.homeOverrides.dcScheduleH.taxablePrivateRental = false;
  delete exempt.homeOverrides.dcScheduleH.annualRentalSupplement;
  const exemptRow = complete(exempt, dcOnly);
  assert.equal(exemptRow.credit("dc-schedule-h"), golden.editRent.taxExempt.credit);
  assert.equal(cents(exemptRow.bar.tax.netYearlyTax), golden.editRent.taxExempt.total);

  // Subsidized with $500 Title III supplement vs $0 (non-Title-III voucher) vs unsubsidized.
  const titleIII = saved(edited);
  titleIII.housingSubsidyStatus = "subsidized";
  assert.ok(titleIII.homeOverrides?.dcScheduleH);
  titleIII.homeOverrides.dcScheduleH.annualRentalSupplement = 500;
  const titleIIIRow = complete(titleIII, dcOnly);
  assert.equal(titleIIIRow.credit("dc-schedule-h"), golden.editRent.titleIII500.credit);
  assert.equal(cents(titleIIIRow.bar.tax.netYearlyTax), golden.editRent.titleIII500.total);

  const voucher = saved(edited);
  voucher.housingSubsidyStatus = "subsidized";
  const voucherRow = complete(voucher, dcOnly);
  assert.equal(voucherRow.credit("dc-schedule-h"), golden.editRent.fullYear.credit);
  assert.equal(cents(voucherRow.bar.tax.netYearlyTax), golden.editRent.fullYear.total);

  const unsubsidized = saved(edited);
  unsubsidized.housingSubsidyStatus = "unsubsidized";
  assert.ok(unsubsidized.homeOverrides?.dcScheduleH);
  delete unsubsidized.homeOverrides.dcScheduleH.annualRentalSupplement;
  const unsubRow = complete(unsubsidized, dcOnly);
  assert.equal(unsubRow.credit("dc-schedule-h"), golden.editRent.fullYear.credit);
  assert.equal(cents(unsubRow.bar.tax.netYearlyTax), golden.editRent.fullYear.total);
});

test("DC renter <= $15 immaterial spread bound on unknown and subsidized rent (household and filed)", () => {
  for (const subsidy of [undefined, "unknown", "subsidized"] as const) {
    // AGI $50,025 (4% = $2,001), entered $840/mo ($10,080 × 20% = $2,016): max award $15 <= $15.
    const at15 = dcRenter(50025, 840, { months: 12, subsidy });
    const row15 = complete(at15, dcOnly);
    assert.equal(row15.credit("dc-schedule-h"), golden.materiality.wholeDollar15.credit);
    near(row15.bar.tax.netYearlyTax, golden.materiality.wholeDollar15.total, "at $15");
    assert.equal(filedScheduleH(at15), 0);

    // AGI $50,000 (4% = $2,000), entered $840/mo ($2,016): max award $16 > $15 -> gap.
    const at16 = dcRenter(50000, 840, { months: 12, subsidy });
    assertGap(at16, "quantities.housingSubsidyStatus");
    assert.equal(filedScheduleH(at16), "quantities.housingSubsidyStatus");
  }

  // Confirmed unsubsidized earns the exact $15 and $16 credits.
  const confirmed15 = complete(dcRenter(50025, 840, { months: 12, subsidy: "unsubsidized" }), dcOnly);
  assert.equal(confirmed15.credit("dc-schedule-h"), golden.materiality.wholeDollar15.confirmedCredit);
  near(confirmed15.bar.tax.netYearlyTax, golden.materiality.wholeDollar15.confirmedTotal, "confirmed $15");

  const confirmed16 = complete(dcRenter(50000, 840, { months: 12, subsidy: "unsubsidized" }), dcOnly);
  assert.equal(confirmed16.credit("dc-schedule-h"), golden.materiality.wholeDollar16Confirmed.credit);
  near(confirmed16.bar.tax.netYearlyTax, golden.materiality.wholeDollar16Confirmed.total, "confirmed $16");
});

test("DC renter exact .50 half-up rounding at the $15 / $16 materiality boundary", () => {
  // 5% band: entered $1,090/mo -> $13,080 × 20% = $2,616.
  // At $52,030: 5% = $2,601.50 -> excess $14.50 rounds half-up to $15 (completes with $0).
  const half15 = dcRenter(52030, 1090, { months: 12 });
  const row15 = complete(half15, dcOnly);
  assert.equal(row15.credit("dc-schedule-h"), golden.materiality.halfUp15.credit);
  near(row15.bar.tax.netYearlyTax, golden.materiality.halfUp15.total, "half-up $15");
  assert.equal(filedScheduleH(half15), 0);

  const confirmed15 = complete(dcRenter(52030, 1090, { months: 12, subsidy: "unsubsidized" }), dcOnly);
  assert.equal(confirmed15.credit("dc-schedule-h"), golden.materiality.halfUp15.confirmedCredit);
  near(confirmed15.bar.tax.netYearlyTax, golden.materiality.halfUp15.confirmedTotal, "confirmed half-up $15");

  // At $52,010: 5% = $2,600.50 -> excess $15.50 rounds half-up to $16 (incomplete).
  const half16 = dcRenter(52010, 1090, { months: 12 });
  assertGap(half16, "quantities.housingSubsidyStatus");
  assert.equal(filedScheduleH(half16), "quantities.housingSubsidyStatus");

  const confirmed16 = complete(dcRenter(52010, 1090, { months: 12, subsidy: "unsubsidized" }), dcOnly);
  assert.equal(confirmed16.credit("dc-schedule-h"), golden.materiality.halfUp16Confirmed.credit);
  near(confirmed16.bar.tax.netYearlyTax, golden.materiality.halfUp16Confirmed.total, "confirmed half-up $16");
});

test("DC renter statutory cap minus Title III supplement bounds $15 vs $16 even without entered rent", () => {
  // Cap is $1,475. Supplement $1,460 leaves at most $15; $1,459 leaves up to $16.
  for (const taxablePrivateRental of [undefined, true] as const) {
    const at15 = dcRenter(50000, undefined, {
      months: 12,
      subsidy: "subsidized",
      dcScheduleH: {
        ...(taxablePrivateRental !== undefined && { taxablePrivateRental }),
        annualRentalSupplement: 1460,
      },
    });
    assert.equal(complete(at15, dcOnly).credit("dc-schedule-h"), 0);
    assert.equal(filedScheduleH(at15), 0);

    const at16 = dcRenter(50000, undefined, {
      months: 12,
      subsidy: "subsidized",
      dcScheduleH: {
        ...(taxablePrivateRental !== undefined && { taxablePrivateRental }),
        annualRentalSupplement: 1459,
      },
    });
    const expectedGap = taxablePrivateRental ? "quantities.monthlyQualifyingRent" : "quantities.housingSubsidyStatus";
    assertGap(at16, expectedGap);
    assert.equal(filedScheduleH(at16), expectedGap);
  }
});

test("DC renter immaterial bound respects former-home ownership and program rules", () => {
  const unknownHistory = dcRenter(50025, 840, {
    subsidy: "unsubsidized",
    dcScheduleH: { finalDcRentalMonths: 6 },
  });
  assert.equal(filedScheduleH(unknownHistory), "dcScheduleH.priorDcRentalMonths");
  // Prior owner months confirmed 0: missing priorDcRentalMonths or finalDcRentalMonths is bounded by $15.
  const noPrior15 = dcRenter(50025, 840, {
    subsidy: "unsubsidized",
    dcScheduleH: { finalDcRentalMonths: 6, priorDcOwnerMonths: 0 },
  });
  assert.equal(complete(noPrior15, dcOnly).credit("dc-schedule-h"), 0);
  assert.equal(filedScheduleH(noPrior15), 0);

  const noPrior16 = dcRenter(50000, 840, {
    subsidy: "unsubsidized",
    dcScheduleH: { finalDcRentalMonths: 6, priorDcOwnerMonths: 0 },
  });
  assertGap(noPrior16, "dcScheduleH.priorDcRentalMonths");
  assert.equal(filedScheduleH(noPrior16), "dcScheduleH.priorDcRentalMonths");

  const missingFinal15 = dcRenter(50025, 840, {
    subsidy: "unsubsidized",
    dcScheduleH: { priorDcOwnerMonths: 0 },
  });
  assert.equal(complete(missingFinal15, dcOnly).credit("dc-schedule-h"), 0);
  assert.equal(filedScheduleH(missingFinal15), 0);

  const missingFinal16 = dcRenter(50000, 840, {
    subsidy: "unsubsidized",
    dcScheduleH: { priorDcOwnerMonths: 0 },
  });
  assertGap(missingFinal16, "dcScheduleH.finalDcRentalMonths");

  // Unknown prior owner months: NEVER swallowed even when Schedule H max award is <= $15.
  assertGap(dcRenter(50025, 840, { months: 10, subsidy: "unsubsidized" }), "quantities.qualifyingRentMonths");
  assertGap(
    dcRenter(50025, 840, {
      subsidy: "unsubsidized",
      dcScheduleH: { finalDcRentalMonths: 6, priorDcRentalMonths: 0 },
    }),
    "dcScheduleH.priorDcOwnerMonths",
  );

  // Structural program misconfiguration (annualize-final-dc-lease=false) is never swallowed.
  const badProgram = structuredClone(dcOnly);
  const hc = badProgram.jurisdictions[0].housingCredits;
  assert.equal(hc.status, "available");
  const prog = hc.programs.find(p => p.id === "dc-schedule-h");
  assert.ok(prog);
  prog.params["annualize-final-dc-lease"] = false;
  assert.equal(filedScheduleH(noPrior15, badProgram), "dcScheduleH.finalDcRentalMonths");
});

test("DC renter immaterial spread combines with unclassified survivor pension at exact $15 / $16 boundary", () => {
  // Age 62, $150 unclassified pension -> $9 DC tax spread. Entered $837/mo -> $10,044 × 20% = $2,009.
  // Wages $49,925 + $150 = $50,075 (4% = $2,003): max H = $6; combined $6 + $9 = $15 -> completes.
  const at15 = dcRenter(49925, 837, { age: 62, months: 12, pension: 150 });
  const row15 = complete(at15, dcOnly);
  assert.equal(row15.credit("dc-schedule-h"), golden.materiality.combined15.credit);
  near(row15.bar.tax.netYearlyTax, golden.materiality.combined15.total, "combined $15");
  assert.equal(filedScheduleH(at15), 0);

  // Wages $49,900 + $150 = $50,050 (4% = $2,002): max H = $7; combined $7 + $9 = $16 -> incomplete.
  const at16 = dcRenter(49900, 837, { age: 62, months: 12, pension: 150 });
  assertGap(at16, "annualQualifyingPension");
  assert.equal(filedScheduleH(at16), "annualQualifyingPension");
});

test("DC filed D-40 combines the $15 survivor exclusion effect and $15 Schedule H spread once", () => {
  const s = dcRenter(49775, 840, { age: 62, months: 12, pension: 250 });
  for (const [benefits, taxablePrivateRental, expected] of [
    [0, false, golden.materiality.ordinaryExemptRental],
    [250, true, golden.materiality.survivorTaxableRental],
  ] as const) {
    const known = saved(s);
    known.filingUnit.adults[0].dcGovernmentSurvivorBenefits = benefits;
    assert.ok(known.homeOverrides);
    known.homeOverrides.dcScheduleH = { taxablePrivateRental, annualRentalSupplement: 0 };
    const row = complete(known, dcOnly);
    assert.equal(row.credit("dc-schedule-h"), expected.credit);
    near(row.bar.tax.netYearlyTax, expected.total, "confirmed endpoint");
    const filed = filedReturn(known);
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.netIncomeTax, expected.netDC);
    delete known.filingUnit.adults[0].dcGovernmentSurvivorBenefits;
    assert.equal(filedScheduleH(known), expected.credit);
  }
  assertGap(s, "annualQualifyingPension");
  assert.equal(filedScheduleH(s), "annualQualifyingPension");
});

test("DC joint renters compare signed totals at $15 and $15.01 including the former-home bill", () => {
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [40025, 40025],
    entries: { monthlyQualifyingRent: 2006, qualifyingRentMonths: 6 },
    overrides: {
      dcScheduleH: {
        finalDcRentalMonths: 6,
        priorDcOwnerMonths: 6,
        eligibleClaimantIds: ["adult-0", "adult-1"],
        rentShare: { id: "adult-0", monthly: 1000 },
      },
    },
  });
  s.filingUnit.adults[0].age = 69;
  s.filingUnit.adults[1].age = 70;
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  s.homeOverrides.annualPropertyBill = 2;
  const row = complete(s, dcOnly);
  assert.equal(row.credit("dc-schedule-h"), golden.materiality.formerHome15.credit);
  near(row.bar.tax.netYearlyTax, golden.materiality.formerHome15.total, "combined $15");
  s.homeOverrides.annualPropertyBill = 2.01;
  assertGap(s, "annualPropertyBill");
  s.homeOverrides.annualPropertyBill = 0;
  s.housingSubsidyStatus = "unsubsidized";
  near(complete(s, dcOnly).bar.tax.netYearlyTax, golden.materiality.formerHome15.low, "confirmed low");
});

test("DC filed Calculation J counts the second spouse's pension and one renter claim", () => {
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [25000, 24875],
    entries: { monthlyQualifyingRent: 837, qualifyingRentMonths: 12 },
    overrides: { dcScheduleH: { eligibleClaimantIds: ["adult-0"] } },
  });
  Object.assign(s.filingUnit.adults[1], { age: 62, annualQualifyingPension: 150 });
  for (const rent of [837, 837.5]) {
    s.household.monthlyQualifyingRent = rent;
    const input = filedInput(s);
    const bases = calculateStateBase(input, { filing: "separate-on-one-return", deductionAllocation: [15000, 15000] });
    assert.equal(bases.status, "complete");
    const selectedUnits = bases.value.map(base => {
      const tax = calculateStateSchedule({ ...input, base });
      assert.equal(tax.status, "complete");
      return { base, schedule: tax.value };
    });
    const price = createStateCreditCalculator({ federalData: year.federal, selectedUnits });
    const out = price({ ...input, ...selectedUnits[0] });
    if (rent === 837) {
      assert.equal(out.status, "complete");
      const second = price({ ...input, ...selectedUnits[1] });
      assert.equal(second.status, "complete");
      assert.equal(out.value.netIncomeTax + second.value.netIncomeTax, golden.materiality.filedJ.netDC);
    } else {
      assert.equal(out.status, "incomplete");
      assert.equal(out.gaps[0].path, "annualQualifyingPension");
    }
  }
});

test("DC renter combines Schedule H with an uncertain ELC award, even on a signed refund", () => {
  const s = dcRenter(15000, 193.75, { months: 12 });
  const dependent = child(4);
  s.filingUnit.dependents = [dependent];
  s.filingUnit.dependentCare = {
    persons: [
      {
        personId: dependent.id,
        ageAtCare: 4,
        netExpenses: [{ serviceMonth: 8, qualifiedDcFacility: true, amountPaid: 1 }],
      },
    ],
  };
  assertGap(s, "quantities.housingSubsidyStatus");
  assert.equal(filedScheduleH(s), "quantities.housingSubsidyStatus");
  const combined = dcRenter(49925, 837, { age: 62, months: 12, pension: 150 });
  combined.filingUnit.dependents = s.filingUnit.dependents;
  combined.filingUnit.dependentCare = s.filingUnit.dependentCare;
  assertGap(combined, "annualQualifyingPension");
  assert.equal(filedScheduleH(combined), "annualQualifyingPension");
  dependent.dcChildCare = { birthMonth: 10, claimedByAnotherTaxpayer: false, receivedDistrictSubsidy: false };
  assert.equal(complete(s, dcOnly).credit("dc-keeping-child-care-affordable-credit"), 1);
  assert.equal(filedScheduleH(s), 0);
  assert.equal(filedScheduleH(combined), 0);
  assert.equal(complete(combined, dcOnly).credit("dc-schedule-h"), 0);
});

test("DC filed renter uses the liability-limited line 21 range with Schedule H", () => {
  const s = dcRenter(50025, 840, { months: 12 });
  s.filingUnit.dependents = [child(8)];
  const partial = { careQualifyingPersons: 1, careNetExpenses: 10 };
  const out = filedReturn(s, dcOnly, partial);
  assert.equal(out.status, "incomplete");
  assert.equal(out.gaps[0].path, "quantities.housingSubsidyStatus");
  assert.equal(filedReturn(s, dcOnly, { ...partial, careTentativeCredit: 0 }).status, "complete");
  // $3 or $0 before credits. A confirmed $3 match absorbs the entire pension difference.
  const capped = dcRenter(14925, 194.58, { age: 62, months: 12, pension: 150 });
  capped.filingUnit.dependents = [child(8)];
  assert.equal(filedScheduleH(capped), "annualQualifyingPension");
  assert.equal(filedReturn(capped, dcOnly, { careTentativeCredit: 10 }).status, "complete");
});

test("DC renter rounds $15.01 of Schedule H excess before testing materiality", () => {
  const s = dcRenter(80133, 1008, { age: 70, months: 12 });
  const expected = golden.materiality.seniorRounded15;
  assert.equal(filedScheduleH(s), 0);
  near(complete(s, dcOnly).bar.tax.netYearlyTax, expected.total + expected.credit, "blank subsidy");
  s.housingSubsidyStatus = "unsubsidized";
  assert.equal(filedScheduleH(s), expected.credit);
  near(complete(s, dcOnly).bar.tax.netYearlyTax, expected.total, "rounded $15");
});

test("DC joint renters keep the known $6,409 total for both confirmed $500 shares", () => {
  const expected = golden.materiality.sharedLease;
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [25000, 25000],
    entries: { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 },
    overrides: {
      dcScheduleH: { eligibleClaimantIds: ["adult-0", "adult-1"], rentShare: { id: "adult-0", monthly: 500 } },
    },
  });
  for (const subsidy of [undefined, "unknown", "subsidized", "unsubsidized"] as const) {
    s.housingSubsidyStatus = subsidy;
    assert.equal(filedScheduleH(s), expected.credit);
    const row = complete(saved(s), dcOnly);
    assert.equal(row.credit("dc-schedule-h"), expected.credit);
    assert.equal(
      row.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
      expected.netDC,
    );
    near(row.bar.tax.netYearlyTax, expected.total, "confirmed shares");
  }
  delete s.housingSubsidyStatus;
  assert.ok(s.homeOverrides?.dcScheduleH?.rentShare);
  // The other spouse can claim $16. A missing split cannot establish zero either.
  s.homeOverrides.dcScheduleH.rentShare.monthly = 160;
  assertGap(s, "quantities.housingSubsidyStatus");
  assert.equal(filedScheduleH(s), "quantities.housingSubsidyStatus");
  delete s.homeOverrides.dcScheduleH.rentShare;
  assertGap(s, "quantities.housingSubsidyStatus");
});

test("DC entered rent limits the award more tightly than the cap less a supplement", () => {
  for (const supplement of [1, 0]) {
    const s = dcRenter(50000, 840, {
      months: 12,
      subsidy: "subsidized",
      dcScheduleH: { annualRentalSupplement: supplement },
    });
    if (supplement) {
      assert.equal(filedScheduleH(s), 0);
      assert.equal(complete(s, dcOnly).credit("dc-schedule-h"), 0);
    } else {
      assertGap(s, "quantities.housingSubsidyStatus");
      assert.equal(filedScheduleH(s), "quantities.housingSubsidyStatus");
    }
  }
});

test("DC non-senior $67,600 ceiling and January 1 age-70 renter materiality boundaries", () => {
  // Entered $1,415/mo -> $16,980 × 20% = $3,396. At $67,600 (5% = $3,380): max H = $16 -> gap.
  assertGap(dcRenter(67600, 1415, { months: 12 }), "quantities.housingSubsidyStatus");
  // At $67,601: over non-senior cap -> H = $0, completes.
  const overCap = complete(dcRenter(67601, 1415, { months: 12 }), dcOnly);
  assert.equal(overCap.credit("dc-schedule-h"), golden.materiality.overOrdinaryCap.credit);
  near(overCap.bar.tax.netYearlyTax, golden.materiality.overOrdinaryCap.total, "over $67,600 cap");

  // January 1 70th birthday at $80,050 (3% = $2,401.50), unknown subsidy:
  // $1,006/mo -> $12,072 × 20% = $2,414; $2,414 - $2,401.50 = $12.50 -> $13 <= $15 -> completes.
  const jan13 = complete(dcRenter(80050, 1006, { age: 69, januaryFirstBirthday: true, months: 12 }), dcOnly);
  assert.equal(jan13.credit("dc-schedule-h"), golden.materiality.seniorJan1_13.credit);
  near(jan13.bar.tax.netYearlyTax, golden.materiality.seniorJan1_13.total, "Jan 1 $13");

  // $1,008/mo -> $12,096 × 20% = $2,419; $2,419 - $2,401.50 = $17.50 -> $18 > $15 -> incomplete.
  assertGap(
    dcRenter(80050, 1008, { age: 69, januaryFirstBirthday: true, months: 12 }),
    "quantities.housingSubsidyStatus",
  );
});

test("DC Home tooltips disclose Schedule H renter eligibility, vouchers, Title III supplements and the $15 bound", () => {
  const s = dcRenter(50025, 840, { months: 12 });
  const estimate = topicEstimate({ scenario: s, chartMembers: ["US-DC"] }, dcOnly);
  const home = fieldsFor("Home", s, viewSchema.parse({}), estimate);
  const hint = (id: string) => home.find(f => f.id === id)?.hint ?? "";

  assert.match(hint("subsidy"), /Unsubsidized/);
  assert.match(hint("subsidy"), /Subsidized/);
  assert.match(hint("subsidy"), /Title III/);
  assert.match(hint("subsidy"), /\$15/);
  assert.match(hint("dcTaxableRental"), /Public housing/);
  assert.match(hint("dcTaxableRental"), /exempt from DC real property tax/);
  assert.match(hint("annualRentalSupplement"), /Title III/);
  assert.match(hint("annualRentalSupplement"), /Housing Choice Vouchers/);
  assert.match(hint("finalDcRentalMonths"), /full-year/i);
  assert.match(hint("finalDcRentalMonths"), /annualized/i);
  assert.match(hint("monthlyQualifyingRent"), /out-of-pocket rent/i);

  // Non-DC home does not show DC-specific wording on shared subsidy or monthly rent fields.
  const va = household("US-VA", { wages: [50025], tenure: "renter", entries: { monthlyQualifyingRent: 840 } });
  const vaHome = fieldsFor("Home", va, viewSchema.parse({}));
  assert.doesNotMatch(vaHome.find(f => f.id === "subsidy")?.hint ?? "", /DC Schedule H/);
  assert.doesNotMatch(vaHome.find(f => f.id === "monthlyQualifyingRent")?.hint ?? "", /DC Schedule H/);
});
