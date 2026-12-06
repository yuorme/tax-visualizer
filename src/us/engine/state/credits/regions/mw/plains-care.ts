import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine } from "../../form-2441-match.ts";
import { CoverageError, claimedDependents, federalLines, number, positive } from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";

// A missing federal line cannot change a nonrefundable award once earlier credits exhaust the tax.
function nonrefundableMatch(env: CreditEnvironment, rate: number) {
  if (env.input.filingUnit.paScheduleDC?.receivedFederalCredit === false) return { amount: 0 };
  try {
    return { amount: roundProduct(federalCareLine(env, "dependentCareCredit"), rate) };
  } catch (error) {
    if (!(error instanceof CoverageError) || !["dependentCare", "deemedEarningsMonths"].includes(error.path))
      throw error;
    return { amount: 0, unresolvedEntitlement: { path: error.path, reason: error.message } };
  }
}

export const plainsCareCredits: CreditRegistry = {
  "ks-dependent-care-v1": {
    order: 80,
    scope: "filing-unit",
    calculate: (env, { params }) => {
      const listed = [...env.input.filingUnit.adults, ...claimedDependents(env.input)];
      if (params["all-listed-persons-require-eligible-ssn"] === true && listed.some(person => !person.eligibleSsn))
        return { amount: 0 };
      return nonrefundableMatch(env, number(params, "federal-allowed-credit-rate", "fraction"));
    },
  },
  "ne-dependent-care-v1": {
    components: [
      {
        id: "nonrefundable",
        order: 23,
        scope: "filing-unit",
        refundability: () => false,
        calculate: (env, { params }) => {
          const agi = Math.round(federalLines(env.input).adjustedGrossIncome);
          if (
            agi <= number(params, "refundable-agi-through", "USD/year") ||
            env.input.base.filingStatus === "married-filing-separately"
          )
            return { amount: 0 };
          return nonrefundableMatch(env, number(params, "nonrefundable-federal-rate", "fraction"));
        },
      },
      {
        id: "refundable",
        order: 100,
        scope: "filing-unit",
        refundability: () => true,
        calculate: (env, { params }) => {
          const agi = Math.round(federalLines(env.input).adjustedGrossIncome);
          if (
            agi > number(params, "refundable-agi-through", "USD/year") ||
            env.input.base.filingStatus === "married-filing-separately"
          )
            return { amount: 0 };
          const excess = Math.max(0, agi - number(params, "full-match-agi-through", "USD/year"));
          const steps = Math.ceil(excess / positive(params, "phaseout-step", "USD/year"));
          const rate = decimalSum(
            number(params, "maximum-federal-rate", "fraction"),
            -decimalProduct(steps, number(params, "phaseout-rate-step", "fraction")),
          );
          return { amount: roundProduct(federalCareLine(env, "careTentativeCredit"), rate) };
        },
      },
    ],
  },
  "ne-childcare-parent-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { id, params }) => {
      const income = Math.round(federalLines(input).modifiedAdjustedGrossIncome);
      if (income > number(params, "second-income-ceiling", "USD/year")) return { amount: 0 };
      const children = claimedDependents(input);
      const size = input.filingUnit.adults.length + children.length;
      const poverty =
        number(params, "poverty-first-person", "USD/year") +
        (size - 1) * number(params, "poverty-additional-person", "USD/year");
      const povertyRoute = income <= poverty * number(params, "poverty-rate-exception", "fraction");
      const possible = children.filter(
        child =>
          child.age <= number(params, "child-age-through", "years") &&
          (povertyRoute ||
            (child.neQualifyingCareProgram ??
              input.filingUnit.dependentCare?.persons.some(p => p.personId === child.id))),
      );
      if (!possible.length) return { amount: 0 };
      const tier = income <= number(params, "first-income-ceiling", "USD/year") ? "first" : "second";
      const maximum = possible.length * number(params, `${tier}-per-child-amount`, "USD/year");
      const missingEnrollment = !povertyRoute && possible.some(child => child.neQualifyingCareProgram === undefined);
      throw new CoverageError(
        id,
        `Form 7203 allows up to $${maximum.toLocaleString("en-US")}. Confirm ${missingEnrollment ? "qualifying enrollment and " : ""}the parent's or guardian's DOR reservation and approved amount. See https://github.com/yuorme/tax-visualizer/issues/693.`,
      );
    },
  },
};
