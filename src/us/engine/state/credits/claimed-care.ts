import { applicableCareRate, form2441, netCareExpense } from "../../federal/care.ts";
import { type Fields, program } from "../../federal/parameters.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "./form-2441-match.ts";
import { CoverageError, federalLines, number } from "./shared.ts";
import type { CreditEnvironment } from "./types.ts";

/** Schedule 3 line 2, or its possible range if a standalone caller supplied only part of Form 2441. */
export function claimedCareRange(env: CreditEnvironment): readonly [number, number] {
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
  }
  // A tentative credit or expense basis cannot establish receipt. A named list can omit filed recipients.
  const { careQualifyingPersons: count, careExpenseBasis, careEarnedIncomeLimit, careNetExpenses } = lines;
  if ([count, careExpenseBasis, careEarnedIncomeLimit, careNetExpenses].includes(0)) return [0, 0];
  let maximum = Math.min(
    federal.taxBeforeCredits,
    lines.careTentativeCredit ?? Infinity,
    careExpenseBasis ?? Infinity,
    Math.round(careNetExpenses ?? Infinity),
    careEarnedIncomeLimit ?? Infinity,
  );
  if (federalData && maximum) {
    const p = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
    const cap = number(p, count === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year");
    const excluded =
      lines.careExcludedBenefits ??
      unit.dependentCare?.excludedDependentCareBenefits ??
      unit.paScheduleDC?.excludedDependentCareBenefits ??
      0;
    const earnings = unit.adults.length === 1 ? Math.round(input.workers[0].federalIncomeWages) : Infinity;
    const basis = Math.min(
      Math.max(0, cap - excluded),
      careExpenseBasis ?? Infinity,
      careEarnedIncomeLimit ?? earnings,
      Math.round(careNetExpenses ?? Infinity),
    );
    maximum = Math.min(
      maximum,
      roundProduct(basis, applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, p)),
    );
  }
  return [0, maximum];
}

/** Compare final household offsets, including competing credits and remaining state liability. */
export function checkClaimedCareRange(minimum: number, maximum: number, params: Fields) {
  if (maximum - minimum > number(params, "missing-facts-tolerance", "USD/year"))
    throw new CoverageError(
      "dependentCare",
      "Enter the credit claimed on federal Schedule 3, line 2. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
}
