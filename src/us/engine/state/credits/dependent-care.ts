import type { FilingUnit } from "../../../contracts/household.ts";
import { careResidence } from "../../federal/care.ts";
import { relativeIncomeLimit } from "../../household/dependent-answers.ts";
import { section24Dependent } from "./shared.ts";

type Dependent = FilingUnit["dependents"][number];
type Person = NonNullable<FilingUnit["dependentCare"]>["persons"][number];

// NY §606(c-2) and HRS §235-55.6 include §152(d) dependents. An entry for a
// custodial child also covers a release to the other parent under §152(e).
export function careDependent(d: Dependent, halfYear: number, row?: Person) {
  if (d.providedOverHalfOwnSupport || !(careResidence(d, halfYear, row?.residenceTestMet) ?? d.age === 0)) return false;
  const claimed = section24Dependent(d) || d.ohDependentExemption === true;
  if (d.relationship !== "other") return claimed || d.eitcQualifyingChild || !!row;
  return claimed && !d.dcChildCare?.claimedByAnotherTaxpayer && (d.grossIncome ?? 0) < relativeIncomeLimit;
}

// A failed named test is final. Only unlisted dependents can add a zero-cost place.
export function dependentCarePeople(unit: FilingUnit, halfYear: number) {
  const members = new Map(unit.dependents.map(d => [d.id, d]));
  const people: { person: Person; dependent?: Dependent }[] = [];
  for (const person of unit.dependentCare?.persons ?? []) {
    const dependent = members.get(person.personId);
    members.delete(person.personId);
    if (dependent) {
      if (!careDependent(dependent, halfYear, person)) continue;
    } else {
      if (person.residenceTestMet === false) continue;
      if (unit.adults.some(a => a.id === person.personId) && (unit.adults.length < 2 || !person.incapableOfSelfCare))
        continue;
    }
    people.push({ person, dependent });
  }
  for (const dependent of members.values()) {
    if (careDependent(dependent, halfYear))
      people.push({ dependent, person: { personId: dependent.id, ageAtCare: dependent.age, netExpenses: 0 } });
  }
  return people;
}
