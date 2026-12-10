// #734: the launch households whose home estimates exceeded the 100 ms offline budget in the #434 publication
// check: every married-filing-jointly profile in Mississippi and DC, and the child-care profiles in Maine. The
// filing units copy the #434 launch profiles (draft PR #735, data/us/2026/publication/profiles.yaml) so this
// stage does not depend on that branch.
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";

type FilingUnit = UsScenario["filingUnit"];
type Tenure = UsScenario["tenure"];
interface Profile {
  id: string;
  filingUnit: FilingUnit;
  household?: Record<string, number>;
  ownerHousehold?: Record<string, number>;
}

const adult = (id: string, age: number, grossAnnualWages: number) => ({ id, age, eligibleSsn: true, grossAnnualWages });
const child = (id: string, age: number) => ({
  id,
  age,
  eligibleSsn: true,
  monthsInHome: 12,
  relationship: "child" as const,
  fullTimeStudent: false,
  permanentlyDisabled: false,
  eitcQualifyingChild: true,
  childTaxCreditQualifyingChild: true,
  otherDependentCreditEligible: false,
});
const joint = (adults: FilingUnit["adults"], dependents: FilingUnit["dependents"] = []) =>
  ({ filingStatus: "married-filing-jointly", eligibleForFilingStatus: true, adults, dependents }) as FilingUnit;

const mfj: Profile[] = [
  { id: "mfj-no-children", filingUnit: joint([adult("adult-1", 45, 70000), adult("adult-2", 43, 50000)]) },
  {
    id: "mfj-two-children",
    filingUnit: joint(
      [adult("adult-1", 40, 60000), adult("adult-2", 38, 40000)],
      [child("child-1", 7), child("child-2", 11)],
    ),
  },
  {
    id: "mfj-child-care",
    filingUnit: {
      ...joint([adult("adult-1", 36, 65000), adult("adult-2", 35, 45000)], [child("child-1", 2), child("child-2", 5)]),
      dependentCare: {
        persons: [
          { personId: "child-1", ageAtCare: 2, netExpenses: 7000 },
          { personId: "child-2", ageAtCare: 5, netExpenses: 5000 },
        ],
      },
    } as FilingUnit,
  },
  {
    id: "mfj-eitc-two-children",
    filingUnit: joint(
      [adult("adult-1", 32, 28000), adult("adult-2", 30, 0)],
      [child("child-1", 2), child("child-2", 7)],
    ),
  },
  {
    id: "mfj-high-itemizing",
    filingUnit: joint(
      [adult("adult-1", 50, 280000), adult("adult-2", 48, 170000)],
      [child("child-1", 12), child("child-2", 15)],
    ),
    household: { annualCharitableGifts: 30000 },
    ownerHousehold: { annualMortgageInterest: 36000 },
  },
  {
    id: "mfj-senior-retired",
    filingUnit: joint([
      {
        ...adult("adult-1", 68, 0),
        annualQualifyingPension: 18000,
        socialSecurityBenefits: { gross: 24000, taxable: 6660, nontaxable: 17340 },
      },
      {
        ...adult("adult-2", 66, 0),
        annualQualifyingPension: 12000,
        socialSecurityBenefits: { gross: 16000, taxable: 4440, nontaxable: 11560 },
      },
    ] as FilingUnit["adults"]),
  },
  {
    id: "mfj-senior-working",
    filingUnit: joint([
      { ...adult("adult-1", 67, 0), socialSecurityBenefits: { gross: 30000, taxable: 25500, nontaxable: 4500 } },
      { ...adult("adult-2", 62, 55000), annualHealthPremium: 0 },
    ] as FilingUnit["adults"]),
  },
];

const hohChildCare: Profile = {
  id: "hoh-child-care",
  filingUnit: {
    filingStatus: "head-of-household",
    eligibleForFilingStatus: true,
    adults: [adult("adult-1", 33, 42000)],
    dependents: [child("child-1", 4)],
    dependentCare: { persons: [{ personId: "child-1", ageAtCare: 4, netExpenses: 6000 }] },
  } as FilingUnit,
};

export interface BudgetCase {
  /** Home jurisdiction, profile ID and tenure, such as US-MS:mfj-high-itemizing/owner. */
  label: string;
  scenario: UsScenario;
}

function cases(home: Jurisdiction, profiles: readonly Profile[]): BudgetCase[] {
  return profiles.flatMap(profile =>
    (["owner", "renter"] as Tenure[]).map(tenure => ({
      label: `${home}:${profile.id}/${tenure}`,
      scenario: parseScenario({
        country: "US",
        year: 2026,
        home,
        residenceAndWork: "full-year-same-jurisdiction",
        employment: "ordinary-covered-private-sector",
        filingUnit: structuredClone(profile.filingUnit),
        tenure,
        household: { ...profile.household, ...(tenure === "owner" ? profile.ownerHousehold : {}) },
      }),
    })),
  );
}

export const budgetCases: BudgetCase[] = [
  ...cases("US-MS", mfj),
  ...cases("US-DC", mfj),
  ...cases("US-ME", [hohChildCare, mfj.find(p => p.id === "mfj-child-care") as Profile]),
];

/** The #434 offline budget for one home estimate in Node (performance.maxBarMilliseconds in PR #735). */
export const maxBarMilliseconds = 100;
