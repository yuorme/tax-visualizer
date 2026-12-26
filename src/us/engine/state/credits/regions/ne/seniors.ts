import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { maineRepayment, massachusettsAdjustments, netBenefits } from "../../../base/regions/ne/retirement.ts";
import { amount, CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { claimed, roundedPercentOf, statusSuffix } from "./common.ts";

// PTFC/STFC lines 2a–3 restore the benefits excluded from federal total income.
export function fairnessIncome({ input, federalData }: CreditEnvironment) {
  const { maximum, repayment } = netBenefits(input, federalData);
  const repaid = maineRepayment(input.jurisdictionInputs, repayment) / 100;
  return Math.round(
    decimalSum(federalLines(input).adjustedGrossIncome, maximum, -repaid, -taxableBenefitTotal(input.filingUnit)),
  );
}

export const circuitBreaker: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: ({ input, federalData }, { params: p }) => {
    const { filingUnit: u, base, jurisdictionInputs: j, quantities: q } = input;
    if (
      base.filingStatus === "married-filing-separately" ||
      !u.adults.some(a => a.age >= number(p, "minimum-age", "years"))
    )
      return { amount: 0 };
    const owner = q.tenure === "owner";
    if (!owner && (q.housingSubsidyStatus === "subsidized" || u.maTaxableRental === false)) return { amount: 0 };
    const parcel = j.seniorLaunchParcel ? seniorResidenceExample("US-MA") : undefined;
    const assessment = u.maAssessedValue ?? j.maExampleAssessment ?? parcel?.maAssessedValue;
    if (owner && assessment !== undefined && Math.round(assessment) > number(p, "home-value-cap", "USD"))
      return { amount: 0 };
    // Form 1 lines 2b–2d only. Schedule CB restores exempt pensions and full SSA before Medicare.
    const set = input.data.incomeTax.base;
    const rule =
      set.status === "available" &&
      set.programs.find(r => r.program === "ma-resident-base-v2" && r.filingStatuses.includes(base.filingStatus));
    if (!rule) throw new CoverageError("incomeTax.base", "Schedule CB requires Form 1 exemption parameters");
    const { ageBlind, exemptPension } = massachusettsAdjustments(u, j, rule.params);
    const dependent = u.dependents.filter(claimed).length * number(rule.params, "dependent-exemption", "USD/year");
    const bounds = netBenefits(input, federalData);
    const benefits = j.northeastClaimBound === "maximum" ? bounds.minimum : bounds.maximum;
    const income = Math.max(
      0,
      Math.round(base.adjustedGrossIncome) +
        Math.round(benefits) +
        (base.returnLines.exemptPension ?? exemptPension) +
        Math.round(u.maAdditionalIncome ?? 0) -
        (base.returnLines.ageBlind ?? ageBlind) -
        (base.returnLines.dependentExemption ?? dependent),
    );
    if (income > number(p, `income-${statusSuffix(input)}`, "USD/year")) return { amount: 0 };
    const threshold = roundedPercentOf(income, number(p, "income-share", "percent"));
    const cap = number(p, "credit-cap", "USD/year");
    let paid: number;
    if (owner) {
      const water = u.maWaterSewer ?? parcel?.maWaterSewer;
      const bill = amount(j.annualOwnerTax, "annualOwnerTax");
      const tax = Math.round(Math.min(bill, u.maEligiblePropertyTax ?? bill));
      if (water === undefined && tax - threshold < cap - materiality.annualTaxUsd)
        throw new CoverageError(
          "maWaterSewer",
          "Enter annual Schedule CB water and sewer use charges, including zero (#794)",
        );
      if (water === undefined && j.northeastClaimBound === "maximum") return { amount: cap };
      paid = tax + roundedPercentOf(Math.round(water ?? 0), number(p, "water-sewer-included-percent", "percent"));
    } else {
      paid = roundedPercentOf(
        Math.round(amount(j.annualQualifyingRent, "annualQualifyingRent")),
        number(p, "rent-tax-equivalent", "percent"),
      );
    }
    const credit = Math.min(cap, Math.max(0, paid - threshold));
    if (
      j.northeastClaimBound === "minimum" &&
      ((owner && assessment === undefined) ||
        (!j.northeastLaunchClaims &&
          (u.maAdditionalIncome === undefined || (!owner && u.maTaxableRental === undefined))))
    )
      return { amount: 0 };
    return { amount: credit };
  },
};
