import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculate, candidate, scenario } from "../p5/helpers.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import goldens from "./senior-returns.json" with { type: "json" };

const indiana = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-IN") };
for (const g of goldens) {
  test(g.name, () => {
    const s = household("US-IN", {
      wages: g.wages,
      status:
        g.qualifyingChildAge !== undefined
          ? "head-of-household"
          : g.wages.length === 2
            ? "married-filing-jointly"
            : "single",
      dependents: g.qualifyingChildAge !== undefined ? [child(g.qualifyingChildAge)] : [],
      tenure: g.ownerBill ? "owner" : "renter",
      entries: g.ownerBill
        ? { annualMortgageInterest: g.mortgage }
        : { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 },
      overrides: { inCountyFips: "057", annualPropertyBill: g.ownerBill },
    });
    for (const [i, a] of s.filingUnit.adults.entries()) {
      a.age = g.ages[i];
      a.januaryFirstBirthday = g.january === i;
      a.legallyBlind = g.blind === i;
      a.eligibleSsn = g.itin !== i;
      if (g.roth) a.roth401kAnnual = g.roth[i];
      if (g.student === i) a.careFullTimeStudent = true;
      if (g.claims) a.inElderlyClaim = { residentMonths: g.claims[i][0], prisonDays: g.claims[i][1] };
    }
    const { income, tax, bar, credit } = complete(s, indiana);
    assert.equal(income.elections.federal, g.ownerBill ? "itemized-income-tax" : "standard");
    assert.equal(income.federal.deduction, g.deduction);
    assert.equal(income.federal.additionalLines.enhancedSeniorDeduction ?? 0, g.enhanced);
    assert.equal(income.federal.taxableIncome, g.taxable);
    near(income.federal.regularIncomeTax, g.regular, "regular income tax");
    assert.equal(income.federal.earnedIncomeCredit, g.eic);
    if (g.saver !== undefined) assert.equal(income.federal.additionalLines.saversCredit, g.saver);
    if (g.federalNet !== undefined) assert.equal(income.federal.netIncomeTax, g.federalNet);
    assert.equal(income.stateReturn.bases[0].exemptions, g.exempt);
    assert.equal(credit("in-elderly"), g.elderly);
    assert.equal(tax("state-income"), g.state);
    assert.equal(tax("county-income"), g.county);
    near(bar.tax.netYearlyTax, g.yearly, "combined yearly tax");
  });
}

test("Head of household counts blindness separately; only the enhanced deduction follows itemizers", () => {
  const s = scenario([80000], "head-of-household");
  Object.assign(s.filingUnit.adults[0], { age: 69, legallyBlind: true, traditional401kAnnual: 5000 });
  s.household.annualMortgageInterest = 30000;
  const standard = calculate(s, candidate(), year.federal);
  assert.equal(standard.adjustedGrossIncome, 75000);
  assert.equal(standard.deduction, 28250);
  assert.equal(standard.additionalLines.enhancedSeniorDeduction, 6000);
  assert.equal(standard.taxableIncome, 40750);
  assert.equal(standard.additionalLines.alternativeMinimumTaxableIncome, 75000);
  const itemized = calculate(s, candidate("itemized-income-tax", 3000, 0, 1000), year.federal);
  assert.equal(itemized.deduction, 34000);
  assert.equal(itemized.taxableIncome, 35000);
  assert.equal(itemized.additionalLines.alternativeMinimumTaxableIncome, 45000);
  assert.equal(itemized.additionalLines.additionalStandardDeduction, 0);
  s.filingUnit.adults[0].age = 64;
  assert.equal(calculate(s, candidate(), year.federal).taxableIncome, 48800);
});

test("The Schedule A recovery worksheet compares itemization to the aged standard deduction", () => {
  const s = scenario([75000]);
  s.filingUnit.adults[0].age = 65;
  s.household.annualMortgageInterest = 17350;
  const result = calculate(
    s,
    { ...candidate("itemized-sales-tax", 0, 0, 1000), priorYearPropertyTaxRefund: 500 },
    year.federal,
  );
  assert.equal(result.additionalLines.schedule1Line8z, 200);
  assert.equal(result.adjustedGrossIncome, 75200);
  assert.equal(result.additionalLines.enhancedSeniorDeduction, 5988);
  assert.equal(result.taxableIncome, 50862);
});

test("Schedule R precedes Form 8863, saver and child credits on an itemized return", () => {
  const s = scenario([15000]);
  Object.assign(s.filingUnit.adults[0], { age: 65, roth401kAnnual: 1000 });
  s.filingUnit.nonrefundableEducationCredit = 250;
  s.filingUnit.dependents = [child(8)];
  const result = calculate(s, candidate("itemized-sales-tax"), year.federal);
  // $9,000 taxable gives $903. Schedule R = ($5,000 - ($15,000 - $7,500)/2) × 15%.
  assert.equal(result.regularIncomeTax, 903);
  assert.equal(result.additionalLines.elderlyCredit, 187.5);
  assert.equal(result.additionalLines.nonrefundableEducationCredit, 250);
  assert.equal(result.additionalLines.saversCredit, 465.5);
  assert.equal(result.childTaxCredit, 0);
  assert.equal(result.additionalChildTaxCredit, 1700);
  assert.equal(result.earnedIncomeCredit, 4427);
  assert.equal(result.netIncomeTax, -6127);
  s.filingUnit.nonrefundableEducationCredit = 1000;
  assert.equal(
    calculate(s, candidate("itemized-sales-tax"), year.federal).additionalLines.nonrefundableEducationCredit,
    715.5,
  );
});

test("Schedule R head of household uses the unmarried income threshold on the itemized candidate", () => {
  const s = scenario([15000], "head-of-household");
  s.filingUnit.adults[0].age = 65;
  s.filingUnit.dependents = [child(8)];
  assert.equal(calculate(s, candidate("itemized-sales-tax"), year.federal).additionalLines.elderlyCredit, 187.5);
  assert.equal(calculate(s, candidate(), year.federal).additionalLines.elderlyCredit, 0);
});

test("Form 8880 preserves the other spouse's eligible deferral in either column", () => {
  const s = household("US-IN", {
    wages: [20000, 25000],
    status: "married-filing-jointly",
    overrides: { inCountyFips: "057" },
  });
  Object.assign(s.filingUnit.adults[0], { age: 65, careFullTimeStudent: true, roth401kAnnual: 1000 });
  s.filingUnit.adults[1].roth401kAnnual = 400;
  for (let i = 0; i < 2; i++) {
    const { federal } = complete(s, indiana).income;
    assert.equal(federal.additionalLines.saversCredit, 200);
    assert.equal(federal.netIncomeTax, 318);
    s.filingUnit.adults.reverse();
  }
  const student = s.filingUnit.adults[0];
  delete student.careFullTimeStudent;
  s.filingUnit.dependentCare = {
    persons: [],
    deemedEarningsMonths: [{ workerId: student.id, month: 6, reason: "student" }],
  };
  assert.equal(complete(s, indiana).income.federal.additionalLines.saversCredit, 200);
});

test("Schedule R tests both spouses' ages independently of SSNs and caps the credit at tax", () => {
  const s = scenario([10000, 5500]);
  Object.assign(s.filingUnit.adults[0], { age: 65, eligibleSsn: false });
  Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true });
  // $15,500 AGI: two qualified spouses, one Schedule 1-A deduction.
  const itemized = () => calculate(s, candidate("itemized-sales-tax"), year.federal);
  assert.equal(itemized().additionalLines.elderlyCredit, 712.5);
  s.filingUnit.adults[1].januaryFirstBirthday = false;
  assert.equal(itemized().additionalLines.elderlyCredit, 337.5);
  s.household.annualMortgageInterest = 15000;
  assert.equal(itemized().additionalLines.elderlyCredit, 51);
});

test("Indiana uses the filed federal AGI at the half-dollar exemption boundary", () => {
  const s = household("US-IN", { wages: [45000], adultAge: 65, overrides: { inCountyFips: "057" } });
  for (const [deferral, expected] of [
    [5000.51, 2500],
    [5000.5, 2000],
  ]) {
    s.filingUnit.adults[0].traditional401kAnnual = deferral;
    assert.equal(complete(s, indiana).income.stateReturn.bases[0].exemptions, expected);
  }
});

test("Indiana owners need the actual bill after relief; saved missing Schedule 5 facts stay incomplete", () => {
  const s = household("US-IN", {
    wages: [39000],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: 1000 },
  });
  assert.equal(complete(s, indiana).income.stateReturn.bases[0].taxableIncome, 35500);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  const gap = (input: typeof s) => {
    const row = calculateHousehold(input, indiana).results[0];
    assert.ok(row.incomeTax.status === "incomplete");
    assert.equal(row.tax.netYearlyTax, null);
    return row.incomeTax.gaps;
  };
  assert.ok(gap(s).some(g => g.path === "annualPropertyBill" && g.reason.includes("#696")));
  const low = household("US-IN", { wages: [9000], adultAge: 66 });
  assert.ok(gap(low).some(g => g.path.endsWith("inElderlyClaim") && g.reason.includes("#696")));
});

test("Indiana's unresolved owner bill excludes property and derived CT-40 from the known subtotal", () => {
  const s = household("US-IN", {
    tenure: "owner",
    wages: [39000],
    adultAge: 67,
    overrides: { inCountyFips: "057", annualPropertyBill: 2256, propertyReliefAlreadyIncluded: false },
  });
  const unresolved = () => {
    const row = calculateHousehold(s, indiana).results[0];
    assert.equal(row.inputs.annualOwnerTax.status, "missing");
    assert.ok(
      row.incomeTax.status === "incomplete" &&
        row.incomeTax.gaps.some(g => g.path === "annualPropertyBill" && g.reason.includes("#696")),
    );
    assert.equal(row.tax.netYearlyTax, null);
    assert.equal(row.tax.knownTaxSubtotal, 2983.5);
    for (const id of ["property", "county-income"])
      assert.equal(row.tax.lines.find(l => l.id === id)?.status, "missing", id);
  };
  unresolved();
  const overrides = s.homeOverrides;
  assert.ok(overrides);
  overrides.annualPropertyBill = 2106;
  overrides.propertyReliefAlreadyIncluded = true;
  const net = complete(s, indiana);
  assert.equal(net.tax("property"), 2106);
  assert.equal(net.tax("county-income"), 378);
  Object.assign(s.filingUnit.adults[0], { age: 40, legallyBlind: true });
  delete overrides.annualPropertyBill;
  delete overrides.propertyReliefAlreadyIncluded;
  unresolved();
  overrides.countyEffectivePercentOfGross = 1;
  delete overrides.inCountyFips;
  const independent = calculateHousehold(s, indiana).results[0];
  assert.equal(independent.tax.knownTaxSubtotal, 3373.5);
  assert.equal(independent.tax.lines.find(l => l.id === "county-income")?.amount, 390);
});

test("A North Dakota home can compare Indiana; blindness alone requires verified state coverage", () => {
  const s = household("US-ND", { wages: [50000], adultAge: 65 });
  const data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-ND", "US-IN", "US-DC", "US-TX"].includes(j.jurisdiction)),
  };
  for (const blind of [false, true]) {
    Object.assign(s.filingUnit.adults[0], { age: blind ? 40 : 65, legallyBlind: blind });
    for (const row of calculateHousehold(s, data).results) {
      if (row.jurisdiction === "US-IN") {
        assert.equal(row.tax.status, "complete");
        assert.ok(row.incomeTax.status === "complete");
        assert.equal(row.incomeTax.value.stateReturn.bases[0].exemptions, 2000);
      } else if (row.jurisdiction === "US-ND") {
        assert.ok(row.incomeTax.status === "complete");
        assert.equal(row.tax.eligibleForRanking, true);
        assert.equal(row.incomeTax.value.stateReturn.bases[0].taxableIncome, blind ? 31850 : 25850);
      } else if (row.jurisdiction === "US-TX") {
        assert.equal(row.tax.eligibleForRanking, true);
        assert.equal(row.tax.netYearlyTax, blind ? 7402 : 6682);
      } else {
        assert.equal(row.tax.eligibleForRanking, false);
        assert.ok(row.incomeTax.status === "incomplete");
        assert.equal(row.jurisdiction, "US-DC");
        const issue = "#702";
        assert.ok(row.incomeTax.gaps.some(g => g.reason.includes(issue)));
      }
    }
  }
});

test("The Texas senior renter has an independent federal return and a complete destination total", () => {
  const s = household("US-TX", { wages: [50000], adultAge: 65 });
  const federal = calculate(s, candidate(), year.federal);
  assert.equal(federal.taxableIncome, 25850);
  assert.equal(federal.netIncomeTax, 2857);
  const row = calculateHousehold(s, {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-TX"),
  }).results[0];
  assert.equal(row.incomeTax.status, "complete");
  assert.equal(row.tax.knownTaxSubtotal, 6682);
  assert.equal(row.tax.netYearlyTax, 2857 + 3825);
});

test("Claimability, unclassified Indiana pensions and archived senior data identify coverage gaps", () => {
  const s = household("US-IN", { wages: [45000], adultAge: 65 });
  assert.throws(() => calculate(s, candidate()), /#696/);
  s.filingUnit.adults[0].claimableAsDependent = true;
  assert.throws(() => calculate(s, candidate(), year.federal), /#696/);
  s.filingUnit.adults[0].claimableAsDependent = false;
  s.filingUnit.adults[0].annualQualifyingPension = 1000;
  const row = calculateHousehold(s, indiana).results[0];
  assert.ok(row.incomeTax.status === "incomplete" && row.incomeTax.gaps.some(g => g.reason.includes("#696")));
});

test("LTC switches to the over-70 premium tier and retirement deferrals use the ordinary catch-up after 63", () => {
  const s = scenario([75000]);
  const adult = s.filingUnit.adults[0];
  Object.assign(adult, { age: 70, traditional401kAnnual: 40000 });
  s.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 0,
    longTermCare: 6500,
    federalEligibleLongTermCare: 6500,
    includedInOtherMedical: 6500,
  };
  s.household.annualUnreimbursedMedical = 6500;
  for (const [january, eligible] of [
    [false, 4960],
    [true, 6200],
  ] as const) {
    adult.januaryFirstBirthday = january;
    const result = calculate(s, candidate("itemized-sales-tax"), year.federal);
    assert.equal(result.adjustedGrossIncome, 42500);
    assert.equal(result.additionalLines.medicalDeduction, eligible - 3187.5);
  }
});

test("Part V floors the per-person allowance beyond the phase-out and checks the SSN of the senior", () => {
  const s = scenario([174975]);
  s.filingUnit.adults[0].age = 67;
  for (const [agi, enhanced] of [
    [174975, 1.5],
    [175000, 0],
    [175025, 0],
  ]) {
    s.filingUnit.adults[0].grossAnnualWages = agi;
    assert.equal(calculate(s, candidate(), year.federal).additionalLines.enhancedSeniorDeduction, enhanced);
  }
  const joint = scenario([45000, 45000]);
  Object.assign(joint.filingUnit.adults[0], { age: 70, eligibleSsn: false });
  for (let i = 0; i < 2; i++) {
    const result = calculate(joint, candidate(), year.federal);
    assert.equal(result.additionalLines.enhancedSeniorDeduction, 0);
    assert.equal(result.deduction, 33850);
    joint.filingUnit.adults.reverse();
  }
});
