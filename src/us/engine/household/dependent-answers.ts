import limits from "../../../../data/us/2026/dependent-defaults.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData, UsYearData } from "../../data/schema.ts";
import type { AssumedAnswer } from "./usual-answers.ts";

// Only a temporary filing unit for the wage editor or visitor enables these retries.
// Symbols stay out of saved households, filed returns and links.
export const assumeStateFilingStatus = Symbol("Use federal filing status");
export const alabamaSupport = Symbol("Alabama line 14 support");

type Dependent = FilingUnit["dependents"][number];
type Facts = Pick<
  Dependent,
  | "age"
  | "relationship"
  | "monthsInHome"
  | "eligibleSsn"
  | "fullTimeStudent"
  | "permanentlyDisabled"
  | "providedOverHalfOwnSupport"
>;

const relationships = {
  child: "own child",
  stepchild: "stepchild",
  "foster-child": "foster child placed by an agency or court",
  sibling: "brother or sister",
  descendant: "grandchild, niece or nephew",
  other: "parent or relative",
} as const;

// One account of residence for the boxes, state questions and disclosures.
// A zero-year-old is assumed to have been home throughout their life.
export function ordinaryDependent(d: Facts) {
  const newborn = d.age === 0;
  const resident = newborn || d.monthsInHome > limits.monthsAtHomeOver;
  const member = newborn || d.monthsInHome > 0;
  const since = newborn ? "since birth" : d.monthsInHome === 12 ? "all year" : `for the last ${d.monthsInHome} months`;
  const support = d.providedOverHalfOwnSupport
    ? "They provide most of their own support"
    : "You provide most of their support";
  const residence = `${relationships[d.relationship]} ${member ? `living at home ${since}` : "living elsewhere"}, unmarried and not claimed by anyone else`;
  return {
    residence,
    resident,
    member,
    automatic: Number.isSafeInteger(d.age) && d.age >= 0 && resident && !d.permanentlyDisabled,
    description: `${residence}. ${support}`,
  };
}

export const relativeIncomeLimit = limits.relativeIncomeUnder;

// §§152(c), 32(c)(3). The EIC fact is the relationship, residence and age
// test before identification. Federal and ITIN-accepting states count SSNs separately.
export function qualifyingChild(d: Facts, filerAges: readonly number[]) {
  return (
    d.relationship !== "other" &&
    filerAges.some(age => age > d.age) &&
    d.age < (d.fullTimeStudent ? limits.studentAgeUnder : limits.earnedIncomeAgeUnder)
  );
}

export function usualCredits(d: Facts & { grossIncome?: number }, filerAges: readonly number[]) {
  const { automatic } = ordinaryDependent(d);
  const child = automatic && qualifyingChild(d, filerAges);
  // A supported relative outside §152(c) must separately meet §152(d).
  const claimed = automatic && !d.providedOverHalfOwnSupport && (child || (d.grossIncome ?? 0) < relativeIncomeLimit);
  const ctc = claimed && child && d.eligibleSsn && d.age < limits.childTaxCreditAgeUnder;
  return {
    childTaxCreditQualifyingChild: ctc,
    otherDependentCreditEligible: claimed && !ctc,
    eitcQualifyingChild: child,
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
