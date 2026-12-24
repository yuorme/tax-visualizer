import type { FilingUnit } from "../../contracts/household.ts";
import { newPersonId } from "../people.ts";
import { FieldError } from "./fields.ts";

export const maxCarePersons = 8;
const maximumCareAge = 120;
const wholeNumber = /^\d+$/;
const validNumber = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

type CareClaim = NonNullable<FilingUnit["dependentCare"]>;
type CarePerson = CareClaim["persons"][number];
type CarePaymentList = Extract<CarePerson["netExpenses"], readonly unknown[]>;

export interface CareDraftRow {
  personId: string;
  ageAtCare: string;
  netExpenses: string;
  incapableOfSelfCare: boolean;
  extra?: Omit<CarePerson, "personId" | "ageAtCare" | "netExpenses" | "incapableOfSelfCare">;
  itemizedExpenses?: CarePaymentList;
  itemizedSumText?: string;
}

export interface CareDraft {
  rows: CareDraftRow[];
  excludedBenefits: string;
  /** True while a saved legacy paScheduleDC claim remains active pending replacement entries. */
  legacyPending?: boolean;
}

const OTHER_SENTINEL = "__other__";

export function isOtherSentinel(value: string) {
  return value === OTHER_SENTINEL;
}

export function memberById(unit: FilingUnit, id: string) {
  const depIndex = unit.dependents.findIndex(d => d.id === id);
  if (depIndex >= 0) return { kind: "dependent" as const, index: depIndex, member: unit.dependents[depIndex] };
  const adultIndex = unit.adults.findIndex(a => a.id === id);
  if (adultIndex >= 0) return { kind: "adult" as const, index: adultIndex, member: unit.adults[adultIndex] };
  return undefined;
}

export function carePersonLabel(unit: FilingUnit, personId: string) {
  const found = memberById(unit, personId);
  if (found?.kind === "dependent") return `Dependent ${found.index + 1}`;
  if (found?.kind === "adult") return `Earner ${found.index + 1}`;
  return "Other qualifying person";
}

export function carePersonOptions(unit: FilingUnit, currentId: string): [string, string][] {
  const options: [string, string][] = unit.dependents.map((dep, i) => [dep.id, `Dependent ${i + 1} (age ${dep.age})`]);
  const showAdults = unit.filingStatus === "married-filing-jointly" || unit.adults.some(a => a.id === currentId);
  if (showAdults) {
    for (const [i, adult] of unit.adults.entries()) {
      options.push([adult.id, `Earner ${i + 1} (age ${adult.age})`]);
    }
  }
  const known = Boolean(memberById(unit, currentId));
  options.push([known ? OTHER_SENTINEL : currentId, "Other qualifying person"]);
  return options;
}

export function nextCarePerson(
  unit: FilingUnit,
  existing: readonly CareDraftRow[],
  blankExpenses = false,
  retired = 0,
): CareDraftRow {
  const used = new Set(existing.map(r => r.personId));
  const unusedDependent = unit.dependents.find(d => !used.has(d.id));
  const netExpenses = blankExpenses ? "" : "0";
  if (unusedDependent) {
    return {
      personId: unusedDependent.id,
      ageAtCare: String(unusedDependent.age),
      netExpenses,
      incapableOfSelfCare: false,
    };
  }
  return {
    personId: newPersonId("care-person", unit, { used, retired }),
    ageAtCare: "",
    netExpenses,
    incapableOfSelfCare: false,
  };
}

/** Reassign a care row to another person and clear all person-specific facts from the previous selection. */
export function reassignCareDraftRow(
  unit: FilingUnit,
  rows: readonly CareDraftRow[],
  index: number,
  chosen: string,
  retired = 0,
): CareDraftRow[] {
  const next = rows.map(row => ({ ...row }));
  const row = next[index];
  if (!row) return next;
  if (!isOtherSentinel(chosen) && chosen === row.personId) return next;
  delete row.extra;
  delete row.itemizedExpenses;
  delete row.itemizedSumText;
  row.incapableOfSelfCare = false;
  if (isOtherSentinel(chosen)) {
    const used = new Set(next.filter((_, j) => j !== index).map(r => r.personId));
    row.personId = newPersonId("care-person", unit, { used, retired });
    row.ageAtCare = "";
  } else {
    row.personId = chosen;
    const member = memberById(unit, chosen);
    row.ageAtCare = member ? String(member.member.age) : "";
  }
  return next;
}

export function legacyCareSummary(unit: FilingUnit) {
  const legacy = unit.paScheduleDC;
  if (!legacy) return undefined;
  const total = Math.round(legacy.qualifyingExpenses.reduce((sum, amount) => sum + amount, 0));
  return {
    count: legacy.qualifyingExpenses.length,
    total,
    excluded: legacy.excludedDependentCareBenefits,
  };
}

export function careDraftsFromScenario(unit: FilingUnit): CareDraftRow[] {
  return (unit.dependentCare?.persons ?? []).map(person => {
    const { personId, ageAtCare, netExpenses, incapableOfSelfCare, ...rest } = person;
    const extra = Object.keys(rest).length ? rest : undefined;
    if (Array.isArray(netExpenses)) {
      const sum = Math.round(netExpenses.reduce((total, item) => total + item.amountPaid, 0));
      const sumText = String(sum);
      return {
        personId,
        ageAtCare: String(ageAtCare),
        netExpenses: sumText,
        incapableOfSelfCare: Boolean(incapableOfSelfCare),
        ...(extra && { extra }),
        itemizedExpenses: structuredClone(netExpenses),
        itemizedSumText: sumText,
      };
    }
    return {
      personId,
      ageAtCare: String(ageAtCare),
      netExpenses: String(Math.round(netExpenses)),
      incapableOfSelfCare: Boolean(incapableOfSelfCare),
      ...(extra && { extra }),
    };
  });
}

export function careDraftFromScenario(unit: FilingUnit): CareDraft {
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  return {
    rows: careDraftsFromScenario(unit),
    excludedBenefits: excluded === undefined ? "" : String(Math.round(excluded)),
  };
}

function hasExtraCareFields(claim: CareClaim) {
  return Object.keys(claim).some(key => key !== "persons" && claim[key as keyof CareClaim] !== undefined);
}

function parseCarePersons(unit: FilingUnit, rows: readonly CareDraftRow[]): CarePerson[] {
  if (rows.length > maxCarePersons) {
    throw new FieldError("care-add", `Enter at most ${maxCarePersons} care persons.`);
  }
  const seen = new Set<string>();
  const persons: CarePerson[] = [];
  for (const [index, row] of rows.entries()) {
    const n = index + 1;
    const personId = row.personId.trim();
    if (!personId || isOtherSentinel(personId)) {
      throw new FieldError(`care-person-${n}`, `Choose care person ${n}.`);
    }
    if (seen.has(personId)) {
      throw new FieldError(`care-person-${n}`, "Each person may appear only once on the dependent care claim.");
    }
    seen.add(personId);

    const ageText = row.ageAtCare.trim();
    const ageAtCare = Number(ageText);
    if (!wholeNumber.test(ageText) || !Number.isSafeInteger(ageAtCare) || ageAtCare < 0 || ageAtCare > maximumCareAge) {
      throw new FieldError(
        `care-age-${n}`,
        `Enter age during care for care person ${n} as a whole number from 0 to ${maximumCareAge}.`,
      );
    }
    const found = memberById(unit, personId);
    if (found && (ageAtCare > found.member.age || ageAtCare < found.member.age - 1)) {
      const range = found.member.age === 0 ? "0" : `${found.member.age - 1} or ${found.member.age}`;
      throw new FieldError(
        `care-age-${n}`,
        `Age during care for care person ${n} must be ${range} to match their year-end age (${found.member.age}).`,
      );
    }
    const custodialYearEnd = unit.nmPitRc?.custodialYearEndAges?.[personId];
    if (custodialYearEnd !== undefined && (custodialYearEnd < ageAtCare || custodialYearEnd > ageAtCare + 1)) {
      throw new FieldError(
        `care-age-${n}`,
        `Age during care for care person ${n} must agree with the saved year-end age (${custodialYearEnd}).`,
      );
    }

    const expenseText = row.netExpenses.trim();
    let netExpenses: CarePerson["netExpenses"];
    if (row.itemizedExpenses && expenseText === row.itemizedSumText) {
      netExpenses = structuredClone(row.itemizedExpenses);
    } else {
      const parsed = Number(expenseText);
      if (
        expenseText === "" ||
        !validNumber.test(expenseText) ||
        !Number.isFinite(parsed) ||
        !Number.isSafeInteger(Math.round(parsed))
      ) {
        throw new FieldError(
          `care-expenses-${n}`,
          `Enter annual net care expenses for care person ${n} as a nonnegative dollar amount.`,
        );
      }
      netExpenses = Math.round(parsed);
    }

    persons.push({
      ...row.extra,
      personId,
      ageAtCare,
      ...(row.incapableOfSelfCare && { incapableOfSelfCare: true }),
      netExpenses,
    });
  }
  return persons;
}

function personExpenseTotal(person: CarePerson): number {
  return typeof person.netExpenses === "number"
    ? person.netExpenses
    : person.netExpenses.reduce((sum, item) => sum + item.amountPaid, 0);
}

export function applyCareDraft(unit: FilingUnit, draft: CareDraft, clearClaim = false) {
  if (clearClaim) {
    delete unit.dependentCare;
    delete unit.paScheduleDC;
    delete unit.meCareProviderExpenses;
    return;
  }

  const excludedText = draft.excludedBenefits.trim();
  let excluded: number | undefined;
  if (excludedText !== "") {
    const parsed = Number(excludedText);
    if (!validNumber.test(excludedText) || !Number.isFinite(parsed) || !Number.isSafeInteger(Math.round(parsed))) {
      throw new FieldError(
        "care-excluded",
        "Enter excluded employer dependent care benefits as a nonnegative dollar amount, or clear the field.",
      );
    }
    excluded = Math.round(parsed);
  }

  if (unit.paScheduleDC) {
    const legacy = unit.paScheduleDC;
    const awaitingReplacement =
      draft.rows.length === 0 || (Boolean(draft.legacyPending) && draft.rows.every(r => r.netExpenses.trim() === ""));
    if (awaitingReplacement) {
      if (excluded === undefined) delete legacy.excludedDependentCareBenefits;
      else legacy.excludedDependentCareBenefits = excluded;
      return;
    }
    const persons = parseCarePersons(unit, draft.rows);
    const hasPositiveLegacy = legacy.qualifyingExpenses.some(amount => amount > 0);
    const replacementTotal = persons.reduce((sum, person) => sum + personExpenseTotal(person), 0);
    if (hasPositiveLegacy && replacementTotal === 0) {
      throw new FieldError(
        "care-expenses-1",
        "Enter replacement care expenses above $0, or use Clear dependent care to remove the saved claim.",
      );
    }
    delete unit.paScheduleDC;
    delete unit.meCareProviderExpenses;
    unit.dependentCare = excluded === undefined ? { persons } : { persons, excludedDependentCareBenefits: excluded };
    return;
  }

  const persons = parseCarePersons(unit, draft.rows);
  // The statement describes these particular bills, including who received care.
  const saved = unit.dependentCare?.persons ?? [];
  if (
    unit.meCareProviderExpenses &&
    (persons.length !== saved.length ||
      persons.some(
        (p, i) =>
          p.personId !== saved[i].personId ||
          p.ageAtCare !== saved[i].ageAtCare ||
          !!p.incapableOfSelfCare !== !!saved[i].incapableOfSelfCare ||
          JSON.stringify(p.netExpenses) !== JSON.stringify(saved[i].netExpenses),
      ))
  )
    delete unit.meCareProviderExpenses;
  if (persons.length > 0 || excluded !== undefined || unit.dependentCare) {
    const updated: CareClaim = { ...unit.dependentCare, persons };
    if (excluded === undefined) delete updated.excludedDependentCareBenefits;
    else updated.excludedDependentCareBenefits = excluded;
    if (updated.persons.length === 0 && !hasExtraCareFields(updated)) delete unit.dependentCare;
    else unit.dependentCare = updated;
  }
}

export function applyCareDrafts(unit: FilingUnit, rows: readonly CareDraftRow[], clearClaim = false) {
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  applyCareDraft(
    unit,
    {
      rows: [...rows],
      excludedBenefits: excluded === undefined ? "" : String(Math.round(excluded)),
    },
    clearClaim,
  );
}

/** The first care person whose age during care no longer fits their year-end age. Only the visitor may change either. */
export function careAgeProblem(unit: FilingUnit) {
  for (const { personId, ageAtCare } of unit.dependentCare?.persons ?? []) {
    const age = memberById(unit, personId)?.member.age;
    if (age === undefined || ageAtCare === age || ageAtCare === age - 1) continue;
    const name = carePersonLabel(unit, personId);
    return {
      personId,
      message: `${name}’s age during care is ${ageAtCare}, which doesn’t fit age ${age} at year end. Change either one.`,
    };
  }
}

/** Remove the care entries of household members who have left. */
export function syncDependentCareWithFilingUnit(previous: FilingUnit, next: FilingUnit) {
  const care = next.dependentCare;
  if (!care) return;
  const previousMemberIds = new Set([...previous.adults.map(a => a.id), ...previous.dependents.map(d => d.id)]);
  const nextMemberIds = new Set([...next.adults.map(a => a.id), ...next.dependents.map(d => d.id)]);
  const removedIds = new Set([...previousMemberIds].filter(id => !nextMemberIds.has(id)));
  const disallowedAdultIds = next.adults.length !== 2 ? new Set(next.adults.map(a => a.id)) : new Set<string>();
  const updatedPersons = care.persons.filter(
    ({ personId }) => !removedIds.has(personId) && !disallowedAdultIds.has(personId),
  );
  const updated: CareClaim = { ...care, persons: updatedPersons };
  if (
    next.meCareProviderExpenses &&
    (updatedPersons.length !== care.persons.length ||
      updatedPersons.some(person => {
        const before = previous.dependents.find(d => d.id === person.personId);
        const after = next.dependents.find(d => d.id === person.personId);
        // Form 2441 residence can change at the first birthday even with the same service age.
        return (
          before?.monthsInHome !== after?.monthsInHome ||
          (person.residenceTestMet === undefined && (before?.age === 0) !== (after?.age === 0))
        );
      }))
  )
    delete next.meCareProviderExpenses;
  if (next.adults.length !== 2) delete updated.deemedEarningsMonths;
  if (updated.persons.length === 0 && !hasExtraCareFields(updated)) delete next.dependentCare;
  else next.dependentCare = updated;
}

/** Synchronize in-progress care draft rows when household dependents or filing status change in the top form. */
export function syncCareDraftRows(
  previous: FilingUnit,
  next: FilingUnit,
  rows: readonly CareDraftRow[],
): CareDraftRow[] {
  const previousMemberIds = new Set([...previous.adults.map(a => a.id), ...previous.dependents.map(d => d.id)]);
  const nextMemberIds = new Set([...next.adults.map(a => a.id), ...next.dependents.map(d => d.id)]);
  const removedIds = new Set([...previousMemberIds].filter(id => !nextMemberIds.has(id)));
  const disallowedAdultIds = next.adults.length !== 2 ? new Set(next.adults.map(a => a.id)) : new Set<string>();
  return rows.filter(row => !removedIds.has(row.personId) && !disallowedAdultIds.has(row.personId));
}
