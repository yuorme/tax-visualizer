import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { netBenefits } from "../../../base/regions/ne/retirement.ts";
import { ctRelief } from "../../../northeast.ts";
import { amount, CoverageError, federalLines, number, rows } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

export const ctRenter: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate({ input }, { params }) {
    const u = input.filingUnit;
    if (input.quantities.tenure !== "renter") return { amount: 0 };
    if (u.ctRenterGrant !== undefined) return { amount: u.ctRenterGrant };
    if (input.jurisdictionInputs.northeastLaunchClaims) {
      const residence = seniorResidenceExample("US-CT");
      if (residence?.priorRefundIncome !== undefined && u.adults.some(outsideWorkingAgeCoverage))
        return { amount: ctRelief(params, u, residence.priorRefundIncome), assumption: residence.renter };
      return { amount: 0 };
    }
    // Prior disability and survivor awards can be entered at any age. A current
    // Social Security statement alone is not evidence of either prior-year claim.
    if (u.adults.some(outsideWorkingAgeCoverage))
      throw new CoverageError(
        "ctRenterGrant",
        "Enter the Connecticut prior-year renter grant received, or zero, including any disability or survivor claim (#794)",
      );
    return { amount: 0 };
  },
};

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
    const income = Math.max(
      0,
      Math.round(
        decimalSum(
          federalLines(input).adjustedGrossIncome,
          -taxableBenefitTotal(u),
          Math.max(0, best ? benefits.minimum : benefits.maximum),
          u.riAdditionalIncome ?? 0,
        ),
      ),
    );
    if (income > number(p, "income-limit", "USD/year")) return { amount: 0 };
    const band = rows(p["income-share-through"], "income-share-through").find(
      r => income <= number(r, "income-through", "USD/year"),
    );
    if (!band) throw new CoverageError("income-share-through", "Missing RI-1040H income band");
    const people = u.adults.length + u.dependents.filter(d => d.monthsInHome > 0).length;
    const share = roundedPercentOf(income, number(band, people === 1 ? "one-person" : "two-plus-persons", "percent"));
    const owner = input.quantities.tenure === "owner";
    const paid = owner
      ? amount(j.annualOwnerTax, "annualOwnerTax")
      : amount(j.annualQualifyingRent, "annualQualifyingRent");
    const entered = owner ? u.riEligibleTax : u.riEligibleRent;
    const proxy = !owner && input.quantities.rentBasis === "acs-gross-rent-proxy";
    if (proxy && !launch && entered === undefined && best) return { amount: number(p, "credit-cap", "USD/year") };
    if (
      owner &&
      entered !== undefined &&
      entered > paid &&
      j.annualOwnerTax.status === "available" &&
      j.annualOwnerTax.value
    )
      throw new CoverageError("riEligibleTax", "Eligible property taxes exceed the owner bill");
    const eligible = Math.round(entered ?? paid);
    const tax = owner
      ? Math.min(eligible, Math.round(paid))
      : roundedPercentOf(eligible, number(p, "rent-tax-equivalent", "percent"));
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
