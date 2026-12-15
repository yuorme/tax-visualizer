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
  // Prior worksheet line 1 across all possible K-40H, K-40PT or K-40SVR claimants, before advance repayment.
  priorYearRefundAwarded: z.boolean().optional(),
  // Legacy receipt answers cannot establish a zero award. Keep accepting them alongside saved amounts.
  priorYearRefundReceived: z.boolean().optional(),
  refundAdvance: money.optional(),
  disabilityVeteranOrSurvivorQualification: z.boolean().optional(),
  // Amount paid timely on K-40PT line 11. False rules out an eligible SVR base year.
  timelyPaidTax: money.optional(),
  svrBaseYear: z.union([z.literal(false), z.strictObject({ value: money, tax: money })]).optional(),
  svrOtherKansasAgi: money.optional(),
  otherClaimFiled: z.enum(["K-40PT", "K-40SVR"]).optional(),
});
export type KansasClaim = z.infer<typeof ksClaimSchema>;

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    ksHomestead?: KansasClaim;
    // Reprice net refunds together with unclassified pensions at the annual materiality boundary.
    ksSettlementBound?: "least" | "greatest";
  }
}

export function line15(params: Fields, band: Fields | undefined, grossBill: number) {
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
    // K.S.A. 79-4521(b) limits ELG to the prior refund. The current filing unit cannot establish
    // prior claimants, dependents or disability. A supplied advance always takes precedence.
    const omitted = propertyReliefAlreadyIncluded && claim?.refundAdvance === undefined;
    const noRefund = omitted && claim?.priorYearRefundAwarded === false;
    const unknownAdvance = omitted && !noRefund;
    const advance = claim?.refundAdvance ?? (noRefund ? number(params, "advance-without-prior-refund", "USD/year") : 0);
    const prior = params["advance-without-prior-refund"];
    const assumption =
      noRefund && typeof prior === "object" && "status" in prior && prior.status === "available"
        ? prior.evidence.derivation
        : undefined;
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

    const receipts = claim?.federalEitcReceived;
    const line4 = Math.round(
      decimalSum(Math.max(0, claim?.wagesOrKansasAgi ?? input.base.adjustedGrossIncome), receipts ?? 0),
    );
    const ssShare = number(params, "social-security-share", "fraction");
    const line10 =
      line4 +
      Math.round(claim?.otherTaxableIncome ?? 0) +
      Math.round(decimalProduct(claim?.eligibleSocialSecurityAndSsi ?? 0, ssShare)) +
      Math.round(claim?.additionalPensionsAndRailroad ?? input.base.returnLines.ksExemptPension ?? 0) +
      Math.round(claim?.assistance ?? 0) +
      Math.round(claim?.otherHouseholdIncome ?? 0);
    const band = mayQualify ? upperRow(params, "refund-table", line10) : undefined;
    if (!band && !unknownAdvance) return { amount: 0, advanceAlreadyReceived: advance, assumption };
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
    const possibleAdvance = unknownAdvance ? amount(annualOwnerTax, "annualOwnerTax") : 0;
    const canLoseAward = !eligible || receipts === undefined;
    const leastWithoutAdvance = canLoseAward ? 0 : ordinaryAward;
    let leastSettlement = leastWithoutAdvance;
    let greatestSettlement = award;
    if (possibleAdvance > 0) {
      const fixedBill = claim?.eligibleGeneralPropertyTax !== undefined;
      const include = (candidate: number) => {
        const gross = fixedBill ? grossBill : decimalSum(grossBill, candidate);
        const low = canLoseAward ? 0 : line15(params, ordinaryBand, gross);
        leastSettlement = Math.min(leastSettlement, low - candidate);
        greatestSettlement = Math.max(greatestSettlement, line15(params, band, gross) - candidate);
      };
      // The minimum award can make settlement jump upward on either income band. Check each
      // whole-dollar advance until line 13 caps out. Beyond the cap (or with filed line 12)
      // only repayment changes, so the far endpoint covers the rest, including a partial dollar.
      if (band && !fixedBill) {
        const untilCap = number(params, "maximum", "USD/year") - Math.round(grossBill);
        for (let candidate = 1; candidate <= untilCap && candidate < possibleAdvance; candidate++) include(candidate);
      }
      include(possibleAdvance);
    }
    if (greatestSettlement - leastSettlement > materiality.annualTaxUsd) {
      if (leastSettlement < leastWithoutAdvance || greatestSettlement > award)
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
    const bound = input.jurisdictionInputs.ksSettlementBound;
    if (bound) {
      const net = bound === "least" ? leastSettlement : greatestSettlement;
      return { amount: Math.max(0, net), advanceAlreadyReceived: Math.max(0, -net) };
    }
    return {
      amount: eligible ? ordinaryAward : 0,
      advanceAlreadyReceived: advance,
      assumption: unknownAdvance
        ? `The estimate assumes a $0 Kansas advance because the possible change in annual tax is at most $${materiality.annualTaxUsd}.`
        : assumption,
    };
  },
};
