import assert from "node:assert/strict";
import test from "node:test";
import { CoverageError } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-ia-nd-relief.json" with { type: "json" };
import { child, complete, household, near, year } from "./production.ts";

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
  assert.ok(nd?.incomeTax.status === "incomplete");
  assert.ok(nd.incomeTax.gaps.some(gap => gap.path === "annualQualifyingPension"));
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
for (const g of golden.ndPropertyPayments) {
  test(`ND bill $${g.bill}, early ${g.early}, lot rent ${g.lotRent}, already net ${g.alreadyNet}`, () => {
    const claim = { applicantAge: 65, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 35000 };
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
            primaryResidenceApproved: true,
            paidInFullByDiscountDeadline: g.early,
            ...(g.mills && { homestead: { ...claim, millRate: g.mills, taxableAssessedValue: 10000 } }),
            ...(g.lotRent !== null && { mobileHomeLotRefund: { ...claim, annualEligibleRent: g.lotRent } }),
          },
        },
      }),
      data,
    );
    assert.equal(result.tax("state-income"), 0);
    near(result.tax("property"), g.paid - g.refund, "property bill less separate lot refund");
    near(result.income.federal.allowedSalt, g.paid, "Schedule A property tax actually paid");
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  });
}

test("ND senior income returns report the filing adult separately from the property applicant (#673)", () => {
  const scenario = household("US-ND", { status: "married-filing-jointly", wages: [20000, 10000], adultAge: 64 });
  assert.equal(complete(scenario, data).tax("state-income"), 0);
  const spouse = scenario.filingUnit.adults[1];
  spouse.januaryFirstBirthday = true;
  const nd = calculateHousehold(scenario, data).results.find(bar => bar.jurisdiction === "US-ND");
  assert.ok(nd?.incomeTax.status === "incomplete");
  assert.ok(nd.incomeTax.gaps.some(g => g.path === "filingUnit.adults[1].age" && g.reason.includes("#673")));
  assert.equal(nd.tax.netYearlyTax, null);
  spouse.januaryFirstBirthday = false;
  spouse.age = 65;
  assert.throws(
    () => calculateHousehold(scenario, data),
    e => e instanceof CoverageError && e.path === "filingUnit.adults[1].age" && e.message.includes("#673"),
  );
});
