import limits from "../../../../../data/us/2026/dependent-defaults.json" with { type: "json" };
import type { FilingUnit } from "../../../contracts/household.ts";
import { number, type Program, requiredTable, rows, ScheduleGap } from "./parameters.ts";
import type { ScheduleInput } from "./worksheets.ts";

type Dependent = FilingUnit["dependents"][number];

// Attached only to a visitor's copy, shared by the low-income table, personal credit and care.
const assumedLine7B = Symbol("Arkansas dependent claim");

export function arkansasClaimedDependent(person: Dependent) {
  if (assumedLine7B in person) return person[assumedLine7B] === true;
  return person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible;
}

export function ordinaryArkansasClaim(person: Dependent) {
  // §26-51-501(a)(3). AR1000F p. 9 limits the age/student exception to children and stepchildren.
  const exempt =
    (person.relationship === "child" || person.relationship === "stepchild") &&
    person.age < (person.fullTimeStudent ? limits.studentAgeUnder : limits.earnedIncomeAgeUnder);
  const claim = line7BClaim(person);
  if (!claim) return { person };
  if (!exempt && (person.grossIncome ?? 0) >= limits.arkansasDependentIncomeUnder)
    return { person: { ...person, [assumedLine7B]: false } };
  const documentation = typeof claim === "string";
  return {
    person: documentation ? { ...person, [assumedLine7B]: true } : person,
    documentation,
    assumeIncome: !exempt && person.grossIncome === undefined,
  };
}

// Filed returns retain their original claim attestations.
function line7BClaim(person: Dependent): boolean | string {
  if (!arkansasClaimedDependent(person)) return false;
  if (assumedLine7B in person) return true;
  if (person.monthsInHome < 12) {
    if (person.relationship === "foster-child") {
      if (person.age > 0) return false;
      return "Arkansas needs the foster newborn's residence since birth";
    }
    // For a claimed non-newborn coded `other` at 7–11 months, assume an Arkansas-qualifying relationship.
    if (person.relationship === "other" && (person.age === 0 || person.monthsInHome <= 6))
      return "Arkansas needs the specific relationship or full-year household membership";
  }
  if (!person.eligibleSsn)
    return "Arkansas line 7B identification and foreign-dependent eligibility are unresolved for this ITIN claim";
  return true;
}

export function arkansasDependentClaims(dependents: readonly Dependent[]) {
  let confirmed = 0;
  let unresolved = 0;
  let reason = "";
  for (const person of dependents) {
    const claim = line7BClaim(person);
    if (claim === true) confirmed++;
    else if (typeof claim === "string") {
      unresolved++;
      reason = claim;
    }
  }
  return { confirmed, unresolved, reason };
}

export function arkansasLowIncomeTax(p: Program, input: ScheduleInput, agi: number): number | undefined {
  if (input.base.election === "itemized" || input.base.filingStatus === "married-filing-separately") return undefined;
  if (input.base.returnLines.arPensionExemption || input.base.returnLines.arRegularTable) return undefined;
  const allSources = input.base.returnLines.arAllSourceIncome ?? agi;
  const tables = rows(p.params["low-income-tables"]);
  function lookup(group: string) {
    const table = tables.find(table => table.group === group);
    if (!table) throw new ScheduleGap("Missing eligible low-income table");
    return allSources <= number(rows(table.rows).at(-1)?.through) ? requiredTable(table.rows, agi) : undefined;
  }

  // Act 483 §6 uses the federal head definition for this election. Box 3 still governs the ordinary return.
  const status = input.filingUnit.filingStatus;
  if (status === "single") return lookup("single");
  const prefix = status === "head-of-household" ? status : "joint";
  const { confirmed, unresolved, reason } = arkansasDependentClaims(input.filingUnit.dependents);
  if (confirmed >= 2) return lookup(`${prefix}-two-plus-dependents`);
  const tax = lookup(`${prefix}-zero-or-one-dependent`);
  if (confirmed + unresolved >= 2 && lookup(`${prefix}-two-plus-dependents`) !== tax) throw new ScheduleGap(reason);
  return tax;
}
