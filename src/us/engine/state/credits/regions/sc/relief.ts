import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, claimedDependents, federalLines, number, requiredCredit } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";

// Both forms round each source line separately. Include Medicare and other untaxed
// receipts. A state subtraction on 511-A does not remove the original payment.
function income({ input, applied }: CreditEnvironment) {
  const unit = input.filingUnit;
  const receipts = input.federal.pass === "final" ? unit.okEitcReceived : undefined;
  const federal = receipts?.federal ?? Math.round(federalLines(input).earnedIncomeCredit);
  const state = receipts?.oklahoma ?? requiredCredit(applied, "ok-form-511-eic-election");
  const total = (values: number[]) => Math.round(decimalSum(...values));
  return (
    total(input.workers.map(w => decimalSum(w.grossAnnualWages, -w.traditional401kReduction))) +
    total(unit.adults.map(a => a.socialSecurityBenefits?.gross ?? 0)) +
    total(unit.adults.map(a => a.railroadEquivalentBenefits?.gross ?? 0)) +
    total(unit.adults.map(a => a.annualQualifyingPension ?? 0)) +
    Math.round(decimalSum(federal, state)) +
    Math.round(unit.okOtherReceipts ?? 0)
  );
}

export const okSales: CreditComponentDefinition = {
  order: 110,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { filingUnit: unit, jurisdictionInputs } = env.input;
    if (unit.okSalesClaim === "excluded") return { amount: 0 };
    const gross = income(env);
    const raised = number(params, "gross-household-income-with-dependent-maximum", "USD/year");
    if (gross > raised) return { amount: 0 };
    const dependents = claimedDependents(env.input).length;
    const senior = unit.adults.some(a => a.age >= number(params, "senior-age", "years"));
    const extended = dependents > 0 || senior || unit.okSalesClaim === "disability";
    const basic = number(params, "gross-household-income-maximum", "USD/year");
    const personal = unit.adults.some(outsideWorkingAgeCoverage) && !jurisdictionInputs.okLaunchClaims;
    if (personal && !unit.okSalesClaim && (extended || gross <= basic || unit.adults.some(a => a.legallyBlind)))
      throw new CoverageError("okSalesClaim", "Confirm Oklahoma 538-S eligibility and disability (#696, #794)");
    if (!extended && gross > basic) return { amount: 0 };
    if (personal && unit.okOtherReceipts === undefined)
      throw new CoverageError("okOtherReceipts", "Include other household receipts on Oklahoma 538-S (#794)");
    return { amount: (unit.adults.length + dependents) * number(params, "amount-per-exemption", "USD/year") };
  },
};

export const okProperty: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { filingUnit: unit, quantities, jurisdictionInputs } = env.input;
    if (quantities.tenure !== "owner" || unit.okPropertyClaim === "excluded") return { amount: 0 };
    const gross = income(env);
    if (gross > number(params, "household-income-maximum", "USD/year")) return { amount: 0 };
    const paid = Math.round(amount(jurisdictionInputs.annualOwnerTax, "annualPropertyBill"));
    const excess = paid - roundProduct(gross, number(params, "income-share", "fraction"));
    if (excess <= 0) return { amount: 0 };
    const senior = unit.adults.some(a => a.age >= number(params, "minimum-age", "count"));
    if (!unit.okPropertyClaim && !senior && !unit.adults.some(a => a.legallyBlind)) return { amount: 0 };
    if (!jurisdictionInputs.okLaunchClaims && (!unit.okPropertyClaim || unit.okOtherReceipts === undefined))
      throw new CoverageError(
        "okPropertyClaim",
        "Confirm 538-H owner support, age or disability and gross receipts (#794)",
      );
    if (!senior && !unit.okPropertyClaim) return { amount: 0 };
    return { amount: Math.min(excess, number(params, "maximum", "USD/year")) };
  },
};
