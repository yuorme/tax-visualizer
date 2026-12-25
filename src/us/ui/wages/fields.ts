import { $, must } from "../../../ui/dom.ts";
import { type FilingUnit, filingUnitSchema, type UsScenario } from "../../contracts/household.ts";
import type { Roster } from "../people.ts";
import { syncDependentCareWithFilingUnit } from "../topics/care.ts";

export const maxDependents = 6; // Editor capacity, independent of tax eligibility.
const maximumEditorAge = 120;
const dependentSchema = filingUnitSchema.shape.dependents.element.shape;
const maximumMonths = dependentSchema.monthsInHome.maxValue ?? 12;
const creditFacts = {
  eitcQualifyingChild: "Qualifying child for the earned income credit",
  childTaxCreditQualifyingChild: "Qualifying child for the child tax credit",
  otherDependentCreditEligible: "Eligible for the other dependent credit",
} as const;
const otherFacts = {
  eligibleSsn: "Eligible Social Security number",
  fullTimeStudent: "Full-time student",
  permanentlyDisabled: "Permanently disabled",
} as const;

function origin(key: string) {
  return `<small class="us-origin" id="us-origin-${key}"></small>`;
}

export function field(key: string, label: string, control: string) {
  return `<div class="us-field"><div class="us-label"><label for="us-${key}">${label}</label>${origin(key)}</div>
    ${control.replace("CONTROL", `id="us-${key}" name="${key}" aria-describedby="us-origin-${key}"`)}</div>`;
}

export function numberField(key: string, label: string, max: number | null = null, money = false) {
  const limit = max === null ? "" : `max="${max}"`;
  return field(
    key,
    label,
    `<input CONTROL type="${money ? "text" : "number"}" min="0" ${limit} required
    inputmode="${money ? "decimal" : "numeric"}" step="${money ? "any" : "1"}" ${money ? "data-money" : ""}>`,
  );
}

function check(key: string, label: string) {
  return `<div class="us-check"><label><input type="checkbox" id="us-${key}" name="${key}"
    aria-describedby="us-origin-${key}"> ${label}</label>${origin(key)}</div>`;
}

export const input = (key: string) => $<HTMLInputElement>(`us-${key}`);

/** Accept plain and correctly grouped USD; malformed groups must not silently change pay. */
export function wageDollars(text: string) {
  const raw = text.trim();
  return /^(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)
    ? Math.round(Number(raw.replaceAll(",", "")))
    : NaN;
}

/** What one control of the form holds. Text that isn't a number is NaN, and a new person's blank box is undefined. */
export type Entry = string | number | boolean | undefined;
/** Looks up an entry by its control's name. */
export type Entries = (name: string) => Entry;

const newPerson: Record<string, Entry> = {
  ssn: true,
  eligibleSsn: true,
  relationship: "child",
  months: 12,
  eitcQualifyingChild: false,
  childTaxCreditQualifyingChild: false,
  otherDependentCreditEligible: false,
  fullTimeStudent: false,
  permanentlyDisabled: false,
};
/** What a control starts with for a person who isn't in the household yet. */
export const newEntry: Entries = name => newPerson[name.replace(/-\d+$/, "")];
const facts = [...Object.keys(creditFacts), ...Object.keys(otherFacts)] as (
  | keyof typeof creditFacts
  | keyof typeof otherFacts
)[];

/** The accepted household as the form's controls hold it. */
export function savedEntries({ home, filingUnit: unit }: UsScenario) {
  const saved: Record<string, Entry> = { home, filing: unit.filingStatus, count: unit.dependents.length };
  for (const [i, adult] of unit.adults.entries()) {
    saved[`wages-${i + 1}`] = Math.round(adult.grossAnnualWages);
    saved[`age-${i + 1}`] = adult.age;
    saved[`ssn-${i + 1}`] = adult.eligibleSsn;
  }
  for (const [i, dep] of unit.dependents.entries()) {
    saved[`dependent-age-${i + 1}`] = dep.age;
    saved[`relationship-${i + 1}`] = dep.relationship;
    saved[`months-${i + 1}`] = dep.monthsInHome;
    for (const key of facts) saved[`${key}-${i + 1}`] = dep[key];
  }
  return saved;
}

/** What the visitor has just finished entering in a control. */
export function enteredIn(control: HTMLInputElement | HTMLSelectElement): Entry {
  if (control instanceof HTMLSelectElement) return control.value;
  if (control.type === "checkbox") return control.checked;
  if (!control.validity.valid) return Number.NaN;
  return control.hasAttribute("data-money") ? wageDollars(control.value) : control.valueAsNumber;
}

/** An entry as its text box shows it, or undefined to leave the visitor's unreadable text there. */
export function entryText(box: HTMLInputElement, entry: Entry) {
  if (entry === undefined) return "";
  if (!Number.isSafeInteger(entry)) return;
  return box.hasAttribute("data-money") ? Number(entry).toLocaleString("en-US") : String(entry);
}

function adultRow(row: HTMLElement, n: number) {
  row.innerHTML = `<legend>Earner ${n}</legend><div class="us-pair">
    ${numberField(`wages-${n}`, "Annual gross wages (USD)", null, true)}
    ${numberField(`age-${n}`, "Age at year end", maximumEditorAge)}</div>
    ${check(`ssn-${n}`, "Eligible Social Security number")}`;
}

function dependentRow(row: HTMLElement, n: number) {
  const options = dependentSchema.relationship.options.map(
    type => new Option(type.replaceAll("-", " "), type).outerHTML,
  );
  const checks = (facts: typeof creditFacts | typeof otherFacts) =>
    Object.entries(facts)
      .map(([key, name]) => check(`${key}-${n}`, name))
      .join("");
  row.innerHTML = `<legend>Dependent ${n}</legend>
    ${numberField(`dependent-age-${n}`, "Age at year end", maximumEditorAge)}
    <div class="lbl-row">Credit eligibility <button type="button" class="info" aria-label="About dependent credit eligibility"
      data-tip="Check each credit this dependent qualifies for. Age alone does not establish eligibility, so new dependents start with these boxes unchecked.">i</button></div>
    ${checks(creditFacts)}
    <details><summary>Relationship and eligibility details</summary><div class="us-pair">
      ${field(`relationship-${n}`, "Relationship", `<select CONTROL>${options.join("")}</select>`)}
      ${numberField(`months-${n}`, "Months in your home", maximumMonths)}
    </div>${checks(otherFacts)}</details>`;
}

function resizeRows(container: HTMLElement, length: number, add: (row: HTMLElement, n: number) => void) {
  while (container.children.length > length) must(container.lastElementChild, "last household row").remove();
  while (container.children.length < length) {
    const row = document.createElement("fieldset");
    container.append(row);
    add(row, container.children.length);
  }
}

const isCount = (entry: Entry): entry is number =>
  typeof entry === "number" && Number.isInteger(entry) && entry >= 0 && entry <= maxDependents;

/** How many people the entries ask for. While the count is invalid the current rows stay, however many a link asks for. */
export function peopleAskedFor(entries: Entries) {
  const count = entries("count");
  return {
    adults: entries("filing") === "married-filing-jointly" ? 2 : 1,
    ...(isCount(count) && { dependents: count }),
  };
}
/** Show a row for each person. */
export function showPeople({ adults, dependents }: Roster) {
  resizeRows($("us-adults"), adults.length, adultRow);
  resizeRows($("us-dependents"), dependents.length, dependentRow);
}

/**
 * Take out everyone who isn't on the roster, as if that had been accepted before anyone new joined. Whatever else names
 * them goes once the whole household has been read.
 */
function withoutLeavers(before: FilingUnit, { adults, dependents }: Roster): FilingUnit {
  const unit = structuredClone(before);
  unit.adults = unit.adults.filter(({ id }) => adults.includes(id));
  unit.dependents = unit.dependents.filter(({ id }) => dependents.includes(id));
  // A later joint return is with someone else, so it counts as a change of status.
  if (unit.adults.length < before.adults.length) unit.filingStatus = "single";
  syncDependentCareWithFilingUnit(before, unit);
  return unit;
}

export function readFilingUnit(scenario: UsScenario, entries: Entries, roster: Roster): FilingUnit {
  const base = withoutLeavers(scenario.filingUnit, roster);
  function readNumber(key: string, name: string, max = Number.MAX_SAFE_INTEGER) {
    const entry = entries(key);
    if (typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0 && entry <= max) return entry;
    input(key).setAttribute("aria-invalid", "true");
    throw new Error(`Enter ${name}${max === Number.MAX_SAFE_INTEGER ? " of zero or more" : ` from 0 to ${max}`}.`);
  }
  const filingStatus = filingUnitSchema.shape.filingStatus.parse(entries("filing"));
  readNumber("count", "a whole number of dependents", maxDependents);
  const adults = roster.adults.map((id, i) => {
    const n = i + 1;
    return {
      ...base.adults.find(adult => adult.id === id),
      id,
      grossAnnualWages: readNumber(`wages-${n}`, `annual wages for earner ${n}`),
      age: readNumber(`age-${n}`, `a whole-number age for earner ${n}`, maximumEditorAge),
      eligibleSsn: entries(`ssn-${n}`) === true,
    };
  });
  const dependents = roster.dependents.map((id, i) => {
    const n = i + 1;
    const known = base.dependents.find(dependent => dependent.id === id);
    return {
      id,
      age: readNumber(`dependent-age-${n}`, `a whole-number age for dependent ${n}`, maximumEditorAge),
      monthsInHome: readNumber(`months-${n}`, `whole months at home for dependent ${n}`, maximumMonths),
      relationship: dependentSchema.relationship.parse(entries(`relationship-${n}`)),
      eligibleSsn: entries(`eligibleSsn-${n}`) === true,
      fullTimeStudent: entries(`fullTimeStudent-${n}`) === true,
      permanentlyDisabled: entries(`permanentlyDisabled-${n}`) === true,
      eitcQualifyingChild: entries(`eitcQualifyingChild-${n}`) === true,
      childTaxCreditQualifyingChild: entries(`childTaxCreditQualifyingChild-${n}`) === true,
      otherDependentCreditEligible: entries(`otherDependentCreditEligible-${n}`) === true,
      ...(known?.okSalesResident !== undefined && { okSalesResident: known.okSalesResident }),
      ...(known?.neParentOrLegalGuardian !== undefined && { neParentOrLegalGuardian: known.neParentOrLegalGuardian }),
      ...(known?.neQualifyingCareProgram !== undefined && { neQualifyingCareProgram: known.neQualifyingCareProgram }),
      ...(known?.dcChildCare && { dcChildCare: known.dcChildCare }),
    };
  });
  const unit = { ...base, filingStatus, adults, dependents };
  if (filingStatus !== base.filingStatus) delete unit.caRenterEligible;
  if (!adults.some(a => a.id === unit.defaultPremiumPayerId)) delete unit.defaultPremiumPayerId;
  syncDependentCareWithFilingUnit(base, unit);
  return unit;
}
