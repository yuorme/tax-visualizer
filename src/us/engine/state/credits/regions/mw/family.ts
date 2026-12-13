import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { CoverageError, earnedIncome, federalLines, number, requiredCredit } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { childResidence, relatedChild } from "./helpers.ts";

export const familyCredits: CreditRegistry = {
  "federal-eitc-match-expanded": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const children = input.filingUnit.dependents.filter(
        d =>
          d.eitcQualifyingChild &&
          relatedChild(d) &&
          childResidence(d, params) &&
          (d.permanentlyDisabled ||
            (input.filingUnit.adults.some(a => d.age < a.age) &&
              (d.age < number(params, "child-age-before-student", "years") ||
                (d.fullTimeStudent && d.age < number(params, "student-age-under", "years"))))),
      );
      if (
        !children.length &&
        !input.filingUnit.adults.some(a => a.age >= number(params, "childless-minimum-age", "years"))
      )
        return { amount: 0 };
      const expanded =
        input.filingUnit.adults.some(a => !a.eligibleSsn) ||
        children.some(d => !d.eligibleSsn) ||
        children.length !== input.filingUnit.dependents.filter(d => d.eitcQualifyingChild).length;
      // Childless filers below the federal minimum need the state expansion too.
      if (!federalData) throw new CoverageError("federalData", "Expanded EITC requires national table parameters");
      const federalParams = federalProgram(
        federalData,
        "incomeTax",
        "us-federal-eitc-v1",
        input.filingUnit.filingStatus,
      ).params;
      const minimum = number(federalParams, "childless-minimum-age", "years");
      const extended = params["include-older-childless-filers"] === true;
      const upper = extended ? number(federalParams, "childless-maximum-age-exclusive", "years") : Infinity;
      const needsAgeExpansion =
        !children.length && !input.filingUnit.adults.some(a => a.age >= minimum && a.age < upper);
      const federal =
        expanded || needsAgeExpansion
          ? earnedIncomeCredit(
              {
                ...input.filingUnit,
                adults: input.filingUnit.adults.map(a => ({
                  ...a,
                  eligibleSsn: true,
                  age: children.length ? a.age : minimum,
                })),
                dependents: children.map(d => ({ ...d, eligibleSsn: true })),
              },
              Math.round(earnedIncome(input)),
              Math.round(federalLines(input).adjustedGrossIncome),
              federalData,
            )
          : federalLines(input).earnedIncomeCredit;
      return { amount: Math.round(federal * number(params, "federal-match", "fraction")) };
    },
  },
  "state-eitc-match-with-young-child": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input, entitlements }, { params }) => ({
      // IDOR also permits a qualifying child who is not claimed as a dependent. A federal CTC flag attests
      // section 152 eligibility, including a released noncustodial claim; EITC-only children use residence facts.
      amount: input.filingUnit.dependents.some(
        d =>
          !d.providedOverHalfOwnSupport &&
          d.age < number(params, "child-age-exclusive", "years") &&
          relatedChild(d) &&
          (d.childTaxCreditQualifyingChild ||
            ((d.eitcQualifyingChild || d.otherDependentCreditEligible) &&
              childResidence(d, params) &&
              (d.permanentlyDisabled || input.filingUnit.adults.some(a => d.age < a.age)))),
      )
        ? Math.round(
            requiredCredit(entitlements, "federal-eitc-match-expanded") *
              number(params, "state-eitc-match", "fraction"),
          )
        : 0,
    }),
  },
  "mn-child-and-working-family-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const children = input.filingUnit.dependents.filter(
        d =>
          relatedChild(d) &&
          childResidence(d, params) &&
          (d.permanentlyDisabled || input.filingUnit.adults.some(a => d.age < a.age)),
      );
      const young = children.filter(d => d.age < number(params, "child-age-exclusive", "years")).length;
      const older = children.filter(
        d =>
          d.age >= number(params, "child-age-exclusive", "years") &&
          (d.permanentlyDisabled ||
            d.age < number(params, "student-status-required-from-age", "years") ||
            (d.fullTimeStudent && d.age <= number(params, "student-status-required-through-age", "years"))),
      ).length;
      if (
        !young &&
        !older &&
        !input.filingUnit.adults.some(
          a =>
            a.age >= number(params, "childless-minimum-age", "years") &&
            a.age < number(params, "childless-maximum-age-exclusive", "years"),
        )
      )
        return { amount: 0 };
      const amounts = params["older-child-amounts"];
      if (!Array.isArray(amounts) || !amounts.length)
        throw new CoverageError("older-child-amounts", "Expected child amounts");
      const olderAmount = number({ value: amounts[Math.min(older, amounts.length - 1)] }, "value", "USD/year");
      const working = Math.round(
        Math.min(Math.round(earnedIncome(input)), number(params, "working-earnings-cap", "USD/year")) *
          number(params, "working-rate", "fraction"),
      );
      const start = number(
        params,
        input.base.filingStatus === "married-filing-jointly" ? "joint-phaseout-start" : "phaseout-start",
        "USD/year",
      );
      const excess = Math.max(
        0,
        Math.max(Math.round(earnedIncome(input)), Math.round(federalLines(input).adjustedGrossIncome)) - start,
      );
      const reduction = Math.round(
        excess * number(params, older && !young ? "older-only-phaseout-rate" : "phaseout-rate", "fraction"),
      );
      return {
        amount: Math.max(0, working + olderAmount + young * number(params, "child-amount", "USD/year") - reduction),
      };
    },
  },
};
