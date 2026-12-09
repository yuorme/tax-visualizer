import type { FilingUnit } from "../../contracts/household.ts";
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

export function uniqueCarePersonId(unit: FilingUnit, used: ReadonlySet<string>) {
  const taken = new Set([...unit.adults.map(a => a.id), ...unit.dependents.map(d => d.id), ...used]);
  let n = 1;
  while (taken.has(`care-person-${n}`)) n++;
  return `care-person-${n}`;
}

export function nextCarePerson(unit: FilingUnit, existing: readonly CareDraftRow[]): CareDraftRow {
  const used = new Set(existing.map(r => r.personId));
  const unusedDependent = unit.dependents.find(d => !used.has(d.id));
  if (unusedDependent) {
    return {
      personId: unusedDependent.id,
      ageAtCare: String(unusedDependent.age),
      netExpenses: "0",
      incapableOfSelfCare: false,
    };
  }
  return {
    personId: uniqueCarePersonId(unit, used),
    ageAtCare: "",
    netExpenses: "0",
    incapableOfSelfCare: false,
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

function hasExtraCareFields(claim: CareClaim) {
  return Object.keys(claim).some(key => key !== "persons" && claim[key as keyof CareClaim] !== undefined);
}

export function applyCareDrafts(unit: FilingUnit, rows: readonly CareDraftRow[], clearClaim = false) {
  if (clearClaim) {
    delete unit.dependentCare;
    return;
  }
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

  if (persons.length > 0) {
    delete unit.paScheduleDC;
    unit.dependentCare = { ...unit.dependentCare, persons };
  } else if (unit.dependentCare) {
    if (hasExtraCareFields(unit.dependentCare)) unit.dependentCare = { ...unit.dependentCare, persons: [] };
    else delete unit.dependentCare;
  }
}

/** Keep saved dependent care entries valid when household members are removed or their year-end ages change. */
export function syncDependentCareWithFilingUnit(previous: FilingUnit, next: FilingUnit) {
  const care = next.dependentCare;
  if (!care) return;
  const previousMemberIds = new Set([...previous.adults.map(a => a.id), ...previous.dependents.map(d => d.id)]);
  const nextMemberIds = new Set([...next.adults.map(a => a.id), ...next.dependents.map(d => d.id)]);
  const removedIds = new Set([...previousMemberIds].filter(id => !nextMemberIds.has(id)));
  const updatedPersons: CarePerson[] = [];
  for (const person of care.persons) {
    if (removedIds.has(person.personId)) continue;
    const found = memberById(next, person.personId);
    if (found && (person.ageAtCare > found.member.age || person.ageAtCare < found.member.age - 1)) {
      updatedPersons.push({ ...person, ageAtCare: found.member.age });
    } else {
      updatedPersons.push(person);
    }
  }
  const updated: CareClaim = { ...care, persons: updatedPersons };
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
  return rows.filter(row => !removedIds.has(row.personId));
}
