import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";

export function child(age: number, i: number) {
  return {
    id: `child-${i + 1}`,
    age,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child" as const,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
  };
}

export function household(wages: number[], ages: number[], children: number[]): UsScenario {
  const s = defaultUsScenario();
  const u = s.filingUnit;
  u.filingStatus = wages.length === 2 ? "married-filing-jointly" : "single";
  u.adults = wages.map((grossAnnualWages, i) => ({
    ...u.adults[0],
    id: `adult-${i + 1}`,
    age: ages[i],
    grossAnnualWages,
  }));
  u.dependents = children.map(child);
  return s;
}

export function examples() {
  const worker = household([75000], [35], []);
  worker.tenure = "renter";
  const parent = household([60000], [35], [5]);
  parent.tenure = "renter";
  const family = household([60000, 40000], [40, 38], [5, 9]);
  const retired = household([0, 0], [70, 68], []);
  retired.filingUnit.adults[0].annualQualifyingPension = 30000;
  return { worker, parent, family, retired };
}
