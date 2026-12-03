import type { Fields } from "../../../../federal/parameters.ts";
import { bracketTax, ScheduleGap } from "../../../schedules/parameters.ts";
import {
  amount,
  CoverageError,
  federalLines,
  number,
  percentage,
  positive,
  propertyExcess,
  requiredCredit,
  resolvedEvidence,
  rows,
} from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment } from "../../types.ts";
import { companion, familySize, householdSize, poverty } from "./common.ts";

/** Collected ordinary-household zeros retain their own evidence rather than silently disabling a program. */
export const ordinaryDefault: CreditDefinition = {
  order: 0,
  scope: "filing-unit",
  refundability: () => false,
  calculate: (_environment, { params }) => ({ amount: number(params, "annual-amount", "USD/year") }),
};

export const georgiaLowIncome: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const income = Math.round(federalLines(input).adjustedGrossIncome);
    const band = rows(params["per-person-bands"], "per-person-bands").findLast(
      row => income >= number(row, "from", "USD/year"),
    );
    return { amount: band ? familySize(input) * number(band, "per-person", "USD/year") : 0 };
  },
};

export const georgiaChild: CreditDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount:
      input.filingUnit.dependents.filter(
        d =>
          d.childTaxCreditQualifyingChild &&
          d.relationship !== "other" &&
          d.age < number(params, "age-under", "years") &&
          d.monthsInHome > number(params, "custody-months-must-exceed", "months"),
      ).length * number(params, "per-child", "USD/year"),
  }),
};

export const southCarolinaTwoEarners: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: Math.round(
      Math.min(
        number(params, "credit-cap", "USD/year"),
        Math.min(
          number(params, "lower-spouse-income-cap", "USD/year"),
          ...input.workers.map(w => Math.round(w.federalIncomeWages)),
        ) * percentage(params, "lower-spouse-income-percent"),
      ),
    ),
  }),
};

export const southCarolinaEitc: CreditDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: Math.round(
      Math.min(
        number(params, "annual-cap", "USD/year"),
        federalLines(input).earnedIncomeCredit * number(params, "federal-credit-multiplier", "multiplier"),
      ),
    ),
  }),
};

export const virginiaSpouse: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  refundability: () => false,
  calculate: ({ input }, { params }) => {
    const taxable = input.base.taxableIncome;
    if (taxable <= number(params, "joint-taxable-income-must-exceed", "USD/year")) return { amount: 0 };
    const base = companion(input, "base", "va-resident-base-v1");
    const lower = Math.min(
      ...input.workers.map(
        w => Math.round(w.federalIncomeWages) - number(base.params, "per-person-exemption", "USD/year"),
      ),
    );
    if (lower <= 0) return { amount: 0 };
    const maximum = number(params, "maximum", "USD/year");
    if (
      lower > number(params, "split-threshold", "USD/year") &&
      taxable > number(params, "joint-threshold", "USD/year")
    )
      return { amount: maximum };
    const schedule = companion(input, "schedule", "va-resident-schedule-v1");
    // Worksheet halves the combined taxable amount, then splits at the smaller spouse's net VAGI.
    const split = Math.min(lower, taxable / input.filingUnit.adults.length);
    let combined: number;
    try {
      combined = bracketTax(schedule.params.brackets, split) + bracketTax(schedule.params.brackets, taxable - split);
    } catch (error) {
      if (error instanceof ScheduleGap) throw new CoverageError(schedule.id, error.message);
      throw error;
    }
    return { amount: Math.max(0, Math.min(maximum, input.schedule.scheduleTax - combined)) };
  },
};

function virginiaElection(environment: CreditEnvironment, params: Fields) {
  const { input, applied } = environment;
  const spouse =
    input.base.filingStatus === "married-filing-jointly" ? requiredCredit(applied, "va-spouse-tax-adjustment-v1") : 0;
  const available = Math.max(0, input.schedule.taxBeforeCredits - spouse);
  const cli =
    Math.round(input.base.adjustedGrossIncome) <= poverty(params, familySize(input))
      ? Math.min(available, familySize(input) * number(params, "low-income-per-person", "USD/year"))
      : 0;
  const refundable = Math.round(federalLines(input).earnedIncomeCredit * percentage(params, "federal-eitc-percent"));
  // The equally sized nonrefundable EITC option can never improve on the refundable option.
  return { cli: cli > refundable ? cli : 0, refundable: cli > refundable ? 0 : refundable };
}

export const virginiaLowIncome: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 100,
      scope: "filing-unit",
      refundability: () => false,
      calculate: (environment, { params }) => ({ amount: virginiaElection(environment, params).cli }),
    },
    {
      id: "refundable",
      order: 110,
      scope: "filing-unit",
      refundability: () => true,
      calculate: (environment, { params }) => ({ amount: virginiaElection(environment, params).refundable }),
    },
  ],
};

export const westVirginiaFamily: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const separate = input.base.filingStatus === "married-filing-separately";
    // The absent separate-return spouse is included in family size; only that spouse's income is outside this unit.
    const size = Math.min(
      number(params, "maximum-family-size", "count"),
      familySize(input) + (separate && input.filingUnit.adults.length === 1 ? 1 : 0),
    );
    const threshold = poverty(params, size) / (separate ? 2 : 1);
    const step = positive(params, separate ? "separate-phaseout-step" : "phaseout-step", "USD/year");
    const income = Math.round(federalLines(input).adjustedGrossIncome);
    const reduction = Math.ceil(Math.max(0, income - threshold) / step) * percentage(params, "credit-step");
    return {
      amount: Math.round(
        input.schedule.taxBeforeCredits * Math.max(0, percentage(params, "initial-tax-credit") - reduction),
      ),
    };
  },
};

export const westVirginiaProperty: CreditDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    if (input.quantities.tenure !== "owner" || federalLines(input).alternativeMinimumTax > 0) return { amount: 0 };
    const income = Math.round(federalLines(input).adjustedGrossIncome);
    if (income > poverty(params, householdSize(input)) * number(params, "poverty-eligibility-multiplier", "multiplier"))
      return { amount: 0 };
    return {
      amount: propertyExcess(
        Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax")),
        income,
        percentage(params, "income-contribution-percent"),
        number(params, "maximum", "USD/year"),
      ),
      evidence: resolvedEvidence(input.jurisdictionInputs.annualOwnerTax),
    };
  },
};
