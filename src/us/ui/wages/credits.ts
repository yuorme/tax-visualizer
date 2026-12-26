import limits from "../../../../data/us/2026/dependent-defaults.json" with { type: "json" };
import type { FilingUnit } from "../../contracts/household.ts";

type Facts = Pick<
  FilingUnit["dependents"][number],
  | "age"
  | "relationship"
  | "monthsInHome"
  | "eligibleSsn"
  | "fullTimeStudent"
  | "permanentlyDisabled"
  | "providedOverHalfOwnSupport"
>;

/** Ordinary dependent assumptions only. The engine separately checks SSNs when counting children for federal EITC. */
export function usualCredits(d: Facts, filerAges: readonly number[]) {
  const known = Number.isSafeInteger(d.age) && d.age >= 0;
  const resident = d.age === 0 || d.monthsInHome > limits.monthsAtHomeOver;
  const child = known && resident && d.relationship !== "other";
  const younger =
    (d.relationship !== "sibling" && d.relationship !== "descendant") || filerAges.some(age => d.age < age);
  const claimed = known && !d.providedOverHalfOwnSupport;
  const ctc = claimed && child && d.eligibleSsn && d.age < limits.childTaxCreditAgeUnder;
  return {
    childTaxCreditQualifyingChild: ctc,
    otherDependentCreditEligible: claimed && !ctc,
    eitcQualifyingChild:
      child &&
      (d.permanentlyDisabled ||
        (younger && d.age < (d.fullTimeStudent ? limits.studentAgeUnder : limits.earnedIncomeAgeUnder))),
  };
}
