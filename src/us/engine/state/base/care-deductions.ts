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

/** Net payments can exceed line 6. A filed federal credit alone cannot establish the amount spent. */
export function careAmounts({ input, options }: BaseRuleContext) {
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const filed = hasForm2441Lines(lines);
  const household = "federalCareSource" in input && input.federalCareSource === "household";
  const worksheet =
    options.federalData &&
    program(options.federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const claim = unit.dependentCare ?? unit.paScheduleDC;
  const exclusion = lines.careExcludedBenefits ?? claim?.excludedDependentCareBenefits;
  if (exclusion && options.federalData) {
    const fsa = program(options.federalData, "incomeTax", "us-federal-dependent-care-fsa-v1", unit.filingStatus);
    if (exclusion > number(fsa.params, "annual-exclusion-limit", "USD/year"))
      throw new CoverageError(
        "excludedDependentCareBenefits",
        "Enter the benefits already excluded from wages. See https://github.com/yuorme/tax-visualizer/issues/667.",
      );
  }
  const saved = worksheet ? section21Expenses(unit, worksheet) : unit.paScheduleDC?.qualifyingExpenses;
  // A partial filed worksheet can describe different recipients from an older saved claim.
  const filedAward =
    !household && (lines.dependentCareCredit > 0 || lines.careTentativeCredit > 0 || lines.careExpenseBasis > 0);
  const useSaved = !filedAward && claim;
  const count = lines.careQualifyingPersons ?? (useSaved ? saved?.length : undefined);
  const net = lines.careNetExpenses ?? (saved && useSaved ? decimalSum(...saved) : undefined);
  const empty =
    lines.careQualifyingPersons === 0 ||
    (!filed && !claim) ||
    (!filed && !unit.paScheduleDC && !unit.dependentCare?.persons.length);
  const raw = unit.dependentCare?.persons.map(netCareExpense);
  const maximumEntered = !filed && raw ? Math.round(decimalSum(...raw)) : Infinity;
  const expenses: CareRange = empty ? fixed(0) : net !== undefined ? fixed(Math.round(net)) : [0, maximumEntered];
  const excluded =
    lines.careExcludedBenefits ?? (useSaved ? (claim.excludedDependentCareBenefits ?? 0) : filed ? undefined : 0);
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
    (!filedAward || household || unit.dependentCare.deemedEarningsMonths === undefined)
  ) {
    const limit = (n: number) => careEarningsBounds(unit, input.workers, n, worksheet);
    const low = limit(count ?? 1).lower;
    const high = limit(count ?? 2).upper;
    if (
      household ||
      (!filedAward && lines.careEarnedIncomeLimit === undefined) ||
      (lines.careEarnedIncomeLimit === low && lines.careExpenseBasis <= low && high > low)
    )
      earnings = [low, high];
  }
  const receipt = household && unit.paScheduleDC?.receivedFederalCredit === false ? 0 : lines.dependentCareCredit;
  const excludedLow = excluded ?? 0;
  const federalCap = worksheet
    ? number(worksheet, count === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year")
    : Infinity;
  const maxBasis = Math.min(basis[1], expenses[1], earnings[1], Math.max(0, federalCap - excludedLow));
  const possibleCredit = Math.min(
    federal.taxBeforeCredits,
    lines.careTentativeCredit ?? Infinity,
    rate === undefined || !Number.isFinite(maxBasis) ? maxBasis : Math.round(decimalProduct(maxBasis, rate)),
  );
  // Without an origin marker, the same lines can be a computed estimate or a filed award.
  // An incompatible saved expense total proves the supplied return came from a different claim.
  const ambiguousReceipt =
    !household &&
    receipt > 0 &&
    unit.paScheduleDC?.receivedFederalCredit === false &&
    (lines.careNetExpenses === undefined ||
      lines.careNetExpenses === decimalSum(...unit.paScheduleDC.qualifyingExpenses));
  const received = ambiguousReceipt
    ? undefined
    : receipt === undefined
      ? unit.paScheduleDC?.receivedFederalCredit
      : receipt > 0;
  const credit: CareRange = ambiguousReceipt
    ? [0, receipt]
    : receipt !== undefined
      ? fixed(receipt)
      : received === false
        ? fixed(0)
        : [0, possibleCredit];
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
