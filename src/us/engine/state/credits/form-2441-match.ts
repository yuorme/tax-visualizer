import { form2441, netCareExpense } from "../../federal/care.ts";
import { CoverageError, federalLines } from "./shared.ts";
import type { CreditEnvironment } from "./types.ts";

/** Filed federal care for a match, or the allowable credit before liability for Form 2441N. */
export function federalCareLine(
  { input, federalData }: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
) {
  const federal = federalLines(input);
  const filed = federal.additionalLines[line];
  if (Number.isFinite(filed)) return filed;
  if (line === "dependentCareCredit" && !federal.taxBeforeCredits) return 0;
  const { careTentativeCredit, dependentCareCredit } = federal.additionalLines;
  if (line === "dependentCareCredit" && Number.isFinite(careTentativeCredit))
    return Math.min(careTentativeCredit, federal.taxBeforeCredits);
  if (line === "careTentativeCredit" && !federalData && dependentCareCredit < federal.taxBeforeCredits)
    return dependentCareCredit;
  const unit = input.filingUnit;
  const payments = unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses ?? [];
  if (!payments.some(amount => amount > 0)) return 0;
  if (federalData) {
    // Form 2441 uses careEarnedIncomeLimit's bounds, the lower earner and the section 129 ceiling.
    const possible = form2441(unit, input.workers, federal.adjustedGrossIncome, federal.taxBeforeCredits, federalData);
    // Form 2441N asks for the allowable amount even when the filer received no federal credit.
    if (line === "careTentativeCredit") return possible?.careTentativeCredit ?? 0;
    if (!possible?.dependentCareCredit) return 0;
  }
  throw new CoverageError(
    "dependentCare",
    "The state return needs the federal Form 2441 reference amount. See https://github.com/yuorme/tax-visualizer/issues/693.",
  );
}
