import { $, must } from "../../../ui/dom.ts";
import { type FilingUnit, filingUnitSchema } from "../../contracts/household.ts";
import { syncDependentCareWithFilingUnit } from "../topics/care.ts";

type Adult = FilingUnit["adults"][number];
type Dependent = FilingUnit["dependents"][number];
export const maxDependents = 6; // Editor capacity, independent of tax eligibility.
const maximumEditorAge = 120;
const dependentSchema = filingUnitSchema.shape.dependents.element.shape;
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

function readNumber(key: string, name: string) {
  const control = input(key);
  const rounded = control.hasAttribute("data-money") ? wageDollars(control.value) : control.valueAsNumber;
  if (!control.validity.valid || !Number.isSafeInteger(rounded)) {
    control.setAttribute("aria-invalid", "true");
    const range = control.max ? ` from 0 to ${control.max}` : " of zero or more";
    throw new Error(`Enter ${name}${range}.`);
  }
  return rounded;
}

function adultRow(row: HTMLElement, n: number, adult?: Adult) {
  row.innerHTML = `<legend>Earner ${n}</legend><div class="us-pair">
    ${numberField(`wages-${n}`, "Annual gross wages (USD)", null, true)}
    ${numberField(`age-${n}`, "Age at year end", maximumEditorAge)}</div>
    ${check(`ssn-${n}`, "Eligible Social Security number")}`;
  if (adult) {
    input(`wages-${n}`).value = adult.grossAnnualWages.toLocaleString("en-US");
    input(`age-${n}`).value = String(adult.age);
  }
  input(`ssn-${n}`).checked = adult?.eligibleSsn ?? true;
}

function dependentRow(row: HTMLElement, n: number, dep?: Dependent) {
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
      ${numberField(`months-${n}`, "Months in your home", dependentSchema.monthsInHome.maxValue)}
    </div>${checks(otherFacts)}</details>`;
  if (dep) input(`dependent-age-${n}`).value = String(dep.age);
  input(`months-${n}`).value = String(dep?.monthsInHome ?? 12);
  $<HTMLSelectElement>(`us-relationship-${n}`).value = dep?.relationship ?? "child";
  for (const key of [...Object.keys(creditFacts), ...Object.keys(otherFacts)] as (
    | keyof typeof creditFacts
    | keyof typeof otherFacts
  )[])
    input(`${key}-${n}`).checked = dep?.[key] ?? key === "eligibleSsn";
}

function resizeRows(
  container: HTMLElement,
  length: number,
  defaults: Set<string>,
  add: (row: HTMLElement, index: number) => boolean,
) {
  while (container.children.length > length) {
    const last = must(container.lastElementChild, "last household row");
    for (const el of last.querySelectorAll<HTMLInputElement>("[name]")) defaults.delete(el.name);
    last.remove();
  }
  while (container.children.length < length) {
    const index = container.children.length;
    const row = document.createElement("fieldset");
    container.append(row);
    const isNew = add(row, index);
    if (isNew) {
      for (const el of row.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]"))
        if (el.value !== "") defaults.add(el.name);
    }
  }
}

export function showPeople(unit: FilingUnit, defaults: Set<string>) {
  const joint = $<HTMLSelectElement>("us-filing").value === "married-filing-jointly";
  resizeRows($("us-adults"), joint ? 2 : 1, defaults, (row, i) => {
    adultRow(row, i + 1, unit.adults[i]);
    return !unit.adults[i];
  });
  const count = input("count").valueAsNumber;
  // Leave the current rows editable while the count is invalid; never allocate unbounded rows from a link.
  if (Number.isInteger(count) && count >= 0 && count <= maxDependents) {
    resizeRows($("us-dependents"), count, defaults, (row, i) => {
      dependentRow(row, i + 1, unit.dependents[i]);
      return !unit.dependents[i];
    });
  }
}

// Retain the last complete value for an invalid control in the private
// draft only. Other people and completed edits can still advance.
export function readFilingUnit(base: FilingUnit, draft?: { retired: Set<string> }) {
  let invalid: Error | undefined;
  function read(key: string, name: string, previous?: number) {
    try {
      return readNumber(key, name);
    } catch (error) {
      // Care rows are validated as a batch, only after every wage field is complete.
      if (!draft || !(error instanceof Error)) throw error;
      invalid ??= error;
      return previous;
    }
  }
  const selected = filingUnitSchema.shape.filingStatus.parse($<HTMLSelectElement>("us-filing").value);
  // An invalid count leaves the current rows in the form.
  const rows = $("us-dependents").children.length;
  const count = read("count", "a whole number of dependents");
  const ids = new Set([...base.adults, ...base.dependents].map(p => p.id));
  if (draft) {
    // A replacement in the working household must also skip IDs reserved
    // by a statement, even if that person is outside the current roster.
    for (const person of base.dependentCare?.persons ?? []) ids.add(person.personId);
    for (const id of Object.keys(base.nmPitRc?.qualifyingCare ?? {})) ids.add(id);
    for (const id of Object.keys(base.nmPitRc?.custodialYearEndAges ?? {})) ids.add(id);
    for (const id of Object.keys(base.paDescendantRelationships ?? {})) ids.add(id);
    for (const id of Object.keys(base.maForm1?.people ?? {})) ids.add(id);
    for (const id of base.maForm1?.filedCarePersonIds ?? []) ids.add(id);
    for (const id of base.neForm7203CertifiedChildIds ?? []) ids.add(id);
  }
  function newId(prefix: string, n: number) {
    while (ids.has(`${prefix}-${n}`) || draft?.retired.has(`${prefix}-${n}`)) n++;
    const id = `${prefix}-${n}`;
    ids.add(id);
    return id;
  }
  const adults: Adult[] = [];
  const spouses = selected === "married-filing-jointly" ? 2 : 1;
  for (let i = 0; i < spouses; i++) {
    const n = i + 1;
    const grossAnnualWages = read(`wages-${n}`, `annual wages for earner ${n}`, base.adults[i]?.grossAnnualWages);
    const age = read(`age-${n}`, `a whole-number age for earner ${n}`, base.adults[i]?.age);
    if (grossAnnualWages === undefined || age === undefined) break;
    adults.push({
      ...base.adults[i],
      id: base.adults[i]?.id ?? newId("adult", n),
      grossAnnualWages,
      age,
      eligibleSsn: input(`ssn-${n}`).checked,
    });
  }
  // A new spouse joins the household once complete. Until then the other entries keep the previous status.
  const filingStatus = adults.length === spouses ? selected : base.filingStatus;
  const dependents: Dependent[] = [];
  for (let i = 0; i < (count ?? rows); i++) {
    const n = i + 1;
    const age = read(`dependent-age-${n}`, `a whole-number age for dependent ${n}`, base.dependents[i]?.age);
    const monthsInHome = read(
      `months-${n}`,
      `whole months at home for dependent ${n}`,
      base.dependents[i]?.monthsInHome,
    );
    // A new row has no fallback. Keep the completed roster prefix so later
    // controls never inherit its index, and retain the adult edits for reload.
    if (age === undefined || monthsInHome === undefined) break;
    const edited = {
      id: base.dependents[i]?.id ?? newId("dependent", n),
      age,
      monthsInHome,
      relationship: dependentSchema.relationship.parse($<HTMLSelectElement>(`us-relationship-${n}`).value),
      eligibleSsn: input(`eligibleSsn-${n}`).checked,
      fullTimeStudent: input(`fullTimeStudent-${n}`).checked,
      permanentlyDisabled: input(`permanentlyDisabled-${n}`).checked,
      eitcQualifyingChild: input(`eitcQualifyingChild-${n}`).checked,
      childTaxCreditQualifyingChild: input(`childTaxCreditQualifyingChild-${n}`).checked,
      otherDependentCreditEligible: input(`otherDependentCreditEligible-${n}`).checked,
    };
    // Keep the serialized form fields in their original order, then carry
    // forward any other answers for this dependent.
    const other = Object.entries(base.dependents[i] ?? {}).filter(([key]) => !(key in edited));
    dependents.push({ ...edited, ...Object.fromEntries(other) });
  }
  // A link can name more dependents than the form shows. Keep them until the count is corrected.
  if (count === undefined) dependents.push(...base.dependents.slice(rows));
  const unit = { ...base, filingStatus, adults, dependents };
  if (filingStatus !== base.filingStatus) delete unit.caRenterEligible;
  if (!adults.some(a => a.id === unit.defaultPremiumPayerId)) delete unit.defaultPremiumPayerId;
  if (count !== undefined && count < base.dependents.length) {
    const removed = base.dependents.slice(count);
    for (const child of removed) draft?.retired.add(child.id);
    if (unit.nmPitRc?.qualifyingCare) {
      const qualifyingCare = { ...unit.nmPitRc.qualifyingCare };
      for (const child of removed) delete qualifyingCare[child.id];
      unit.nmPitRc = { ...unit.nmPitRc, qualifyingCare };
    }
  }
  syncDependentCareWithFilingUnit(base, unit);
  return { unit, invalid };
}
