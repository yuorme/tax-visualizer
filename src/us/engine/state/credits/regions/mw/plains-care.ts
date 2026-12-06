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
          const lines = federalLines(env.input).additionalLines;
          if (lines.dependentCareCredit === undefined && lines.careExpenseBasis === 0) return { amount: 0 };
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
          const lines = federalLines(env.input).additionalLines;
          let tentative = lines.careTentativeCredit;
          if (tentative === undefined && lines.careExpenseBasis !== undefined) {
            // A standalone return may supply just line 6. Form 2441N prints its own line 8 table.
            const steps = Math.ceil(
              Math.max(0, agi - number(params, "line8-start", "USD/year")) / positive(params, "line8-step", "USD/year"),
            );
            const federalRate = decimalSum(
              number(params, "line8-maximum", "fraction"),
              -decimalProduct(steps, number(params, "line8-reduction", "fraction")),
            );
            tentative = roundProduct(lines.careExpenseBasis, federalRate);
          }
          return { amount: roundProduct(tentative ?? federalCareLine(env, "careTentativeCredit"), rate) };
        },
      },
    ],
  },
  "ne-childcare-parent-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { id, params }) => {
      const { filingUnit } = input;
      const reserved = filingUnit.neForm7203ReservedAmount;
      const certified = filingUnit.neForm7203CertifiedChildIds;
      const income = Math.round(federalLines(input).modifiedAdjustedGrossIncome);
      if (reserved === 0 || income > number(params, "second-income-ceiling", "USD/year")) return { amount: 0 };
      const children = claimedDependents(input);
      const size = input.filingUnit.adults.length + children.length;
      const poverty =
        number(params, "poverty-first-person", "USD/year") +
        (size - 1) * number(params, "poverty-additional-person", "USD/year");
      const povertyRoute = income <= poverty * number(params, "poverty-rate-exception", "fraction");
      const tier = income <= number(params, "first-income-ceiling", "USD/year") ? "first" : "second";
      const perChild = number(params, `${tier}-per-child-amount`, "USD/year");
      let possible = 0;
      let confirmed = 0;
      let missingEnrollment = false;
      let missingParent = false;
      for (const child of children) {
        if (child.age > number(params, "child-age-through", "years") || child.neParentOrLegalGuardian === false)
          continue;
        if (certified && !certified.includes(child.id)) continue;
        const enrolled = child.neQualifyingCareProgram;
        if (!povertyRoute && enrolled === false) continue;
        possible++;
        if (!povertyRoute && enrolled === undefined) missingEnrollment = true;
        const parent =
          child.neParentOrLegalGuardian ??
          (child.relationship === "child" || child.relationship === "foster-child" || !!child.inLegalGuardianship);
        if (!parent) missingParent = true;
        if (parent && (povertyRoute || enrolled)) confirmed++;
      }
      const maximum = Math.min(possible * perChild, reserved ?? Infinity);
      if (!maximum) return { amount: 0 };
      if (certified && reserved !== undefined) {
        if (confirmed === certified.length) return { amount: maximum };
        // If every other named child received the top award, what is still reserved for this one?
        const top = number(params, "first-per-child-amount", "USD/year");
        const leastPerChild = reserved - (certified.length - 1) * top;
        if (confirmed === possible && leastPerChild >= perChild) return { amount: maximum };
      }
      const missing = [
        missingEnrollment && "qualifying enrollment",
        missingParent && "parent or legal guardian status",
        !certified && "the children named on the DOR certificate",
        reserved === undefined && "the DOR reservation and approved amount",
        certified && confirmed < certified.length && "the reserved amount attributable to eligible certified children",
      ].filter(Boolean);
      throw new CoverageError(
        id,
        `Form 7203 allows up to $${maximum.toLocaleString("en-US")}. Confirm ${missing.join(", ")}. See https://github.com/yuorme/tax-visualizer/issues/693.`,
      );
    },
  },
};
