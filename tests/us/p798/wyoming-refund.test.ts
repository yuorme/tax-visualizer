import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete as filedComplete, calculate as filedCredits, input as filedInput } from "../p6c-w/helpers.ts";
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
  return filedInput({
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
    overrides: { annualPropertyBill: 100, propertyReliefAlreadyIncluded: false },
  });
  atCeiling.filingUnit.adults[0].annualQualifyingPension = 163354;
  atCeiling.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  const rowAt = calculateHousehold(atCeiling, wyData).results[0];
  assert.equal(rowAt.tax.netYearlyTax, null);
  assert.match(JSON.stringify(rowAt.incomeTax), /#724/);

  const filedAt = wyFiledInput("filed-wy-ss-at-ceiling", { income: 203754, wages: [20000], ownerTax: 100 });
  filedAt.filingUnit.adults[0].annualQualifyingPension = 163354;
  filedAt.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  const filedAtResult = filedCredits(filedAt);
  assert.equal(filedAtResult.status, "incomplete");
  assert.match(JSON.stringify(filedAtResult), /#724/);

  const above = structuredClone(atCeiling);
  above.filingUnit.adults[0].annualQualifyingPension = 163355;
  const ownerAbove = complete(above, wyData);
  assert.equal(ownerAbove.credit("wy-property-tax-refund"), 0);
  near(ownerAbove.bar.tax.netYearlyTax, 39265.2, "$1 above Teton ceiling");

  const filedAbove = wyFiledInput("filed-wy-ss-above-ceiling", { income: 203755, wages: [20000], ownerTax: 100 });
  filedAbove.filingUnit.adults[0].annualQualifyingPension = 163355;
  filedAbove.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  assert.equal(filedComplete(filedCredits(filedAbove)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Wyoming counts known positive nontaxable benefits before #724 and ignores negative repayments", () => {
  const s = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 100, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 161000;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400 };
  assert.match(JSON.stringify(calculateHousehold(s, wyData).results[0].incomeTax), /#724/);

  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 20400, nontaxable: 3600 };
  const owner = complete(s, wyData);
  assert.equal(owner.credit("wy-property-tax-refund"), 0);
  assert.equal(owner.bar.tax.netYearlyTax, 38700);

  const filedKnown = wyFiledInput("filed-wy-ss-nontaxable", { income: 201400, wages: [20000], ownerTax: 100 });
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
