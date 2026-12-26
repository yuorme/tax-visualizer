import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { hasBenefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { netBenefits } from "../../../base/regions/ne/retirement.ts";
import { ctRelief, riLandEquivalent, riMultipleResidents } from "../../../northeast.ts";
import { amount, CoverageError, federalLines, number, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

export const ctRenter: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate({ input }, { params }) {
    const u = input.filingUnit;
    // The payment relates to last year's rental, even after a home purchase.
    if (u.ctRenterGrant !== undefined) return { amount: u.ctRenterGrant };
    if (input.jurisdictionInputs.northeastLaunchClaims) {
      if (input.quantities.tenure === "owner")
        return { amount: 0, assumption: "The launch owner had no prior Connecticut rental claim." };
      const residence = seniorResidenceExample("US-CT");
      if (residence?.priorRefundIncome !== undefined && u.adults.some(outsideWorkingAgeCoverage))
        return { amount: ctRelief(params, u, residence.priorRefundIncome), assumption: residence.renter };
      return { amount: 0, assumption: "The launch rental assumes no prior disability or survivor grant." };
    }
    // Section 12-170d tests the survivor's age at the end of the rental year.
    // Current wages do not establish last year's income or survivor status.
    if (
      hasBenefitStatements(u) ||
      u.adults.some(
        a =>
          outsideWorkingAgeCoverage(a) ||
          a.disabilityLine1h ||
          a.age - 1 >= number(params, "surviving-spouse-age", "years"),
      )
    )
      throw new CoverageError(
        "ctRenterGrant",
        "Enter the Connecticut prior-year renter grant received, or zero, including any disability or survivor claim (#794)",
      );
    return {
      amount: 0,
      assumption: "Assume no prior Connecticut disability grant for a younger worker without reported benefits.",
    };
  },
};

export function riPropertyIncome(u: CreditInput["filingUnit"], agi: number, benefits: number, p: Fields) {
  const income = Math.max(
    0,
    Math.round(decimalSum(agi, -taxableBenefitTotal(u), Math.max(0, benefits), u.riAdditionalIncome ?? 0)),
  );
  return income > number(p, "income-limit", "USD/year") ? undefined : income;
}

export const riProperty: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate({ input, federalData }, { params: p }) {
    const { filingUnit: u, jurisdictionInputs: j } = input;
    const senior = u.adults.some(a => a.age >= number(p, "minimum-age", "years"));
    const best = j.northeastClaimBound === "maximum";
    const launch = j.northeastLaunchClaims;
    const claim = u.riPropertyClaim;
    if (
      claim === "ineligible" ||
      (!senior &&
        claim !== "disabled" &&
        !(best && !launch && !claim && u.adults.some(a => a.socialSecurityBenefits?.gross)))
    )
      return { amount: 0 };
    if (!launch && (!claim || u.riAdditionalIncome === undefined) && j.northeastClaimBound === "minimum")
      return { amount: 0 };
    const benefits = netBenefits(input, federalData);
    const income = riPropertyIncome(
      u,
      federalLines(input).adjustedGrossIncome,
      best ? benefits.minimum : benefits.maximum,
      p,
    );
    if (income === undefined) return { amount: 0 };
    const band = rows(p["income-share-through"], "income-share-through").find(
      r => income <= number(r, "income-through", "USD/year"),
    );
    if (!band) throw new CoverageError("income-share-through", "Missing RI-1040H income band");
    const multiple = riMultipleResidents(u, launch) ?? best;
    const share = roundedPercentOf(income, number(band, multiple ? "two-plus-persons" : "one-person", "percent"));
    const owner = input.quantities.tenure === "owner";
    const paid = owner
      ? amount(j.annualOwnerTax, "annualOwnerTax")
      : amount(j.annualQualifyingRent, "annualQualifyingRent");
    const entered = owner ? u.riEligibleTax : u.riEligibleRent;
    const proxy = !owner && input.quantities.rentBasis === "acs-gross-rent-proxy";
    if (proxy && !launch && entered === undefined && best) return { amount: number(p, "credit-cap", "USD/year") };
    // RI-1040H page 3 adds the rented-land equivalent only to line 2.
    const land = owner ? riLandEquivalent(u, p) : 0;
    const limit = decimalSum(paid, land);
    // Home accepts whole dollars even when the estimated bill includes cents.
    const roundedEstimate =
      j.visitorDefaults &&
      j.annualOwnerTax.status === "available" &&
      j.annualOwnerTax.origin === "Default" &&
      entered === Math.round(limit);
    if (owner && entered !== undefined && ((entered > limit && !roundedEstimate) || entered < land))
      throw new CoverageError(
        "riEligibleTax",
        "Check RI-1040H line 2 against the property bill and qualifying land rent",
      );
    const eligible = Math.round(entered ?? limit);
    const tax = owner ? eligible : roundedPercentOf(eligible, number(p, "rent-tax-equivalent", "percent"));
    const credit = Math.min(number(p, "credit-cap", "USD/year"), Math.max(0, tax - share));
    if (proxy && !launch && entered === undefined && j.northeastClaimBound === "minimum") return { amount: 0 };
    return {
      amount: credit,
      ...(credit && {
        assumption:
          "RI-1040H uses qualifying payments after ownership, public assistance and utility adjustments. Launch rentals assume full qualifying rent.",
      }),
    };
  },
};
