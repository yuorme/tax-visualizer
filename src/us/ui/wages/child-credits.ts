import type { UsScenario } from "../../contracts/household.ts";

type Child = UsScenario["filingUnit"]["dependents"][number];

// PROTOTYPE: these two ages belong in the year's data, with their sources (Schedule 8812 instructions and IRS
// Publication 596). They only choose which boxes a new child starts with. The visitor sees them and can change them.
const childTaxCreditUnder = 17;
const earnedIncomeCreditUnder = 19;

/** What a child usually counts for, from their age. The calculator still tests everything else. */
export function usualCredits(age: number, relationship: Child["relationship"]) {
  const child = relationship !== "other";
  const childTaxCredit = child && age < childTaxCreditUnder;
  return {
    eitcQualifyingChild: child && age < earnedIncomeCreditUnder,
    childTaxCreditQualifyingChild: childTaxCredit,
    otherDependentCreditEligible: !childTaxCredit,
  };
}
