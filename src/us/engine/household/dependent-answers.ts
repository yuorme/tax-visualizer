import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData, UsYearData } from "../../data/schema.ts";
import type { AssumedAnswer } from "./usual-answers.ts";

// Only the wage worker pricing a defaulted child claim enables these retries.
// Symbols stay out of saved households, filed returns and links.
export const assumeStateFilingStatus = Symbol("Use federal filing status");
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
    supply({ filingUnit: unit }: UsScenario, answers: AssumedAnswer[], data: JurisdictionData) {
      if (!(editor in data) || answers.some(a => a.label === label)) return unit;
      const next = apply(unit);
      if (next !== unit) answers.push({ control, label, effective, note: `${label} · ${effective} assumed.` });
      return next;
    },
  };
}

function home(key: "ksFederalEitcReceived" | "wiAdditionalHomesteadIncome" | "wiRentIncludesHeat", label: string) {
  const kansas = key === "ksFederalEitcReceived";
  const heat = key === "wiRentIncludesHeat";
  return question(
    kansas ? "US-KS" : "US-WI",
    kansas ? "ksHomestead.federalEitcReceived" : key,
    label,
    heat ? "Yes" : "$0",
    unit => (unit[key] === undefined ? { ...unit, [key]: heat ? true : 0 } : unit),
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
  home("ksFederalEitcReceived", "Federal EITC received for Kansas K-40H (USD)"),
  home("wiAdditionalHomesteadIncome", "Additional Wisconsin Schedule H receipts (USD)"),
  home("wiRentIncludesHeat", "Wisconsin rent includes heat"),
];
