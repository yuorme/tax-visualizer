import limits from "../../../../data/us/2026/dependent-defaults.json" with { type: "json" };
import type { FilingUnit } from "../../contracts/household.ts";
import {
  ordinaryDependent,
  qualifyingChild,
  relativeIncomeLimit,
  usualCredits,
} from "../../engine/household/dependent-answers.ts";

export { usualCredits };

export const incomeLimit = relativeIncomeLimit.toLocaleString("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

// A short stay alone doesn't settle custody or temporary absences. Disability can
// remove the age test. Only a qualifying relative needs the income test.
export function manualCredit(unit: FilingUnit, index: number) {
  const d = unit.dependents[index];
  if (
    ordinaryDependent(d).automatic ||
    d.childTaxCreditQualifyingChild ||
    d.otherDependentCreditEligible ||
    d.eitcQualifyingChild
  )
    return;
  const child =
    d.relationship !== "other" &&
    (d.permanentlyDisabled ||
      qualifyingChild(
        d,
        unit.adults.map(a => a.age),
      ));
  if (child && d.providedOverHalfOwnSupport) return "eitcQualifyingChild";
  if (d.providedOverHalfOwnSupport || (!child && (d.grossIncome ?? 0) >= relativeIncomeLimit)) return;
  return child && d.eligibleSsn && d.age < limits.childTaxCreditAgeUnder
    ? "childTaxCreditQualifyingChild"
    : "otherDependentCreditEligible";
}

export function creditAssumption(unit: FilingUnit, index: number, assumeClaim = true) {
  const d = unit.dependents[index];
  const { automatic, description, residence } = ordinaryDependent(d);
  if (!automatic) {
    const credit = assumeClaim && manualCredit(unit, index);
    if (!credit) return;
    return {
      credit,
      tip: "Our usual example assumes this person lives with you all year and has no permanent disability. For a separate home, a short stay or a disability, check which credits apply. Unanswered credits count as No.",
    };
  }
  const child = qualifyingChild(
    d,
    unit.adults.map(a => a.age),
  );
  const identity = d.eligibleSsn
    ? ""
    : " We assume a timely ITIN. Only states that allow it count this child for the earned income credit.";
  const relative =
    !assumeClaim || child || d.providedOverHalfOwnSupport || ("grossIncome" in d && d.grossIncome !== undefined)
      ? ""
      : ` We assume gross income below ${incomeLimit}. At or above that amount, clear the credit for other dependents.`;
  return {
    description: `Assumed for dependent ${index + 1} · ${description}.${identity}`,
    withoutSupport: `Assumed for dependent ${index + 1} · ${residence}.${identity}`,
    relative,
  };
}

// Older wage editors marked all three unanswered boxes as defaults even
// for relationships they didn't estimate. Keep the saved claims together
// if recomputing any of those boxes would change the household on opening.
export function restoredDefaults(unit: FilingUnit, defaults: string[]) {
  const keep = new Set(defaults);
  const ages = unit.adults.map(a => a.age);
  for (const [i, d] of unit.dependents.entries()) {
    if (d.relationship === "child" && d.eligibleSsn && ages.some(age => age > d.age)) continue;
    const credits = usualCredits(d, ages);
    const keys = Object.keys(credits) as (keyof typeof credits)[];
    if (keys.some(k => keep.has(`${k}-${i + 1}`) && d[k] !== credits[k]))
      for (const k of keys) keep.delete(`${k}-${i + 1}`);
  }
  return [...keep];
}
