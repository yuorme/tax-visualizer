import { applicableCareRate } from "../../../../federal/care.ts";
import { type Fields, group } from "../../../../federal/parameters.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines, maximumCareEarnings } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";

import { householdBasis } from "./care.ts";

type Range = readonly [number, number];
const fixed = (value: number): Range => [value, value];

/** Line 11 uses the federal expense before Form 2441's percentage and federal liability limit. */
function expenseBasis(env: CreditEnvironment, params: Fields): Range {
  const { input } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const count = lines.careQualifyingPersons;
  const cap = (one: boolean) =>
    number(params, one ? "one-person-expense-cap" : "two-or-more-person-expense-cap", "USD/year");
  if (count === 0) return fixed(0);
  if (lines.careExpenseBasis !== undefined) return fixed(Math.min(lines.careExpenseBasis, cap(count === 1)));
  const worksheet = group(params["federal-worksheet"], "federal-worksheet");
  if (!hasForm2441Lines(lines)) return householdBasis(env, worksheet);
  if (lines.careEarnedIncomeLimit === 0 || lines.careNetExpenses === 0) return fixed(0);
  const excluded =
    lines.careExcludedBenefits ?? (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  const net = lines.careNetExpenses === undefined ? undefined : Math.round(lines.careNetExpenses);
  const earnings = lines.careEarnedIncomeLimit ?? unit.paScheduleDC?.earnedIncomeLimit;
  const wageFloor = Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  let low =
    excluded === undefined
      ? 0
      : Math.min(net ?? 0, earnings ?? wageFloor, Math.max(0, cap(count === undefined || count === 1) - excluded));
  let high = Math.min(
    net ?? Infinity,
    earnings ?? maximumCareEarnings(env, count ?? 2, worksheet, false),
    Math.max(0, cap(count === 1) - (excluded ?? 0)),
  );
  // Invert the whole-dollar tentative line, allowing every basis that rounds to it.
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const tentative = lines.careTentativeCredit;
  const minimumCredit = tentative ?? lines.dependentCareCredit ?? 0;
  const percent = Math.round(rate * 100);
  low = Math.max(low, Math.ceil((minimumCredit * 100 - 50) / percent));
  if (tentative !== undefined) high = Math.min(high, Math.ceil((tentative * 100 + 50) / percent) - 1);
  if (low > high)
    throw new CoverageError(
      "dependentCare",
      "Reconcile the Form 2441 expense and credit lines. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
  return [low, high];
}

/** The SC-taxable W-2 benefit changes the lower earner on line 12, independently of federal line 6. */
function twoEarnerRange(env: CreditEnvironment, params: Fields): Range {
  const { input } = env;
  const addition = input.base.returnLines.careWageAddition ?? 0;
  const [firstWorker, secondWorker] = input.workers;
  const ordered =
    firstWorker.workerId === input.filingUnit.adults[0].id ? [firstWorker, secondWorker] : [secondWorker, firstWorker];
  const [firstWages, secondWages] = ordered.map(w => w.federalIncomeWages);
  const credit = (first: number) =>
    Math.min(
      number(params, "credit-cap", "USD/year"),
      roundShare(
        Math.min(
          number(params, "lower-spouse-income-cap", "USD/year"),
          Math.round(firstWages + first),
          Math.round(secondWages + addition - first),
        ),
        number(params, "lower-spouse-income-percent", "percent"),
        100,
      ),
    );
  const first = input.filingUnit.scFirstSpouseCareWageAddition;
  if (!addition) return fixed(credit(0));
  if (first !== undefined) {
    if (first > addition)
      throw new CoverageError(
        "scFirstSpouseCareWageAddition",
        "The employee's share exceeds the South Carolina care wage addition.",
      );
    return fixed(credit(first));
  }
  const equal = Math.max(0, Math.min(addition, (secondWages + addition - firstWages) / 2));
  return [Math.min(credit(0), credit(addition)), Math.max(credit(Math.floor(equal)), credit(Math.ceil(equal)))];
}

export const southCarolinaCare: CreditComponentDefinition = {
  order: 20,
  scope: "filing-unit",
  calculate(env, { params }) {
    const basis = expenseBasis(env, params);
    const rate = percentage(params, "eligible-expense-percent");
    const low = roundProduct(basis[0], rate);
    const high = roundProduct(basis[1], rate);
    const { input } = env;
    const set = input.data.incomeTax.credits;
    const earner =
      input.filingUnit.filingStatus === "married-filing-jointly" &&
      set.status === "available" &&
      set.programs.find(p => p.program === "sc-two-wage-earner-v2");
    const wages = earner ? twoEarnerRange(env, earner.params) : fixed(0);
    const room = Math.max(0, input.schedule.taxBeforeCredits - (env.applied.get("sc-capped-eitc-v2") ?? 0));
    if (
      Math.min(high + wages[1], room) - Math.min(low + wages[0], room) >
      number(params, "missing-facts-tolerance", "USD/year")
    ) {
      const needsBasis = low !== high;
      throw new CoverageError(
        needsBasis ? "dependentCare" : "scFirstSpouseCareWageAddition",
        (needsBasis
          ? "Enter federal Form 2441 line 6."
          : "Allocate the South Carolina taxable care benefits between the two W-2s.") +
          " See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
    }
    return { amount: low };
  },
};

export const southCarolinaEarnersWithCare: CreditComponentDefinition = {
  order: 30,
  scope: "filing-unit",
  calculate: (env, { params }) => ({ amount: twoEarnerRange(env, params)[0] }),
};
