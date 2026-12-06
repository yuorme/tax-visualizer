import { careEarnedIncomeLimit, netCareExpense, section21Expenses } from "../../../../federal/care.ts";
import { byStatus, type Fields, group, program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { njCareTotals } from "../../../base/regions/ne/new-jersey-care.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine, hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, rows } from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

export function filedCare(env: CreditEnvironment) {
  if (env.input.filingUnit.paScheduleDC?.receivedFederalCredit === false) return 0;
  const lines = federalLines(env.input).additionalLines;
  if (
    !Number.isFinite(lines.dependentCareCredit) &&
    !Number.isFinite(lines.careTentativeCredit) &&
    [lines.careQualifyingPersons, lines.careNetExpenses, lines.careExpenseBasis, lines.careEarnedIncomeLimit].includes(
      0,
    )
  )
    return 0;
  return federalCareLine(env, "dependentCareCredit", 700);
}

// Section 5218-A uses the section 21(a)(2) percentage even on bills excluded from federal line 3.
export function section21Rate(env: CreditEnvironment, p: Fields) {
  const agi = Math.round(federalLines(env.input).adjustedGrossIncome);
  const step = number(p, "rate-reduction-per-step", "fraction");
  const reduce = (rate: number, floor: string, start: number, width: number) =>
    Math.max(
      number(p, floor, "fraction"),
      decimalSum(rate, -decimalProduct(step, Math.ceil(Math.max(0, agi - start) / width))),
    );
  const first = group(p["first-phase-down"], "first-phase-down");
  const second = group(p["second-phase-down"], "second-phase-down");
  const status = env.input.filingUnit.filingStatus;
  return reduce(
    reduce(
      number(p, "maximum-rate", "fraction"),
      "intermediate-rate-floor",
      number(first, "agi-start", "USD/year"),
      number(first, "income-step", "USD/year"),
    ),
    "minimum-rate",
    byStatus(second, "agi-start", status),
    byStatus(second, "income-step", status),
  );
}

/** Most earnings attainable on a joint Form 2441, including when a standalone caller only has annual pay. */
function maximumJointEarnings(env: CreditEnvironment, count: number, params: Fields, hasClaim: boolean) {
  const { filingUnit: unit, workers } = env.input;
  const care = unit.dependentCare;
  const months = care?.deemedEarningsMonths;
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

/** Range of possible current-year federal line 11 amounts on a standalone NJ or Maine return. */
export function northeastCareRange(env: CreditEnvironment): readonly [number, number] {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const tax = federal.taxBeforeCredits;
  const exact = (amount: number): [number, number] => [amount, amount];
  if (unit.paScheduleDC?.receivedFederalCredit === false) return exact(0);
  if (Number.isFinite(lines.dependentCareCredit)) return exact(lines.dependentCareCredit);
  if (!tax) return exact(0);
  if (Number.isFinite(lines.careTentativeCredit)) return exact(Math.min(tax, lines.careTentativeCredit));
  if (
    [lines.careQualifyingPersons, lines.careNetExpenses, lines.careExpenseBasis, lines.careEarnedIncomeLimit].includes(
      0,
    )
  )
    return exact(0);
  const claim = unit.paScheduleDC ?? (unit.dependentCare?.persons.length ? unit.dependentCare : undefined);
  const columns = input.data.jurisdiction === "US-ME" ? unit.meCareProviderExpenses : undefined;
  const providerTotal = columns && columns.regular + columns.star5;
  if (!claim && !providerTotal && !hasForm2441Lines(lines)) return exact(0);
  if (!federalData) {
    const payments = unit.paScheduleDC?.qualifyingExpenses ?? unit.dependentCare?.persons.map(netCareExpense);
    if (!hasForm2441Lines(lines) && (providerTotal === 0 || (payments?.length && payments.every(p => !p))))
      return exact(0);
    return [0, tax];
  }
  const p = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const rate = section21Rate(env, p);
  const allowed = (basis: number) => Math.min(tax, roundProduct(basis, rate));
  if (lines.careExpenseBasis !== undefined) return exact(allowed(lines.careExpenseBasis));

  const payments = claim && section21Expenses(unit, p);
  const net = lines.careNetExpenses ?? (payments ? decimalSum(...payments) : providerTotal);
  const count = lines.careQualifyingPersons ?? payments?.length;
  const entered = unit.dependentCare ?? unit.paScheduleDC;
  const filed = lines.careExcludedBenefits ?? entered?.excludedDependentCareBenefits;
  const nj = input.data.jurisdiction === "US-NJ" && filed === undefined ? njCareTotals(unit, federalData) : undefined;
  const leastExcluded = filed ?? nj?.minimum ?? 0;
  const mostExcluded = filed ?? nj?.maximum ?? (claim ? 0 : Infinity);
  const ceiling = (one: boolean) =>
    number(p, one ? "expense-limit-one-person" : "expense-limit-two-or-more-persons", "USD/year");
  const expenseLimit = Math.min(Math.round(net ?? Infinity), Math.max(0, ceiling(count === 1) - leastExcluded));
  if (!expenseLimit || count === 0) return exact(0);
  const earnings = lines.careEarnedIncomeLimit ?? unit.paScheduleDC?.earnedIncomeLimit;
  let minimumEarnings = earnings ?? Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  if (earnings === undefined && claim && count)
    minimumEarnings = careEarnedIncomeLimit(unit, input.workers, count, p, 0, undefined, 700);
  const maximumEarnings =
    earnings ??
    (unit.adults.length === 1 || allowed(minimumEarnings) >= allowed(expenseLimit)
      ? minimumEarnings
      : maximumJointEarnings(env, count ?? 2, p, Boolean(claim)));
  // Only a spouse can have deemed earnings. On a standalone joint return actual earnings are a floor.
  const leastExpenses = Math.min(
    Math.round(net ?? 0),
    Math.max(0, ceiling(count === undefined || count === 1) - mostExcluded),
  );
  const low = allowed(Math.min(leastExpenses, minimumEarnings));
  const high = allowed(Math.min(expenseLimit, maximumEarnings));
  return [low, high];
}

export const careCredits: CreditRegistry = {
  "nj-child-dependent-care": {
    scope: "filing-unit",
    order: 115,
    calculate: (env, { params }) => {
      const taxable = Math.round(env.input.base.taxableIncome);
      if (taxable > number(params, "taxable-income-cap", "USD/year")) return { amount: 0 };
      const band = rows(params["federal-credit-bands-through"], "federal-credit-bands-through").find(
        row => taxable <= number(row, "income-through", "USD/year"),
      );
      if (!band) throw new CoverageError("nj-child-dependent-care", "Missing Worksheet J band");
      const [low, high] = northeastCareRange(env);
      const rate = number(band, "federal-credit-percent", "percent");
      const amount = roundedPercentOf(low, rate);
      if (amount !== roundedPercentOf(high, rate))
        throw new CoverageError(
          "dependentCare",
          "Enter the allowed Form 2441 credit for NJ Worksheet J. See https://github.com/yuorme/tax-visualizer/issues/700.",
        );
      return { amount };
    },
  },
  "vt-dependent-care": {
    scope: "filing-unit",
    order: 115,
    calculate: (env, { params }) => ({
      amount: roundedPercentOf(filedCare(env), number(params, "federal-credit-percent", "percent")),
    }),
  },
};
