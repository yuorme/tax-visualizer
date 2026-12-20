import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import type { KansasClaim } from "../../../contracts/kansas.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import type { CoverageGap } from "../../../contracts/values.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { amount, CoverageError, itemizationCredit, number, upperRow } from "../credits/shared.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";
import { homesteadEligibility, homesteadLine4, kansasHomestead, line15 } from "./homestead.ts";

// Check personal answers before supplying the example base year. A K-40H special
// qualification can indicate an SVR claim without certifying either route.
export function possibleSvrClaim(claim: KansasClaim | undefined) {
  return (
    claim?.otherClaimFiled === "K-40SVR" ||
    !!claim?.svrBaseYear ||
    claim?.svrOtherKansasAgi !== undefined ||
    claim?.disabilityVeteranOrSurvivorQualification === true
  );
}

// A filed SVR uses general assessments on lines 7–8, independent of PT line 11.
function timelyPayment(claim: KansasClaim | undefined) {
  return claim?.otherClaimFiled === "K-40SVR" ? undefined : claim?.timelyPaidTax;
}

// An applicable PT payment sets a floor for both the general assessment and the gross bill.
export function kansasPaymentGap(facts: JurisdictionInputs): CoverageGap | undefined {
  const { ksHomestead: claim, annualOwnerTax: bill } = facts;
  const timely = timelyPayment(claim);
  if (timely === undefined || bill.status !== "available") return;
  const general = claim?.eligibleGeneralPropertyTax;
  const advance = facts.propertyReliefAlreadyIncluded
    ? (claim?.refundAdvance ?? (claim?.priorYearRefundAwarded === false ? 0 : undefined))
    : 0;
  if (
    (general !== undefined && timely > general) ||
    (advance !== undefined && timely > decimalSum(bill.value, advance))
  )
    return {
      path: "annualPropertyBill",
      reason: "Enter a Kansas bill and general tax covering the K-40PT timely payment (#794)",
    };
}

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
    const gap = kansasPaymentGap(facts);
    if (gap) throw new CoverageError(gap.path, gap.reason);
    const timelyPaidTax = timelyPayment(claim);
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
    const special = route === "veteran" || route === "survivor";
    const pending = !svrAge && route === undefined && possibleSvrClaim(claim);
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
    const { receipts, line4 } = homesteadLine4(input);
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
            ? Math.min(bill, Math.round(timelyPaidTax ?? 0))
            : bill;
      const benefits = claim?.eligibleSocialSecurityAndSsi ?? (bound === "high" ? 0 : ss);
      const income =
        other + Math.round(claim?.additionalPensionsAndRailroad ?? decimalSum(pension, bound === "high" ? 0 : rr));
      const canPay = bound !== "low" || receipts !== undefined;
      const band =
        canPay &&
        (eligible || (bound === "high" && uncertainBlindness)) &&
        value <= number(h.params, "property-value-ceiling", "USD")
          ? upperRow(
              h.params,
              "refund-table",
              income + Math.round(decimalProduct(benefits, number(h.params, "social-security-share", "fraction"))),
            )
          : undefined;
      const homestead = line15(h.params, band, gross);
      const timely = Math.min(gross, Math.round(timelyPaidTax ?? (bound === "low" ? 0 : gross)));
      const relief =
        ptAge &&
        canPay &&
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
      if (claim?.eligibleGeneralPropertyTax === undefined && (canFreeze || (receipts !== undefined && !ptAge)))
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
      winner.id === pt.id && timelyPaidTax === undefined
        ? "Kansas assumes eligible general property tax was paid timely on K-40PT line 11."
        : undefined;
    return winner.id === program.id
      ? { amount: winner.amount, advanceAlreadyReceived: advance, assumption }
      : { amount: 0 };
  },
};
