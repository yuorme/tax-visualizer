import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import disputed from "./disputed-elections.json" with { type: "json" };
import unknown from "./pension-gaps.json" with { type: "json" };
import goldens from "./returns.json" with { type: "json" };

const nd = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-ND") };
const applicant = { applicantAge: 65, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 35000 };
const rent = { ...applicant, tenure: "renter" as const, annualEligibleRent: 9600 };

for (const g of goldens) {
  test(`ND-1: ${g.name}`, () => {
    const s = household("US-ND", {
      wages: g.wages,
      status: g.child ? "head-of-household" : g.wages.length === 2 ? "married-filing-jointly" : "single",
      dependents: g.child ? [child(8)] : [],
      tenure: g.owner || g.mortgage ? "owner" : "renter",
      entries: g.owner || g.mortgage ? { annualMortgageInterest: g.mortgage ?? 30000 } : {},
      overrides: g.owner
        ? {
            annualPropertyBill: 4000,
            propertyReliefAlreadyIncluded: false,
            ndPropertyRelief: {
              tenure: "owner",
              primaryResidenceApproved: false,
              homestead: { ...applicant, taxableAssessedValue: 20000, millRate: 200 },
            },
          }
        : g.mortgage
          ? { annualPropertyBill: 0 }
          : g.refund
            ? { ndPropertyRelief: rent }
            : {},
    });
    for (const [i, adult] of s.filingUnit.adults.entries()) {
      adult.age = g.ages[i];
      adult.januaryFirstBirthday = g.january === i;
      adult.legallyBlind = g.blind === i;
      adult.annualQualifyingPension = g.pensions?.[i];
      adult.ndPensionExclusions = g.classes?.[i] ?? undefined;
    }
    for (let i = 0; i < s.filingUnit.adults.length; i++) {
      const { income, credit, tax, bar } = complete(s, nd);
      assert.equal(income.elections.federal, g.owner || g.mortgage ? "itemized-income-tax" : "standard");
      assert.equal(income.federal.deduction, g.deduction);
      assert.equal(income.federal.additionalLines.enhancedSeniorDeduction ?? 0, g.enhanced);
      assert.equal(income.federal.taxableIncome, g.federalTaxable);
      near(income.federal.netIncomeTax, g.federal, "federal income tax");
      const [base] = income.stateReturn.bases;
      assert.equal(base.returnLines.ndFederalTaxableIncome, g.line1b);
      assert.equal(base.subtractions, g.exclusions);
      assert.equal(base.taxableIncome, g.ndTaxable);
      assert.equal(credit("nd-marriage-credit"), g.marriage);
      assert.equal(tax("state-income"), g.state);
      assert.equal(tax("property"), g.property);
      near(bar.tax.netYearlyTax, g.yearly, "yearly tax");
      s.filingUnit.adults.reverse();
    }
  });
}

test("ND-1 pension gaps preserve the separate senior renter refund and payroll", () => {
  const s = household("US-ND", {
    wages: unknown.wages,
    status: "married-filing-jointly",
    adultAge: unknown.age,
    overrides: { ndPropertyRelief: rent },
  });
  const spouse = s.filingUnit.adults[1];
  spouse.annualQualifyingPension = unknown.secondPension;
  for (const { classification, gap } of unknown.cases) {
    spouse.ndPensionExclusions = classification ?? undefined;
    const row = calculateHousehold(s, nd).results[0];
    assert.ok(
      row.incomeTax.status === "incomplete" &&
        row.incomeTax.gaps.some(
          g => g.path === gap && g.reason.includes(gap === "nd-marriage-credit" ? "#737" : "#739"),
        ),
    );
    assert.equal(row.tax.netYearlyTax, null);
    assert.equal(row.tax.lines.find(l => l.id === "property")?.amount, unknown.property);
    assert.equal(row.tax.knownTaxSubtotal, unknown.knownSubtotal);
  }
  spouse.ndPensionExclusions = {};
  assert.equal(complete(s, nd).tax("state-income"), 284);
});

for (const g of disputed) {
  test(g.name, () => {
    const s = household("US-ND", {
      wages: g.wages,
      status: "married-filing-jointly",
      adultAge: 66,
      tenure: "owner",
      overrides: { annualPropertyBill: 0 },
      entries: { annualMortgageInterest: g.mortgage },
    });
    Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 15000, ndPensionExclusions: { military: 15000 } });
    const row = calculateHousehold(s, nd).results[0];
    assert.ok(row.incomeTax.status === "incomplete");
    assert.ok(row.incomeTax.gaps.some(gap => gap.path === "nd-marriage-credit" && gap.reason.includes("#737")));
    assert.equal(row.tax.netYearlyTax, null);
    near(row.tax.knownTaxSubtotal, g.knownSubtotal, "known FICA");
  });
}
