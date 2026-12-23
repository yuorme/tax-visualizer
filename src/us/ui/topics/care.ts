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

/** Everyone the filing unit names. A claim can outlast its person, so a new person never takes one of these IDs. */
export function namedPersonIds(unit: FilingUnit) {
  return new Set([
    ...[...unit.adults, ...unit.dependents].map(member => member.id),
    ...(unit.dependentCare?.persons ?? []).map(person => person.personId),
    ...Object.keys(unit.nmPitRc?.qualifyingCare ?? {}),
    ...Object.keys(unit.nmPitRc?.custodialYearEndAges ?? {}),
    ...Object.keys(unit.paDescendantRelationships ?? {}),
    ...Object.keys(unit.maForm1?.people ?? {}),
    ...(unit.maForm1?.filedCarePersonIds ?? []),
    ...(unit.neForm7203CertifiedChildIds ?? []),
  ]);
}

export function uniqueCarePersonId(unit: FilingUnit, used: ReadonlySet<string>) {
  const taken = new Set([...namedPersonIds(unit), ...used]);
  let n = 1;
  while (taken.has(`care-person-${n}`)) n++;
  return `care-person-${n}`;
}

export function nextCarePerson(
  unit: FilingUnit,
  existing: readonly CareDraftRow[],
  blankExpenses = false,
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
    personId: uniqueCarePersonId(unit, used),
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
    row.personId = uniqueCarePersonId(unit, used);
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

/** New Mexico statements and December ages leave with their child. An empty claim still records no other days. */
function removeNmChildren(unit: FilingUnit, removed: ReadonlySet<string>) {
  if (!unit.nmPitRc) return;
  const nm = { ...unit.nmPitRc };
  const { qualifyingCare, custodialYearEndAges } = nm;
  function remaining<T>(entries: Record<string, T>) {
    return Object.fromEntries(Object.entries(entries).filter(([id]) => !removed.has(id)));
  }
  if (qualifyingCare) nm.qualifyingCare = remaining(qualifyingCare);
  if (custodialYearEndAges) nm.custodialYearEndAges = remaining(custodialYearEndAges);
  unit.nmPitRc = nm;
}

export function applyCareDraft(unit: FilingUnit, draft: CareDraft, clearClaim = false) {
  // Someone outside the household exists only through this claim.
  const removeOthers = (kept: readonly CarePerson[]) => {
    const others = (unit.dependentCare?.persons ?? []).filter(p => !memberById(unit, p.personId));
    removeNmChildren(
      unit,
      new Set(others.map(p => p.personId).filter(id => !kept.some(person => person.personId === id))),
    );
  };
  if (clearClaim) {
    removeOthers([]);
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
  removeOthers(persons);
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

/**
 * Apply every completed entry. A rejected one keeps the same person's last valid value, and a new person waits
 * until complete. Returns true while the draft still holds rejected text.
 */
export function stageCareDraft(unit: FilingUnit, draft: CareDraft, clearClaim = false) {
  function valid(candidate: CareDraft) {
    try {
      applyCareDraft(structuredClone(unit), candidate, clearClaim);
      return true;
    } catch (error) {
      if (error instanceof FieldError) return false;
      throw error;
    }
  }
  if (valid(draft)) {
    applyCareDraft(unit, draft, clearClaim);
    return false;
  }
  // An older claim is replaced as a whole. A person chosen twice does not say whose row was meant.
  if (unit.paScheduleDC || new Set(draft.rows.map(row => row.personId)).size < draft.rows.length) return true;
  const saved = careDraftFromScenario(unit);
  const rows = draft.rows.flatMap(row => {
    const { ageAtCare, netExpenses } = saved.rows.find(last => last.personId === row.personId) ?? row;
    const complete = [row, { ...row, ageAtCare }, { ...row, netExpenses }, { ...row, ageAtCare, netExpenses }].find(
      candidate => valid({ rows: [candidate], excludedBenefits: "" }),
    );
    return complete ? [complete] : [];
  });
  const { excludedBenefits } = valid({ ...draft, rows: [] }) ? draft : saved;
  applyCareDraft(unit, { rows, excludedBenefits });
  return true;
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

function removedMemberIds(previous: FilingUnit, next: FilingUnit) {
  const remaining = new Set([...next.adults, ...next.dependents].map(member => member.id));
  return new Set(
    [...previous.adults, ...previous.dependents].map(member => member.id).filter(id => !remaining.has(id)),
  );
}

/** Keep saved dependent care entries valid when household members are removed or their year-end ages change. */
export function syncDependentCareWithFilingUnit(previous: FilingUnit, next: FilingUnit) {
  const removedIds = removedMemberIds(previous, next);
  if (removedIds.size) removeNmChildren(next, removedIds);
  const care = next.dependentCare;
  if (!care) return;
  const disallowedAdultIds = next.adults.length !== 2 ? new Set(next.adults.map(a => a.id)) : new Set<string>();
  const updatedPersons: CarePerson[] = [];
  for (const person of care.persons) {
    if (removedIds.has(person.personId) || disallowedAdultIds.has(person.personId)) continue;
    const found = memberById(next, person.personId);
    if (found && (person.ageAtCare > found.member.age || person.ageAtCare < found.member.age - 1)) {
      updatedPersons.push({ ...person, ageAtCare: found.member.age });
    } else {
      updatedPersons.push(person);
    }
  }
  const updated: CareClaim = { ...care, persons: updatedPersons };
  if (
    next.meCareProviderExpenses &&
    (updatedPersons.length !== care.persons.length ||
      updatedPersons.some((person, i) => {
        const before = previous.dependents.find(d => d.id === person.personId);
        const after = next.dependents.find(d => d.id === person.personId);
        // Form 2441 residence can change at the first birthday even with the same service age.
        return (
          person !== care.persons[i] ||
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
  const removedIds = removedMemberIds(previous, next);
  const disallowedAdultIds = next.adults.length !== 2 ? new Set(next.adults.map(a => a.id)) : new Set<string>();
  return rows
    .filter(row => !removedIds.has(row.personId) && !disallowedAdultIds.has(row.personId))
    .map(row => {
      const before = memberById(previous, row.personId)?.member.age ?? NaN;
      const after = memberById(next, row.personId)?.member.age ?? NaN;
      const age = Number(row.ageAtCare);
      // The saved claim follows a corrected year-end age. A draft that agreed with the old one does too.
      const agreed = row.ageAtCare !== "" && age <= before && age >= before - 1;
      return agreed && (age > after || age < after - 1) ? { ...row, ageAtCare: String(after) } : row;
    });
}
