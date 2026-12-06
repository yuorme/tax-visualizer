import { federallyClaimable } from "../../../../../contracts/household.ts";
import { CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { claimed } from "./common.ts";

const facts = "https://github.com/yuorme/tax-visualizer/issues/707";
function missing(detail: string): never {
  throw new CoverageError("ma-child-family", `${detail} See ${facts}.`);
}

/** Resident Form 1 line 46 counts people on the return, including a qualifying spouse outside Schedule DI. */
export const massachusettsFamily: CreditComponentDefinition = {
  order: 110,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const unit = input.filingUnit;
    const care = unit.dependentCare;
    const people = care?.persons ?? [];
    const young = number(params, "child-age-under", "years");
    const senior = number(params, "dependent-minimum-age", "years");
    const months = number(params, "child-residence-minimum-months", "months");
    const newborn = number(params, "birth-year-age", "years");
    let count = 0;
    for (const d of unit.dependents) {
      if (d.providedOverHalfOwnSupport) continue;
      const person = people.find(p => p.personId === d.id);
      const dependent = claimed(d) || d.ohDependentExemption === true;
      const resident = person?.residenceTestMet ?? (d.age === newborn || d.monthsInHome >= months);
      const ageQualifies = d.age < young || d.age >= senior;
      if (resident && dependent && (ageQualifies || person?.incapableOfSelfCare)) {
        count++;
        continue;
      }
      // A senior qualifying relative can join the household late in the year. A short stay
      // alone does not tell us whether this was still the dependent's home on December 31.
      if (dependent && d.age >= senior && d.monthsInHome > 0 && !resident)
        missing("Confirm year-end household membership for the senior dependent.");
      // A noncustodial parent can have the signed §152(e) exemption release but cannot claim the child's EITC.
      const possibleRelease =
        dependent && !d.eitcQualifyingChild && ["child", "stepchild", "foster-child"].includes(d.relationship);
      if (!resident && possibleRelease && (d.age < young || person?.incapableOfSelfCare))
        missing("Confirm the noncustodial parent's signed dependency release for Form 1 line 46.");
      if (
        dependent &&
        d.permanentlyDisabled &&
        person?.incapableOfSelfCare === undefined &&
        (resident || possibleRelease)
      )
        missing("Confirm whether the disabled dependent is incapable of self-care.");
      if (!dependent && resident && person?.incapableOfSelfCare)
        missing(
          "Confirm whether the care recipient qualifies under section 21 without the custodial-parent exception.",
        );
    }
    let spouseCount = 0;
    for (const p of people) {
      if (unit.dependents.some(d => d.id === p.personId) || p.residenceTestMet === false) continue;
      if (unit.adults.some(a => a.id === p.personId)) {
        if (unit.filingStatus === "married-filing-jointly" && p.incapableOfSelfCare) spouseCount++;
      } else if (p.incapableOfSelfCare || p.ageAtCare < young || p.ageAtCare + 1 >= senior) {
        missing("Identify the unlisted care recipient's year-end age and Massachusetts dependency or release status.");
      }
    }
    if (spouseCount > 1) missing("Confirm the disability claim for both filers on the single spouse oval.");
    count += spouseCount;
    if (
      unit.filingStatus === "married-filing-jointly" &&
      care?.deemedEarningsMonths?.some(
        m =>
          (m.reason === "incapable" ||
            (m.reason === undefined && !unit.adults.find(a => a.id === m.workerId)?.careFullTimeStudent)) &&
          !people.some(
            p => p.personId === m.workerId && (p.incapableOfSelfCare !== undefined || p.residenceTestMet === false),
          ),
      )
    )
      missing("Confirm year-end incapacity and residence for the spouse with deemed earnings.");
    // An anonymous filed worksheet can include a person outside the dependent roster. A zero allowed
    // federal credit can still have qualifying people. The FSA exclusion alone identifies no new person.
    const lines = federalLines(input).additionalLines;
    if (
      lines.careQualifyingPersons > people.length ||
      (!people.length &&
        (unit.paScheduleDC ||
          lines.careNetExpenses > 0 ||
          lines.dependentCareCredit > 0 ||
          lines.careTentativeCredit > 0 ||
          lines.careExpenseBasis > 0))
    )
      missing("Identify the persons on the saved Form 2441 to determine the Form 1 count.");
    if (
      count &&
      unit.filingStatus !== "head-of-household" &&
      (input.quantities.housingSubsidyStatus === "subsidized" || unit.adults.some(federallyClaimable))
    )
      missing("Confirm that the filer and spouse paid over half the cost of maintaining the home.");
    return { amount: count * number(params, "per-qualifying-person", "USD/year") };
  },
};
