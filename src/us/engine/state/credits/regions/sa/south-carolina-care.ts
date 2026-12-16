import {
  applicableCareRate,
  careExpenseLimit,
  creditExpenseBounds,
  section21Expenses,
} from "../../../../federal/care.ts";
import { type Fields, group } from "../../../../federal/parameters.ts";
import { scCareEarnings } from "../../../base/regions/sa/south-carolina-care.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { compatibleCareClaim, hasForm2441Lines } from "../../form-2441-match.ts";
import { byStatus, CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";

import { expenseBasis } from "./care.ts";

type Range = readonly [number, number];
const fixed = (value: number): Range => [value, value];

// With partial filed lines the same lower earner limits both the expense basis
// and the exclusion reducing its ceiling. Keep both bounds even without line 6.
function scExpenseBasis(env: CreditEnvironment, worksheet: Fields): Range {
  const { input } = env;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const unit = input.filingUnit;
  const household = input.federalCareSource === "household" || !hasForm2441Lines(lines);
  if (lines.careQualifyingPersons === 0 || (!household && lines.careExpenseBasis !== undefined))
    return expenseBasis(env, worksheet);
  if (household) {
    if (!unit.dependentCare || unit.dependentCare.deemedEarningsMonths) return expenseBasis(env, worksheet);
    // A generated line 6 is not independent evidence of who claimed a shared month.
    const expenses = section21Expenses(unit, worksheet);
    const { expenseLimit } = careExpenseLimit(unit, expenses, worksheet);
    const { lower, upper } = scCareEarnings(unit, input.workers, expenses.length, worksheet);
    return [Math.min(expenseLimit, lower), Math.min(expenseLimit, upper)];
  }
  const saved = compatibleCareClaim(env, worksheet);
  const count = lines.careQualifyingPersons ?? saved?.count;
  const current = saved ? unit : { ...unit, dependentCare: undefined, paScheduleDC: undefined };
  const { lower, upper } = scCareEarnings(current, input.workers, count, worksheet);
  const limit = lines.careEarnedIncomeLimit ?? current.paScheduleDC?.earnedIncomeLimit;
  const excluded = lines.careExcludedBenefits ?? saved?.excluded;
  const { careWageAddition = 0, maxCareWageAddition = careWageAddition } = input.base.returnLines;
  // A positive addback is exactly the portion above the state exclusion limit.
  const base = input.data.incomeTax.base;
  const rule = base.status === "available" && base.programs.find(p => p.id === "sc-agi-sciad-base");
  if (!rule) throw new CoverageError("sc-agi-sciad-base", "The South Carolina exclusion limit is required.");
  const stateLimit = byStatus(rule.params, "care-exclusion-limit", unit.filingStatus);
  const minExcluded = excluded ?? (careWageAddition ? stateLimit + careWageAddition : 0);
  const maxExcluded = excluded ?? Math.min(limit ?? upper, stateLimit + maxCareWageAddition);
  const net = lines.careNetExpenses ?? saved?.net;
  const one = number(worksheet, "expense-limit-one-person", "USD/year");
  const many = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const [filedLow, filedHigh] = creditExpenseBounds(federal, rate);
  const low = Math.max(
    filedLow,
    Math.min(
      Math.round(net ?? 0),
      Math.max(limit ?? lower, minExcluded),
      (count === undefined || count <= 1 ? one : many) - maxExcluded,
    ),
  );
  const high = Math.min(
    filedHigh,
    Math.round(net ?? Infinity),
    limit ?? upper,
    Math.max(0, (count === 1 ? one : many) - minExcluded),
  );
  if (minExcluded > maxExcluded || low > high)
    throw new CoverageError(
      "dependentCare",
      "Reconcile the Form 2441 expense and credit lines. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
  return [low, high];
}

/** The SC-taxable W-2 benefit changes the lower earner on line 12, independently of federal line 6. */
function twoEarnerRange(
  env: CreditEnvironment,
  params: Fields,
  addition = env.input.base.returnLines.careWageAddition ?? 0,
): Range {
  const { input } = env;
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
    const basis = scExpenseBasis(env, group(params["federal-worksheet"], "federal-worksheet"));
    const one = federalLines(env.input).additionalLines.careQualifyingPersons === 1;
    const cap = number(params, one ? "one-person-expense-cap" : "two-or-more-person-expense-cap", "USD/year");
    const rate = percentage(params, "eligible-expense-percent");
    const low = roundProduct(Math.min(basis[0], cap), rate);
    const high = roundProduct(Math.min(basis[1], cap), rate);
    const { input } = env;
    const set = input.data.incomeTax.credits;
    const earner =
      input.filingUnit.filingStatus === "married-filing-jointly" &&
      set.status === "available" &&
      set.programs.find(p => p.program === "sc-two-wage-earner-v2");
    const eitc = env.entitlements.get("sc-capped-eitc-v2") ?? 0;
    const minAddition = input.base.returnLines.careWageAddition ?? 0;
    const maximum = input.base.returnLines.maxCareWageAddition;
    const tolerance = number(params, "missing-facts-tolerance", "USD/year");
    const roomAt = (addition: number) => {
      if (addition === minAddition) return Math.max(0, input.schedule.taxBeforeCredits - eitc);
      const base = input.base;
      const agi = base.adjustedGrossIncome + addition - minAddition;
      const schedule = calculateStateSchedule({
        ...input,
        base: {
          ...base,
          adjustedGrossIncome: agi,
          taxableIncome: Math.max(0, agi - base.deduction - base.exemptions - base.federalTaxSubtraction),
        },
      });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      return Math.max(0, schedule.value.taxBeforeCredits - eitc);
    };
    const wageRange = (addition: number) => (earner ? twoEarnerRange(env, earner.params, addition) : fixed(0));
    let lowestTax = Infinity;
    let highestTax = -Infinity;
    const inspect = (lo: number, hi: number, loRoom: number, hiRoom: number) => {
      const loWages = wageRange(lo);
      const hiWages = lo === hi ? loWages : wageRange(hi);
      lowestTax = Math.min(lowestTax, Math.max(0, loRoom - high - loWages[1]), Math.max(0, hiRoom - high - hiWages[1]));
      highestTax = Math.max(highestTax, Math.max(0, loRoom - low - loWages[0]), Math.max(0, hiRoom - low - hiWages[0]));
      // On any flat tax-table step, wage credit monotonicity places both extrema at the endpoints.
      if (highestTax - lowestTax > tolerance || loRoom === hiRoom || lo + 1 >= hi) return;
      const mid = Math.floor((lo + hi) / 2);
      const midRoom = roomAt(mid);
      inspect(lo, mid, loRoom, midRoom);
      if (highestTax - lowestTax <= tolerance) inspect(mid, hi, midRoom, hiRoom);
    };
    const startRoom = roomAt(minAddition);
    inspect(minAddition, maximum ?? minAddition, startRoom, maximum === undefined ? startRoom : roomAt(maximum));
    if (highestTax - lowestTax > tolerance) {
      if (maximum !== undefined)
        throw new CoverageError(
          "excludedDependentCareBenefits",
          "Enter the excluded benefits from Form 2441 Part III. See https://github.com/yuorme/tax-visualizer/issues/669.",
        );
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
