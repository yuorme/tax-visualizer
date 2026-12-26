import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData, UsYearData } from "../../data/schema.ts";
import type { AssumedAnswer } from "./usual-answers.ts";

// Only a temporary filing unit for the wage editor or visitor enables these retries.
// Symbols stay out of saved households, filed returns and links.
export const assumeStateFilingStatus = Symbol("Use federal filing status");

// Only supply missing facts. The roster still decides kinship, months and
// credit eligibility. No one moves out or releases a claim in the usual case.
export function ordinaryDependent(d: FilingUnit["dependents"][number]) {
  const newborn = d.age === 0;
  const relationship =
    d.relationship === "other" ? "parent or relative" : d.relationship === "child" ? "own child" : d.relationship;
  const since = newborn ? "since birth" : `for the last ${d.monthsInHome} months`;
  return {
    resident: newborn || d.monthsInHome > 6,
    member: newborn || d.monthsInHome > 0,
    description: `${relationship} ${newborn || d.monthsInHome ? `living at home ${since}` : "living elsewhere"}, unmarried and not claimed by anyone else`,
  };
}

export function dependentDescription(unit: FilingUnit) {
  return unit.dependents.map((d, i) => `Dependent ${i + 1} (${ordinaryDependent(d).description})`).join(". ");
}

const editor = Symbol("Estimate dependent claims");
export function forWageEditor(year: UsYearData): UsYearData {
  return { ...year, jurisdictions: year.jurisdictions.map(data => ({ ...data, [editor]: true })) };
}

function question(
  state: Jurisdiction,
  path: string,
  label: string,
  effective: string,
  apply: (unit: FilingUnit) => FilingUnit,
  control = "",
) {
  return {
    state,
    path,
    supply({ filingUnit: unit }: UsScenario, answers: AssumedAnswer[], data: JurisdictionData, visitor = false) {
      if ((!visitor && !(editor in data)) || answers.some(a => a.label === label)) return unit;
      const next = apply(unit);
      if (next !== unit) {
        const detail = visitor && state === "US-MS" ? dependentDescription(unit) : "";
        const assumed = detail ? `${effective}. ${detail}` : effective;
        answers.push({
          control,
          label,
          effective: assumed,
          note: visitor && !control ? `${assumed} assumed. Not covered: ${label}.` : `${label} · ${assumed} assumed.`,
        });
      }
      return next;
    },
  };
}

// A child can expose these questions in the wage editor. The same
// answers also apply to low-income adults without dependents.
export const homeAnswers = {
  ksFederalEitcReceived: ["ksFederalEitcReceived", 0, "Federal EITC received for Kansas K-40H (USD)", "$0"],
  wiAdditionalHomesteadIncome: [
    "wiAdditionalHomesteadIncome",
    0,
    "Additional Wisconsin Schedule H receipts (USD)",
    "$0",
  ],
  wiRentIncludesHeat: ["wiRentIncludesHeat", true, "Wisconsin rent includes heat", "Yes"],
} as const;

function home([key, value, label, effective]: (typeof homeAnswers)[keyof typeof homeAnswers]) {
  const kansas = key === "ksFederalEitcReceived";
  return question(
    kansas ? "US-KS" : "US-WI",
    kansas ? "ksHomestead.federalEitcReceived" : key,
    label,
    effective,
    unit => (unit[key] === undefined ? { ...unit, [key]: value } : unit),
    key,
  );
}

export const dependentQuestions = [
  question(
    "US-MS",
    "filingUnit.headOfFamilyMaintenance",
    "Mississippi filing status (a separate state choice is not covered)",
    "Single",
    unit => (unit.filingStatus === "single" ? { ...unit, [assumeStateFilingStatus]: true } : unit),
  ),
  question(
    "US-MS",
    "filingUnit.headOfFamilyMaintenance",
    "Mississippi Head of Family · You maintain the shared home (other arrangements are not covered)",
    "Yes",
    unit => (unit.filingStatus === "head-of-household" ? { ...unit, [assumeStateFilingStatus]: true } : unit),
  ),
  question(
    "US-MS",
    "filingUnit.mississippiHeadOfFamilyResidence",
    "Mississippi home since birth (other newborn living arrangements are not covered)",
    "Yes",
    unit => ({ ...unit, [assumeStateFilingStatus]: true }),
  ),
  question(
    "US-MA",
    "ma-child-family",
    "Massachusetts credit · You paid over half of home upkeep (other cost splits are not covered)",
    "Yes",
    unit =>
      unit.maForm1?.paidOverHalfHomeUpkeep === undefined
        ? { ...unit, maForm1: { ...unit.maForm1, paidOverHalfHomeUpkeep: true } }
        : unit,
  ),
  ...Object.values(homeAnswers).map(home),
];
