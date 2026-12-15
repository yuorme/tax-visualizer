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
import {
  compatibleCareClaim,
  hasForm2441Lines,
  maximumCareEarnings,
  reportedCareCredit,
} from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { georgiaChild } from "./rules.ts";

function currentEarnings(
  env: CreditEnvironment,
  worksheet: Fields,
  count: number | undefined,
  hasClaim: boolean,
): readonly [number, number] {
  const { filingUnit: unit, workers } = env.input;
  const { lower } = careEarningsBounds(unit, workers, count ?? 1, worksheet);
  const upper = maximumCareEarnings(env, count ?? 2, worksheet, hasClaim);
  const saved = unit.paScheduleDC?.earnedIncomeLimit;
  return saved !== undefined && lower <= saved && saved <= upper ? [saved, saved] : [lower, upper];
}

function householdBasis(env: CreditEnvironment, worksheet: Fields): readonly [number, number] {
  const unit = env.input.filingUnit;
  const expenses = section21Expenses(unit, worksheet);
  if (!expenses.length) return [0, 0];
  const { expenseLimit } = careExpenseLimit(unit, expenses, worksheet);
  if (!expenseLimit) return [0, 0];
  const [lower, upper] = currentEarnings(env, worksheet, expenses.length, true);
  return [Math.min(expenseLimit, lower), Math.min(expenseLimit, upper)];
}

/** Current-year Form 2441 line 6, before the federal percentage and liability limit. */
export function expenseBasis(env: CreditEnvironment, worksheet: Fields): readonly [number, number] {
  const { input } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const cap = (one: boolean) =>
    number(worksheet, one ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year");
  if (lines.careQualifyingPersons === 0) return [0, 0];
  if (lines.careExpenseBasis !== undefined) return [lines.careExpenseBasis, lines.careExpenseBasis];
  if (!hasForm2441Lines(lines)) return householdBasis(env, worksheet);
  if (lines.careEarnedIncomeLimit === 0 || lines.careNetExpenses === 0) return [0, 0];
  const saved = compatibleCareClaim(env, worksheet);
  const count = lines.careQualifyingPersons ?? saved?.count;
  const excluded = lines.careExcludedBenefits ?? saved?.excluded;
  const payments = lines.careNetExpenses ?? saved?.net;
  const net = payments === undefined ? undefined : Math.round(payments);
  const earnings = lines.careEarnedIncomeLimit;
  const earningsEnv =
    !saved && (unit.dependentCare || unit.paScheduleDC)
      ? { ...env, input: { ...input, filingUnit: { ...unit, dependentCare: undefined, paScheduleDC: undefined } } }
      : env;
  const [earningsLow, earningsHigh] =
    earnings !== undefined
      ? [earnings, earnings]
      : currentEarnings(earningsEnv, worksheet, count, !!saved && unit.dependentCare !== undefined);
  // Part III limits the exclusion by the same filed lower earner before it reduces the line 3 ceiling.
  const maximumExcluded = excluded ?? earnings ?? Infinity;
  let low = Math.min(
    net ?? 0,
    Math.max(earningsLow, excluded ?? 0),
    Math.max(0, cap(count === undefined || count <= 1) - maximumExcluded),
  );
  let high = Math.min(net ?? Infinity, earningsHigh, Math.max(0, cap(count === 1) - (excluded ?? 0)));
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
          (env.applied.get("ga-low-income-credit-v2") ?? env.applied.get("ga-low-income-credit-v1") ?? 0) -
          (env.applied.get("ga-eligible-itemizer-v1") ?? 0),
      );
      checkClaimedCareRange(Math.min(low, room), Math.min(high, room), params);
    }
    return { amount: low };
  },
};
