import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, claimedDependents, federalLines, number, requiredCredit } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";

// Both forms round each source line separately. Include Medicare and other untaxed
// receipts. A state subtraction on 511-A does not remove the original payment.
function income({ input, applied }: CreditEnvironment, minimumAge: number, property = false) {
  const unit = input.filingUnit;
  // Both forms use December 31 age. A saved launch flag cannot establish it.
  const senior = unit.adults.some(a => a.age >= minimumAge);
  const launch = senior && !!input.jurisdictionInputs.okLaunchClaims;
  const personal =
    !launch &&
    (property || unit.adults.some(outsideWorkingAgeCoverage) || !!unit.okPropertyClaim || !!unit.okSalesClaim);
  // #654 fixes the ordinary wage-only preliminary Schedule A payment independently
  // of the filed claim. Neither current award establishes a payment on 538-S line 9.
  const estimatePayment = !personal && !launch && input.federal.pass === "preliminary";
  const receipts = unit.okEitcReceived;
  // Missing nonnegative receipts give a lower bound. Only the launch senior
  // example assumes they were zero when the return could still qualify.
  const received = Math.round(decimalSum(receipts?.federal ?? 0, receipts?.oklahoma ?? 0));
  const total = (values: number[]) => Math.round(decimalSum(...values));
  // #913: 538-S line 1 excludes both §125 health salary reductions and
  // traditional deferrals. The separate 538-H wage definition is unchanged.
  const wages = input.workers.map(w =>
    property ? decimalSum(w.grossAnnualWages, -w.traditional401kReduction) : w.federalIncomeWages,
  );
  const otherLines =
    total(wages) +
    total(unit.adults.map(a => a.socialSecurityBenefits?.gross ?? 0)) +
    total(unit.adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0)) +
    total(unit.adults.map(a => a.annualQualifyingPension ?? 0)) +
    Math.round(unit.okOtherReceipts ?? 0);
  const minimumGross = otherLines + received;
  const gross = estimatePayment
    ? otherLines +
      total([Math.round(federalLines(input).earnedIncomeCredit), requiredCredit(applied, "ok-form-511-eic-election")])
    : minimumGross;
  return {
    gross,
    minimumGross,
    senior,
    launch,
    personal,
    missingEic: !estimatePayment && !launch && (receipts?.federal === undefined || receipts.oklahoma === undefined),
  };
}

export const okSales: CreditComponentDefinition = {
  order: 110,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { filingUnit: unit } = env.input;
    if (unit.okSalesClaim === "excluded") return { amount: 0 };
    const { gross, minimumGross, senior, personal, missingEic } = income(env, number(params, "senior-age", "years"));
    const raised = number(params, "gross-household-income-with-dependent-maximum", "USD/year");
    if (gross > raised) return { amount: 0 };
    // The 511 exemption alone does not establish full-year residence or a 538-S SSN.
    const fullYear = number(params, "full-year-months", "months");
    let dependents = 0;
    for (const d of claimedDependents(env.input)) {
      if (!d.eligibleSsn || d.okSalesResident === false) continue;
      // Months elsewhere do not distinguish another Oklahoma home from another state.
      if (
        !(env.input.federalCareSource === "household" && env.input.jurisdictionInputs.visitorDefaults) &&
        d.okSalesResident === undefined &&
        d.monthsInHome !== fullYear &&
        !(d.age === 0 && d.monthsInHome > 0)
      ) {
        // Only the preliminary award estimate can be below the filed minimum.
        // Keep settled estimates intact, but never require domicile to estimate
        // a claim already ruled out by the payments actually received.
        if (minimumGross > raised) return { amount: 0 };
        throw new CoverageError(
          "okSalesResident",
          "Confirm Oklahoma domicile all year or since birth for 538-S (#794)",
        );
      }
      dependents++;
    }
    if (env.input.federal.pass === "final") env.input.jurisdictionInputs.observedClaims?.add("538-S");
    const extended = dependents > 0 || senior || unit.okSalesClaim === "disability";
    const basic = number(params, "gross-household-income-maximum", "USD/year");
    // Step 3 can still depend on disability after both payments are known.
    const disabilityMatters = env.input.federal.pass === "final" && !extended && gross > basic;
    if (!unit.okSalesClaim && (personal || disabilityMatters))
      throw new CoverageError("okSalesClaim", "Confirm Oklahoma 538-S eligibility and disability (#696, #794)");
    if (!extended && gross > basic) return { amount: 0 };
    if (personal && unit.okOtherReceipts === undefined)
      throw new CoverageError("okOtherReceipts", "Include other household receipts on Oklahoma 538-S (#794)");
    if (missingEic)
      throw new CoverageError("okEitcReceived", "Enter both EIC receipts for Oklahoma 538-S, including zero (#738)");
    return { amount: (unit.adults.length + dependents) * number(params, "amount-per-exemption", "USD/year") };
  },
};

export const okProperty: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { filingUnit: unit, quantities, jurisdictionInputs } = env.input;
    if (quantities.tenure !== "owner" || unit.okPropertyClaim === "excluded") return { amount: 0 };
    const { gross, senior, launch, missingEic } = income(env, number(params, "minimum-age", "count"), true);
    const ageOnly = !unit.okPropertyClaim && jurisdictionInputs.visitorDefaults?.has("okPropertyClaim");
    if (ageOnly && !senior) return { amount: 0 };
    const eligible = unit.okPropertyClaim || ageOnly;
    if (gross > number(params, "household-income-maximum", "USD/year")) return { amount: 0 };
    if (launch && env.input.federal.pass === "final") jurisdictionInputs.observedClaims?.add("538-H");
    const paid = Math.round(amount(jurisdictionInputs.annualOwnerTax, "annualPropertyBill"));
    const excess = paid - roundProduct(gross, number(params, "income-share", "fraction"));
    if (excess <= 0) return { amount: 0 };
    const maximum = Math.min(excess, number(params, "maximum", "USD/year"));
    const missing = !launch && (!eligible || unit.okOtherReceipts === undefined || missingEic);
    if (!missing) return { amount: maximum };
    if (maximum > materiality.annualTaxUsd)
      throw new CoverageError(
        !eligible ? "okPropertyClaim" : unit.okOtherReceipts === undefined ? "okOtherReceipts" : "okEitcReceived",
        "Confirm 538-H owner support, age or disability and gross receipts including both EIC payments (#794)",
      );
    return {
      amount: jurisdictionInputs.okMaximumRefund ? maximum : 0,
      assumption: "Assume no 538-H refund within the annual tolerance.",
    };
  },
};
