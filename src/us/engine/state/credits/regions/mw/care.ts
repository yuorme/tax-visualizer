import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";

function rateReduction(income: number, start: number, width: number, step: number) {
  return decimalProduct(Math.ceil(Math.max(0, income - start) / width), step);
}

export const careCredits: CreditRegistry = {
  "mn-dependent-care-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const federal = federalLines(input);
      const lines = federal.additionalLines;
      if (!lines.careQualifyingPersons) return { amount: 0 };
      const agi = Math.round(federal.adjustedGrossIncome);
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      const basis = Math.min(
        Math.round(lines.careNetExpenses),
        Math.max(0, cap - lines.careExcludedBenefits),
        lines.careEarnedIncomeLimit,
      );
      const reduction = rateReduction(
        agi,
        number(params, "initial-agi-boundary", "USD/year"),
        positive(params, "rate-step-income", "USD/year"),
        number(params, "rate-step", "fraction"),
      );
      const rate = Math.max(
        number(params, "minimum-rate", "fraction"),
        decimalSum(number(params, "initial-rate", "fraction"), -reduction),
      );
      const phaseout = roundProduct(
        Math.max(0, agi - number(params, "phaseout-start", "USD/year")),
        number(params, "phaseout-rate", "fraction"),
      );
      return { amount: Math.max(0, roundProduct(basis, rate) - phaseout) };
    },
  },
  "wi-dependent-care-v1": {
    order: 15,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const federal = federalLines(input);
      const lines = federal.additionalLines;
      const addition = input.base.returnLines.careWageAddition ?? 0;
      if (!lines.careQualifyingPersons) {
        if (addition)
          throw new CoverageError(
            "dependentCare.persons",
            "Identify the qualifying persons for the reimbursed expenses on WI-2441. https://github.com/yuorme/tax-visualizer/issues/669",
          );
        return { amount: 0 };
      }
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      // WI-2441 subtracts line 4 before applying its unreduced expense ceiling on line 6.
      const basis = Math.min(Math.round(lines.careNetExpenses) + addition, cap, lines.careEarnedIncomeLimit);
      const agi = Math.round(federal.adjustedGrossIncome);
      const joint = input.base.filingStatus === "married-filing-jointly" ? "joint" : "other";
      const step = number(params, "phaseout-rate-step", "fraction");
      const first = rateReduction(
        agi,
        number(params, "first-agi-boundary", "USD/year"),
        positive(params, "first-phaseout-step", "USD/year"),
        step,
      );
      const second = rateReduction(
        agi,
        number(params, `second-phaseout-start-${joint}`, "USD/year"),
        positive(params, `second-phaseout-step-${joint}`, "USD/year"),
        step,
      );
      const middle = Math.max(
        number(params, "middle-rate", "fraction"),
        decimalSum(number(params, "initial-rate", "fraction"), -first),
      );
      const rate = Math.max(number(params, "minimum-rate", "fraction"), decimalSum(middle, -second));
      return { amount: roundProduct(basis, rate) };
    },
  },
  "ia-dependent-care-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const tentative = federalLines(input).additionalLines.careTentativeCredit;
      if (!tentative) return { amount: 0 };
      const limits = params["income-through-exclusive"];
      const rates = params["federal-tentative-rates"];
      if (!Array.isArray(limits) || !Array.isArray(rates) || rates.length !== limits.length + 1)
        throw new CoverageError("income-through-exclusive", "Expected a credit percentage for each Iowa income tier");
      const band = limits.findIndex(limit => input.base.taxableIncome < number({ limit }, "limit", "USD/year"));
      const rate = number({ rate: rates[band < 0 ? limits.length : band] }, "rate", "fraction");
      return { amount: roundProduct(tentative, rate) };
    },
  },
};
