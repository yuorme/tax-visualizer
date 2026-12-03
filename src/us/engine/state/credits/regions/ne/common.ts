import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { CoverageError, earnedIncome, federalLines, number } from "../../shared.ts";
import type { CreditEnvironment, CreditInput } from "../../types.ts";

export function statusSuffix(input: CreditInput): string {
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

export function residentChild(person: FilingUnit["dependents"][number], params: Fields): boolean {
  return (
    person.childTaxCreditQualifyingChild &&
    person.monthsInHome >= number(params, "child-residence-minimum-months", "months")
  );
}

/** Reuse the national table, altering only the state's expressly expanded eligibility. */
export function extendedEitc(
  environment: CreditEnvironment,
  params: Fields,
  options: { adultItin?: boolean; childItin?: boolean; expandedAge?: boolean },
): number {
  const { input, federalData } = environment;
  const children = input.filingUnit.dependents.filter(d => d.eitcQualifyingChild);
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
      age: needsAge && a.age >= number(params, "childless-minimum-age", "years") ? minimum : a.age,
    })),
    dependents: input.filingUnit.dependents.map(d => ({ ...d, eligibleSsn: options.childItin ? true : d.eligibleSsn })),
  };
  return earnedIncomeCredit(
    unit,
    Math.round(earnedIncome(input)),
    Math.round(federalLines(input).adjustedGrossIncome),
    federalData,
  );
}
