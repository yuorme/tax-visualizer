import { applicableCareRate, form2441, netCareExpense } from "../../federal/care.ts";
import { type Fields, program } from "../../federal/parameters.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { hasForm2441Lines, maximumCareEarnings } from "./form-2441-match.ts";
import { CoverageError, federalLines, number } from "./shared.ts";
import type { CreditEnvironment } from "./types.ts";

/** Schedule 3 line 2, or its possible range if a standalone caller supplied only part of Form 2441. */
export function claimedCareRange(env: CreditEnvironment, stateParams: Fields): readonly [number, number] {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  if (unit.paScheduleDC?.receivedFederalCredit === false) return [0, 0];
  const claimed = lines.dependentCareCredit;
  if (claimed !== undefined) return [claimed, claimed];
  if (!federal.taxBeforeCredits) return [0, 0];

  if (!hasForm2441Lines(lines)) {
    const expenses = unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses;
    if (!expenses?.some(amount => amount > 0)) return [0, 0];
    if (federalData) {
      const form = form2441(unit, input.workers, federal.adjustedGrossIncome, federal.taxBeforeCredits, federalData);
      const award = form?.dependentCareCredit ?? 0;
      return [award, award];
    }
    // Form 2441 asks which saved DC payments were work-related before a legacy claim can be complete.
    const unsorted =
      !unit.dependentCare && unit.dependents.some(d => d.dcChildCare?.payments?.some(p => p.amountPaid > 0));
    return [0, partialCareMaximum(env, stateParams, unsorted ? undefined : expenses)];
  }
  return [0, partialCareMaximum(env, stateParams)];
}

/**
 * A tentative credit or expense basis cannot establish line 11. Filed recipients may be absent from a saved list,
 * so only a claim without Form 2441 lines bounds line 2: at most its recipients and payments can qualify.
 */
export function partialCareMaximum(env: CreditEnvironment, stateParams: Fields, claim?: readonly number[]) {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const { careExpenseBasis, careEarnedIncomeLimit } = lines;
  const count = lines.careQualifyingPersons ?? claim?.length;
  const careNetExpenses = lines.careNetExpenses ?? (claim && decimalSum(...claim));
  if ([count, careExpenseBasis, careEarnedIncomeLimit, careNetExpenses].includes(0)) return 0;
  const savedEarnings = careEarnedIncomeLimit ?? unit.paScheduleDC?.earnedIncomeLimit;
  const awardLimit = Math.min(federal.taxBeforeCredits, lines.careTentativeCredit ?? Infinity);
  const expenseLimit = Math.min(careExpenseBasis ?? Infinity, Math.round(careNetExpenses ?? Infinity));
  if (!awardLimit || savedEarnings === 0) return 0;

  const worksheet = stateParams["federal-worksheet"];
  const standaloneParams = typeof worksheet === "object" && "fields" in worksheet ? worksheet.fields : undefined;
  const p = federalData
    ? program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params
    : standaloneParams;
  // A partial filed claim may omit an incapable spouse. Only declared months limit that possibility.
  const earnings = savedEarnings ?? maximumCareEarnings(env, count ?? 2, p, false);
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
