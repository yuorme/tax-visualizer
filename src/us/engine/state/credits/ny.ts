import { attainedAge, federallyClaimable } from "../../../contracts/household.ts";
import type { Fields } from "../../federal/parameters.ts";
import { roundShare } from "../federal-deduction/rounding.ts";
import { newYorkCare } from "./regions/ne/new-york-care.ts";
import {
  amount,
  CoverageError,
  claimedDependents,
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

export function nyPropertyIncome(agi: number, params: Fields) {
  const income = Math.max(0, Math.round(agi));
  return income > number(params, "agi-maximum", "USD/year") ? undefined : income;
}

/** IT-214 supplies both the refundable income-tax credit and the owner's IT-196 line 6 reduction. */
export function newYorkPropertyCredit(
  input: Pick<CreditInput, "federal" | "quantities" | "jurisdictionInputs" | "filingUnit">,
  params: Fields,
) {
  const resident = params["senior-household-program"] !== undefined;
  const rental = resident && input.quantities.tenure === "renter";
  if (rental && input.filingUnit.nyTaxableRental === false) return { amount: 0 };
  if (resident && input.filingUnit.adults.some(federallyClaimable)) return { amount: 0 };
  const income = nyPropertyIncome(federalLines(input).adjustedGrossIncome, params);
  if (income === undefined) return { amount: 0 };
  const unit = input.filingUnit;
  const minimum = number(params, "same-residence-minimum-months", "months");
  const maximum = number(params, "property-value-maximum", "USD");
  if (resident && ((unit.nyResidenceMonths ?? minimum) < minimum || (unit.nyRealPropertyValue ?? 0) > maximum))
    return { amount: 0 };
  let tax: number;
  if (input.quantities.tenure === "owner") {
    const home = input.quantities.homeValue;
    // A statewide default cannot establish the value of a personal parcel.
    if (
      (!resident ||
        input.jurisdictionInputs.northeastLaunchClaims ||
        (home.status === "available" && home.origin === "User-entered")) &&
      amount(home, "quantities.homeValue") > maximum
    )
      return { amount: 0 };
    tax = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
  } else {
    const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
    if (months < minimum) return { amount: 0 };
    const rent = Math.round(
      amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
    );
    if (Math.round(rent / months) > number(params, "rent-monthly-maximum", "USD/month")) return { amount: 0 };
    // The common rent input is already qualifying out-of-pocket rent; ACS gross rent is a labelled proxy.
    tax = Math.round(rent * percentage(params, "rent-tax-equivalent"));
  }
  const share = upperRow(params, "income-share-table", income);
  const dependents = resident ? claimedDependents(input) : input.filingUnit.dependents;
  const senior = [...input.filingUnit.adults, ...dependents].some(
    person => (resident ? attainedAge(person) : person.age) >= number(params, "senior-age-from", "years"),
  );
  const credit = upperRow(params, senior ? "senior-credit-table" : "under-65-credit-table", income);
  const award =
    share && credit && tax > roundShare(income, number(share, "rate", "percent"), 100)
      ? number(credit, "amount", "USD/year")
      : 0;
  // Every positive IT-214 table entry exceeds the materiality limit.
  if (
    award &&
    rental &&
    input.filingUnit.nyTaxableRental === undefined &&
    !input.jurisdictionInputs.northeastLaunchClaims
  )
    throw new CoverageError(
      "nyTaxableRental",
      "Confirm the rental was outside public housing and not fully tax exempt (IT-214 line 5, #794)",
    );
  if (resident && award && !input.jurisdictionInputs.northeastLaunchClaims) {
    if (unit.nyResidenceMonths === undefined)
      throw new CoverageError("nyResidenceMonths", "Enter months in one NY residence for IT-214 (#794)");
    if (unit.nyRealPropertyValue === undefined)
      throw new CoverageError("nyRealPropertyValue", "Enter the value of all real property owned for IT-214 (#794)");
  }
  return {
    amount: award,
    evidence:
      input.quantities.tenure === "owner"
        ? resolvedEvidence(input.quantities.homeValue, input.jurisdictionInputs.annualOwnerTax)
        : resolvedEvidence(input.quantities.qualifyingRentMonths, input.jurisdictionInputs.annualQualifyingRent),
  };
}

export const newYorkCredits: CreditRegistry = {
  ...newYorkCare,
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
      const exemptions = input.filingUnit.adults.length + claimedDependents(input).length;
      const credit = row
        ? number(row, "one-exemption", "USD/year") +
          (exemptions - 1) * number(row, "per-additional-exemption", "USD/year")
        : 0;
      return { amount: credit };
    },
  },
  // IT-215 line 14 takes the full entry on IT-201 line 40, even when line 39 is zero.
  "ny-earned-income-v2": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: Math.max(
        0,
        Math.round(federalEitc(environment, params)) - requiredCredit(environment.entitlements, "ny-household"),
      ),
    }),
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
          !child.providedOverHalfOwnSupport &&
          // After a Form 8332 release the custodial parent retains the EITC qualifying-child fact.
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
  "ny-real-property-credit-v2": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => newYorkPropertyCredit(input, params),
  },
  "ny-real-property-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => newYorkPropertyCredit(input, params),
  },
};
