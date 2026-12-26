import type { FederalData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { benefitStatements, minCombinedBox5, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { byStatus, federalLines, number } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";

export function oregonPensionLimit(
  input: Pick<CreditInput, "filingUnit" | "federal">,
  params: Fields,
  upper: boolean,
  federalData?: FederalData,
) {
  // OR-17 code 811 separates line 5 benefits from line 7 household receipts.
  // ORS 316.157 adopts section 86. Include repayments in the net benefit and
  // bound missing Box 5 across both spouses using the filed federal worksheet.
  const { filingUnit: unit } = input;
  const { filingStatus } = unit;
  const statements = benefitStatements(unit);
  const benefits = Math.max(
    !upper && statements.some(b => b.nontaxable === undefined)
      ? Math.round(minCombinedBox5(unit, federalData, federalLines(input).adjustedGrossIncome))
      : 0,
    Math.round(
      decimalSum(
        ...statements.map(b =>
          b.nontaxable === undefined ? (upper ? b.gross : b.taxable) : decimalSum(b.taxable, b.nontaxable),
        ),
      ),
    ),
  );
  const cap = byStatus(params, "pension-cap-before-reductions", filingStatus);
  if (benefits >= byStatus(params, "social-security-exclusive-ceiling", filingStatus)) return 0;
  const household = Math.round(
    unit.orRetirementHouseholdIncome ?? federalLines(input).adjustedGrossIncome - taxableBenefitTotal(unit),
  );
  if (household + benefits >= byStatus(params, "household-income-exclusive-ceiling", filingStatus)) return 0;
  const excess = Math.max(0, household - byStatus(params, "household-income-reduction-base", filingStatus));
  return Math.max(0, cap - benefits - excess);
}

export function oregonEligiblePension(
  adults: CreditInput["filingUnit"]["adults"],
  base: CreditInput["base"],
  params: Fields,
) {
  return adults.reduce(
    (sum, a, i) =>
      sum +
      (a.age >= number(params, "minimum-age", "years")
        ? (base.returnLines[i ? "spouseTaxablePension" : "primaryTaxablePension"] ?? 0)
        : 0),
    0,
  );
}

export const oregonCredits: CreditRegistry = {
  "or-severe-disability-credit-v1": {
    order: 11,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (Math.round(federalLines(input).adjustedGrossIncome) > number(params, "agi-maximum", "USD/year"))
        return { amount: 0 };
      const bound = input.jurisdictionInputs.westRetirementBound;
      const { adults } = input.filingUnit;
      const missing = adults.filter(
        a => !input.jurisdictionInputs.westLaunchClaims && a.orSevereDisability === undefined,
      ).length;
      const count = adults.filter(a => a.orSevereDisability).length + (bound === "maximum" ? missing : 0);
      return {
        amount: count * number(params, "per-qualified-person", "USD/year"),
        ...(missing &&
          !bound && {
            unresolvedEntitlement: {
              path: "orSevereDisability",
              reason: "Confirm permanent blindness or other certified severe disability on OR-40 line 6 (#696)",
            },
          }),
      };
    },
  },
  "or-retirement-income-credit-v1": {
    order: 12,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const unit = input.filingUnit;
      const { westRetirementBound: bound } = input.jurisdictionInputs;
      const westLaunchClaims =
        input.jurisdictionInputs.westLaunchClaims ||
        input.jurisdictionInputs.visitorDefaults?.has("orRetirementHouseholdIncome");
      const eligible = oregonEligiblePension(unit.adults, input.base, params);
      if (!eligible) return { amount: 0 };
      const limit = (upper: boolean) => oregonPensionLimit(input, params, upper, federalData);
      const award = (upper: boolean) =>
        roundProduct(Math.min(eligible, limit(upper)), number(params, "credit-rate", "fraction"));
      const credit = award(bound === "minimum");
      if (!bound && credit !== award(true))
        return {
          amount: unit.orRetirementHouseholdIncome === undefined && !westLaunchClaims ? 0 : award(true),
          unresolvedEntitlement: {
            path: "orNetBenefits",
            reason: "Enter net Social Security and Tier 1 benefits for Oregon credit 811 (#696)",
          },
        };
      const missing = !westLaunchClaims && unit.orRetirementHouseholdIncome === undefined && credit > 0;
      return {
        amount: missing && bound !== "maximum" ? 0 : credit,
        ...(missing &&
          !bound && {
            unresolvedEntitlement: {
              path: "orRetirementHouseholdIncome",
              reason: "Enter OR-17 retirement household income excluding Social Security and Tier 1 (#696)",
            },
          }),
      };
    },
  },
};
