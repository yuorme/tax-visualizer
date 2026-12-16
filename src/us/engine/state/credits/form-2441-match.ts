import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import {
  applicableCareRate,
  careEarningsBounds,
  creditExpenseBounds,
  form2441,
  netCareExpense,
  section21Expenses,
} from "../../federal/care.ts";
import { type Fields, group, number, program } from "../../federal/parameters.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import { CoverageError, federalLines } from "./shared.ts";
import type { CreditEnvironment, CreditInput, CreditResult } from "./types.ts";

/** A standalone return can carry a partial Form 2441 without the underlying household claim. */
function hasCareWorksheet(lines: Record<string, number>) {
  return [
    "careQualifyingPersons",
    "careNetExpenses",
    "careExcludedBenefits",
    "careEarnedIncomeLimit",
    "careExpenseBasis",
    "careTentativeCredit",
  ].some(key => key in lines);
}

export function hasForm2441Lines(lines: Record<string, number>) {
  return "dependentCareCredit" in lines || hasCareWorksheet(lines);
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

/** Largest possible line 6. An unknown recipient count still has the multiple-person ceiling. */
export function filedCareBasisLimit(
  input: Pick<CreditInput, "federal" | "filingUnit">,
  federalData?: CreditEnvironment["federalData"],
) {
  const lines = federalLines(input).additionalLines;
  if (lines.careQualifyingPersons === 0) return 0;
  const expenseLimit = Math.min(
    lines.careExpenseBasis ?? Infinity,
    Math.round(lines.careNetExpenses ?? Infinity),
    lines.careEarnedIncomeLimit ?? Infinity,
  );
  if (!expenseLimit || !federalData) return expenseLimit;
  const status = input.filingUnit.filingStatus;
  const params = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", status).params;
  const cap = number(
    params,
    lines.careQualifyingPersons === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
    "USD/year",
  );
  return Math.min(expenseLimit, Math.max(0, cap - (lines.careExcludedBenefits ?? 0)));
}

/** Bounds from the filed operands alone. An omitted exclusion or recipient count is not a confirmed zero. */
export function filedCareBasisRange(
  input: Pick<CreditInput, "federal" | "filingUnit">,
  federalData?: CreditEnvironment["federalData"],
): readonly [number, number] {
  const lines = federalLines(input).additionalLines;
  if (lines.careExpenseBasis !== undefined) return [lines.careExpenseBasis, lines.careExpenseBasis];
  const upper = filedCareBasisLimit(input, federalData);
  if (!upper || !federalData) return [0, upper];
  const params = program(
    federalData,
    "incomeTax",
    "us-federal-child-dependent-care-credit-v1",
    input.filingUnit.filingStatus,
  ).params;
  const cap = number(
    params,
    (lines.careQualifyingPersons ?? 1) > 1 ? "expense-limit-two-or-more-persons" : "expense-limit-one-person",
    "USD/year",
  );
  const excluded = lines.careExcludedBenefits ?? lines.careEarnedIncomeLimit ?? Infinity;
  const lower = Math.min(
    Math.round(lines.careNetExpenses ?? 0),
    lines.careEarnedIncomeLimit ?? 0,
    Math.max(0, cap - excluded),
  );
  const federal = federalLines(input);
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), input.filingUnit.filingStatus, params);
  const [least, most] = creditExpenseBounds(federal, rate);
  return [Math.max(lower, least), Math.min(upper, most)];
}

function filedMatchRange(
  env: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  settledBasis?: number,
) {
  const { input, federalData } = env;
  const federal = federalLines(input);
  if (!federalData || !hasForm2441Lines(federal.additionalLines)) return;
  const status = input.filingUnit.filingStatus;
  const params = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", status).params;
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), status, params);
  const [low, high] =
    settledBasis === undefined ? filedCareBasisRange(input, federalData) : [settledBasis, settledBasis];
  const cap = line === "dependentCareCredit" ? federal.taxBeforeCredits : Infinity;
  // A positive receipt proves a minimum. A zero receipt says nothing about the unreduced amount.
  const lower = Math.max(roundProduct(low, rate), federal.additionalLines.dependentCareCredit ?? 0);
  const upper = roundProduct(high, rate);
  if (lower > upper) return;
  return [Math.min(cap, lower), Math.min(cap, upper)] as const;
}

/** Largest possible current-year line 11 given the available federal lines. */
export function filedCareUpperBound({ input, federalData }: CreditEnvironment) {
  const federal = federalLines(input);
  const taxLimit = Math.min(federal.taxBeforeCredits, federal.additionalLines.careTentativeCredit ?? Infinity);
  if (!taxLimit) return 0;
  const basis = filedCareBasisLimit(input, federalData);
  if (!basis || !federalData) return Math.min(taxLimit, basis);
  const status = input.filingUnit.filingStatus;
  const params = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", status).params;
  const rate = applicableCareRate(Math.round(federal.adjustedGrossIncome), status, params);
  return Math.min(taxLimit, roundProduct(basis, rate));
}

/** Filed federal care for a match, or the allowable credit before liability for Form 2441N. */
export function federalCareLine(
  env: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  issue = 693,
  settledBasis?: number,
) {
  const { input, federalData } = env;
  const federal = federalLines(input);
  const filed = federal.additionalLines[line];
  if (Number.isFinite(filed)) return filed;
  if (line === "dependentCareCredit" && !federal.taxBeforeCredits) return 0;
  const { careTentativeCredit, dependentCareCredit } = federal.additionalLines;
  if (line === "dependentCareCredit" && Number.isFinite(careTentativeCredit))
    return Math.min(careTentativeCredit, federal.taxBeforeCredits);
  if (!filedCareBasisLimit(input, federalData)) return 0;
  const unit = input.filingUnit;
  const range = filedMatchRange(env, line, settledBasis);
  if (range && range[0] === range[1]) return range[0];
  const payments = unit.dependentCare?.persons.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses;
  // An allowed credit below the liability cap recovers the tentative line on a claimed return.
  if (
    line === "careTentativeCredit" &&
    (input.federalCareSource !== "household" || unit.paScheduleDC?.receivedFederalCredit !== false) &&
    dependentCareCredit > 0 &&
    dependentCareCredit < federal.taxBeforeCredits
  )
    return dependentCareCredit;
  const partial = hasForm2441Lines(federal.additionalLines);
  if (!partial && !payments?.some(amount => amount > 0)) return 0;
  // A receipt alone can accompany the saved worksheet. Once the caller supplies worksheet
  // operands, matching payments cannot establish an omitted exclusion, count or earnings limit.
  if (
    payments?.length &&
    federalData &&
    (!partial || (line === "careTentativeCredit" && !hasCareWorksheet(federal.additionalLines)))
  ) {
    // Form 2441 uses careEarnedIncomeLimit's bounds, the lower earner and the section 129 ceiling.
    const possible = form2441(unit, input.workers, federal.adjustedGrossIncome, federal.taxBeforeCredits, federalData);
    // Form 2441N asks for the allowable amount even when the filer received no federal credit.
    if (!possible && !partial) return 0;
    if (
      line === "careTentativeCredit" &&
      possible?.careTentativeCredit !== undefined &&
      (!dependentCareCredit || possible.dependentCareCredit === dependentCareCredit)
    )
      return possible.careTentativeCredit;
    if (line === "dependentCareCredit" && possible && !possible.dependentCareCredit) return 0;
  }
  throw new CoverageError(
    "dependentCare",
    `The state return needs the federal Form 2441 reference amount. See https://github.com/yuorme/tax-visualizer/issues/${issue}.`,
  );
}

/** Only a standalone state stage can settle a small match here. Households compare complete election scores. */
export function careMatch(
  env: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  rate: number,
  issue = 693,
  liability = Infinity,
) {
  try {
    return roundProduct(federalCareLine(env, line, issue), rate);
  } catch (error) {
    if (
      !(error instanceof CoverageError) ||
      error.path !== "dependentCare" ||
      env.input.federalCareSource === "household"
    )
      throw error;
    const range = filedMatchRange(env, line);
    if (!range) throw error;
    const [low, high] = range.map(value => roundProduct(value, rate));
    if (Math.min(high, liability) - Math.min(low, liability) > materiality.annualTaxUsd) throw error;
    return low;
  }
}

/** Leave an unknown entitlement to the ledger so exhausted state liability can still establish zero. */
export function nonrefundableCareMatch(
  env: CreditEnvironment,
  line: "dependentCareCredit" | "careTentativeCredit",
  rate: number,
): CreditResult {
  try {
    const liability =
      env.input.base.adultIds.length === env.input.filingUnit.adults.length
        ? env.input.schedule.taxBeforeCredits
        : env.selectedUnits?.reduce((sum, u) => sum + u.schedule.taxBeforeCredits, 0);
    return { amount: careMatch(env, line, rate, 693, liability) };
  } catch (error) {
    if (!(error instanceof CoverageError) || !["dependentCare", "deemedEarningsMonths"].includes(error.path))
      throw error;
    return { amount: 0, unresolvedEntitlement: { path: error.path, reason: error.message } };
  }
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
