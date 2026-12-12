import { applicableCareRate, form2441, netCareExpense } from "../../federal/care.ts";
import { number, program } from "../../federal/parameters.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { CoverageError, federalLines } from "./shared.ts";
import type { CreditEnvironment, CreditInput } from "./types.ts";

/** A standalone return can carry a partial Form 2441 without the underlying household claim. */
export function hasForm2441Lines(lines: Record<string, number>) {
  return [
    "careQualifyingPersons",
    "careNetExpenses",
    "careExcludedBenefits",
    "careEarnedIncomeLimit",
    "careExpenseBasis",
    "careTentativeCredit",
    "dependentCareCredit",
  ].some(key => key in lines);
}

/** Receipt on a filed return takes precedence over an older saved declaration. */
export function reportedCareCredit(input: CreditInput) {
  const line = federalLines(input).additionalLines.dependentCareCredit;
  if (input.federalCareSource !== "household" && line !== undefined) return line;
  return input.filingUnit.paScheduleDC?.receivedFederalCredit === false ? 0 : line;
}

/** Largest possible current-year line 11 given the available federal lines. */
export function filedCareUpperBound({ input, federalData }: CreditEnvironment) {
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  if (lines.careQualifyingPersons === 0) return 0;
  const taxLimit = Math.min(federal.taxBeforeCredits, lines.careTentativeCredit ?? Infinity);
  const expenseLimit = Math.min(
    lines.careExpenseBasis ?? Infinity,
    Math.round(lines.careNetExpenses ?? Infinity),
    lines.careEarnedIncomeLimit ?? Infinity,
  );
  if (!taxLimit || !expenseLimit || !federalData) return Math.min(taxLimit, expenseLimit);
  const status = input.filingUnit.filingStatus;
  const params = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", status).params;
  const cap = number(
    params,
    lines.careQualifyingPersons === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
    "USD/year",
  );
  const basis = Math.min(expenseLimit, Math.max(0, cap - (lines.careExcludedBenefits ?? 0)));
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), status, params);
  return Math.min(taxLimit, roundProduct(basis, rate));
}

/** Filed federal care for a match, or the allowable credit before liability for Form 2441N. */
export function federalCareLine(
  { input, federalData }: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  issue = 693,
) {
  const federal = federalLines(input);
  const filed = federal.additionalLines[line];
  if (Number.isFinite(filed)) return filed;
  if (line === "dependentCareCredit" && !federal.taxBeforeCredits) return 0;
  const { careTentativeCredit, dependentCareCredit } = federal.additionalLines;
  if (line === "dependentCareCredit" && Number.isFinite(careTentativeCredit))
    return Math.min(careTentativeCredit, federal.taxBeforeCredits);
  const unit = input.filingUnit;
  const payments = unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses;
  // An allowed credit below the liability cap recovers the tentative line on a claimed return.
  if (
    line === "careTentativeCredit" &&
    unit.paScheduleDC?.receivedFederalCredit !== false &&
    dependentCareCredit < federal.taxBeforeCredits
  )
    return dependentCareCredit;
  if (!payments?.length && !hasForm2441Lines(federal.additionalLines)) return 0;
  if (payments?.length && !payments.some(amount => amount > 0)) return 0;
  if (payments?.length && federalData) {
    // Form 2441 uses careEarnedIncomeLimit's bounds, the lower earner and the section 129 ceiling.
    const possible = form2441(unit, input.workers, federal.adjustedGrossIncome, federal.taxBeforeCredits, federalData);
    // Form 2441N asks for the allowable amount even when the filer received no federal credit.
    if (line === "careTentativeCredit") return possible?.careTentativeCredit ?? 0;
    if (!possible?.dependentCareCredit) return 0;
  }
  throw new CoverageError(
    "dependentCare",
    `The state return needs the federal Form 2441 reference amount. See https://github.com/yuorme/tax-visualizer/issues/${issue}.`,
  );
}
