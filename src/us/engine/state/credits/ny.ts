import type { Fields } from "../../federal/parameters.ts";
import {
  amount,
  CoverageError,
  federalEitc,
  federalLines,
  number,
  percentage,
  positive,
  requiredCredit,
  resolvedEvidence,
  upperRow,
} from "./shared.ts";
import type { CreditInput, CreditRegistry } from "./types.ts";

const monthsPerYear = 12;

/** IT-214 supplies both the refundable income-tax credit and the owner's IT-196 line 6 reduction. */
export function newYorkPropertyCredit(
  input: Pick<CreditInput, "federal" | "quantities" | "jurisdictionInputs" | "filingUnit">,
  params: Fields,
) {
  const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome));
  if (income > number(params, "agi-maximum", "USD/year")) return { amount: 0 };
  let tax: number;
  if (input.quantities.tenure === "owner") {
    if (amount(input.quantities.homeValue, "quantities.homeValue") > number(params, "property-value-maximum", "USD"))
      return { amount: 0 };
    tax = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
  } else {
    const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
    if (months < number(params, "same-residence-minimum-months", "months")) return { amount: 0 };
    const rent = Math.round(
      amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
    );
    if (Math.round(rent / months) > number(params, "rent-monthly-maximum", "USD/month")) return { amount: 0 };
    // The common rent input is already qualifying out-of-pocket rent; ACS gross rent is a labelled proxy.
    tax = Math.round(rent * percentage(params, "rent-tax-equivalent"));
  }
  const share = upperRow(params, "income-share-table", income);
  const senior = [...input.filingUnit.adults, ...input.filingUnit.dependents].some(
    person => person.age >= number(params, "senior-age-from", "years"),
  );
  const credit = upperRow(params, senior ? "senior-credit-table" : "under-65-credit-table", income);
  return {
    amount:
      share && credit && tax > Math.round(income * percentage(share, "rate"))
        ? number(credit, "amount", "USD/year")
        : 0,
    evidence:
      input.quantities.tenure === "owner"
        ? resolvedEvidence(input.quantities.homeValue, input.jurisdictionInputs.annualOwnerTax)
        : resolvedEvidence(input.quantities.qualifyingRentMonths, input.jurisdictionInputs.annualQualifyingRent),
  };
}

export const newYorkCredits: CreditRegistry = {
  "ny-household": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome));
      if (input.base.filingStatus === "single") {
        const row = upperRow(params, "single-table", income);
        return { amount: row ? number(row, "amount", "USD/year") : 0 };
      }
      if (input.base.filingStatus === "married-filing-separately")
        throw new CoverageError(
          "base.filingStatus",
          "Separate NY returns are outside the full-year same-jurisdiction pilot",
        );
      const row = upperRow(params, "joint-head-table", income);
      const dependents = input.filingUnit.dependents.filter(
        d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible,
      ).length;
      const exemptions = input.filingUnit.adults.length + dependents;
      const credit = row
        ? number(row, "one-exemption", "USD/year") +
          (exemptions - 1) * number(row, "per-additional-exemption", "USD/year")
        : 0;
      return { amount: credit };
    },
  },
  "ny-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: Math.max(
        0,
        Math.round(federalEitc(environment, params)) - requiredCredit(environment.applied, "ny-household"),
      ),
    }),
  },
  "ny-empire-child": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const children = input.filingUnit.dependents.filter(
        child =>
          // After a Form 8332 release the custodial parent retains the EITC qualifying-child fact.
          // Support is unrecorded. The pilot assumes the child pays at most half of their own support.
          (child.eitcQualifyingChild || child.childTaxCreditQualifyingChild) &&
          child.relationship !== "other" &&
          child.age < number(params, "child-age-under", "years") &&
          // A released federal CTC claim does not establish NY residence. For a newborn the
          // EITC qualifying-child fact attests to residence for more than half the time alive.
          (child.monthsInHome > monthsPerYear / 2 || (child.age === 0 && child.eitcQualifyingChild)),
      );
      const full = children.reduce(
        (sum, child) =>
          sum +
          number(
            params,
            child.age < number(params, "younger-child-age-under", "years") ? "under-four" : "age-four-through-sixteen",
            "USD/year",
          ),
        0,
      );
      const thresholdKey =
        input.base.filingStatus === "married-filing-jointly"
          ? "phaseout-joint"
          : input.base.filingStatus === "married-filing-separately"
            ? "phaseout-separate"
            : "phaseout-single-head";
      const roundDown = positive(params, "agi-round-down-to", "USD/year");
      const income = Math.floor(Math.round(federalLines(input).adjustedGrossIncome) / roundDown) * roundDown;
      const steps = Math.floor(
        Math.max(0, income - number(params, thresholdKey, "USD/year")) / positive(params, "phaseout-step", "USD/year"),
      );
      // IT-213 line 8 is entered in whole dollars BEFORE subtraction on line 9.
      return { amount: Math.max(0, full - Math.round(steps * number(params, "reduction-per-step", "USD/year"))) };
    },
  },
  "ny-real-property-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => newYorkPropertyCredit(input, params),
  },
};
