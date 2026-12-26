import { $, must } from "../../../ui/dom.ts";
import { type FilingUnit, filingUnitSchema, type UsScenario } from "../../contracts/household.ts";
import limits from "../editor-limits.json" with { type: "json" };
import { type Roster, setFilingStatus } from "../people.ts";
import { syncDependentCareWithFilingUnit } from "../topics/care.ts";
import { incomeLimit, usualCredits } from "./credits.ts";
import { paySlider } from "./pay-slider.ts";

export const maxDependents = 6; // Editor capacity, independent of tax eligibility.
const maximumEditorAge = limits.maximumAge;
const dependentSchema = filingUnitSchema.shape.dependents.element.shape;
// Only offer an amount that can round-trip in a household link.
const incomeField = "grossIncome" in dependentSchema;
const maximumMonths = dependentSchema.monthsInHome.maxValue ?? 12;
const creditFacts = {
  childTaxCreditQualifyingChild: "Child tax credit",
  eitcQualifyingChild: "Earned income credit",
  otherDependentCreditEligible: "Credit for other dependents",
} as const;
const otherFacts = {
  eligibleSsn: "Has a Social Security number",
  fullTimeStudent: "Full-time student",
  permanentlyDisabled: "Permanently disabled",
} as const;

function origin(key: string) {
  return `<small class="us-origin" id="us-origin-${key}"></small>`;
}

export function field(key: string, label: string, control: string) {
  return `<div class="us-field"><div class="us-label"><label for="us-${key}">${label}</label>${origin(key)}</div>
    ${control.replace("CONTROL", `id="us-${key}" name="${key}" form="us-form" aria-describedby="us-origin-${key}"`)}</div>`;
}

function numberField(key: string, label: string, max: number | null = null, money = false, required = true) {
  const limit = max === null ? "" : `max="${max}"`;
  const box = `<input CONTROL type="${money ? "text" : "number"}" min="0" ${limit} ${required ? "required" : ""} autocomplete="off"
    inputmode="${money ? "decimal" : "numeric"}" step="${money ? "any" : "1"}" ${money ? "data-money" : ""}>`;
  return field(
    key,
    label,
    money ? `<div class="money"><span aria-hidden="true">$</span>${box}<span class="per">a year</span></div>` : box,
  );
}

function check(key: string, label: string) {
  return `<div class="us-check"><label><input type="checkbox" id="us-${key}" name="${key}" form="us-form"
    aria-describedby="us-origin-${key}"> ${label}</label>${origin(key)}</div>`;
}

export const input = (key: string) => $<HTMLInputElement>(`us-${key}`);

/** Accept plain and correctly grouped USD; malformed groups must not silently change pay. */
function wageDollars(text: string) {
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
type Fact = keyof typeof creditFacts | keyof typeof otherFacts;
const facts = [...Object.keys(creditFacts), ...Object.keys(otherFacts)] as Fact[];

/** Use the same answers for the boxes and the filing unit. Missing default markers mean explicit answers. */
export function withCreditDefaults(
  entries: Entries,
  defaults: ReadonlySet<string>,
  roster: Roster,
  unit: FilingUnit,
): Entries {
  const assumed = new Map<string, boolean>();
  const filerAges = roster.adults.map((_, i) => Number(entries(`age-${i + 1}`)));
  for (const [i, id] of roster.dependents.entries()) {
    const n = i + 1;
    const grossIncome = entries(`dependent-income-${n}`);
    const credits = usualCredits(
      {
        age: Number(entries(`dependent-age-${n}`)),
        relationship: dependentSchema.relationship.parse(entries(`relationship-${n}`)),
        monthsInHome: Number(entries(`months-${n}`)),
        eligibleSsn: entries(`eligibleSsn-${n}`) === true,
        fullTimeStudent: entries(`fullTimeStudent-${n}`) === true,
        permanentlyDisabled: entries(`permanentlyDisabled-${n}`) === true,
        grossIncome: typeof grossIncome === "number" ? grossIncome : undefined,
        providedOverHalfOwnSupport: unit.dependents.find(d => d.id === id)?.providedOverHalfOwnSupport,
      },
      filerAges,
    );
    for (const [key, value] of Object.entries(credits)) assumed.set(`${key}-${n}`, value);
  }
  return name => (defaults.has(name) ? (assumed.get(name) ?? entries(name)) : entries(name));
}

/** The accepted household as the form's controls hold it. */
export function savedEntries({ home, filingUnit: unit }: UsScenario) {
  const saved: Record<string, Entry> = { home, filing: unit.filingStatus };
  for (const [i, adult] of unit.adults.entries()) {
    saved[`wages-${i + 1}`] = Math.round(adult.grossAnnualWages);
    saved[`age-${i + 1}`] = adult.age;
    saved[`ssn-${i + 1}`] = adult.eligibleSsn;
  }
  for (const [i, dep] of unit.dependents.entries()) {
    saved[`dependent-age-${i + 1}`] = dep.age;
    if ("grossIncome" in dep && typeof dep.grossIncome === "number")
      saved[`dependent-income-${i + 1}`] = dep.grossIncome;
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
  if (control.name.startsWith("dependent-income-") && control.value === "") return undefined;
  if (!control.validity.valid) return Number.NaN;
  return control.hasAttribute("data-money") ? wageDollars(control.value) : control.valueAsNumber;
}

/** An entry as its text box shows it, or undefined to leave the visitor's unreadable text there. */
export function entryText(box: HTMLInputElement, entry: Entry) {
  if (entry === undefined) return "";
  if (!Number.isSafeInteger(entry)) return;
  return box.hasAttribute("data-money") ? Number(entry).toLocaleString("en-US") : String(entry);
}

function payRow(row: HTMLElement, n: number) {
  // A new spouse needs a pay and an age, so both are asked in the same place.
  row.innerHTML =
    numberField(`wages-${n}`, n === 1 ? "Yearly pay" : "Spouse’s yearly pay", null, true) +
    (n === 1 ? "" : numberField(`age-${n}`, "Spouse’s age", maximumEditorAge)) +
    paySlider(n);
}

function adultRow(row: HTMLElement, n: number) {
  row.innerHTML = `<legend>${n === 1 ? "You" : "Your spouse"}</legend>
    ${n === 1 ? numberField(`age-${n}`, "Age on December 31", maximumEditorAge) : ""}
    ${check(`ssn-${n}`, otherFacts.eligibleSsn)}`;
}

const relationships: Record<(typeof dependentSchema.relationship.options)[number], string> = {
  child: "My child",
  stepchild: "Stepchild",
  "foster-child": "Foster child",
  sibling: "Brother or sister",
  descendant: "Grandchild, niece or nephew",
  other: "Parent or other relative I support",
};

function dependentRow(row: HTMLElement, n: number) {
  const options = dependentSchema.relationship.options.map(type => new Option(relationships[type], type).outerHTML);
  const checks = (facts: typeof creditFacts | typeof otherFacts) =>
    Object.entries(facts)
      .map(([key, name]) => check(`${key}-${n}`, name))
      .join("");
  row.innerHTML = `<legend>Child ${n}</legend><div class="us-pair">
    ${numberField(`dependent-age-${n}`, "Age on December 31", maximumEditorAge)}
    ${field(`relationship-${n}`, "Who they are", `<select CONTROL>${options.join("")}</select>`)}</div>
    <p class="us-note" id="us-counts-${n}"></p>
    <details><summary>Credits and other details</summary>
      <div class="lbl-row">May count for <button type="button" class="info" aria-label="About the credits for child ${n}"
        data-tip="Default answers follow the ages and relationship you enter. We assume you support this person and nobody else can claim them. For a qualifying relative with gross income of ${incomeLimit} or more, clear the other dependent credit. For permanent disability or six months or less at home, check each credit yourself. We count newborns from birth. If you change a box, we keep your answer.">i</button></div>
      ${checks(creditFacts)}
      ${numberField(`months-${n}`, "Months they lived with you", maximumMonths)}
      ${checks(otherFacts)}
      ${incomeField ? numberField(`dependent-income-${n}`, "Their gross income for the dependent test (optional)", null, true, false) : ""}</details>`;
}

function resizeRows(
  container: HTMLElement,
  length: number,
  add: (row: HTMLElement, n: number) => void,
  tag: "fieldset" | "div" = "fieldset",
) {
  while (container.children.length > length) must(container.lastElementChild, "last household row").remove();
  while (container.children.length < length) {
    const row = document.createElement(tag);
    container.append(row);
    add(row, container.children.length);
  }
}

/** Which credits a child may count for, in a line under their age. The breakdown says what the household gets. */
export function creditsLine(n: number) {
  const itin = !input(`eligibleSsn-${n}`).checked;
  const names = Object.entries(creditFacts).flatMap(([key, name]) =>
    input(`${key}-${n}`).checked
      ? [
          key === "eitcQualifyingChild" && itin
            ? "earned income credit in some states"
            : name.charAt(0).toLowerCase() + name.slice(1),
        ]
      : [],
  );
  if (input(`dependent-age-${n}`).value === "") return "Enter their age to see which credits they may count for.";
  return names.length
    ? `May count for the ${new Intl.ListFormat("en-US").format(names)}. That also depends on your income.`
    : "Doesn’t count for a credit.";
}

/** Show a row for each person. */
export function showPeople({ adults, dependents }: Roster) {
  resizeRows($("us-pay"), adults.length, payRow, "div");
  resizeRows($("us-adults"), adults.length, adultRow);
  resizeRows($("us-dependents"), dependents.length, dependentRow);
}

function readNumber(entries: Entries, key: string, name: string, max = Number.MAX_SAFE_INTEGER) {
  const entry = entries(key);
  if (typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0 && entry <= max) return entry;
  input(key).setAttribute("aria-invalid", "true");
  throw new Error(
    `Enter ${name}${max === Number.MAX_SAFE_INTEGER ? " for the year. It can be 0" : `, from 0 to ${max}`}.`,
  );
}

/** A missing answer can wait. A filled box must still be valid while the other one is blank. */
export function checkJoiningSpouse(entries: Entries) {
  if (entries("age-2") !== undefined) readNumber(entries, "age-2", "your spouse’s age", maximumEditorAge);
  if (entries("wages-2") !== undefined) readNumber(entries, "wages-2", "your spouse’s pay");
}

/** Read the form over `base`, which no longer has anyone who has left. What the form doesn't show stays as it was. */
export function readFilingUnit(base: FilingUnit, entries: Entries, roster: Roster): FilingUnit {
  const filingStatus = filingUnitSchema.shape.filingStatus.parse(entries("filing"));
  const adults = roster.adults.map((id, i) => {
    const n = i + 1;
    return {
      ...base.adults.find(adult => adult.id === id),
      id,
      grossAnnualWages: readNumber(entries, `wages-${n}`, n === 1 ? "your pay" : "your spouse’s pay"),
      age: readNumber(entries, `age-${n}`, n === 1 ? "your age" : "your spouse’s age", maximumEditorAge),
      eligibleSsn: entries(`ssn-${n}`) === true,
    };
  });
  const dependents = roster.dependents.map((id, i) => {
    const n = i + 1;
    const previous = { ...base.dependents.find(dependent => dependent.id === id) };
    const income = `dependent-income-${n}`;
    if ("grossIncome" in previous) delete previous.grossIncome;
    return {
      ...previous,
      ...(entries(income) !== undefined && {
        grossIncome: readNumber(entries, income, `gross income for dependent ${n}`),
      }),
      id,
      age: readNumber(entries, `dependent-age-${n}`, `an age for child ${n}`, maximumEditorAge),
      monthsInHome: readNumber(entries, `months-${n}`, `the months child ${n} lived with you`, maximumMonths),
      relationship: dependentSchema.relationship.parse(entries(`relationship-${n}`)),
      ...(Object.fromEntries(facts.map(key => [key, entries(`${key}-${n}`) === true])) as Record<Fact, boolean>),
    };
  });
  const unit = { ...base, adults, dependents };
  setFilingStatus(unit, filingStatus);
  syncDependentCareWithFilingUnit(base, unit);
  return unit;
}
