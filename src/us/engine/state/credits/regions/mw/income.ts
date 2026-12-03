import { byStatus, federalEitcMatch, federalLines, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditRegistry } from "../../types.ts";
import { dependents, lesserEarnings } from "./helpers.ts";

/** Kansas supplies an additional all-listed-person identification test; other matches share P6c's formula. */
export const matchedEitc: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, program) => {
    const { input } = environment;
    if (
      program.params["all-listed-persons-require-eligible-ssn"] === true &&
      ![...input.filingUnit.adults, ...input.filingUnit.dependents].every(p => p.eligibleSsn)
    )
      return { amount: 0 };
    if ("components" in federalEitcMatch) throw new Error("Expected the shared single-component EITC match");
    return federalEitcMatch.calculate(environment, program);
  },
};

export const incomeCredits: CreditRegistry = {
  "federal-eitc-match": matchedEitc,
  "nonrefundable-personal-dependent-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        byStatus(params, "personal-credit", input.base.filingStatus) +
        dependents(input).length * number(params, "dependent-credit", "USD/year"),
    }),
  },
  "per-person-nonrefundable-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount: (input.base.adultIds.length + dependents(input).length) * number(params, "per-person", "USD/year"),
    }),
  },
  "per-exemption-credit-below-income-limit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        Math.round(input.base.taxableIncome) < number(params, "taxable-income-below", "USD/year")
          ? (input.base.adultIds.length + dependents(input).length) * number(params, "per-person", "USD/year")
          : 0,
    }),
  },
  "joint-earned-income-percentage-credit": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => {
      if (
        lesserEarnings(input) < number(params, "minimum-earned-income-each", "USD/year") ||
        Math.round(input.base.adjustedGrossIncome) >= number(params, "magi-below", "USD/year")
      )
        return { amount: 0 };
      const income = Math.max(0, Math.round(input.base.adjustedGrossIncome) - input.base.exemptions);
      const tier = rows(params.tiers, "tiers").find(r =>
        r["income-through"] ? income <= number(r, "income-through", "USD/year") : true,
      );
      if (!tier) return { amount: 0 };
      const remaining = Math.max(
        0,
        input.schedule.taxBeforeCredits - requiredCredit(applied, "per-exemption-credit-below-income-limit"),
      );
      return {
        amount: Math.min(number(params, "cap", "USD/year"), Math.round(remaining * number(tier, "rate", "fraction"))),
      };
    },
  },
  "single-low-income-tax-cap": {
    order: 90,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => ({
      amount: Math.max(
        0,
        input.schedule.taxBeforeCredits -
          requiredCredit(applied, "nonrefundable-personal-dependent-credit") -
          Math.max(0, Math.round(input.base.adjustedGrossIncome) - number(params, "exclusion", "USD/year")) *
            number(params, "excess-rate", "fraction"),
      ),
    }),
  },
  "ne-federal-tax-liability-cap": {
    order: 90,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => ({
      amount:
        Math.round(input.base.additions) < number(params, "maximum-additions-exclusive", "USD/year")
          ? Math.max(
              0,
              input.schedule.taxBeforeCredits -
                requiredCredit(applied, "per-person-nonrefundable-credit") -
                federalLines(input).taxBeforeCredits,
            )
          : 0,
    }),
  },
  "federal-eitc-match-by-children": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const children = input.filingUnit.dependents.filter(d => d.eitcQualifyingChild && d.eligibleSsn).length;
      const rates = rows(params.rates, "rates");
      const tier = rates.findLast(r => children >= number(r, "children", "count"));
      return {
        amount: tier ? Math.round(federalLines(input).earnedIncomeCredit * number(tier, "rate", "fraction")) : 0,
      };
    },
  },
  "lesser-earner-credit": {
    order: 30,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount: Math.min(
        number(params, "maximum", "USD/year"),
        Math.round(
          Math.min(lesserEarnings(input), number(params, "maximum-eligible-earnings", "USD/year")) *
            number(params, "rate", "fraction"),
        ),
      ),
    }),
  },
};
