import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { CoverageError, federalLines, number, percentage, requiredCredit } from "../../shared.ts";
import type { CreditDefinition, CreditInput } from "../../types.ts";
import { dependents } from "./common.ts";

function dependentCount(input: CreditInput) {
  // A direct base calculation uses the legal default of all dependents on the primary column.
  return (
    input.base.returnLines.dependentCount ??
    (input.base.adultIds.includes(input.filingUnit.adults[0].id) ? dependents(input).length : 0)
  );
}

function personalCredit(adults: CreditInput["filingUnit"]["adults"], count: number, params: Fields) {
  return (
    (adults.length + count) * number(params, "per-person", "USD/year") +
    adults.filter(a => a.age >= number(params, "additional-age-minimum", "years")).length *
      number(params, "additional-age-credit", "USD/year")
  );
}

export const personal: CreditDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: ({ input }, { params }) => ({
    amount: personalCredit(
      input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id)),
      dependentCount(input),
      params,
    ),
  }),
};

/** PIT-RES line 34 assigns the joint federal EITC by line 23 taxable income. */
function claimant(input: CreditInput): boolean {
  if (input.base.returnLines.separateOnOneReturn !== 1) return true;
  const { combinedAdjustedGrossIncome, combinedDeduction } = input.base.returnLines;
  if (!Number.isFinite(combinedAdjustedGrossIncome) || !Number.isFinite(combinedDeduction))
    throw new CoverageError("base.returnLines", "Combined-separate EITC requires both income and deduction totals");
  const otherTaxable = Math.max(
    0,
    combinedAdjustedGrossIncome -
      input.base.adjustedGrossIncome -
      (combinedDeduction - input.base.deduction) -
      input.base.exemptions,
  );
  if (input.base.taxableIncome !== otherTaxable) return input.base.taxableIncome > otherTaxable;

  // Both columns have the same line 23 and schedule tax. Prefer the larger line 33 balance, then the primary.
  const set = input.data.incomeTax.credits;
  const p = set.status === "available" ? set.programs.find(p => p.program === "de-personal-credit-v1") : undefined;
  if (!p) throw new CoverageError("de-personal-credit-v1", "Personal credit is required before the EITC election");
  const own = input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id));
  const other = input.filingUnit.adults.filter(a => !input.base.adultIds.includes(a.id));
  const count = dependentCount(input);
  const ownBalance = Math.max(0, input.schedule.taxBeforeCredits - personalCredit(own, count, p.params));
  const otherBalance = Math.max(
    0,
    input.schedule.taxBeforeCredits - personalCredit(other, dependents(input).length - count, p.params),
  );
  return (
    ownBalance > otherBalance ||
    (ownBalance === otherBalance && input.base.adultIds.includes(input.filingUnit.adults[0].id))
  );
}

export const eitc: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 100,
      scope: "state-unit",
      refundability: () => false,
      calculate: (environment, { params }) => {
        const { input, applied } = environment;
        const available = Math.max(
          0,
          input.schedule.taxBeforeCredits - requiredCredit(applied, "de-personal-credit-v1"),
        );
        const federal = federalLines(input).earnedIncomeCredit;
        const offset = Math.min(available, roundProduct(federal, percentage(params, "nonrefundable-federal-percent")));
        const refund = roundProduct(federal, percentage(params, "refundable-federal-percent"));
        return { amount: claimant(input) && offset > refund ? offset : 0 };
      },
    },
    {
      id: "refundable",
      order: 110,
      scope: "state-unit",
      refundability: () => true,
      calculate: (environment, { params }) => ({
        amount:
          requiredCredit(environment.applied, "de-eitc-election-v1:nonrefundable") > 0 || !claimant(environment.input)
            ? 0
            : roundProduct(
                federalLines(environment.input).earnedIncomeCredit,
                percentage(params, "refundable-federal-percent"),
              ),
      }),
    },
  ],
};
