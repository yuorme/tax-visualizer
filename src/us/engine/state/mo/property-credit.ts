import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import type { Program } from "../../federal/parameters.ts";
import { amount, CoverageError, number } from "../../federal/parameters.ts";
import { rent } from "../credits/regions/mw/housing.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";

// Below the zero-percent income band, each dollar of county relief reduces the state refund by the same dollar.
// Gross receipts below the unmarried base also leave no federal income tax to change through Schedule A.
export function moBillFullyRefundable(scenario: UsScenario, inputs: JurisdictionInputs, program: Program) {
  const bill = inputs.annualOwnerTax;
  if (
    scenario.tenure !== "owner" ||
    bill.status !== "available" ||
    bill.origin !== "User-entered" ||
    bill.value > number(program.params, "owner-maximum", "USD/year")
  )
    return false;
  const adults = scenario.filingUnit.adults;
  const gross = adults.reduce(
    (sum, a) =>
      sum +
      a.grossAnnualWages +
      (a.annualQualifyingPension ?? 0) +
      (a.socialSecurityBenefits?.gross ?? 0) +
      (a.railroadEquivalentBenefits?.gross ?? 0),
    0,
  );
  return (
    adults.some(a => a.age >= number(program.params, "senior-age", "years")) &&
    gross <= number(program.params, "minimum-base-income", "USD/year")
  );
}

export const missouriPropertyCredit: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate({ input }, { params }) {
    const { adults, filingStatus } = input.filingUnit;
    const facts = input.jurisdictionInputs;
    const owner = input.quantities.tenure === "owner";
    const joint = filingStatus === "married-filing-jointly";
    const agi = input.base.returnLines.combinedAdjustedGrossIncome ?? input.base.adjustedGrossIncome;
    const additionalBenefits = adults.reduce(
      (sum, a) =>
        sum +
        (a.socialSecurityBenefits?.gross ?? 0) -
        (a.socialSecurityBenefits?.taxable ?? 0) +
        (a.railroadEquivalentBenefits?.gross ?? 0) +
        (facts.moPensions?.[a.id]?.railroad ?? 0) +
        (facts.moPensions?.[a.id]?.military ?? 0),
      0,
    );
    const income =
      Math.round(facts.moPtcHouseholdIncome ?? agi + additionalBenefits) -
      (joint
        ? number(params, owner ? "joint-full-year-owner-income-exemption" : "joint-other-income-exemption", "USD/year")
        : 0);
    const limit = number(
      params,
      `${joint ? "joint" : "single"}-${owner ? "owner" : "other"}-income-ceiling`,
      "USD/year",
    );
    if (income > limit) return { amount: 0 };
    const senior = adults.some(a => a.age >= number(params, "senior-age", "years"));
    const survivor = adults.some(
      a => a.age >= number(params, "surviving-spouse-minimum-age", "years") && a.socialSecurityBenefits?.gross,
    );
    if (!senior && facts.moPtcEligible === false) return { amount: 0 };
    if (!senior && !survivor && !adults.some(a => a.legallyBlind) && !facts.moPtcEligible) return { amount: 0 };
    const maximum = number(params, owner ? "owner-maximum" : "renter-maximum", "USD/year");
    const expense = owner
      ? amount(facts.annualOwnerTax, "annualOwnerTax")
      : rent(input) * number(params, "rent-equivalent-fraction", "fraction");
    const paid = Math.min(maximum, Math.round(expense));
    const base = number(params, "minimum-base-income", "USD/year");
    let credit = paid;
    if (income > base && paid > 0) {
      const step = number(params, "income-step", "USD/year");
      const bracket = Math.ceil((income - base) / step);
      const midpoint = base + (bracket - 0.5) * step + 0.5;
      const width = number(params, "property-tax-step", "USD/year");
      const lower = Math.floor((paid - 1) / width) * width + 1;
      const taxMidpoint = (lower + Math.min(maximum, lower + width - 1)) / 2;
      const rate = Math.min(
        number(params, "maximum-income-rate", "fraction"),
        bracket * number(params, "income-rate-step", "fraction"),
      );
      credit = Math.max(0, Math.round(taxMidpoint - midpoint * rate));
    }
    if (!senior && facts.moPtcEligible === undefined && credit > materiality.annualTaxUsd)
      throw new CoverageError(
        "moPtcEligible",
        "MO-PTS needs qualifying disability, veteran or surviving-spouse benefits during the claim year (#794)",
      );
    return { amount: senior || facts.moPtcEligible ? credit : 0 };
  },
};
