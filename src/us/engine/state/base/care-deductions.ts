import type { StateTaxBase } from "../../../contracts/stages.ts";
import {
  applicableCareRate,
  careEarningsBounds,
  creditExpenseBounds,
  netCareExpense,
  section21Expenses,
} from "../../federal/care.ts";
import { type Fields, program } from "../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { hasForm2441Lines } from "../credits/form-2441-match.ts";
import { createStateCreditCalculator } from "../credits/index.ts";
import { calculateStateSchedule } from "../schedules/index.ts";
import { CoverageError, federalLines, number } from "./shared.ts";
import type { BaseRuleContext } from "./types.ts";

export type CareRange = readonly [number, number];
const fixed = (value: number): CareRange => [value, value];
const issue = "https://github.com/yuorme/tax-visualizer/issues/669";

function federalExpenseCaps(worksheet: Fields | undefined, count: number | undefined, minimumBasis: number): CareRange {
  if (!worksheet) return [0, Infinity];
  const one = number(worksheet, "expense-limit-one-person", "USD/year");
  if (count === 1) return fixed(one);
  const many = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  return count === undefined && minimumBasis <= one ? [one, many] : fixed(many);
}

/** Net payments can exceed line 6. A filed federal credit alone cannot establish the amount spent. */
export function careAmounts({ input, options }: BaseRuleContext) {
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const filed = hasForm2441Lines(lines);
  const household = input.federalCareSource === "household";
  const worksheet =
    options.federalData &&
    program(options.federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const claim = unit.dependentCare ?? unit.paScheduleDC;
  // Filed basis and tentative lines describe the current claim, including when either line is zero.
  const filedWorksheet =
    !household &&
    (lines.careExpenseBasis !== undefined || lines.careTentativeCredit !== undefined || lines.dependentCareCredit > 0);
  const useSaved = !filedWorksheet && claim;
  const exclusion =
    lines.careExcludedBenefits ?? (useSaved ? (claim.excludedDependentCareBenefits ?? 0) : filed ? undefined : 0);
  if (exclusion && options.federalData) {
    const fsa = program(options.federalData, "incomeTax", "us-federal-dependent-care-fsa-v1", unit.filingStatus);
    if (exclusion > number(fsa.params, "annual-exclusion-limit", "USD/year"))
      throw new CoverageError(
        "excludedDependentCareBenefits",
        "Enter the benefits already excluded from wages. See https://github.com/yuorme/tax-visualizer/issues/667.",
      );
  }
  const saved = worksheet ? section21Expenses(unit, worksheet) : unit.paScheduleDC?.qualifyingExpenses;
  const count = lines.careQualifyingPersons ?? (useSaved ? saved?.length : undefined);
  const net = lines.careNetExpenses ?? (saved && useSaved ? decimalSum(...saved) : undefined);
  const empty =
    lines.careQualifyingPersons === 0 ||
    (!filed && !claim) ||
    (!filed && !unit.paScheduleDC && !unit.dependentCare?.persons.length);
  const raw = unit.dependentCare?.persons.map(netCareExpense);
  const maximumEntered = !filed && raw ? Math.round(decimalSum(...raw)) : Infinity;
  let expenses: CareRange = empty ? fixed(0) : net !== undefined ? fixed(Math.round(net)) : [0, maximumEntered];
  const rate = worksheet && applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
  const inferred = rate === undefined ? [0, Infinity] : creditExpenseBounds(federal, rate);
  const basis: CareRange =
    lines.careExpenseBasis !== undefined ? fixed(lines.careExpenseBasis) : [inferred[0], inferred[1]];
  const wages = Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  let earnings: CareRange = [wages, unit.adults.length === 1 ? wages : Infinity];
  if (lines.careEarnedIncomeLimit !== undefined) earnings = fixed(lines.careEarnedIncomeLimit);
  else if (useSaved && unit.paScheduleDC?.earnedIncomeLimit !== undefined)
    earnings = fixed(unit.paScheduleDC.earnedIncomeLimit);
  // The household federal pass may stop at a guaranteed earnings floor once line 3 binds.
  // Reopen that bound at Idaho's higher ceiling, including the other spouse's annual pay.
  if (
    worksheet &&
    unit.dependentCare &&
    (household || (!filedWorksheet && lines.careEarnedIncomeLimit === undefined))
  ) {
    const limit = (n: number) => careEarningsBounds(unit, input.workers, n, worksheet);
    earnings = [limit(count ?? 1).lower, limit(count ?? 2).upper];
  }
  const receipt = household && unit.paScheduleDC?.receivedFederalCredit === false ? 0 : lines.dependentCareCredit;
  const [minCap, maxCap] = federalExpenseCaps(worksheet, count, basis[0]);
  // Line 6 is the least of net expenses, earnings and the reduced federal ceiling.
  // When expenses and earnings exceed it, only the ceiling could have set it.
  const excluded: CareRange =
    exclusion !== undefined
      ? fixed(exclusion)
      : [
          Math.min(expenses[0], earnings[0]) > basis[1] ? Math.max(0, minCap - basis[1]) : 0,
          basis[0] > 0 ? maxCap - basis[0] : Infinity,
        ];
  // When both other limits exceed line 6, only expenses could have set it.
  if (filedWorksheet && basis[1] < Math.min(earnings[0], minCap - excluded[1])) {
    expenses = [Math.max(expenses[0], basis[0]), Math.min(expenses[1], basis[1])];
  }
  const maxBasis = Math.min(basis[1], expenses[1], earnings[1], Math.max(0, maxCap - excluded[0]));
  const possibleCredit = Math.min(
    federal.taxBeforeCredits,
    lines.careTentativeCredit ?? Infinity,
    rate === undefined || !Number.isFinite(maxBasis) ? maxBasis : Math.round(decimalProduct(maxBasis, rate)),
  );
  const savedReceipt = useSaved ? unit.paScheduleDC?.receivedFederalCredit : undefined;
  const received = receipt === undefined ? savedReceipt : receipt > 0;
  const credit: CareRange =
    receipt !== undefined ? fixed(receipt) : received === false ? fixed(0) : [0, possibleCredit];
  return { expenses, excluded, count, basis, earnings, credit, received };
}

/** Only uncertain returns need both schedules and credit ledgers. Refunds and exhausted tax matter at the boundary. */
export function applyCareRange(
  context: BaseRuleContext,
  params: Fields,
  range: CareRange,
  build: (amount: number) => StateTaxBase,
) {
  const [low, high] = range;
  if (low > high)
    throw new CoverageError("dependentCare", `Reconcile the conflicting filed Form 2441 lines. See ${issue}.`);
  const base = build(low);
  if (low === high) return base;
  // No larger subtraction can reduce taxable income below zero. AZ's family credit is nonrefundable.
  const upper = Number.isFinite(high) ? high : Math.max(low, base.adjustedGrossIncome + low);
  const price = (b: StateTaxBase) => {
    const schedule = calculateStateSchedule({ ...context.input, base: b });
    if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
    const tax = createStateCreditCalculator({ federalData: context.options.federalData })({
      ...context.input,
      base: b,
      schedule: schedule.value,
    });
    if (tax.status === "incomplete") throw new CoverageError(tax.gaps[0].path, tax.gaps[0].reason);
    return tax.value.netIncomeTax;
  };
  if (Math.abs(price(base) - price(build(upper))) > number(params, "missing-facts-tolerance", "USD/year"))
    throw new CoverageError(
      "dependentCare",
      `The state deduction needs the missing Form 2441 expense, earnings, benefits or receipt lines. See ${issue}.`,
    );
  return base;
}
