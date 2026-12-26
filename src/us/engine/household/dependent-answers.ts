import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData, UsYearData } from "../../data/schema.ts";
import type { AssumedAnswer } from "./usual-answers.ts";

// Only the wage editor supplies ordinary dependent answers. Filed returns and
// independent worksheets still report missing facts. Never put this in a link.
export const assumeStateFilingStatus = Symbol("Use federal filing status");
export const assumeRelated = Symbol("Other dependent is a relative");
export const assumeArkansasClaim = Symbol("Arkansas line 7B");
const editor = Symbol("Estimate dependent claims");
export function forWageEditor(year: UsYearData): UsYearData {
  return { ...year, jurisdictions: year.jurisdictions.map(data => ({ ...data, [editor]: true })) };
}

function question(
  state: Jurisdiction,
  path: string,
  label: string,
  answer: (unit: FilingUnit) => string,
  apply: (unit: FilingUnit) => FilingUnit,
  control = "filing",
) {
  return {
    state,
    path,
    supply({ filingUnit: unit }: UsScenario, answers: AssumedAnswer[], data: JurisdictionData) {
      if (!(editor in data) || !unit.dependents.length || answers.some(a => a.label === label)) return unit;
      const next = apply(unit);
      if (next !== unit) {
        const effective = answer(unit);
        answers.push({ control, label, effective, note: `${label} · ${effective} assumed.` });
      }
      return next;
    },
  };
}

const status = (unit: FilingUnit) => (unit.filingStatus === "head-of-household" ? "Head of household" : "Single");
const matchFiling = (unit: FilingUnit) => ({ ...unit, [assumeStateFilingStatus]: true });

export const dependentQuestions = [
  question("US-MS", "filingUnit.headOfFamilyMaintenance", "Mississippi filing status", status, matchFiling),
  question(
    "US-MS",
    "filingUnit.mississippiHeadOfFamilyResidence",
    "Mississippi home since birth",
    () => "Yes",
    matchFiling,
  ),
  question("US-AR", "filingUnit.arkansasHomeMaintenance", "Arkansas filing status", status, matchFiling),
  question("US-AR", "filingUnit.arkansasNewbornResidence", "Arkansas home since birth", () => "Yes", matchFiling),
  question("US-AR", "filingUnit.arkansasQualifyingPerson", "Arkansas filing status", status, matchFiling),
  question(
    "US-AL",
    "filingUnit.alabamaHeadOfFamilyQualifyingPerson",
    "Alabama dependent listed as other",
    () => "Qualifying relative",
    unit => ({ ...unit, [assumeRelated]: true }),
    "relationship",
  ),
  ...["filingUnit.dependents", "incomeTax.schedule", "US-AR.incomeTax.schedule"].map(path =>
    question(
      "US-AR",
      path,
      "Arkansas line 7B",
      () => "Only claimed dependents with SSNs",
      unit => ({ ...unit, dependents: unit.dependents.map(d => ({ ...d, [assumeArkansasClaim]: true })) }),
      "eligibleSsn",
    ),
  ),
  question(
    "US-MA",
    "ma-child-family",
    "Massachusetts signed dependency release",
    () => "No",
    unit => massachusetts(unit, "dependency"),
    "months",
  ),
  question(
    "US-MA",
    "ma-child-family",
    "Massachusetts year-end residence for part-year relatives",
    () => "Away",
    unit => massachusetts(unit, "memberAtYearEnd"),
    "months",
  ),
  question(
    "US-KS",
    "ksHomestead.federalEitcReceived",
    "Federal EITC received for Kansas K-40H (USD)",
    () => "$0",
    unit => (unit.ksFederalEitcReceived === undefined ? { ...unit, ksFederalEitcReceived: 0 } : unit),
    "ksFederalEitcReceived",
  ),
];

function massachusetts(unit: FilingUnit, key: "dependency" | "memberAtYearEnd") {
  const original = unit.maForm1?.people;
  const people = Object.assign(Object.create(null) as NonNullable<typeof original>, original);
  let changed = false;
  for (const d of unit.dependents) {
    const facts = people[d.id];
    if (facts?.[key] !== undefined || !(d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible)) continue;
    if (key === "dependency") {
      if (d.eitcQualifyingChild || !["child", "stepchild", "foster-child"].includes(d.relationship)) continue;
      people[d.id] = { ...facts, dependency: "dependent" };
    } else {
      if (d.relationship !== "other" || d.monthsInHome === 12) continue;
      people[d.id] = { ...facts, memberAtYearEnd: false };
    }
    changed = true;
  }
  return changed ? { ...unit, maForm1: { ...unit.maForm1, people } } : unit;
}
