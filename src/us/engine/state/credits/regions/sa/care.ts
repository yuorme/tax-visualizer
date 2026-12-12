import {
  applicableCareRate,
  careEarningsBounds,
  careExpenseLimit,
  section21Expenses,
} from "../../../../federal/care.ts";
import { type Fields, group } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange, partialCareMaximum } from "../../claimed-care.ts";
import { hasForm2441Lines, maximumCareEarnings, reportedCareCredit } from "../../form-2441-match.ts";
import { federalLines, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { georgiaChild } from "./rules.ts";

export function householdBasis(env: CreditEnvironment, worksheet: Fields): readonly [number, number] {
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
  if (hasForm2441Lines(federal.additionalLines)) {
    return [0, roundProduct(partialCareMaximum(env, params), rate)];
  }
  const unit = input.filingUnit;
  if (!unit.dependentCare?.persons.length && !unit.paScheduleDC) return [0, 0];
  const worksheet = group(params["federal-worksheet"], "federal-worksheet");
  const [low, high] = householdBasis(env, worksheet);
  const federalRate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const award = (expense: number) =>
    roundProduct(Math.min(federal.taxBeforeCredits, roundProduct(expense, federalRate)), rate);
  const confirmed =
    basis === "allowable" || unit.paScheduleDC?.receivedFederalCredit || input.federalCareSource === "household";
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
