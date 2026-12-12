import { applicableCareRate, creditExpenseBounds } from "../../../../federal/care.ts";
import { hasForm2441Lines } from "../../../credits/form-2441-match.ts";
import { byStatus, CoverageError, federalLines, group, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

/** Part III reduces the federal expense ceiling dollar for dollar by excluded benefits. */
export function careWageAdditions({ input, program }: BaseRuleContext): readonly [number, number] {
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const stateLimit = byStatus(program.params, "care-exclusion-limit", unit.filingStatus);
  const addition = (benefits: number) => Math.max(0, benefits - stateLimit);
  const saved = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  const excluded = lines.careExcludedBenefits;
  if (excluded !== undefined) return [addition(excluded), addition(excluded)];
  if (!hasForm2441Lines(lines)) return [addition(saved ?? 0), addition(saved ?? 0)];

  const credits = input.data.incomeTax.credits;
  const care = credits.status === "available" && credits.programs.find(p => p.program === "sc-dependent-care-v2");
  if (!care) throw new CoverageError("sc-dependent-care-v2", "The Form 2441 worksheet parameters are required.");
  const worksheet = group(care.params["federal-worksheet"], "federal-worksheet");
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const [creditLow, creditHigh] = creditExpenseBounds(federal, rate);
  const lowBasis = lines.careExpenseBasis ?? creditLow;
  const highBasis = lines.careExpenseBasis ?? creditHigh;
  const count = lines.careQualifyingPersons;
  const one = number(worksheet, "expense-limit-one-person", "USD/year");
  const many = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  const lowCap = (count === undefined || count === 1) && lowBasis <= one ? one : many;
  const highCap = count === 1 ? one : many;
  const net = Math.round(lines.careNetExpenses ?? 0);
  const earnings = lines.careEarnedIncomeLimit ?? Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  // If neither expenses nor earnings could have limited line 6, the reduced ceiling must have bound.
  const low = net > highBasis && earnings > highBasis ? Math.max(0, lowCap - highBasis) : 0;
  const high = Math.min(
    byStatus(program.params, "federal-care-exclusion-limit", unit.filingStatus),
    lines.careEarnedIncomeLimit ?? Infinity,
    lowBasis > 0 ? highCap - lowBasis : Infinity,
  );
  if (low > high)
    throw new CoverageError(
      "dependentCare",
      "Reconcile the filed Form 2441 lines. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
  if (saved !== undefined && saved >= low && saved <= high) return [addition(saved), addition(saved)];
  const first = unit.scFirstSpouseCareWageAddition ?? 0;
  if (first > addition(high))
    throw new CoverageError(
      "scFirstSpouseCareWageAddition",
      "The employee’s share exceeds the possible South Carolina wage addition.",
    );
  return [Math.max(first, addition(low)), addition(high)];
}
