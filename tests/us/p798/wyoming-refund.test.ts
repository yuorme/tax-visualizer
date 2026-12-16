import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { propertyTaxForDeductions } from "../../../src/us/engine/state/credits/index.ts";
import { entry, complete as filedComplete, calculate as filedCredits, input as filedInput } from "../p6c-w/helpers.ts";
import { complete, household, near, year } from "../p414-midwest/production.ts";

const wyData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-WY") };

function wyFiledInput(
  id: string,
  options: {
    status?: "single" | "married-filing-jointly";
    income: number;
    wages: number[];
    ownerTax: number;
  },
) {
  const input = filedInput({
    id,
    jurisdiction: "US-WY",
    status: options.status,
    income: options.income,
    wages: options.wages,
    ownerTax: options.ownerTax,
    programs: ["wy-property-tax-refund"],
    tax: 0,
    expected: {},
    net: 0,
  });
  // The archived credit-only projection predates the federal benefit limits.
  input.data.federalBenefitLimits = wyData.jurisdictions[0].federalBenefitLimits;
  return input;
}

test("Wyoming single owner with known taxable SS above all ceilings completes without #724 gap", () => {
  const s = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 100, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 180000;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };

  const owner = complete(s, wyData);
  assert.equal(owner.tax("federal-income"), 41832);
  assert.equal(owner.tax("federal-social-security"), 1240);
  assert.equal(owner.tax("federal-medicare"), 290);
  assert.equal(owner.tax("property"), 100);
  assert.equal(owner.credit("wy-property-tax-refund"), 0);
  assert.equal(owner.bar.tax.netYearlyTax, 43462);

  const input = wyFiledInput("filed-wy-ss-over-ceiling", { income: 220400, wages: [20000], ownerTax: 100 });
  input.filingUnit.adults[0].annualQualifyingPension = 180000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Wyoming Teton County $203,754 ceiling keeps #724 at equality and completes $1 above", () => {
  const atCeiling = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 777, propertyReliefAlreadyIncluded: false },
  });
  atCeiling.filingUnit.adults[0].annualQualifyingPension = 159755;
  atCeiling.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  const rowAt = calculateHousehold(atCeiling, wyData).results[0];
  assert.equal(rowAt.tax.netYearlyTax, null);
  assert.match(JSON.stringify(rowAt.incomeTax), /#724/);

  const filedAt = wyFiledInput("filed-wy-ss-at-ceiling", { income: 200155, wages: [20000], ownerTax: 777 });
  filedAt.filingUnit.adults[0].annualQualifyingPension = 159755;
  filedAt.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  const filedAtResult = filedCredits(filedAt);
  assert.equal(filedAtResult.status, "incomplete");
  assert.match(JSON.stringify(filedAtResult), /#724/);

  const above = structuredClone(atCeiling);
  above.filingUnit.adults[0].annualQualifyingPension = 159756;
  const ownerAbove = complete(above, wyData);
  assert.equal(ownerAbove.credit("wy-property-tax-refund"), 0);
  near(ownerAbove.bar.tax.netYearlyTax, 39078.44, "$1 above Teton ceiling");

  const filedAbove = wyFiledInput("filed-wy-ss-above-ceiling", { income: 200156, wages: [20000], ownerTax: 777 });
  filedAbove.filingUnit.adults[0].annualQualifyingPension = 159756;
  filedAbove.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  assert.equal(filedComplete(filedCredits(filedAbove)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Wyoming counts known positive nontaxable benefits before #724 and ignores negative repayments", () => {
  const s = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 777, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 161000;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17000 };
  assert.match(JSON.stringify(calculateHousehold(s, wyData).results[0].incomeTax), /#724/);

  s.filingUnit.adults[0].socialSecurityBenefits.nontaxable = 7000;
  assert.equal(complete(s, wyData).credit("wy-property-tax-refund"), 0);

  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
  const owner = complete(s, wyData);
  assert.equal(owner.credit("wy-property-tax-refund"), 0);
  assert.equal(owner.bar.tax.netYearlyTax, 39377);

  const filedKnown = wyFiledInput("filed-wy-ss-nontaxable", { income: 201400, wages: [20000], ownerTax: 777 });
  filedKnown.filingUnit.adults[0].annualQualifyingPension = 161000;
  filedKnown.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
  assert.equal(filedComplete(filedCredits(filedKnown)).returnLines["credit:wy-property-tax-refund:applied"], 0);

  const repayment = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 100, propertyReliefAlreadyIncluded: false },
  });
  repayment.filingUnit.adults[0].annualQualifyingPension = 185000;
  repayment.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: -2500 };
  assert.equal(complete(repayment, wyData).credit("wy-property-tax-refund"), 0);
});

test("Wyoming counts second-spouse railroad benefits and mixed-ID benefits above all ceilings", () => {
  const s = household("US-WY", {
    status: "married-filing-jointly",
    wages: [20000, 0],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 100, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 165000;
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 24000, taxable: 20400 };
  const owner = complete(s, wyData);
  assert.equal(owner.credit("wy-property-tax-refund"), 0);
  assert.equal(owner.bar.tax.netYearlyTax, 29158);

  const filed = wyFiledInput("filed-wy-rrb-spouse2", {
    status: "married-filing-jointly",
    income: 205400,
    wages: [20000, 0],
    ownerTax: 100,
  });
  filed.filingUnit.adults[0].annualQualifyingPension = 165000;
  filed.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 24000, taxable: 20400 };
  assert.equal(filedComplete(filedCredits(filed)).returnLines["credit:wy-property-tax-refund:applied"], 0);

  s.filingUnit.adults[1].eligibleSsn = false;
  const mixed = complete(s, wyData);
  assert.equal(mixed.credit("wy-property-tax-refund"), 0);
  assert.equal(mixed.bar.tax.netYearlyTax, 29158);
});

test("Wyoming joint gross-bill refund counts pension on the second spouse across county thresholds", () => {
  const s = household("US-WY", {
    status: "married-filing-jointly",
    wages: [100000, 0],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[1].annualQualifyingPension = 100000;

  const owner = complete(s, wyData);
  assert.equal(owner.tax("federal-income"), 26340);
  assert.equal(owner.tax("federal-social-security"), 6200);
  assert.equal(owner.tax("federal-medicare"), 1450);
  const expectedRefund = 975 * 0.0396312205627827;
  near(owner.credit("wy-property-tax-refund"), expectedRefund, "Teton weighted upper-tier refund");
  near(
    owner.bar.tax.netYearlyTax,
    26340 + 7650 + 2000 - expectedRefund,
    "joint gross-bill total with spouse-2 pension",
  );

  const filed = wyFiledInput("filed-wy-joint-spouse2-pension", {
    status: "married-filing-jointly",
    income: 200000,
    wages: [100000, 0],
    ownerTax: 2000,
  });
  filed.filingUnit.adults[1].annualQualifyingPension = 100000;
  near(
    filedComplete(filedCredits(filed)).returnLines["credit:wy-property-tax-refund:applied"],
    expectedRefund,
    "filed credit with spouse-2 pension",
  );
});

test("Wyoming filed benefits rule out every county before resolving the missing bill", () => {
  const input = wyFiledInput("wy-no-bill", { income: 220400, wages: [20000], ownerTax: 100 });
  input.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No bill" };
  input.filingUnit.adults[0].annualQualifyingPension = 180000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

for (const path of ["household", "filed"] as const) {
  for (const known of [true, false]) {
    test(`Wyoming ${path} nets joint Tier 1 repayment (${known ? "known" : "omitted"})`, () => {
      const status = "married-filing-jointly";
      const wages = [20000, 0];
      const s = household("US-WY", {
        status,
        wages,
        adultAge: 62,
        tenure: "owner",
        overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false },
      });
      const filed = wyFiledInput("wy-joint-net", { status, wages, income: 199850, ownerTax: 3000 });
      for (const { adults } of [s.filingUnit, filed.filingUnit]) {
        adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17850, nontaxable: 6150 };
        adults[1].annualQualifyingPension = 162000;
        adults[1].railroadEquivalentBenefits = { gross: 1000, taxable: 0, ...(known && { nontaxable: -3000 }) };
      }
      const refund = 2250 * 0.65 * (23333 / 588753);
      if (path === "filed") {
        const result = filedCredits(filed);
        if (!known) return assert.match(JSON.stringify(result), /#724/);
        near(filedComplete(result).returnLines["credit:wy-property-tax-refund:applied"], refund, "joint refund");
      } else {
        if (!known) return assert.match(JSON.stringify(calculateHousehold(s, wyData).results[0].incomeTax), /#724/);
        const owner = complete(s, wyData);
        near(owner.credit("wy-property-tax-refund"), refund, "joint refund");
        near(owner.bar.tax.netYearlyTax, 30837 - refund, "net annual tax");
      }
    });
  }

  for (const [bill, pension, total] of [
    [100, 163354, 39264.96],
    [776, 162000, 39616],
    [777, 162000, 39617],
  ] as const) {
    test(`Wyoming ${path} uses the taxable benefit limit on a $${bill} bill`, () => {
      const benefits = { gross: 24000, taxable: 20400 };
      if (path === "filed") {
        const filed = wyFiledInput("wy-bound", { income: pension + 40400, wages: [20000], ownerTax: bill });
        filed.filingUnit.adults[0].annualQualifyingPension = pension;
        filed.filingUnit.adults[0].socialSecurityBenefits = benefits;
        const result = filedCredits(filed);
        assert.equal(filedComplete(result).returnLines["credit:wy-property-tax-refund:applied"], 0);
      } else {
        const s = household("US-WY", {
          wages: [20000],
          adultAge: 62,
          tenure: "owner",
          overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
        });
        s.filingUnit.adults[0].annualQualifyingPension = pension;
        s.filingUnit.adults[0].socialSecurityBenefits = benefits;
        const owner = complete(s, wyData);
        assert.equal(owner.credit("wy-property-tax-refund"), 0);
        near(owner.bar.tax.netYearlyTax, total, "no repayment assumed");
      }
    });
  }
}

test("Wyoming filed known benefits pay a positive refund until income rounds above Teton's ceiling", () => {
  const input = wyFiledInput("wy-known-rounding", { income: 200154, wages: [20000], ownerTax: 3000 });
  input.filingUnit.adults[0].annualQualifyingPension = 159754;
  for (const [cents, expected] of [
    [0.49, 2250 * 0.65 * (23333 / 588753)],
    [0.5, 0],
  ] as const) {
    input.filingUnit.adults[0].socialSecurityBenefits = {
      gross: 24000 + cents,
      taxable: 20400,
      nontaxable: 3600 + cents,
    };
    near(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], expected, "rounding");
  }
});

function benefitOwner(pension: number, bill: number, gross = 24000) {
  const s = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = pension;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross, taxable: 20400 };
  return s;
}

const teton = 2250 * 0.65 * (23333 / 588753);

test("Wyoming household minimum Box 5 settles the upper-tier refund", () => {
  const owner = complete(benefitOwner(132000, 3000), wyData);
  near(owner.credit("wy-property-tax-refund"), teton, "stable award");
  near(owner.bar.tax.netYearlyTax, 34640 - teton, "stable total");
});

test("Wyoming filed minimum Box 5 settles the upper-tier refund", () => {
  const input = wyFiledInput("wy-tier", { income: 172400, wages: [20000], ownerTax: 3000 });
  input.filingUnit.adults[0].annualQualifyingPension = 132000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  near(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], teton, "upper tier");
});

test("Wyoming filed excess repayment lines establish zero combined Box 5", () => {
  const input = wyFiledInput("wy-excess", { income: 182000, wages: [20000], ownerTax: 3000 });
  input.filingUnit.adults[0].annualQualifyingPension = 162000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 0 };
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = { excessBenefitRepayment: 4000 };
  near(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], teton, "excess");
});

test("Wyoming filed minimum Box 5 rules out every county without a bill", () => {
  const input = wyFiledInput("wy-floor", { income: 202400, wages: [20000], ownerTax: 777 });
  input.filingUnit.adults[0].annualQualifyingPension = 162000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  input.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No bill" };
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Wyoming filed AGI includes interest as well as wages, pension and taxable benefits", () => {
  const input = wyFiledInput("wy-interest", { income: 220400, wages: [60000], ownerTax: 3000 });
  input.filingUnit.adults[0].annualQualifyingPension = 100000;
  input.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
  assert.deepEqual(filedComplete(propertyTaxForDeductions(input)), input.jurisdictionInputs.annualOwnerTax);
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
  input.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No bill" };
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Wyoming sales and refund together exceed materiality", () => {
  const s = benefitOwner(155000, 750, 30000);
  delete s.household.annualTaxableSpending;
  assert.ok(s.homeOverrides);
  s.homeOverrides.combinedSalesPercent = 1.5;
  for (const [nontaxable, total] of [
    [3600, "38174.88"],
    [9600, "38201.75"],
  ] as const) {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 30000, taxable: 20400, nontaxable };
    assert.equal(complete(s, wyData).bar.tax.netYearlyTax?.toFixed(2), total);
  }
  delete s.filingUnit.adults[0].socialSecurityBenefits?.nontaxable;
  const {
    results: [bar],
    quantities,
  } = calculateHousehold(s, wyData);
  assert.equal(bar.tax.netYearlyTax, null);
  assert.match(JSON.stringify(bar.incomeTax), /#724/);

  const filed = wyFiledInput("wy-sales", { income: 195400, wages: [20000], ownerTax: 750 });
  filed.filingUnit.adults[0].annualQualifyingPension = 155000;
  filed.filingUnit.adults[0].socialSecurityBenefits = { gross: 30000, taxable: 20400 };
  filed.quantities.spendingRange = quantities.spendingRange;
  filed.jurisdictionInputs.combinedSalesPercent = entry(1.5, "percent");
  assert.match(JSON.stringify(filedCredits(filed)), /#724/);
});

test("Wyoming Schedule A offset reduces the uncertain $777 award to an $11.41 tax change", () => {
  const s = benefitOwner(155000, 777, 30000);
  s.household.annualMortgageInterest = 20000;
  const assumed = complete(s, wyData);
  assert.equal(assumed.credit("wy-property-tax-refund"), 0);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 30000, taxable: 20400, nontaxable: 3600 };
  const lower = complete(s, wyData);
  near(
    (assumed.bar.tax.netYearlyTax ?? 0) - (lower.bar.tax.netYearlyTax ?? 0),
    ((teton * 777) / 3000) * 0.76,
    "SALT offset",
  );
});

for (const path of ["household", "filed"] as const) {
  test(`Wyoming ${path} prior-income claim establishes zero net benefits`, () => {
    const s = benefitOwner(162000, 3000);
    const input = wyFiledInput("wy-claim", { income: 182000, wages: [20000], ownerTax: 3000 });
    for (const unit of [s.filingUnit, input.filingUnit]) {
      unit.adults[0].annualQualifyingPension = 162000;
      unit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 0 };
      unit.excessBenefitRepayment = { includedInPriorIncome: 1000 };
    }
    const refund =
      path === "filed"
        ? filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"]
        : complete(s, wyData).credit("wy-property-tax-refund");
    near(refund, teton, "excess repayment");
  });

  for (const bill of [776, 777]) {
    test(`Wyoming ${path} uncertain benefit split with a $${bill} bill`, () => {
      if (path === "filed") {
        const input = wyFiledInput("wy-uncertain", { income: 195400, wages: [20000], ownerTax: bill });
        input.filingUnit.adults[0].annualQualifyingPension = 155000;
        input.filingUnit.adults[0].socialSecurityBenefits = { gross: 30000, taxable: 20400 };
        const result = filedCredits(input);
        if (bill === 777) return assert.match(JSON.stringify(result), /#724/);
        assert.equal(filedComplete(result).returnLines["credit:wy-property-tax-refund:applied"], 0);
      } else {
        const s = benefitOwner(155000, bill, 30000);
        if (bill === 777)
          return assert.match(JSON.stringify(calculateHousehold(s, wyData).results[0].incomeTax), /#724/);
        assert.equal(complete(s, wyData).credit("wy-property-tax-refund"), 0);
      }
    });
    test(`Wyoming ${path} mixed-ID applicant with a $${bill} bill`, () => {
      const status = "married-filing-jointly";
      const wages = [20000, 0];
      const s = household("US-WY", {
        status,
        wages,
        adultAge: 62,
        tenure: "owner",
        overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
      });
      const input = wyFiledInput("wy-mixed", { status, wages, income: 199850, ownerTax: bill });
      for (const { adults } of [s.filingUnit, input.filingUnit]) {
        adults[0].socialSecurityBenefits = { gross: 24000, taxable: 17850, nontaxable: 6150 };
        adults[1].eligibleSsn = false;
        adults[1].annualQualifyingPension = 162000;
        adults[1].railroadEquivalentBenefits = { gross: 1000, taxable: 0, nontaxable: -3000 };
      }
      if (bill === 777)
        return assert.match(
          JSON.stringify(path === "filed" ? filedCredits(input) : calculateHousehold(s, wyData).results[0].incomeTax),
          /applicant/,
        );
      const refund =
        path === "filed"
          ? filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"]
          : complete(s, wyData).credit("wy-property-tax-refund");
      near(refund, (teton * bill) / 3000, "SSN holder applies");
    });
  }
}
