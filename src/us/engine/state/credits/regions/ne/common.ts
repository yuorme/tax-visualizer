import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import {
  byStatus,
  CoverageError,
  earnedIncome,
  federalLines,
  number,
  qualifyingChildren,
  regularLiability,
  rows,
} from "../../shared.ts";
import type { CreditEnvironment, CreditInput } from "../../types.ts";

/** A whole-dollar form entry, with the published percentage kept in percentage points. */
export function roundedPercentOf(amount: number, percent: number): number {
  return roundShare(amount, percent, 100);
}

export function statusSuffix(input: Pick<CreditInput, "base">): string {
  switch (input.base.filingStatus) {
    case "married-filing-jointly":
      return "joint";
    case "married-filing-separately":
      return "separate";
    case "head-of-household":
      return "head";
    default:
      return "single";
  }
}

export function claimed(person: FilingUnit["dependents"][number]): boolean {
  return person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible;
}

/** Reuse the national table, altering only the state's expressly expanded eligibility. */
export function extendedEitc(
  environment: CreditEnvironment,
  params: Fields,
  options: { adultItin?: boolean; childItin?: boolean; expandedAge?: boolean; noMaximumAge?: boolean },
): number {
  const { input, federalData } = environment;
  const children = qualifyingChildren(input);
  const itin =
    (options.adultItin && input.filingUnit.adults.some(a => !a.eligibleSsn)) ||
    (options.childItin && children.some(d => !d.eligibleSsn));
  if (!itin && (!options.expandedAge || children.length)) return federalLines(input).earnedIncomeCredit;
  if (!federalData) throw new CoverageError("federalData", "State EITC extension requires bound federal parameters");
  const federal = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", input.filingUnit.filingStatus);
  const minimum = number(federal.params, "childless-minimum-age", "years");
  const maximum = number(federal.params, "childless-maximum-age-exclusive", "years");
  const expanded = options.expandedAge && !children.length;
  if (expanded && !input.filingUnit.adults.some(a => a.age >= number(params, "childless-minimum-age", "years")))
    return 0;
  const needsAge = expanded && !input.filingUnit.adults.some(a => a.age >= minimum && a.age < maximum);
  if (!itin && !needsAge) return federalLines(input).earnedIncomeCredit;
  const unit = {
    ...input.filingUnit,
    adults: input.filingUnit.adults.map(a => ({
      ...a,
      eligibleSsn: options.adultItin ? true : a.eligibleSsn,
      // Maine pro forma worksheet replaces the federal age question for both spouses.
      age:
        needsAge &&
        (options.noMaximumAge || a.age < minimum) &&
        a.age >= number(params, "childless-minimum-age", "years")
          ? minimum
          : a.age,
    })),
    dependents: input.filingUnit.dependents.map(d => ({ ...d, eligibleSsn: options.childItin ? true : d.eligibleSsn })),
  };
  return earnedIncomeCredit(unit, earnedIncome(input), federalLines(input).adjustedGrossIncome, federalData);
}

/** NJ-1040's age-only route uses the national childless maximum, rather than a hypothetical table award. */
export function newJerseyEitcBase(environment: CreditEnvironment, params: Fields): number {
  const { input, federalData } = environment;
  if (input.filingUnit.adults.some(federallyClaimable)) return 0;
  const allowed = federalLines(input).earnedIncomeCredit;
  if (allowed > 0 || qualifyingChildren(input).length) return allowed;
  if (
    !input.filingUnit.adults.every(a => a.eligibleSsn) ||
    !input.filingUnit.adults.some(a => a.age >= number(params, "childless-minimum-age", "years"))
  )
    return 0;
  const earned = earnedIncome(input);
  // Match the federal table's first whole dollar and preserve cents at its exclusive upper limit.
  if (Math.floor(earned) <= 0) return 0;
  if (!federalData)
    throw new CoverageError("federalData", "State EITC age extension requires bound federal parameters");
  const federal = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", input.filingUnit.filingStatus);
  if (
    input.filingUnit.adults.some(
      a =>
        a.age >= number(federal.params, "childless-minimum-age", "years") &&
        a.age < number(federal.params, "childless-maximum-age-exclusive", "years"),
    )
  )
    return 0;
  const category = rows(federal.params.categories, "categories").find(
    row => number(row, "qualifying-children", "count") === 0,
  );
  if (!category) throw new CoverageError("categories", "Missing federal childless EITC category");
  if (
    Math.max(earned, federalLines(input).adjustedGrossIncome) >=
    byStatus(category, "phaseout-complete", input.filingUnit.filingStatus)
  )
    return 0;
  return number(category, "maximum-credit", "USD/year");
}

// The filed base and the credit stage must compare the same post-NTS/LIC liability.
export function massachusettsLowIncome(input: Pick<CreditInput, "base" | "filingUnit" | "schedule">, params: Fields) {
  if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
  const suffix = statusSuffix(input);
  const dependents = input.filingUnit.dependents.filter(claimed).length;
  const extra = input.base.filingStatus === "single" ? 0 : dependents;
  const nts =
    number(params, `nts-${suffix}`, "USD/year") + extra * number(params, "nts-per-dependent-head-joint", "USD/year");
  const lic =
    number(params, `lic-${suffix}`, "USD/year") + extra * number(params, "lic-per-dependent-head-joint", "USD/year");
  // NTS AGI precedes the FICA, rent and charitable deductions, as does P6a's adjustedGrossIncome.
  const income = Math.round(input.base.adjustedGrossIncome);
  const liability = regularLiability(input);
  return {
    amount:
      income <= nts
        ? liability
        : income <= lic
          ? Math.max(0, liability - roundedPercentOf(income - nts, number(params, "lic-tax-on-excess", "percent")))
          : 0,
    liabilityLimit: liability,
  };
}
