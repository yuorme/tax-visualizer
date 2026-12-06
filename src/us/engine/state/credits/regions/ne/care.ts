import { federalCareLine } from "../../form-2441-match.ts";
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
      return { amount: roundedPercentOf(filedCare(env), number(band, "federal-credit-percent", "percent")) };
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
