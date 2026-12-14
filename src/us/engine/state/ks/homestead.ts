import { z } from "zod";
import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import type { Fields } from "../../federal/parameters.ts";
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
  // Gross line 12, after any personal-use allocation and before the ELG advance.
  eligibleGeneralPropertyTax: money.optional(),
  refundAdvance: money.optional(),
  disabilityVeteranOrSurvivorQualification: z.boolean().optional(),
  otherClaimFiled: z.enum(["K-40PT", "K-40SVR"]).optional(),
});
export type KansasClaim = z.infer<typeof ksClaimSchema>;

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    ksHomestead?: KansasClaim;
  }
}

function line15(params: Fields, band: Fields | undefined, grossBill: number) {
  if (!band) return 0;
  const base = Math.min(Math.round(grossBill), number(params, "maximum", "USD/year"));
  const award = Math.round(decimalProduct(base, number(band, "share", "fraction")));
  return award >= number(params, "minimum-award", "USD/year") ? award : 0;
}

export const kansasHomestead: CreditComponentDefinition = {
  scope: "filing-unit",
  order: 120,
  calculate({ input }, program) {
    const { params } = program;
    if (input.quantities.tenure !== "owner") return { amount: 0 };
    const claim = input.jurisdictionInputs.ksHomestead;
    if (claim?.otherClaimFiled)
      throw new CoverageError("ksPropertyClaim", `Price the filed ${claim.otherClaimFiled} instead of K-40H (#696)`);

    const { propertyReliefAlreadyIncluded, annualOwnerTax } = input.jurisdictionInputs;
    const advance = claim?.refundAdvance ?? 0;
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
    // Losing eligibility makes line 15 zero; a prior advance still has to be settled.
    const mayQualify =
      (eligible || uncertainBlindness) &&
      amount(input.quantities.homeValue, "homeValue") <= number(params, "property-value-ceiling", "USD");

    const unknownAdvance = Boolean(propertyReliefAlreadyIncluded) && claim?.refundAdvance === undefined;
    // K.S.A. 79-4521 limits a 2026 advance to claimants who received a 2025 refund (K-40H, K-40PT or K-40SVR).
    // Check prior-year claimant categories only; 2026 income or home value cannot rule out a 2025 qualification.
    let mayHavePriorAdvance = false;
    if (unknownAdvance) {
      const priorMinAge = number(params, "prior-year-minimum-age-at-year-end", "years");
      const priorMinChildAge = number(params, "prior-year-minimum-child-age", "years");
      const priorChildAgeBelow = number(params, "prior-year-child-age-below", "years");
      mayHavePriorAdvance =
        adults.some(a => a.age >= priorMinAge) ||
        Boolean(claim?.disabilityVeteranOrSurvivorQualification) ||
        uncertainBlindness ||
        input.filingUnit.dependents.some(d => d.age >= priorMinChildAge && d.age < priorChildAgeBelow);
    }
    const assumedZeroAdvance = unknownAdvance && !mayHavePriorAdvance;
    const assumptionEvidence = assumedZeroAdvance
      ? [
          {
            ...program.evidence,
            basis: "derived" as const,
            estimated: true,
            derivation:
              typeof params["advance-default-assumption"] === "string"
                ? params["advance-default-assumption"]
                : "Assumed $0 K-40H refund advance because current household facts do not satisfy prior-year claimant eligibility.",
          },
        ]
      : undefined;

    const receipts = claim?.federalEitcReceived;
    const line4 = Math.round(
      decimalSum(Math.max(0, claim?.wagesOrKansasAgi ?? input.base.adjustedGrossIncome), receipts ?? 0),
    );
    const ssShare = number(params, "social-security-share", "fraction");
    const line10 =
      line4 +
      Math.round(claim?.otherTaxableIncome ?? 0) +
      Math.round(decimalProduct(claim?.eligibleSocialSecurityAndSsi ?? 0, ssShare)) +
      Math.round(claim?.additionalPensionsAndRailroad ?? 0) +
      Math.round(claim?.assistance ?? 0) +
      Math.round(claim?.otherHouseholdIncome ?? 0);
    const band = mayQualify ? upperRow(params, "refund-table", line10) : undefined;
    if (!band && (!unknownAdvance || !mayHavePriorAdvance))
      return {
        amount: 0,
        advanceAlreadyReceived: advance,
        ...(assumptionEvidence && { evidence: assumptionEvidence }),
      };
    const grossBill =
      claim?.eligibleGeneralPropertyTax ??
      decimalSum(amount(annualOwnerTax, "annualOwnerTax"), propertyReliefAlreadyIncluded ? advance : 0);
    const award = line15(params, band, grossBill);

    // Federal statement totals do not identify disability (including converted Social Security disability).
    // Bound the two missing lines jointly before assuming ordinary benefits.
    const unclassifiedSs =
      claim?.eligibleSocialSecurityAndSsi === undefined
        ? decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0))
        : 0;
    const unclassifiedRailroad =
      claim?.additionalPensionsAndRailroad === undefined
        ? decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0))
        : 0;
    const ordinaryBand =
      band && (unclassifiedSs || unclassifiedRailroad)
        ? upperRow(
            params,
            "refund-table",
            line10 + Math.round(decimalProduct(unclassifiedSs, ssShare)) + Math.round(unclassifiedRailroad),
          )
        : band;
    const ordinaryAward = line15(params, ordinaryBand, grossBill);
    // An advance is applied to the first half only. The remaining annual bill bounds a missing advance.
    const possibleAdvance = unknownAdvance && mayHavePriorAdvance ? amount(annualOwnerTax, "annualOwnerTax") : 0;
    const largestGrossBill = claim?.eligibleGeneralPropertyTax ?? decimalSum(grossBill, possibleAdvance);
    const canLoseAward = !eligible || receipts === undefined;
    const leastWithoutAdvance = canLoseAward ? 0 : ordinaryAward;
    const leastSettlement = (canLoseAward ? 0 : line15(params, ordinaryBand, largestGrossBill)) - possibleAdvance;
    if (award - leastSettlement > materiality.annualTaxUsd) {
      if (leastSettlement < leastWithoutAdvance)
        throw new CoverageError(
          "ksHomestead.refundAdvance",
          "Enter the K-40H advance already credited to the property bill, including zero (https://github.com/yuorme/tax-visualizer/issues/736)",
        );
      if (!eligible)
        throw new CoverageError(
          "ksHomestead.disabilityVeteranOrSurvivorQualification",
          "K-40H requires full-year qualifying blindness or disability (#696)",
        );
      if (receipts === undefined)
        throw new CoverageError(
          "ksHomestead.federalEitcReceived",
          "K-40H line 4 needs the total federal EITC received in the claim year across all returns (https://github.com/yuorme/tax-visualizer/issues/736)",
        );
      throw new CoverageError(
        unclassifiedSs ? "ksHomestead.eligibleSocialSecurityAndSsi" : "ksHomestead.additionalPensionsAndRailroad",
        "Enter eligible K-40H benefits outside line 4, excluding disability payments (https://github.com/yuorme/tax-visualizer/issues/736)",
      );
    }
    return {
      amount: eligible ? ordinaryAward : 0,
      advanceAlreadyReceived: advance,
      ...(assumptionEvidence && { evidence: assumptionEvidence }),
    };
  },
};
