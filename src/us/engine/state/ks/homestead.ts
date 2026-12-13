import { z } from "zod";
import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { amount, CoverageError, claimedDependents, number, upperRow } from "../credits/shared.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";

const money = z.number().nonnegative();
export const ksClaimSchema = z.strictObject({
  // Total actually received in the claim year across all federal returns.
  federalEitcReceived: money.optional(),
  // Filed lines can describe nonfilers, other occupants, exempt pensions and mixed-use homes.
  wagesOrKansasAgi: money.optional(),
  otherTaxableIncome: money.optional(),
  eligibleSocialSecurityAndSsi: money.optional(),
  additionalPensionsAndRailroad: money.optional(),
  assistance: money.optional(),
  otherHouseholdIncome: money.optional(),
  eligibleGeneralPropertyTax: money.optional(),
  disabilityVeteranOrSurvivorQualification: z.boolean().optional(),
  otherClaimFiled: z.enum(["K-40PT", "K-40SVR"]).optional(),
});
export type KansasClaim = z.infer<typeof ksClaimSchema>;

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    ksHomestead?: KansasClaim;
  }
}

export const kansasHomestead: CreditComponentDefinition = {
  scope: "filing-unit",
  order: 120,
  calculate({ input }, { params }) {
    if (input.quantities.tenure !== "owner") return { amount: 0 };
    const claim = input.jurisdictionInputs.ksHomestead;
    if (claim?.otherClaimFiled)
      throw new CoverageError("ksPropertyClaim", `Price the filed ${claim.otherClaimFiled} instead of K-40H (#696)`);

    const { adults } = input.filingUnit;
    const eligible =
      adults.some(a => a.age - 1 >= number(params, "minimum-age-at-prior-year-end", "years")) ||
      claim?.disabilityVeteranOrSurvivorQualification ||
      claimedDependents(input).some(
        d =>
          d.age >= number(params, "minimum-child-age", "years") &&
          d.age < number(params, "child-age-below", "years") &&
          d.monthsInHome === number(params, "full-year", "months") &&
          !d.providedOverHalfOwnSupport,
      );
    const uncertainBlindness =
      claim?.disabilityVeteranOrSurvivorQualification === undefined && adults.some(a => a.legallyBlind);
    if (!eligible && !uncertainBlindness) return { amount: 0 };
    if (amount(input.quantities.homeValue, "homeValue") > number(params, "property-value-ceiling", "USD"))
      return { amount: 0 };

    const receipts = claim?.federalEitcReceived;
    const line4 = Math.round(
      decimalSum(Math.max(0, claim?.wagesOrKansasAgi ?? input.base.adjustedGrossIncome), receipts ?? 0),
    );
    const socialSecurity =
      claim?.eligibleSocialSecurityAndSsi ?? decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
    const pensions =
      claim?.additionalPensionsAndRailroad ?? decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0));
    const line10 =
      line4 +
      Math.round(claim?.otherTaxableIncome ?? 0) +
      Math.round(decimalProduct(socialSecurity, number(params, "social-security-share", "fraction"))) +
      Math.round(pensions) +
      Math.round(claim?.assistance ?? 0) +
      Math.round(claim?.otherHouseholdIncome ?? 0);
    const band = upperRow(params, "refund-table", line10);
    if (!band) return { amount: 0 };
    const bill = Math.round(
      claim?.eligibleGeneralPropertyTax ?? amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax"),
    );
    const base = Math.min(bill, number(params, "maximum", "USD/year"));
    const award = Math.round(decimalProduct(base, number(band, "share", "fraction")));
    if (award < number(params, "minimum-award", "USD/year")) return { amount: 0 };
    if (!eligible && award > materiality.annualTaxUsd)
      throw new CoverageError(
        "ksHomestead.disabilityVeteranOrSurvivorQualification",
        "K-40H requires full-year qualifying blindness or disability (#696)",
      );
    if (!eligible) return { amount: 0 };
    if (receipts === undefined && award > materiality.annualTaxUsd)
      throw new CoverageError(
        "ksHomestead.federalEitcReceived",
        "K-40H line 4 needs the total federal EITC received in the claim year across all returns (https://github.com/yuorme/tax-visualizer/issues/736)",
      );
    return { amount: award };
  },
};
