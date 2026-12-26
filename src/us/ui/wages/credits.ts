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

export function usesChildDefaults(d: Facts) {
  return (
    Number.isSafeInteger(d.age) &&
    d.age >= 0 &&
    d.relationship === "child" &&
    d.eligibleSsn &&
    !d.permanentlyDisabled &&
    (d.age === 0 || d.monthsInHome > limits.monthsAtHomeOver)
  );
}

/** Outside the ordinary case the three untouched boxes stay unchecked. */
export function usualCredits(d: Facts, filerAges: readonly number[]) {
  const child = usesChildDefaults(d);
  const claimed = child && !d.providedOverHalfOwnSupport;
  return {
    childTaxCreditQualifyingChild: claimed && d.age < limits.childTaxCreditAgeUnder,
    otherDependentCreditEligible: claimed && d.age >= limits.childTaxCreditAgeUnder,
    eitcQualifyingChild:
      child &&
      filerAges.some(age => d.age < age) &&
      d.age < (d.fullTimeStudent ? limits.studentAgeUnder : limits.earnedIncomeAgeUnder),
  };
}
