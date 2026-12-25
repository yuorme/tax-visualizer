import { CoverageError, type Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, number } from "../../shared.ts";
import type { CreditComponentDefinition, PropertyBillReliefInput } from "../../types.ts";

type Claim = { applicantAge: number; permanentlyTotallyDisabled: boolean; adjustedHouseholdIncome: number };

function eligible(claim: Claim, p: Fields) {
  return (
    (claim.permanentlyTotallyDisabled ||
      claim.applicantAge >= number(p, "homestead-and-renter-minimum-age", "years")) &&
    claim.adjustedHouseholdIncome <= number(p, "homestead-and-renter-income-through", "USD/year")
  );
}

type Inputs = PropertyBillReliefInput["jurisdictionInputs"];

function ownerRelief(inputs: Inputs, p: Fields) {
  const { annualOwnerTax, propertyReliefAlreadyIncluded, ndPropertyRelief: claim } = inputs;
  if (claim?.tenure !== "owner" || propertyReliefAlreadyIncluded) return 0;
  const bill = amount(annualOwnerTax, "annualOwnerTax");
  let relief = 0;
  const h = claim.homestead;
  if (h && eligible(h, p)) {
    const tier =
      h.adjustedHouseholdIncome <= number(p, "homestead-full-reduction-income-through", "USD/year")
        ? "full"
        : "partial";
    const value = Math.min(
      number(p, `homestead-${tier}-reduction-maximum`, "USD"),
      Math.round(h.taxableAssessedValue * number(p, `homestead-${tier}-reduction-fraction`, "fraction")),
    );
    // One mill is one dollar per thousand taxable dollars. The property bill is denominated in cents.
    relief = roundProduct(value, decimalProduct(h.millRate, 100 / 1000)) / 100;
  }
  if (claim.paidInFullByDiscountDeadline) {
    const assessedTax = Math.max(0, decimalSum(bill, -relief));
    const discount = roundProduct(assessedTax, decimalProduct(number(p, "early-payment-discount", "fraction"), 100));
    relief = decimalSum(relief, discount / 100);
  }
  if (claim.primaryResidenceApproved) relief = decimalSum(relief, number(p, "primary-residence-maximum", "USD/year"));
  return Math.min(bill, relief);
}

function renterRefund(claim: Claim & { annualEligibleRent: number }, p: Fields) {
  if (!eligible(claim, p)) return 0;
  const excess = decimalSum(
    decimalProduct(claim.annualEligibleRent, number(p, "renter-rent-fraction", "fraction")),
    -decimalProduct(claim.adjustedHouseholdIncome, number(p, "renter-income-fraction", "fraction")),
  );
  return excess <= 0
    ? 0
    : Math.min(
        number(p, "renter-refund-maximum", "USD/year"),
        Math.max(number(p, "renter-minimum-positive-refund", "USD/year"), roundProduct(excess, 100) / 100),
      );
}

// V1 has no discount or leased-lot rule. Old data still prices its original claims.
function legacyOwnerRelief(inputs: Inputs, p: Fields) {
  const claim = inputs.ndPropertyRelief;
  if (claim?.tenure === "owner" && (claim.paidInFullByDiscountDeadline || claim.mobileHomeLotRefund))
    throw new CoverageError("ndPropertyRelief", "Early payment and rented mobile-home lots require the v2 program");
  return ownerRelief(inputs, p);
}

function defineRelief(billRelief: typeof ownerRelief) {
  /** Relief on the bill itself, and the separate renter or mobile-home lot refund. */
  function propertyAwards(inputs: Inputs, p: Fields) {
    const claim = inputs.ndPropertyRelief;
    const rent = claim?.tenure === "owner" ? claim.mobileHomeLotRefund : claim;
    return { bill: billRelief(inputs, p), refund: rent ? renterRefund(rent, p) : 0 };
  }
  const component: CreditComponentDefinition = {
    scope: "filing-unit",
    order: 120,
    propertyBillRelief: ({ jurisdictionInputs }, { params }) => ({ amount: billRelief(jurisdictionInputs, params) }),
    calculate: ({ input }, { params }) => {
      const { bill, refund } = propertyAwards(input.jurisdictionInputs, params);
      return { amount: decimalSum(bill, refund) };
    },
  };
  return { ...component, propertyAwards };
}

export const northDakotaCredits = {
  "nd-homestead-and-renter-relief": defineRelief(legacyOwnerRelief),
  "nd-homestead-and-renter-relief-v2": defineRelief(ownerRelief),
};
