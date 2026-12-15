import { attainedAge } from "../../../contracts/household.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";
import {
  amount,
  byStatus,
  CoverageError,
  claimedDependents,
  earnedIncome,
  federalLines,
  group,
  number,
  positive,
  qualifyingChildren,
  regularLiability,
  requiredCredit,
  rows,
  truncate,
} from "./shared.ts";
import type { CreditComponentDefinition, CreditRegistry } from "./types.ts";

const exemptions: CreditComponentDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: ({ input }, { params, program }) => {
    const personal = byStatus(params, "personal", input.base.filingStatus);
    const dependents = claimedDependents(input).length;
    const reduction =
      Math.ceil(
        Math.max(
          0,
          Math.round(federalLines(input).adjustedGrossIncome) -
            byStatus(params, "phaseout-start", input.base.filingStatus),
        ) / positive(params, "phaseout-step", "USD/year"),
      ) * number(params, "phaseout-reduction-per-exemption", "USD/year");
    const boxes =
      program === "ca-exemption-credits-v2"
        ? input.filingUnit.adults.reduce(
            (sum, a) =>
              sum + Number(attainedAge(a) >= number(params, "senior-age", "years")) + Number(!!a.legallyBlind),
            0,
          )
        : 0;
    return {
      amount:
        (boxes ? boxes * Math.max(0, number(params, "extra-per-box", "USD/year") - reduction) : 0) +
        Math.max(0, personal - reduction * input.base.adultIds.length) +
        dependents * Math.max(0, number(params, "per-dependent", "USD/year") - reduction),
      liabilityLimit: regularLiability(input),
    };
  },
};
export const californiaCredits: CreditRegistry = {
  "ca-exemption-credits": exemptions,
  "ca-exemption-credits-v2": exemptions,
  "ca-senior-head-household-credit-v1": {
    order: 17,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (Math.round(input.base.adjustedGrossIncome) > number(params, "agi-maximum", "USD/year")) return { amount: 0 };
      const seniors = input.filingUnit.adults.filter(a => attainedAge(a) >= number(params, "minimum-age", "years"));
      const { westLaunchClaims, westRetirementBound } = input.jurisdictionInputs;
      const eligible = seniors.some(a => a.caSeniorHead);
      const missing = !eligible && !westLaunchClaims && seniors.some(a => a.caSeniorHead === undefined);
      const credit = Math.min(
        number(params, "maximum", "USD/year"),
        roundProduct(input.base.taxableIncome, number(params, "taxable-income-rate", "fraction")),
      );
      return {
        amount: eligible || (missing && westRetirementBound === "maximum") ? credit : 0,
        liabilityLimit: regularLiability(input),
        ...(missing &&
          credit &&
          !westRetirementBound && {
            unresolvedEntitlement: {
              path: "caSeniorHead",
              reason:
                "Confirm prior California head-of-household qualification and qualifying person's death for code 163 (#696)",
            },
          }),
      };
    },
  },
  "ca-renter-credit": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const qualifies =
        (input.quantities.tenure === "renter" || input.quantities.rentBasis === "actual-qualifying-rent") &&
        Math.round(input.base.adjustedGrossIncome) <= byStatus(params, "maximum-agi", input.base.filingStatus) &&
        amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths") >=
          number(params, "minimum-rental-months", "months") &&
        amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent") > 0;
      if (!qualifies) return { amount: 0 };
      const { westLaunchClaims, westRetirementBound: bound } = input.jurisdictionInputs;
      // Earlier credit-only collections predate the personal housing question.
      const answer = input.filingUnit.caRenterEligible;
      const assumed =
        input.quantities.tenure === "renter" && (params["senior-household-program"] ? westLaunchClaims : true);
      const eligible =
        answer === "one-spouse" && input.base.filingStatus !== "married-filing-jointly"
          ? undefined
          : (answer ?? (assumed || undefined));
      const status = eligible === "one-spouse" ? "single" : input.base.filingStatus;
      return {
        amount: (eligible ?? bound === "maximum") ? byStatus(params, "amount", status) : 0,
        liabilityLimit: regularLiability(input),
        ...(eligible === undefined &&
          !bound && {
            unresolvedEntitlement: {
              path: "caRenterEligible",
              reason: "Confirm rental eligibility and homeowners’ exemptions for Form 540 line 46 (#794)",
            },
          }),
      };
    },
  },
  "ca-earned-income-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      // Form 3514 lines 19 and 2 are whole-dollar return lines, before eligibility and table lookup.
      const earned = Math.round(earnedIncome(input)) + (input.base.returnLines.dependentCareWageAddback ?? 0);
      const agi = Math.round(federalLines(input).adjustedGrossIncome);
      const children = qualifyingChildren(input).length;
      if (
        earned <= 0 ||
        Math.max(earned, agi) > number(params, "income-limit-inclusive", "USD/year") ||
        (!children && !input.filingUnit.adults.some(a => a.age >= number(params, "minimum-childless-age", "years")))
      )
        return { amount: 0 };
      const column = ["no-children", "one-child", "two-children", "three-plus-children"][
        Math.min(children, number(params, "maximum-child-count", "count"))
      ];
      const table = rows(params.rows, "rows");
      const lookup = (income: number) => {
        if (income <= 0) return 0;
        const row = table.find(
          r => income >= number(r, "from", "USD/year") && income <= number(r, "through", "USD/year"),
        );
        if (!row) throw new CoverageError("rows", "No applicable CalEITC income row");
        return number(row, column, "USD/year");
      };
      const thresholdColumn = children ? (children === 1 ? "one-child" : "two-plus-children") : "no-children";
      const threshold = number(
        group(params["agi-second-lookup-start"], "agi-second-lookup-start"),
        thresholdColumn,
        "USD/year",
      );
      return { amount: Math.min(lookup(earned), agi !== earned && agi >= threshold ? lookup(agi) : Infinity) };
    },
  },
  "ca-young-child-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input, entitlements }, { params }) => {
      // Line 23 carries the rounded line 19 into both the zero-income route and the phase-out.
      const earned = Math.round(earnedIncome(input)) + (input.base.returnLines.dependentCareWageAddback ?? 0);
      if (
        !qualifyingChildren(input).some(child => child.age < number(params, "child-age-under", "years")) ||
        Math.max(earned, Math.round(federalLines(input).adjustedGrossIncome)) >=
          number(params, "phaseout-end-exclusive", "USD/year") ||
        (earned > 0 && requiredCredit(entitlements, "ca-earned-income-credit") <= 0)
      )
        return { amount: 0 };
      const quotient = truncate(
        Math.max(0, earned - number(params, "phaseout-start", "USD/year")) /
          positive(params, "phaseout-step", "USD/year"),
        number(params, "phaseout-quotient-decimals", "count"),
      );
      const reduction = truncate(
        quotient * number(params, "phaseout-reduction", "USD/year"),
        number(params, "phaseout-reduction-decimals", "count"),
      );
      const credit = Math.max(0, number(params, "maximum", "USD/year") - reduction);
      return {
        amount: credit > 0 ? Math.max(number(params, "positive-credit-minimum", "USD/year"), Math.round(credit)) : 0,
      };
    },
  },
};
