import {
  applicableCareRate,
  careEarnings,
  careEarningsBounds,
  creditExpenseBounds,
  section21Expenses,
} from "../../../../federal/care.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { hasForm2441Lines } from "../../../credits/form-2441-match.ts";
import { byStatus, CoverageError, federalLines, group, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

/** Largest earned-income limit attainable on Form 2441 Part III given available household facts. */
function maxCareEarnings(
  unit: BaseRuleContext["input"]["filingUnit"],
  workers: BaseRuleContext["input"]["workers"],
  count: number | undefined,
  worksheet: Fields,
) {
  const care = unit.dependentCare;
  const months = care?.deemedEarningsMonths;
  if (unit.adults.length === 1 || months?.length === 0)
    return Math.round(Math.min(...workers.map(w => careEarnings(unit, w))));
  if (months) return careEarningsBounds(unit, workers, count ?? 2, worksheet).upper;
  const floor = number(
    group(worksheet["deemed-earned-income-monthly-minimum"], "deemed-earned-income-monthly-minimum"),
    count === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  const limits = workers.map(w => {
    const pay = careEarnings(unit, w);
    const eligible =
      !care ||
      unit.adults.find(a => a.id === w.workerId)?.careFullTimeStudent !== false ||
      care.persons.some(p => p.personId === w.workerId && p.incapableOfSelfCare && p.residenceTestMet !== false);
    return (n: number) =>
      Math.round(eligible ? decimalSum(pay, n * floor, -(n === 12 ? Math.min(pay, floor) : 0)) : pay);
  });
  return Math.max(...Array.from({ length: 13 }, (_, n) => Math.min(limits[0](n), limits[1](12 - n))));
}

// A missing student flag leaves the upper bound open. Only documented months or
// affirmative eligibility can raise the minimum above actual earnings.
export function scCareEarnings(
  unit: BaseRuleContext["input"]["filingUnit"],
  workers: BaseRuleContext["input"]["workers"],
  count: number | undefined,
  worksheet: Fields,
) {
  const { lower } = careEarningsBounds(unit, workers, count ?? 1, worksheet);
  return { lower, upper: maxCareEarnings(unit, workers, count, worksheet) };
}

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
  const payments = section21Expenses(unit, worksheet);
  const savedNet = decimalSum(...payments);
  const matches =
    payments.length > 0 &&
    Math.round(savedNet) >= lowBasis &&
    (lines.careQualifyingPersons === undefined || lines.careQualifyingPersons === payments.length) &&
    (lines.careNetExpenses === undefined || lines.careNetExpenses === savedNet);
  const count = lines.careQualifyingPersons ?? (matches ? payments.length : undefined);
  const one = number(worksheet, "expense-limit-one-person", "USD/year");
  const many = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  const lowCap = (count === undefined || count === 1) && lowBasis <= one ? one : many;
  const highCap = count === 1 ? one : many;
  const net = Math.round(lines.careNetExpenses ?? (matches ? savedNet : 0));
  const bounds = scCareEarnings(unit, input.workers, count, worksheet);
  const legacy = unit.paScheduleDC;
  const limit = legacy?.earnedIncomeLimit;
  // A saved limit must still explain the filed basis and agree with the current claim.
  const compatible =
    matches && limit !== undefined && limit >= Math.max(lowBasis, bounds.lower, saved ?? 0) && limit <= bounds.upper;
  const known = lines.careEarnedIncomeLimit ?? (compatible ? limit : undefined);
  const earnings = known ?? bounds.lower;
  const maxEarnings = known ?? bounds.upper;
  // If neither expenses nor earnings could have limited line 6, the reduced ceiling must have bound.
  const low = net > highBasis && earnings > highBasis ? Math.max(0, lowCap - highBasis) : 0;
  const high = Math.min(
    byStatus(program.params, "federal-care-exclusion-limit", unit.filingStatus),
    maxEarnings,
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
