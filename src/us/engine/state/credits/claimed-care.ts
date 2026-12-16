import {
  applicableCareRate,
  careEarningsBounds,
  form2441,
  netCareExpense,
  section21Expenses,
} from "../../federal/care.ts";
import { type Fields, program } from "../../federal/parameters.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { hasForm2441Lines, maximumCareEarnings, reportedCareCredit } from "./form-2441-match.ts";
import { CoverageError, federalLines, number } from "./shared.ts";
import type { CreditEnvironment } from "./types.ts";

/** Schedule 3 line 2, or its possible range if a standalone caller supplied only part of Form 2441. */
export function claimedCareRange(env: CreditEnvironment, stateParams: Fields): readonly [number, number] {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const claimed = reportedCareCredit(input);
  if (claimed !== undefined) return [claimed, claimed];
  if (!federal.taxBeforeCredits) return [0, 0];

  const worksheet = stateParams["federal-worksheet"];
  const standaloneParams = typeof worksheet === "object" && "fields" in worksheet ? worksheet.fields : undefined;
  const p = federalData
    ? program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params
    : standaloneParams;
  if (hasForm2441Lines(lines)) return [0, partialCareMaximum(env, p)];

  const saved = p
    ? section21Expenses(unit, p)
    : (unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses ?? []);
  // Even an ineligible child's unsorted payments prevent form2441 from taking the exact-claim path.
  if (!unit.dependentCare && unit.dependents.some(d => d.dcChildCare?.payments?.some(pay => pay.amountPaid > 0))) {
    // Old DC records do not establish incapacity. Age alone cannot exclude the recipient.
    const extra = unit.dependents.flatMap(child => {
      if (child.providedOverHalfOwnSupport) return [];
      if (p && child.age > 0 && child.monthsInHome <= number(p, "ordinary-half-year-months", "months")) return [];
      const total = decimalSum(...(child.dcChildCare?.payments ?? []).map(payment => payment.amountPaid));
      return total > 0 ? [total] : [];
    });
    const upper = partialCareMaximum(env, p, [...saved, ...extra]);
    if (!p || !unit.paScheduleDC?.receivedFederalCredit) return [0, upper];
    const earnings =
      unit.paScheduleDC.earnedIncomeLimit ?? careEarningsBounds(unit, input.workers, saved.length, p).lower;
    return [partialCareMaximum(env, p, saved, earnings), upper];
  }
  if (!saved.some(amount => amount > 0)) return [0, 0];
  if (federalData) {
    const form = form2441(
      unit,
      input.workers,
      federal.adjustedGrossIncome,
      federal.taxBeforeCredits,
      federalData,
      saved,
    );
    const award = form?.dependentCareCredit ?? 0;
    return [award, award];
  }
  return [0, partialCareMaximum(env, p, saved)];
}

/**
 * A tentative credit or expense basis cannot establish line 11. Filed recipients may be absent from a saved list,
 * so only a claim without Form 2441 lines bounds line 2: at most its recipients and payments can qualify.
 */
function partialCareMaximum(
  env: CreditEnvironment,
  p: Fields | undefined,
  claim?: readonly number[],
  earningsLimit?: number,
) {
  const { input } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const { careExpenseBasis, careEarnedIncomeLimit } = lines;
  const count = lines.careQualifyingPersons ?? claim?.length;
  const careNetExpenses = lines.careNetExpenses ?? (claim && decimalSum(...claim));
  if ([count, careExpenseBasis, careEarnedIncomeLimit, careNetExpenses].includes(0)) return 0;
  const savedEarnings = careEarnedIncomeLimit ?? unit.paScheduleDC?.earnedIncomeLimit ?? earningsLimit;
  const awardLimit = Math.min(federal.taxBeforeCredits, lines.careTentativeCredit ?? Infinity);
  const expenseLimit = Math.min(careExpenseBasis ?? Infinity, Math.round(careNetExpenses ?? Infinity));
  if (!awardLimit || savedEarnings === 0) return 0;

  // A partial filed claim may omit an incapable spouse. Only declared months limit that possibility.
  const completeClaim = claim !== undefined && unit.dependentCare !== undefined;
  const earnings = savedEarnings ?? maximumCareEarnings(env, count ?? 2, p, completeClaim);
  const basis = Math.min(expenseLimit, earnings);
  if (!p || !basis) return Math.min(awardLimit, basis);

  const cap = number(p, count === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year");
  const excluded =
    lines.careExcludedBenefits ??
    unit.dependentCare?.excludedDependentCareBenefits ??
    unit.paScheduleDC?.excludedDependentCareBenefits ??
    0;
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, p);
  return Math.min(awardLimit, roundProduct(Math.min(basis, Math.max(0, cap - excluded)), rate));
}

/** Compare final household offsets, including competing credits and remaining state liability. */
export function checkClaimedCareRange(minimum: number, maximum: number, params: Fields) {
  if (maximum - minimum > number(params, "missing-facts-tolerance", "USD/year"))
    throw new CoverageError(
      "dependentCare",
      "Enter the credit claimed on federal Schedule 3, line 2. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
}
