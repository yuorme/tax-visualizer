import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { seniorResidenceExample } from "../../../../../data/senior-residences.ts";
import { benefitStatements } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { amount, CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput } from "../../types.ts";
import { roundedPercentOf, statusSuffix } from "./common.ts";

// PTFC/STFC lines 2a–3 restore the benefits excluded from federal total income.
export function fairnessIncome(input: CreditInput) {
  const benefits = benefitStatements(input.filingUnit);
  return Math.round(decimalSum(federalLines(input).adjustedGrossIncome, ...benefits.map(b => b.gross - b.taxable)));
}

export const circuitBreaker: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: ({ input }, { params: p }) => {
    const { filingUnit: u, base, jurisdictionInputs: j, quantities: q } = input;
    if (
      base.filingStatus === "married-filing-separately" ||
      !u.adults.some(a => a.age >= number(p, "minimum-age", "years"))
    )
      return { amount: 0 };
    const owner = q.tenure === "owner";
    if (!owner && (q.housingSubsidyStatus === "subsidized" || u.maTaxableRental === false)) return { amount: 0 };
    const parcel = j.seniorLaunchParcel ? seniorResidenceExample("US-MA") : undefined;
    const assessment = u.maAssessedValue ?? parcel?.maAssessedValue;
    if (owner && assessment !== undefined && Math.round(assessment) > number(p, "home-value-cap", "USD"))
      return { amount: 0 };
    // Form 1 lines 2b–2d only. Schedule CB restores exempt pensions and full SSA before Medicare.
    const benefits = benefitStatements(u).reduce((n, b) => n + b.gross, 0);
    const income = Math.max(
      0,
      Math.round(base.adjustedGrossIncome) +
        Math.round(benefits) +
        (base.returnLines.exemptPension ?? 0) +
        Math.round(u.maAdditionalIncome ?? 0) -
        (base.returnLines.ageBlind ?? 0) -
        (base.returnLines.dependentExemption ?? 0),
    );
    if (income > number(p, `income-${statusSuffix(input)}`, "USD/year")) return { amount: 0 };
    const threshold = roundedPercentOf(income, number(p, "income-share", "percent"));
    const cap = number(p, "credit-cap", "USD/year");
    let paid: number;
    if (owner) {
      const water = u.maWaterSewer ?? parcel?.maWaterSewer;
      const tax = Math.round(amount(j.annualOwnerTax, "annualOwnerTax"));
      if (water === undefined && tax - threshold < cap - materiality.annualTaxUsd)
        throw new CoverageError(
          "maWaterSewer",
          "Enter annual Schedule CB water and sewer use charges, including zero (#794)",
        );
      paid = tax + roundedPercentOf(Math.round(water ?? 0), number(p, "water-sewer-included-percent", "percent"));
    } else {
      paid = roundedPercentOf(
        Math.round(amount(j.annualQualifyingRent, "annualQualifyingRent")),
        number(p, "rent-tax-equivalent", "percent"),
      );
    }
    const credit = Math.min(cap, Math.max(0, paid - threshold));
    if (credit > materiality.annualTaxUsd) {
      if (owner && assessment === undefined)
        throw new CoverageError("maAssessedValue", "Enter January 1 assessed value before exemptions (#794)");
      if (!owner && !j.northeastLaunchClaims && u.maTaxableRental === undefined)
        throw new CoverageError(
          "maTaxableRental",
          "Confirm unsubsidized private taxable rental for Schedule CB (#794)",
        );
      if (!j.northeastLaunchClaims && u.maAdditionalIncome === undefined)
        throw new CoverageError("maAdditionalIncome", "Enter other Schedule CB income, including zero (#794)");
    }
    return { amount: credit };
  },
};
