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

// The assumption list creates its links after collecting all the descriptions.
// Use those links for both the accepted answer markers and navigation, even
// when another edit is already pending in the form.
function showCreditNote(n: number, credit: string, description: string) {
  const list = document.getElementById("us-assumed-list");
  const needs = document.getElementById("us-needs");
  if (!list || !needs) return;
  const explanation = Array.from(list.querySelectorAll<HTMLElement>(".us-note")).find(
    p => p.textContent === description,
  );
  if (!explanation || explanation.hidden) return;
  const answer = (key: string) => list.querySelector<HTMLButtonElement>(`button[data-control="us-${key}-${n}"]`);
  const target = answer(credit);
  if (
    !target ||
    !answer("childTaxCreditQualifyingChild") ||
    !answer("otherDependentCreditEligible") ||
    !answer("eitcQualifyingChild")
  ) {
    explanation.remove();
    return;
  }
  explanation.hidden = true;
  explanation.id = `us-credit-help-${n}`;
  const line = document.createElement("p");
  const link = document.createElement("button");
  link.type = "button";
  link.className = "linkbtn";
  link.textContent = `Dependent ${n} · Credits left off`;
  link.setAttribute("aria-describedby", explanation.id);
  link.onclick = () => target.click();
  const info = document.createElement("button");
  info.type = "button";
  info.className = "info";
  info.textContent = "i";
  info.setAttribute("aria-label", `About credits left off for dependent ${n}`);
  info.dataset.tip = description;
  line.append(link, " ", info);
  needs.append(line);
}

export function creditAssumption(unit: FilingUnit, index: number, assumeClaim = true) {
  const d = unit.dependents[index];
  const { automatic, description, residence } = ordinaryDependent(d);
  if (!automatic) {
    const credit = assumeClaim && manualCredit(unit, index);
    if (!credit) return;
    const help = `Dependent ${index + 1} · Our usual example assumes this person lives with you all year and has no permanent disability. For a separate home, a short stay or a disability, check which credits apply. Unanswered credits count as No.`;
    if (typeof document !== "undefined") queueMicrotask(() => showCreditNote(index + 1, credit, help));
    return { description: help, relative: "" };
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
