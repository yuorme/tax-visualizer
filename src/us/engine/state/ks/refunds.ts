import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { amount, CoverageError, itemizationCredit, number, upperRow } from "../credits/shared.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";
import { homesteadEligibility, kansasHomestead, line15 } from "./homestead.ts";

// All three claims settle the same advance. Keep their separate ledger keys,
// posting both the award and any repayment only on the elected form.
export const kansasRefund: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate(env, program) {
    const { input } = env;
    if (input.quantities.tenure !== "owner") return { amount: 0 };
    const { adults, filingStatus } = input.filingUnit;
    const facts = input.jurisdictionInputs;
    const claim = facts.ksHomestead;
    const rules = input.data.housingCredits;
    const h = itemizationCredit(rules, "ks-homestead-v2", filingStatus);
    const pt = itemizationCredit(rules, "ks-safesr-v1", filingStatus);
    const svr = itemizationCredit(rules, "ks-svr-v1", filingStatus);
    if (!h || !pt || !svr) throw new CoverageError("ksPropertyClaim", "Missing Kansas refund programs (#696)");
    // Schedule S removes exempt pensions from Kansas AGI. Both receipt-based
    // claims count them on line 7. A filed line takes precedence.
    const pension = input.base.returnLines.ksExemptPension ?? 0;
    const age = Math.max(...adults.map(a => a.age));
    const minimum = number(pt.params, "minimum-age", "years");
    const ptAge = age - 1 >= minimum;
    const svrAge = age - 2 >= number(svr.params, "minimum-age", "years");
    const filed = claim?.otherClaimFiled;
    const base = claim?.svrBaseYear;
    const route = claim?.svrQualification;
    // Line 1 is only the age route. A filed SVR, base-year history or a special claim
    // can also point to lines 2 and 3. A K-40H disability answer alone cannot certify either.
    const special = route === "veteran" || route === "survivor";
    const pending =
      !svrAge &&
      route === undefined &&
      (filed === "K-40SVR" ||
        !!base ||
        claim?.svrOtherKansasAgi !== undefined ||
        claim?.disabilityVeteranOrSurvivorQualification === true);
    const agi = input.base.adjustedGrossIncome;
    const canFreeze =
      filed !== "K-40PT" &&
      (svrAge || special || pending) &&
      base !== false &&
      (!base || base.value <= number(svr.params, "base-year-property-value-ceiling", "USD")) &&
      Math.round(decimalSum(agi, claim?.svrOtherKansasAgi ?? 0)) <= number(svr.params, "income-ceiling", "USD/year");
    if (age < minimum && filed !== "K-40SVR" && !canFreeze)
      return program.id === h.id ? kansasHomestead.calculate(env, h) : { amount: 0 };
    const { eligible, uncertainBlindness } = homesteadEligibility(input, h.params);
    const net = facts.propertyReliefAlreadyIncluded;
    const paid = amount(facts.annualOwnerTax, "annualOwnerTax");
    const unknown = net && claim?.refundAdvance === undefined && claim?.priorYearRefundAwarded !== false;
    const advance = claim?.refundAdvance ?? 0;
    const value = amount(input.quantities.homeValue, "homeValue");
    const line4 = Math.round(decimalSum(Math.max(0, claim?.wagesOrKansasAgi ?? agi), claim?.federalEitcReceived ?? 0));
    const other =
      line4 +
      Math.round(claim?.otherTaxableIncome ?? 0) +
      Math.round(claim?.assistance ?? 0) +
      Math.round(claim?.otherHouseholdIncome ?? 0);
    const ss = decimalSum(...adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
    const rr = decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0));
    // Income and timely payments are monotone in the refund. Unknown EITC
    // receipts can eliminate both H and PT, but cannot change SVR line 6.
    const election = (bound: "low" | "ordinary" | "high", credited: number) => {
      // The paid bill may include specials. A timely general-tax payment supplies
      // a lower bound even when the full eligible line is missing.
      const bill = Math.round(decimalSum(paid, net ? credited : 0));
      const gross =
        claim?.eligibleGeneralPropertyTax !== undefined
          ? Math.round(claim.eligibleGeneralPropertyTax)
          : bound === "low"
            ? Math.min(bill, Math.round(claim?.timelyPaidTax ?? 0))
            : bill;
      const benefits = claim?.eligibleSocialSecurityAndSsi ?? (bound === "high" ? 0 : ss);
      const income =
        other + Math.round(claim?.additionalPensionsAndRailroad ?? decimalSum(pension, bound === "high" ? 0 : rr));
      const receipts = bound !== "low" || claim?.federalEitcReceived !== undefined;
      const band =
        receipts &&
        (eligible || (bound === "high" && uncertainBlindness)) &&
        value <= number(h.params, "property-value-ceiling", "USD")
          ? upperRow(
              h.params,
              "refund-table",
              income + Math.round(decimalProduct(benefits, number(h.params, "social-security-share", "fraction"))),
            )
          : undefined;
      const homestead = line15(h.params, band, gross);
      const timely = Math.min(gross, Math.round(claim?.timelyPaidTax ?? (bound === "low" ? 0 : gross)));
      const relief =
        ptAge &&
        receipts &&
        value <= number(pt.params, "property-value-ceiling", "USD") &&
        income + Math.round(benefits) <= number(pt.params, "income-ceiling", "USD/year")
          ? Math.round(decimalProduct(timely, number(pt.params, "tax-refund-rate", "fraction")))
          : 0;
      const freeze =
        canFreeze && ((!pending && base) || bound === "high")
          ? Math.max(0, gross - Math.round(base ? base.tax : 0))
          : 0;
      if (filed === "K-40SVR" || (!filed && freeze > Math.max(homestead, relief)))
        return { id: svr.id, amount: freeze };
      if (filed === "K-40PT" || (!filed && relief > homestead)) return { id: pt.id, amount: relief };
      return { id: h.id, amount: homestead };
    };
    const max = unknown ? paid : advance;
    const high = election("high", advance).amount - advance;
    let low = election("low", max).amount - max;
    // At whole-dollar advances each claim grows by at most the advance,
    // except when H first reaches its minimum. Check both sides of that step.
    let highest = high;
    if (unknown && claim?.eligibleGeneralPropertyTax === undefined) {
      const cap = Math.min(paid, number(h.params, "maximum", "USD/year") - Math.round(paid));
      for (let n = 0; n <= cap; n++) {
        low = Math.min(low, election("low", n).amount - n);
        highest = Math.max(highest, election("high", n).amount - n);
      }
    }
    if (decimalSum(highest, -low) > materiality.annualTaxUsd) {
      if (unknown && paid > 0) {
        if (filed)
          throw new CoverageError(
            "ksPropertyClaim",
            `Enter the advance settled on the filed ${filed}, including zero (#696)`,
          );
        throw new CoverageError(
          "ksHomestead.refundAdvance",
          "Enter the Kansas advance, including zero (https://github.com/yuorme/tax-visualizer/issues/736, #794)",
        );
      }
      if (pending && canFreeze)
        throw new CoverageError(
          filed ? "ksPropertyClaim" : "ksHomestead.svrQualification",
          "K-40SVR needs veteran or surviving spouse eligibility (#696)",
        );
      if (canFreeze && base === undefined)
        throw new CoverageError(
          "ksHomestead.svrBaseYear",
          "Kansas needs the qualifying base-year appraisal and tax or no eligible base year (#794)",
        );
      if (
        claim?.eligibleGeneralPropertyTax === undefined &&
        (canFreeze || (claim?.federalEitcReceived !== undefined && !ptAge))
      )
        throw new CoverageError(
          "ksHomestead.eligibleGeneralPropertyTax",
          "Enter general property tax excluding special assessments for the Kansas claim (#794)",
        );
      throw new CoverageError(
        "ksPropertyClaim",
        "Kansas needs EITC receipts, eligible benefits and timely paid tax for the senior refund (#794)",
      );
    }
    if (facts.ksSettlementBound) {
      // Both bounds are separate settlements, outside the income-tax SALT payment.
      const netRefund = facts.ksSettlementBound === "least" ? low : highest;
      return program.id === h.id
        ? { amount: Math.max(0, netRefund), advanceAlreadyReceived: Math.max(0, -netRefund) }
        : { amount: 0 };
    }
    const winner = election("ordinary", advance);
    const assumption =
      winner.id === pt.id && claim?.timelyPaidTax === undefined
        ? "Kansas assumes eligible general property tax was paid timely on K-40PT line 11."
        : undefined;
    return winner.id === program.id
      ? { amount: winner.amount, advanceAlreadyReceived: advance, assumption }
      : { amount: 0 };
  },
};
