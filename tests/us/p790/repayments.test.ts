import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { FederalElection } from "../../../src/us/contracts/stages.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import {
  calculateFederal,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { candidate, complete, near, scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

// Publication 915 "Repayments More Than Gross Benefits" (#790). Expected values are hand-computed in p790.md.
let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

type Statement = NonNullable<UsScenario["filingUnit"]["adults"][number]["socialSecurityBenefits"]>;
type Claim = UsScenario["filingUnit"]["excessBenefitRepayment"];

function federal(s: UsScenario, election: FederalElection = "itemized-sales-tax", sales = 1000, property = 4000) {
  return calculateFederal({
    scenario: s,
    data: data.federal,
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, data.federal)),
    candidate: candidate(election, 0, sales, property),
  });
}
const lines = (s: UsScenario, election?: FederalElection, sales?: number, property?: number) =>
  complete(federal(s, election, sales, property));
function gap(s: UsScenario, path: string, reason: RegExp, election?: FederalElection) {
  const result = federal(s, election);
  assert.equal(result.status, "incomplete");
  assert.ok(result.status === "incomplete" && result.gaps.some(g => g.path === path && reason.test(g.reason)));
}

/** Single 62-year-old: $130,000 wages, $15,000 mortgage interest; candidate SALT $1,000 sales + $4,000 property. */
function single(box5: number | undefined, claim?: Claim) {
  const s = scenario([130000]);
  const adult = s.filingUnit.adults[0];
  adult.age = 62;
  adult.socialSecurityBenefits = { gross: Math.max(0, box5 ?? 0), taxable: 0, nontaxable: box5 };
  s.household.annualMortgageInterest = 15000;
  if (claim) s.filingUnit.excessBenefitRepayment = claim;
  return s;
}

/** Joint 62-year-olds: $140,000 wages, $30,000 mortgage interest. */
function joint(first?: Statement, second?: Statement, claim?: Claim) {
  const s = scenario([140000, 0]);
  for (const adult of s.filingUnit.adults) adult.age = 62;
  s.filingUnit.adults[0].socialSecurityBenefits = first;
  s.filingUnit.adults[1].socialSecurityBenefits = second;
  s.household.annualMortgageInterest = 30000;
  if (claim) s.filingUnit.excessBenefitRepayment = claim;
  return s;
}
const repayment = (nontaxable: number): Statement => ({ gross: 0, taxable: 0, nontaxable });
const box5 = (amount: number): Statement => ({ gross: amount, taxable: 0, nontaxable: amount });

const includedGap = /^Enter the part of the excess benefit repayment included in earlier years' income \(#865\)$/;
const decreaseGap = /^Enter the decrease in earlier years' tax from excluding the repaid benefits \(#865\)$/;
const box5Gap =
  /^Enter net benefits after repayments to check for an excess repayment previously included in income \(#865\)$/;

test("a combined Box 5 of -$3,000.00 is unchanged and -$3,000.01 needs the prior-year facts", () => {
  const atThreshold = lines(single(-3000));
  assert.equal(atThreshold.netIncomeTax, golden.single.withoutDeduction);
  assert.equal(atThreshold.additionalLines.excessBenefitRepayment, undefined);
  const wagesOnly = scenario([130000]);
  wagesOnly.household.annualMortgageInterest = 15000;
  assert.equal(lines(wagesOnly).netIncomeTax, golden.single.withoutDeduction);
  gap(single(-3000.01), "filingUnit.excessBenefitRepayment.includedInPriorIncome", includedGap);
  gap(
    single(-3000.01, { includedInPriorIncome: 3000.01 }),
    "filingUnit.excessBenefitRepayment.priorTaxDecrease",
    decreaseGap,
  );
  const deducted = lines(single(-3000.01, { includedInPriorIncome: 3000.01, priorTaxDecrease: 0 }));
  near(deducted.netIncomeTax, golden.single.boundaryDeduction);
  assert.equal(deducted.additionalLines.claimOfRightDeduction, 3000.01);
});

test("a deduction of $3,000 or less leaves tax unchanged however large the negative Box 5", () => {
  for (const claim of [{ includedInPriorIncome: 3000 }, { includedInPriorIncome: 0, priorTaxDecrease: 900 }]) {
    const result = lines(single(-5000, claim));
    assert.equal(result.netIncomeTax, golden.single.withoutDeduction);
    assert.equal(result.additionalLines.claimOfRightCredit, undefined);
  }
  // The threshold tests the part previously included in income, not the repayment itself.
  gap(
    single(-5000, { includedInPriorIncome: 3000.01 }),
    "filingUnit.excessBenefitRepayment.priorTaxDecrease",
    decreaseGap,
  );
});

test("method 1 deducts on Schedule A when it gives less tax, including a tie", () => {
  const tie = lines(single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 1186 }));
  assert.equal(tie.netIncomeTax, golden.single.withDeduction);
  assert.equal(tie.taxableIncome, 105000);
  assert.equal(tie.additionalLines.claimOfRightDeduction, 5000);
  assert.equal(tie.additionalLines.claimOfRightCredit, undefined);
  assert.equal(tie.additionalLines.itemizedBeforeLimitation, 25000);
  assert.equal(tie.additionalLines.excessBenefitRepayment, 5000);
});

test("method 2 takes the I.R.C. 1341 credit when it gives less tax", () => {
  const credit = lines(single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 1186.01 }));
  assert.equal(credit.netIncomeTax, golden.single.creditJustAboveTie);
  assert.equal(credit.taxableIncome, 110000);
  assert.equal(credit.additionalLines.claimOfRightCredit, 1186.01);
  assert.equal(credit.additionalLines.claimOfRightDeduction, undefined);
  assert.equal(credit.additionalLines.itemizedBeforeLimitation, 20000);
  // The credit is a payment (Schedule 3 line 13z), not Form 1040 line 29.
  assert.equal(credit.otherRefundableCredits, 0);
  assert.equal(
    lines(single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 1500 })).netIncomeTax,
    golden.single.credit1500,
  );
});

test("the standard deduction can take only the credit", () => {
  const credit = lines(single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 1500 }), "standard");
  assert.equal(credit.netIncomeTax, golden.single.standardCredit1500);
  assert.equal(credit.taxableIncome, 113900);
  const none = lines(single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 0 }), "standard");
  assert.equal(none.netIncomeTax, golden.single.standardCredit1500 + 1500);
  assert.equal(none.additionalLines.claimOfRightDeduction, undefined);
});

test("the preliminary federal pass applies the same comparison", () => {
  const s = single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 1500 });
  const result = calculateFederalProvisional({
    scenario: s,
    data: data.federal,
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, data.federal)),
    candidate: candidate("itemized-sales-tax", 0, 1000, 4000),
  });
  assert.equal(complete(result).linesBeforeIncomeTaxSalt.netIncomeTax, golden.single.credit1500);
});

test("a cents deduction that completes a whole-dollar table boundary selects the upper row", () => {
  const s = scenario([60000]);
  s.filingUnit.adults[0].age = 62;
  s.filingUnit.adults[0].socialSecurityBenefits = repayment(-4000);
  s.household.annualMortgageInterest = 12000;
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 3999.9, priorTaxDecrease: 0 };
  const result = lines(s, "itemized-sales-tax", 1000.1, 3000);
  assert.equal(result.taxableIncome, 40000);
  assert.equal(result.netIncomeTax, golden.single.tableBoundary);
});

test("joint returns offset each spouse's Box 5 at the threshold", () => {
  assert.equal(lines(joint()).netIncomeTax, golden.joint.withoutDeduction);
  assert.equal(lines(joint(box5(1000), repayment(-4000))).netIncomeTax, golden.joint.withoutDeduction);
  gap(joint(box5(1000), repayment(-4000.01)), "filingUnit.excessBenefitRepayment.includedInPriorIncome", includedGap);
  const claim = { includedInPriorIncome: 3000.01, priorTaxDecrease: 0 };
  near(lines(joint(box5(1000), repayment(-4000.01), claim)).netIncomeTax, golden.joint.offsetDeduction);
  assert.throws(
    () => complete(federal(joint(box5(1000), repayment(-4000), claim))),
    /cannot exceed the negative combined Box 5/,
  );
  // Two repayments under the threshold combine into one deduction above it.
  const both = joint(repayment(-2000), repayment(-1500.01), { includedInPriorIncome: 3500.01, priorTaxDecrease: 0 });
  near(lines(both).netIncomeTax, golden.joint.bothNegativeDeduction);
});

test("either spouse's repayment qualifies for the deduction or the credit", () => {
  for (const order of ["first", "second"] as const) {
    const make = (priorTaxDecrease: number) =>
      order === "first"
        ? joint(repayment(-5000), undefined, { includedInPriorIncome: 5000, priorTaxDecrease })
        : joint(undefined, repayment(-5000), { includedInPriorIncome: 5000, priorTaxDecrease });
    const deducted = lines(make(0));
    assert.equal(deducted.netIncomeTax, golden.joint.eachSpouseDeduction, order);
    assert.equal(deducted.additionalLines.claimOfRightDeduction, 5000, order);
    const credited = lines(make(2000));
    assert.equal(credited.netIncomeTax, golden.joint.eachSpouseCredit, order);
    assert.equal(credited.additionalLines.claimOfRightCredit, 2000, order);
  }
});

test("an unknown zero-taxable Box 5 needs the split only without a prior inclusion", () => {
  const unknown = (claim?: Claim) => {
    const s = single(undefined, claim);
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0 };
    return s;
  };
  gap(unknown(), "filingUnit.adults[0].socialSecurityBenefits.nontaxable", box5Gap);
  gap(unknown({ includedInPriorIncome: 3000.01 }), "filingUnit.excessBenefitRepayment.priorTaxDecrease", decreaseGap);
  near(
    lines(unknown({ includedInPriorIncome: 3000.01, priorTaxDecrease: 0 })).netIncomeTax,
    golden.single.boundaryDeduction,
  );
  assert.equal(lines(unknown({ includedInPriorIncome: 3000 })).netIncomeTax, golden.single.withoutDeduction);
  // The path names the spouse and benefit kind whose split is missing.
  const s = joint(box5(1000), undefined);
  s.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 500, taxable: 0 };
  gap(s, "filingUnit.adults[1].railroadEquivalentBenefits.nontaxable", box5Gap);
});

test("inconsistent repayment facts are rejected", () => {
  const invalid = /cannot exceed the negative combined Box 5/;
  assert.throws(
    () => complete(federal(single(-5000, { includedInPriorIncome: 5000.01, priorTaxDecrease: 0 }))),
    invalid,
  );
  const none = scenario([130000]);
  none.household.annualMortgageInterest = 15000;
  none.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 0.01 };
  assert.throws(() => complete(federal(none)), invalid);
  none.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 0 };
  assert.equal(complete(federal(none)).netIncomeTax, golden.single.withoutDeduction);
  // Positive line 6b means positive combined Box 5, so nothing was repaid on net.
  const taxed = joint({ gross: 2000, taxable: 100, nontaxable: 1900 }, undefined, { includedInPriorIncome: 0.01 });
  assert.throws(() => complete(federal(taxed)), invalid);
  const negative = joint({ gross: 2000, taxable: 100, nontaxable: 1900 }, repayment(-2000));
  assert.throws(() => complete(federal(negative)), /Enter zero taxable benefits when combined Box 5 is not positive/);
});

/** Texas renter with $20,000 cash gifts and a $1,000 sales-tax deduction override, so every line is hand-checked. */
function texas(home: Jurisdiction, claim: Claim) {
  const s = single(-5000, claim);
  s.home = home;
  s.tenure = "renter";
  delete s.household.annualMortgageInterest;
  s.household.annualCharitableGifts = 20000;
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === home) };
  return calculateHousehold(s, year, { salesTaxOverride: { home, year: 2026, eligibleGeneralSalesTax: 1000 } })
    .results[0];
}
const federalIncome = (result: ReturnType<typeof texas>) =>
  result.tax.lines.find(line => line.id === "federal-income")?.amount;

test("household elections choose the lower method in a no-income-tax state", () => {
  const unchanged = texas("US-TX", { includedInPriorIncome: 3000 });
  const deducted = texas("US-TX", { includedInPriorIncome: 5000, priorTaxDecrease: 0 });
  const credited = texas("US-TX", { includedInPriorIncome: 5000, priorTaxDecrease: 1500 });
  assert.equal(federalIncome(unchanged), golden.texas.withoutDeduction);
  assert.equal(federalIncome(deducted), golden.texas.deduction);
  assert.equal(federalIncome(credited), golden.texas.credit);
  assert.ok(unchanged.tax.netYearlyTax !== null && credited.tax.netYearlyTax !== null);
  assert.equal(
    Math.round((credited.tax.netYearlyTax - unchanged.tax.netYearlyTax) * 100) / 100,
    golden.texas.credit - golden.texas.withoutDeduction,
  );
});

test("state income tax destinations report the unverified state treatment", () => {
  const claim = { includedInPriorIncome: 5000, priorTaxDecrease: 1500 };
  for (const home of ["US-FL", "US-WA", "US-NV"] as const) {
    const result = texas(home, claim);
    assert.notEqual(result.tax.netYearlyTax, null, home);
    // Washington's paid-leave premium adds to the state-tax election, so only FL and NV match Texas exactly.
    if (home !== "US-WA") assert.equal(federalIncome(result), golden.texas.credit, home);
  }
  for (const home of ["US-IN", "US-SC", "US-CA", "US-CO"] as const) {
    const { incomeTax } = texas(home, claim);
    assert.ok(
      incomeTax.status === "complete" ||
        (home === "US-CO" && incomeTax.gaps.every(g => g.path === "coPropertyRentHeat")),
      home,
    );
    if (incomeTax.status === "complete") assert.equal(incomeTax.value.federal.additionalLines.claimOfRightCredit, 1500);
  }
  for (const home of ["US-CT", "US-UT"] as const) {
    const { incomeTax, tax } = texas(home, claim);
    assert.equal(tax.netYearlyTax, null, home);
    assert.ok(
      incomeTax.status === "incomplete" &&
        incomeTax.gaps.some(g => g.path === "filingUnit.excessBenefitRepayment" && /\(#866\)$/.test(g.reason)),
      home,
    );
    // At or below the threshold this rule adds no state gap.
    const below = texas(home, { includedInPriorIncome: 3000 }).incomeTax;
    assert.ok(below.status === "complete" || !below.gaps.some(g => /#866/.test(g.reason)), home);
  }
});

test("the AMT keeps the claim-of-right deduction", () => {
  const large = lines(single(-60000, { includedInPriorIncome: 60000, priorTaxDecrease: 0 }));
  assert.equal(large.taxableIncome, 50000);
  assert.equal(large.alternativeMinimumTax, 0);
  assert.equal(large.netIncomeTax, golden.single.largeDeduction);
});

test("the prior-year property-tax recovery proxy excludes the current repayment deduction", () => {
  const s = single(-5000, { includedInPriorIncome: 5000, priorTaxDecrease: 0 });
  s.household.annualMortgageInterest = 500;
  const result = complete(
    calculateFederal({
      scenario: s,
      data: data.federal,
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, data.federal)),
      candidate: { ...candidate("itemized-sales-tax", 0, 1000, 15000), priorYearPropertyTaxRefund: 1000 },
    }),
  );
  assert.equal(result.additionalLines.schedule1Line8z, 400);
  assert.equal(result.adjustedGrossIncome, 130400);
  assert.equal(result.netIncomeTax, golden.single.recoveryProxy);
});

test("a credit above the tax is refunded as a payment", () => {
  const s = scenario([30000]);
  s.filingUnit.adults[0].age = 62;
  s.filingUnit.adults[0].socialSecurityBenefits = repayment(-5000);
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5000, priorTaxDecrease: 2000 };
  const result = lines(s, "standard");
  assert.equal(result.taxableIncome, 13900);
  assert.equal(result.earnedIncomeCredit, 0);
  assert.equal(result.netIncomeTax, golden.single.refundableCredit);
});
