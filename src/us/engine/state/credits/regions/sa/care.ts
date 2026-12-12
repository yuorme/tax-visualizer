import {
  applicableCareRate,
  careEarningsBounds,
  careExpenseLimit,
  creditExpenseBounds,
  section21Expenses,
} from "../../../../federal/care.ts";
import { type Fields, group } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange } from "../../claimed-care.ts";
import { hasForm2441Lines, maximumCareEarnings, reportedCareCredit } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { georgiaChild } from "./rules.ts";

function householdBasis(env: CreditEnvironment, worksheet: Fields): readonly [number, number] {
  const { filingUnit: unit, workers } = env.input;
  const expenses = section21Expenses(unit, worksheet);
  if (!expenses.length) return [0, 0];
  const { expenseLimit } = careExpenseLimit(unit, expenses, worksheet);
  if (!expenseLimit) return [0, 0];
  const saved = unit.paScheduleDC?.earnedIncomeLimit;
  if (saved !== undefined) return [Math.min(saved, expenseLimit), Math.min(saved, expenseLimit)];
  const { lower, upper } = careEarningsBounds(unit, workers, expenses.length, worksheet);
  return [
    Math.min(expenseLimit, lower),
    Math.min(expenseLimit, upper, maximumCareEarnings(env, expenses.length, worksheet, true)),
  ];
}

/** Current-year Form 2441 line 6, before the federal percentage and liability limit. */
export function expenseBasis(env: CreditEnvironment, worksheet: Fields): readonly [number, number] {
  const { input } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const count = lines.careQualifyingPersons;
  const cap = (one: boolean) =>
    number(worksheet, one ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year");
  if (count === 0) return [0, 0];
  if (lines.careExpenseBasis !== undefined) return [lines.careExpenseBasis, lines.careExpenseBasis];
  if (!hasForm2441Lines(lines)) return householdBasis(env, worksheet);
  if (lines.careEarnedIncomeLimit === 0 || lines.careNetExpenses === 0) return [0, 0];
  const filedCredit = lines.careTentativeCredit !== undefined || lines.dependentCareCredit > 0;
  // Saved limits may describe a different claim. Filed credit lines already reflect its earnings and benefits.
  const saved = filedCredit ? undefined : unit.paScheduleDC;
  const excluded =
    lines.careExcludedBenefits ??
    (!filedCredit ? (unit.dependentCare ?? saved)?.excludedDependentCareBenefits : undefined);
  const net = lines.careNetExpenses === undefined ? undefined : Math.round(lines.careNetExpenses);
  const earnings = lines.careEarnedIncomeLimit ?? saved?.earnedIncomeLimit;
  const wageFloor = Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  let low =
    excluded === undefined
      ? 0
      : Math.min(net ?? 0, earnings ?? wageFloor, Math.max(0, cap(count === undefined || count === 1) - excluded));
  let high = Math.min(
    net ?? Infinity,
    earnings ?? (filedCredit ? Infinity : maximumCareEarnings(env, count ?? 2, worksheet, false)),
    Math.max(0, cap(count === 1) - (excluded ?? 0)),
  );
  // Invert the whole-dollar tentative line, allowing every basis that rounds to it.
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const [filedLow, filedHigh] = creditExpenseBounds(federal, rate);
  low = Math.max(low, filedLow);
  high = Math.min(high, filedHigh);
  if (low > high)
    throw new CoverageError(
      "dependentCare",
      "Reconcile the Form 2441 expense and credit lines. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
  return [low, high];
}

/** Both returns start with Form 2441 line 11. Positive household expenses alone do not prove receipt. */
export function matchedCare(
  env: CreditEnvironment,
  params: Fields,
  basis: "claimed" | "allowable",
): readonly [number, number] {
  const { input } = env;
  const federal = federalLines(input);
  const rate = percentage(params, "federal-credit-percent");
  const line = basis === "claimed" ? reportedCareCredit(input) : federal.additionalLines.dependentCareCredit;
  if (line !== undefined) {
    const award = roundProduct(line, rate);
    return [award, award];
  }
  if (!federal.taxBeforeCredits) return [0, 0];
  const unit = input.filingUnit;
  const worksheet = group(params["federal-worksheet"], "federal-worksheet");
  const confirmed =
    basis === "allowable" || unit.paScheduleDC?.receivedFederalCredit || input.federalCareSource === "household";
  const tentative = federal.additionalLines.careTentativeCredit;
  if (tentative !== undefined) {
    const award = roundProduct(Math.min(tentative, federal.taxBeforeCredits), rate);
    return [confirmed ? award : 0, award];
  }
  const [low, high] = expenseBasis(env, worksheet);
  const federalRate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const award = (expense: number) =>
    roundProduct(Math.min(federal.taxBeforeCredits, roundProduct(expense, federalRate)), rate);
  return [confirmed ? award(low) : 0, award(high)];
}

export const georgiaCare: CreditComponentDefinition = {
  order: 90,
  scope: "filing-unit",
  calculate(env, { params }) {
    const [low, high] = matchedCare(env, params, "claimed");
    if (low !== high) {
      const set = env.input.data.incomeTax.credits;
      const child =
        set.status === "available" && set.programs.find(p => p.program === "ga-qualifying-child-under-six-v1");
      const later = child ? georgiaChild.calculate(env, child).amount : 0;
      const room = Math.max(
        0,
        env.input.schedule.taxBeforeCredits -
          later -
          (env.applied.get("ga-low-income-credit-v1") ?? 0) -
          (env.applied.get("ga-eligible-itemizer-v1") ?? 0),
      );
      checkClaimedCareRange(Math.min(low, room), Math.min(high, room), params);
    }
    return { amount: low };
  },
};
