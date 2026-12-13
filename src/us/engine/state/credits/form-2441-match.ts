import {
  applicableCareRate,
  careEarningsBounds,
  form2441,
  netCareExpense,
  section21Expenses,
} from "../../federal/care.ts";
import { type Fields, group, number, program } from "../../federal/parameters.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { CoverageError, federalLines } from "./shared.ts";
import type { CreditEnvironment, CreditInput } from "./types.ts";

/** A standalone return can carry a partial Form 2441 without the underlying household claim. */
export function hasForm2441Lines(lines: Record<string, number>) {
  return [
    "careQualifyingPersons",
    "careNetExpenses",
    "careExcludedBenefits",
    "careEarnedIncomeLimit",
    "careExpenseBasis",
    "careTentativeCredit",
    "dependentCareCredit",
  ].some(key => key in lines);
}

/** A partial filed return can reuse a saved claim only while its worksheet facts still agree. */
export function compatibleCareClaim(env: CreditEnvironment, worksheet: Fields) {
  const { input } = env;
  const unit = input.filingUnit;
  const claim = unit.dependentCare ?? unit.paScheduleDC;
  if (!claim) return;
  const lines = federalLines(input).additionalLines;
  const filed = input.federalCareSource !== "household" && hasForm2441Lines(lines);
  if (
    filed &&
    (lines.careExpenseBasis !== undefined || lines.careTentativeCredit !== undefined || lines.dependentCareCredit > 0)
  )
    return;
  const payments = section21Expenses(unit, worksheet);
  const count = payments.length;
  const net = decimalSum(...payments);
  const excluded = claim.excludedDependentCareBenefits;
  if (filed) {
    if (
      (lines.careNetExpenses !== undefined && lines.careNetExpenses !== net) ||
      (lines.careQualifyingPersons !== undefined && lines.careQualifyingPersons !== count) ||
      (lines.careExcludedBenefits !== undefined && lines.careExcludedBenefits !== (excluded ?? 0))
    )
      return;
    const earned = lines.careEarnedIncomeLimit;
    const savedEarned = unit.paScheduleDC?.earnedIncomeLimit;
    if (earned !== undefined && savedEarned !== undefined && earned !== savedEarned) return;
    const limit = earned ?? savedEarned;
    if (limit !== undefined && (excluded ?? 0) > limit) return;
    if (limit !== undefined || excluded) {
      const { lower } = careEarningsBounds(unit, input.workers, count, worksheet);
      const upper = maximumCareEarnings(env, count, worksheet, unit.dependentCare !== undefined);
      if ((limit !== undefined && limit < lower) || Math.max(limit ?? 0, excluded ?? 0) > upper) return;
    }
  }
  return { net, count, excluded };
}

/** Receipt on a filed return takes precedence over an older saved declaration. */
export function reportedCareCredit(input: CreditInput) {
  const line = federalLines(input).additionalLines.dependentCareCredit;
  if (input.federalCareSource !== "household" && line !== undefined) return line;
  return input.filingUnit.paScheduleDC?.receivedFederalCredit === false ? 0 : line;
}

/** Largest possible current-year line 11 given the available federal lines. */
export function filedCareUpperBound({ input, federalData }: CreditEnvironment) {
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  if (lines.careQualifyingPersons === 0) return 0;
  const taxLimit = Math.min(federal.taxBeforeCredits, lines.careTentativeCredit ?? Infinity);
  const expenseLimit = Math.min(
    lines.careExpenseBasis ?? Infinity,
    Math.round(lines.careNetExpenses ?? Infinity),
    lines.careEarnedIncomeLimit ?? Infinity,
  );
  if (!taxLimit || !expenseLimit || !federalData) return Math.min(taxLimit, expenseLimit);
  const status = input.filingUnit.filingStatus;
  const params = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", status).params;
  const cap = number(
    params,
    lines.careQualifyingPersons === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
    "USD/year",
  );
  const basis = Math.min(expenseLimit, Math.max(0, cap - (lines.careExcludedBenefits ?? 0)));
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), status, params);
  return Math.min(taxLimit, roundProduct(basis, rate));
}

/** Filed federal care for a match, or the allowable credit before liability for Form 2441N. */
export function federalCareLine(
  { input, federalData }: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  issue = 693,
) {
  const federal = federalLines(input);
  const filed = federal.additionalLines[line];
  if (Number.isFinite(filed)) return filed;
  if (line === "dependentCareCredit" && !federal.taxBeforeCredits) return 0;
  const { careTentativeCredit, dependentCareCredit } = federal.additionalLines;
  if (line === "dependentCareCredit" && Number.isFinite(careTentativeCredit))
    return Math.min(careTentativeCredit, federal.taxBeforeCredits);
  const unit = input.filingUnit;
  const payments = unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses;
  // An allowed credit below the liability cap recovers the tentative line on a claimed return.
  if (
    line === "careTentativeCredit" &&
    unit.paScheduleDC?.receivedFederalCredit !== false &&
    dependentCareCredit < federal.taxBeforeCredits
  )
    return dependentCareCredit;
  if (!payments?.length && !hasForm2441Lines(federal.additionalLines)) return 0;
  if (payments?.length && !payments.some(amount => amount > 0)) return 0;
  if (payments?.length && federalData) {
    // Form 2441 uses careEarnedIncomeLimit's bounds, the lower earner and the section 129 ceiling.
    const possible = form2441(unit, input.workers, federal.adjustedGrossIncome, federal.taxBeforeCredits, federalData);
    // Form 2441N asks for the allowable amount even when the filer received no federal credit.
    if (line === "careTentativeCredit") return possible?.careTentativeCredit ?? 0;
    if (!possible?.dependentCareCredit) return 0;
  }
  throw new CoverageError(
    "dependentCare",
    `The state return needs the federal Form 2441 reference amount. See https://github.com/yuorme/tax-visualizer/issues/${issue}.`,
  );
}

/** Largest earned-income limit attainable on Form 2441, including when a standalone caller only has annual pay. */
export function maximumCareEarnings(
  env: CreditEnvironment,
  count: number,
  params: Fields | undefined,
  hasClaim: boolean,
) {
  const { filingUnit: unit, workers } = env.input;
  const care = unit.dependentCare;
  const months = care?.deemedEarningsMonths;
  if (unit.adults.length === 1 || months?.length === 0)
    return Math.round(Math.min(...workers.map(w => w.federalIncomeWages)));
  if (!params) return Infinity;
  const floor = number(
    group(params["deemed-earned-income-monthly-minimum"], "monthly minimum"),
    count === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  const limits = workers.map(w => {
    const pay = w.federalIncomeWages;
    const eligible =
      !hasClaim ||
      unit.adults.find(a => a.id === w.workerId)?.careFullTimeStudent ||
      care?.persons.some(p => p.personId === w.workerId && p.incapableOfSelfCare && p.residenceTestMet !== false);
    if (!months)
      return (n: number) =>
        Math.round(eligible ? decimalSum(pay, n * floor, -(n === 12 ? Math.min(pay, floor) : 0)) : pay);
    const own = months.filter(m => m.workerId === w.workerId);
    const recorded = own.flatMap(m => m.actualEarnedIncome ?? []);
    const missing = own.length - recorded.length;
    // Pay can fall outside the claimed months unless every month is claimed. Then put the balance in one month.
    const balance = decimalSum(pay, -decimalSum(...recorded));
    const offset = own.length === 12 && missing ? Math.min(balance, floor) : 0;
    const maximum = Math.round(decimalSum(pay, ...recorded.map(v => Math.max(0, floor - v)), missing * floor, -offset));
    return () => maximum;
  });
  // Each calendar month may belong to at most one spouse. The declared-month functions ignore the allocation.
  return Math.max(...Array.from({ length: 13 }, (_, n) => Math.min(limits[0](n), limits[1](12 - n))));
}
