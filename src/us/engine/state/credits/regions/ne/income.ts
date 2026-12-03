import {
  CoverageError,
  federalEitc,
  federalEitcCredit,
  federalLines,
  number,
  percentage,
  positive,
  qualifyingChildren,
  regularLiability,
  rows,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditRegistry } from "../../types.ts";
import { ageOnlyEitc, claimed, extendedEitc, statusSuffix } from "./common.ts";

/** State forms enter the shared percentage result in whole dollars; RI retains its existing cent precision. */
const wholeDollarFederalEitc: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, program) => ({ amount: Math.round(federalEitc(environment, program.params)) }),
};

export const incomeCredits: CreditRegistry = {
  "ct-personal-tax-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const income = Math.round(input.base.adjustedGrossIncome);
      const table = rows(params["fraction-table"], "fraction-table");
      const band = table.find(
        row => income > number(row, "agi-over", "USD/year") && income <= number(row, "agi-through", "USD/year"),
      );
      return {
        amount: Math.round(
          regularLiability(input) *
            (band ? number(band, "rate", "fraction") : number(params, "over-last-through-fraction", "fraction")),
        ),
        liabilityLimit: regularLiability(input),
      };
    },
  },
  "ct-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount:
        federalLines(environment.input).earnedIncomeCredit > 0
          ? Math.round(federalEitc(environment, params)) +
            (qualifyingChildren(environment.input).some(child => child.eligibleSsn)
              ? number(params, "additional-with-one-or-more-qualifying-child", "USD/year")
              : 0)
          : 0,
    }),
  },
  "ma-low-income": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const suffix = statusSuffix(input);
      const dependents = input.filingUnit.dependents.filter(claimed).length;
      const extra = input.base.filingStatus === "single" ? 0 : dependents;
      const nts =
        number(params, `nts-${suffix}`, "USD/year") +
        extra * number(params, "nts-per-dependent-head-joint", "USD/year");
      const lic =
        number(params, `lic-${suffix}`, "USD/year") +
        extra * number(params, "lic-per-dependent-head-joint", "USD/year");
      // NTS AGI precedes the FICA, rent and charitable deductions, as does P6a's adjustedGrossIncome.
      const income = Math.round(input.base.adjustedGrossIncome);
      const liability = regularLiability(input);
      return {
        amount:
          income <= nts
            ? liability
            : income <= lic
              ? Math.max(0, liability - Math.round((income - nts) * percentage(params, "lic-tax-on-excess")))
              : 0,
        liabilityLimit: liability,
      };
    },
  },
  "ma-earned-income": wholeDollarFederalEitc,
  "ma-child-family": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        input.base.filingStatus === "married-filing-separately"
          ? 0
          : input.filingUnit.dependents.filter(
              d =>
                claimed(d) &&
                d.age < number(params, "child-age-under", "years") &&
                (d.monthsInHome >= number(params, "child-residence-minimum-months", "months") ||
                  d.age === number(params, "birth-year-age", "years")),
            ).length * number(params, "per-qualifying-person", "USD/year"),
    }),
  },
  "me-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: Math.round(
        extendedEitc(environment, params, { adultItin: true, childItin: true, expandedAge: true }) *
          percentage(
            params,
            qualifyingChildren(environment.input).length
              ? "federal-percent-with-children"
              : "federal-percent-childless",
          ),
      ),
    }),
  },
  "me-dependent-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const full = input.filingUnit.dependents
        .filter(claimed)
        .reduce(
          (sum, d) =>
            sum +
            number(params, "per-dependent", "USD/year") *
              (d.age < number(params, "qualifying-age-under", "years")
                ? number(params, "under-six-multiplier", "multiplier")
                : 1),
          0,
        );
      const steps = Math.ceil(
        Math.max(
          0,
          Math.round(input.base.adjustedGrossIncome) - number(params, `phaseout-${statusSuffix(input)}`, "USD/year"),
        ) / positive(params, "phaseout-step", "USD/year"),
      );
      return { amount: Math.max(0, full - steps * number(params, "reduction-per-step", "USD/year")) };
    },
  },
  "me-sales-fairness": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const row = rows(params["income-table"], "income-table").find(
        row => income <= number(row, "income-through", "USD/year"),
      );
      if (!row) return { amount: 0 };
      const dependents = input.filingUnit.dependents.filter(claimed).length;
      const columns = rows(params["dependent-columns"], "dependent-columns");
      const column = columns.findLastIndex(c => dependents >= number(c, "from", "count"));
      const amounts = row.amounts;
      if (!Array.isArray(amounts) || column < 0 || !amounts[column])
        throw new CoverageError("amounts", "Missing sales fairness dependent column");
      return { amount: number({ selected: amounts[column] }, "selected", "USD/year") };
    },
  },
  "nj-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: Math.round(ageOnlyEitc(environment, params) * percentage(params, "federal-credit-percent")),
    }),
  },
  "nj-child-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const income = Math.round(input.base.taxableIncome);
      if (income > number(params, "taxable-income-cap", "USD/year")) return { amount: 0 };
      const band = rows(params["credit-bands-through"], "credit-bands-through").find(
        row => income <= number(row, "through", "USD/year"),
      );
      if (!band) throw new CoverageError("credit-bands-through", "Missing child credit band");
      const children = input.filingUnit.dependents.filter(
        d => claimed(d) && d.age <= number(params, "age-at-most", "years"),
      );
      return { amount: children.length * number(band, "credit", "USD/year") };
    },
  },
  "pa-tax-forgiveness": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const married = input.filingUnit.filingStatus === "married-filing-jointly";
      const dependents = input.filingUnit.dependents.filter(
        d => claimed(d) && d.relationship !== "other" && d.relationship !== "sibling",
      ).length;
      const cap =
        number(params, married ? "married-full-income-cap" : "unmarried-full-income-cap", "USD/year") +
        dependents * number(params, "per-dependent-child", "USD/year");
      // PA excludes traditional 401(k) from neither taxable compensation nor eligibility income.
      // Schedule SP adds employee Section 125 benefits excluded from taxable compensation.
      const income = Math.round(
        input.workers.reduce(
          (sum, w) => sum + w.federalIncomeWages + w.traditional401kReduction + w.section125Reduction,
          0,
        ),
      );
      const steps = Math.ceil(Math.max(0, income - cap) / positive(params, "phaseout-step", "USD/year"));
      return {
        amount: Math.round(
          input.schedule.taxBeforeCredits * Math.max(0, 1 - steps * percentage(params, "reduction-per-step")),
        ),
      };
    },
  },
  "pa-working-pennsylvanians": wholeDollarFederalEitc,
  "ri-earned-income": federalEitcCredit,
};
