import { careEarnedIncomeLimit, netCareExpense, section21Expenses } from "../../../../federal/care.ts";
import { byStatus, type Fields, group, program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { njCareTotals } from "../../../base/regions/ne/new-jersey-care.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine, hasForm2441Lines, maximumCareEarnings } from "../../form-2441-match.ts";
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
      : maximumCareEarnings(env, count ?? 2, p, Boolean(claim)));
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
