import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-ia-nd-relief.json" with { type: "json" };
import { child, complete, householdWithoutHousingClaim as household, near, year } from "./production.ts";

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-IA", "US-ND"].includes(j.jurisdiction)) };
for (const g of golden.pension) {
  test(`IA Schedule 1 line 7 at recipient ages ${g.ages}`, () => {
    const scenario = household("US-IA", {
      wages: g.wages,
      status: g.wages.length > 1 ? "married-filing-jointly" : "single",
    });
    for (const [i, adult] of scenario.filingUnit.adults.entries()) {
      adult.age = g.ages[i];
      adult.annualQualifyingPension = g.pensions[i];
    }
    const result = complete(scenario, data);
    assert.equal(result.income.federal.adjustedGrossIncome, g.agi);
    assert.equal(result.income.stateReturn.bases[0].subtractions, g.excluded);
    assert.equal(result.tax("state-income"), g.state);
    const wages = g.wages.reduce((a, b) => a + b);
    assert.equal(result.income.federal.additionalLines.earnedIncome, wages);
    near(result.tax("federal-social-security"), wages * 0.062, "wage-only FICA");
  });
}
test("IA qualifying pension crosses the default spending band at exactly $20,000", () => {
  for (const g of golden.pensionSpending) {
    const scenario = household("US-IA", { wages: [19000], adultAge: 55 });
    delete scenario.household.annualTaxableSpending;
    scenario.filingUnit.adults[0].annualQualifyingPension = g.pension;
    const { tax } = complete(scenario, data);
    const sales = tax("sales");
    assert.ok(sales !== undefined);
    assert.equal(Math.round(sales * 100), g.salesCents);
  }
});
test("IA disability excludes a personal pension without a survivor payment", () => {
  const g = golden.iowaDisabilityOnly;
  const scenario = household("US-IA", { wages: [g.wages], adultAge: g.age });
  const adult = scenario.filingUnit.adults[0];
  scenario.seniorResidence = "launch-2026"; // Both prior incomes rule out a separate rent receipt.
  adult.iaDisabledForPensionExclusion = true;
  adult.annualQualifyingPension = g.pension;
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases[0].subtractions, g.excluded);
  assert.equal(result.tax("state-income"), g.state);
});

function survivorSaver(home: "US-IA" | "US-OH" = "US-IA") {
  const scenario = household(home, {
    wages: [24000],
    adultAge: 54,
    overrides: { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 },
  });
  const adult = scenario.filingUnit.adults[0];
  adult.traditional401kAnnual = 2000;
  adult.annualQualifyingPension = 2000;
  return scenario;
}
for (const g of golden.survivorSaver) {
  test(`Form 8880 and Iowa Schedule 1 for ${g.case}`, () => {
    const scenario = survivorSaver();
    scenario.filingUnit.adults[0].iaSurvivorPensions = [
      {
        amount: g.survivor,
        beneficiary: g.spouse ? "surviving-spouse" : "insurable-interest",
        inheritedIra: g.ira,
        decedentWouldQualifyByAgeOrDisability: g.eligibleDecedent,
        coveredPublicSafetyPlan: false,
      },
    ];
    const result = complete(scenario, data);
    const fed = result.income.federal;
    assert.equal(fed.adjustedGrossIncome, 24000);
    assert.equal(fed.taxableIncome, 7900);
    assert.equal(fed.regularIncomeTax, 793);
    assert.equal(fed.additionalLines.earnedIncome, 22000);
    assert.equal(result.tax("federal-social-security"), 1488);
    assert.equal(fed.additionalLines.saversCredit, g.credit);
    assert.equal(result.tax("federal-income"), g.federal);
    assert.equal(result.income.stateReturn.bases[0].subtractions, g.excluded);
  });
}

const nonspouse = {
  amount: 2000,
  beneficiary: "insurable-interest",
  decedentWouldQualifyByAgeOrDisability: true,
  coveredPublicSafetyPlan: false,
} as const;
test("Form 8880 requests the missing account type only when it affects the credit", () => {
  const scenario = survivorSaver();
  const adult = scenario.filingUnit.adults[0];
  adult.iaSurvivorPensions = [nonspouse];
  const ia = calculateHousehold(scenario, data).results.find(r => r.jurisdiction === "US-IA");
  assert.ok(ia?.incomeTax.status === "incomplete");
  assert.ok(ia.incomeTax.gaps.some(g => g.path === "inheritedIra" && g.reason.includes("#682")));
  adult.traditional401kAnnual = 0;
  assert.equal(complete(scenario, data).income.federal.additionalLines.saversCredit, 0);
  adult.traditional401kAnnual = 2000;
  adult.iaSurvivorPensions = [{ ...nonspouse, coveredPublicSafetyPlan: true }];
  assert.equal(complete(scenario, data).income.federal.additionalLines.saversCredit, 0);
  adult.iaSurvivorPensions[0].inheritedIra = true;
  const conflict = calculateHousehold(scenario, data).results.find(r => r.jurisdiction === "US-IA");
  assert.ok(conflict?.incomeTax.status === "incomplete");
  assert.ok(conflict.incomeTax.gaps.some(g => g.path === "inheritedIra"));
});

test("Form 8880 applies both spouses' countable distributions to both joint contributions", () => {
  const joint = household("US-IA", { status: "married-filing-jointly", wages: [30000, 30000], adultAge: 54 });
  for (const adult of joint.filingUnit.adults) adult.traditional401kAnnual = 1800;
  const spouse = joint.filingUnit.adults[1];
  spouse.annualQualifyingPension = 1000;
  spouse.iaSurvivorPensions = [{ ...nonspouse, amount: 600, inheritedIra: true }];
  const fed = complete(joint, data).income.federal;
  assert.equal(fed.adjustedGrossIncome, 57400);
  assert.equal(fed.additionalLines.saversCredit, 280);
});

test("Ohio requires its own taxable-pension classification for an Iowa survivor schedule", () => {
  const scenario = survivorSaver("US-OH");
  const adult = scenario.filingUnit.adults[0];
  adult.iaSurvivorPensions = [{ ...nonspouse, inheritedIra: true }];
  const ohio = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OH") };
  const bar = calculateHousehold(scenario, ohio).results[0];
  assert.ok(bar.incomeTax.status === "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === "ohRetirementIncome"));
  adult.ohRetirementIncome = 0; // Fully taxable in Ohio, none received on account of retirement.
  const result = complete(scenario, ohio);
  assert.equal(result.income.federal.additionalLines.saversCredit, 793);
  assert.equal(result.income.stateReturn.bases[0].adjustedGrossIncome, 24000);
});

for (const g of golden.iowaSurvivors) {
  test(`IA Schedule 1 pension exclusion for ${g.case}`, () => {
    const scenario = household("US-IA", { wages: [50000], adultAge: 54 });
    const recipient = scenario.filingUnit.adults[0];
    recipient.annualQualifyingPension = 10000;
    scenario.seniorResidence = "launch-2026";
    recipient.iaDisabledForPensionExclusion = g.disabled;
    recipient.iaSurvivorPensions = [
      {
        beneficiary: g.spouse ? "surviving-spouse" : "insurable-interest",
        decedentWouldQualifyByAgeOrDisability: g.decedentEligible,
        coveredPublicSafetyPlan: g.publicSafety,
        amount: g.survivorPayment,
      },
    ];
    const result = complete(scenario, data);
    assert.equal(result.income.federal.adjustedGrossIncome, 60000);
    assert.equal(result.income.stateReturn.bases[0].subtractions, g.excluded);
    assert.equal(result.tax("state-income"), g.state);
  });
}
test("IA pension enters AGI and both Form 8880 columns, while earned-income credits use wages", () => {
  const joint = household("US-IA", { status: "married-filing-jointly", wages: [30000, 30000], adultAge: 55 });
  joint.filingUnit.adults[0].annualQualifyingPension = 1000;
  for (const adult of joint.filingUnit.adults) adult.traditional401kAnnual = 1800;
  const result = complete(joint, data);
  assert.equal(result.income.federal.adjustedGrossIncome, 57400);
  assert.equal(result.income.federal.additionalLines.saversCredit, 160);
  const onlyPension = household("US-IA", { wages: [0], adultAge: 55, dependents: [child(6)] });
  onlyPension.filingUnit.adults[0].annualQualifyingPension = 10000;
  const { federal } = complete(onlyPension, data).income;
  assert.equal(federal.adjustedGrossIncome, 10000);
  assert.equal(federal.earnedIncomeCredit, 0);
  assert.equal(federal.additionalChildTaxCredit, 0);
  const nd = calculateHousehold(onlyPension, data).results.find(r => r.jurisdiction === "US-ND");
  assert.equal(nd?.incomeTax.status, "complete");
  assert.equal(nd.tax.lines.find(line => line.id === "state-income")?.amount, 0);
  onlyPension.filingUnit.adults[0].annualQualifyingPension = 70000;
  const ndAboveZeroBand = calculateHousehold(onlyPension, data).results.find(r => r.jurisdiction === "US-ND");
  assert.ok(ndAboveZeroBand?.incomeTax.status === "incomplete");
  assert.ok(ndAboveZeroBand.incomeTax.gaps.some(gap => gap.path === "annualQualifyingPension"));
});

test("IA survivor entries share a recipient's taxable pension and round once on line 7", () => {
  const scenario = household("US-IA", { wages: [50000], adultAge: 54 });
  const adult = scenario.filingUnit.adults[0];
  adult.annualQualifyingPension = 10000;
  const spouse = {
    beneficiary: "surviving-spouse",
    decedentWouldQualifyByAgeOrDisability: true,
    coveredPublicSafetyPlan: false,
  } as const;
  adult.iaSurvivorPensions = [
    { ...spouse, amount: 6000.25 },
    { ...spouse, amount: 3999.25 },
  ];
  assert.equal(complete(scenario, data).income.stateReturn.bases[0].subtractions, 10000);
  adult.iaSurvivorPensions[1].amount = 4000;
  const bar = calculateHousehold(scenario, data).results.find(b => b.jurisdiction === "US-IA");
  assert.ok(bar?.incomeTax.status === "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === "iaSurvivorPensions"));
});

test("IA entered county payment and default school surtax keep their respective bases", () => {
  const ia = complete(household("US-IA", { wages: [75000], overrides: { countyEffectivePercentOfGross: 1 } }), data);
  near(ia.tax("city-income"), 72.361506515435, "weighted school");
  near(ia.tax("county-income"), 750, "entered county");
  near(ia.income.estimatedStateLocalIncomeTaxPaid.value, 2198 + 750 + 72.361506515435, "Schedule A");
});

for (const g of golden.surtax) {
  test(`IA filed line 19 at ${g.wages} wages`, () => {
    const result = complete(
      household("US-IA", { wages: [g.wages], adultAge: 17, dependents: g.children ? [child(8)] : [] }),
      data,
    );
    const unit = result.income.stateTaxes[0];
    assert.equal(unit.taxBeforeCredits - unit.nonrefundableCredits.reduce((sum, c) => sum + c.amount, 0), g.line18);
    near(result.tax("city-income"), g.city, "school surtax");
    near(result.tax("county-income"), g.county, "EMS surtax");
    near(result.income.estimatedStateLocalIncomeTaxPaid.value, g.payment, "Schedule A payment");
  });
}
for (const g of golden.iowaOwnerPayment) {
  test(`IA refundable EITC offsets state and local tax for the ${g.wages} wage owner`, () => {
    const result = complete(
      household("US-IA", {
        wages: [g.wages],
        status: "head-of-household",
        dependents: [child(17)],
        tenure: "owner",
        entries: { annualMortgageInterest: 19700 },
        overrides: { annualPropertyBill: 4500 },
      }),
      data,
    );
    assert.equal(result.credit("ia-eitc"), g.stateEitc);
    near(result.income.estimatedStateLocalIncomeTaxPaid.value, g.payment, "Schedule A line 5a");
    near(result.income.federal.taxableIncome, g.federalTaxable, "federal taxable income");
    assert.equal(result.income.federal.regularIncomeTax, g.regularTax);
    near(result.bar.tax.netYearlyTax, g.yearly, "yearly tax");
  });
}
test("IA residents whose credit exactly covers the whole dollars still owe the fractional override", () => {
  const result = complete(
    household("US-IA", {
      wages: [36000],
      status: "head-of-household",
      dependents: [child(17)],
      tenure: "owner",
      entries: { annualMortgageInterest: 19700 },
      overrides: { annualPropertyBill: 4500, countyEffectivePercentOfGross: 0.00625 },
    }),
    data,
  );
  assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, (502638 + 0.25 * 39073) / 3238387);
});
for (const g of golden.iowaTaxTable) {
  test(`IA Schedule A payment selects the published federal row for the ${g.wages} wage owner`, () => {
    const result = complete(
      household("US-IA", {
        wages: [g.wages],
        tenure: "owner",
        entries: { annualMortgageInterest: g.mortgage, annualUnreimbursedMedical: g.medical },
        overrides: {
          annualPropertyBill: g.property,
          cityEffectivePercentOfGross: g.cityRate,
          countyEffectivePercentOfGross: g.countyRate,
        },
      }),
      data,
    );
    assert.equal(result.income.federal.regularIncomeTax, g.regularTax);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, g.payment);
    assert.equal(result.income.federal.taxableIncome, g.taxable);
    assert.ok(result.bar.tax.netYearlyTax !== null);
    assert.equal(Math.round(result.bar.tax.netYearlyTax * 100), g.yearlyCents);
  });
}
for (const g of golden.owner) {
  test(`ND owner ${g.age}, income ${g.income}, approved ${g.approved}`, () => {
    const scenario = household("US-ND", {
      wages: [100000],
      tenure: "owner",
      entries: { annualMortgageInterest: 21000 },
      overrides: {
        annualPropertyBill: g.bill,
        propertyReliefAlreadyIncluded: false,
        ndPropertyRelief: {
          tenure: "owner",
          primaryResidenceApproved: g.approved,
          homestead: {
            applicantAge: g.age,
            permanentlyTotallyDisabled: g.disabled,
            adjustedHouseholdIncome: g.income,
            taxableAssessedValue: g.value,
            millRate: g.mills,
          },
        },
      },
    });
    const result = complete(scenario, data);
    assert.equal(result.credit("nd-income-return-housing-credit"), g.relief);
    assert.equal(result.tax("property"), g.bill - g.relief);
    assert.ok(scenario.homeOverrides);
    const paid = complete(
      {
        ...scenario,
        homeOverrides: {
          ...scenario.homeOverrides,
          annualPropertyBill: g.bill - g.relief,
          propertyReliefAlreadyIncluded: true,
        },
      },
      data,
    );
    assert.equal(paid.credit("nd-income-return-housing-credit"), 0);
    assert.equal(result.tax("state-income"), paid.tax("state-income"));
    near(result.income.federal.allowedSalt, paid.income.federal.allowedSalt, "relief goes into Schedule A once");
    assert.ok(paid.bar.tax.netYearlyTax !== null);
    near(result.bar.tax.netYearlyTax, paid.bar.tax.netYearlyTax, "gross and net bills agree");
  });
}
for (const g of golden.renter) {
  test(`ND renter ${g.age}, rent ${g.rent}, income ${g.income}`, () => {
    const result = complete(
      household("US-ND", {
        wages: [100000],
        overrides: {
          ndPropertyRelief: {
            tenure: "renter",
            applicantAge: g.age,
            permanentlyTotallyDisabled: g.disabled,
            adjustedHouseholdIncome: g.income,
            annualEligibleRent: g.rent,
          },
        },
      }),
      data,
    );
    const tax = result.income.stateTaxes[0];
    assert.equal(result.credit("nd-income-return-housing-credit"), g.refund);
    assert.equal(result.tax("property"), 0 - g.refund);
    assert.equal(result.tax("state-income"), tax.taxBeforeCredits);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, tax.netIncomeTax + g.refund);
  });
}
function assertPreReliefBill(assessment: { taxableAssessedValue: number; millRate: number }, bill: number) {
  const levy = (assessment.taxableAssessedValue * assessment.millRate) / 1000;
  assert.equal(Math.round(levy * 100) / 100, bill, "taxable valuation at the entered mills gives the gross bill");
}

for (const g of golden.ndPropertyPayments) {
  test(`ND bill $${g.bill}, early ${g.early}, PRC ${g.approved ?? true}, lot rent ${g.lotRent}, disabled ${g.lotDisabled ?? false}, refund ${g.refund}, already net ${g.alreadyNet}`, () => {
    const claim = { applicantAge: 65, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 35000 };
    const homestead = g.mills
      ? { ...claim, millRate: g.mills, taxableAssessedValue: g.taxableValue ?? 20000 }
      : undefined;
    if (homestead && !g.alreadyNet) assertPreReliefBill(homestead, g.bill);
    const result = complete(
      household("US-ND", {
        wages: [30000],
        tenure: "owner",
        entries: { annualMortgageInterest: 21000 },
        overrides: {
          annualPropertyBill: g.bill,
          propertyReliefAlreadyIncluded: g.alreadyNet,
          ndPropertyRelief: {
            tenure: "owner",
            primaryResidenceApproved: g.approved ?? true,
            paidInFullByDiscountDeadline: g.early,
            homestead,
            ...(g.lotRent !== null && {
              mobileHomeLotRefund: {
                ...claim,
                permanentlyTotallyDisabled: g.lotDisabled ?? false,
                applicantAge: g.lotApplicantAge ?? claim.applicantAge,
                adjustedHouseholdIncome: g.lotIncome ?? claim.adjustedHouseholdIncome,
                annualEligibleRent: g.lotRent,
              },
            }),
          },
        },
      }),
      data,
    );
    assert.equal(result.tax("state-income"), 0);
    near(result.tax("property"), g.paid - g.refund, "property bill less separate lot refund");
    near(
      result.credit("nd-income-return-housing-credit"),
      g.bill - g.paid + g.refund,
      "election includes the same property award",
    );
    near(result.income.federal.allowedSalt, g.paid, "Schedule A property tax actually paid");
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  });
}

test("ND legacy relief prices the original bill and cannot run the v2 discount or lot application", () => {
  const original = data.jurisdictions.find(j => j.jurisdiction === "US-ND");
  assert.ok(original);
  const nd = structuredClone(original);
  assert.ok(nd.housingCredits.status === "available");
  const program = nd.housingCredits.programs.find(p => p.program === "nd-homestead-and-renter-relief-v2");
  assert.ok(program);
  program.program = "nd-homestead-and-renter-relief";
  delete program.params["early-payment-discount"];
  const legacy = { ...data, jurisdictions: [nd] };
  const scenario = household("US-ND", {
    wages: [30000],
    tenure: "owner",
    overrides: {
      annualPropertyBill: 4000,
      propertyReliefAlreadyIncluded: false,
      ndPropertyRelief: { tenure: "owner", primaryResidenceApproved: true },
    },
  });
  const ordinary = complete(scenario, legacy);
  assert.equal(ordinary.tax("property"), 2400);
  assert.equal(ordinary.credit("nd-income-return-housing-credit"), 1600);
  const claim = scenario.homeOverrides?.ndPropertyRelief;
  assert.ok(claim?.tenure === "owner");
  claim.mobileHomeLotRefund = {
    applicantAge: 65,
    adjustedHouseholdIncome: 35000,
    permanentlyTotallyDisabled: false,
    annualEligibleRent: 9600,
  };
  for (const benefit of ["lot", "discount"]) {
    if (benefit === "discount") {
      delete claim.mobileHomeLotRefund;
      claim.paidInFullByDiscountDeadline = true;
    }
    const bar = calculateHousehold(scenario, legacy).results[0];
    const line = bar.tax.lines.find(line => line.id === "property");
    assert.ok(line?.status === "missing");
    assert.match(line.reason, /require the v2 program/);
    assert.ok(bar.incomeTax.status === "incomplete");
    assert.ok(bar.incomeTax.gaps.some(gap => gap.reason.includes("require the v2 program")));
  }
});

for (const g of golden.ndSenior) {
  test(`ND senior income boundary age ${g.age}, January 1 ${g.januaryFirst}, bill $${g.bill} (#673)`, () => {
    const claim = { applicantAge: 65, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 35000 };
    const scenario = household("US-ND", {
      status: "married-filing-jointly",
      wages: [20000, 10000],
      adultAge: 64,
      tenure: "owner",
      overrides: {
        annualPropertyBill: g.bill,
        propertyReliefAlreadyIncluded: false,
        ndPropertyRelief: {
          tenure: "owner",
          primaryResidenceApproved: true,
          ...(g.mobile && {
            paidInFullByDiscountDeadline: true,
            homestead: { ...claim, taxableAssessedValue: 20000, millRate: 200 },
            mobileHomeLotRefund: { ...claim, annualEligibleRent: 9600 },
          }),
        },
      },
    });
    if (g.mobile) {
      const claim = scenario.homeOverrides?.ndPropertyRelief;
      assert.ok(claim?.tenure === "owner" && claim.homestead);
      assertPreReliefBill(claim.homestead, g.bill);
    }
    const spouse = scenario.filingUnit.adults[1];
    spouse.age = g.age;
    spouse.januaryFirstBirthday = g.januaryFirst;
    const nd = calculateHousehold(scenario, data).results.find(bar => bar.jurisdiction === "US-ND");
    assert.ok(nd);
    assert.equal(nd.tax.lines.find(line => line.id === "property")?.amount, g.property);
    assert.equal(nd.incomeTax.status, g.income);
    assert.equal(nd.tax.lines.find(line => line.id === "state-income")?.amount, 0);
    if (g.known !== undefined) {
      assert.equal(nd.tax.knownTaxSubtotal, g.known);
      assert.equal(nd.tax.netYearlyTax, g.known);
    }
  });
}
