import residences from "../../../data/us/2026/publication/senior-residences.json" with { type: "json" };
import { outsideWorkingAgeCoverage, type UsScenario } from "../contracts/household.ts";
import type { Jurisdiction } from "../contracts/values.ts";

interface SeniorResidence {
  levies: { taxableValue: number; mills: number; ceiling?: number }[];
  sources: string[];
  owner: string;
  renter?: string;
  vtHomestead?: NonNullable<UsScenario["homeOverrides"]>["vtHomestead"];
  maAssessedValue?: number;
  maWaterSewer?: number;
  billCredit?: number;
  ksBaseYear?: { value: number; tax: number };
  /** Temporary relief for owners who already met the preceding year's age test. */
  priorEligibilityCredit?: number;
  ordinaryPrivatePension?: boolean;
  dcAnnualLease?: number;
  moOtherPtcEligibility?: boolean;
  coDisabilityBenefitsRuledOut?: boolean;
  utOwnerPriorQualifyingRent?: number;
  mtRefundsReceived?: number;
  utRenterClaim?: { priorIncome: number; priorQualifyingRent: number; survivingSpouse?: boolean };
  sales?: string;
  alaskaSalesCardAndClaim?: boolean;
  priorRefundIncome?: number;
  alPriorIncome?: { federalTaxable: number; stateAdjusted: number };
  nhHomesteadRelief?: NonNullable<UsScenario["homeOverrides"]>["nhHomesteadRelief"];
}

const parcels: Partial<Record<Jurisdiction, SeniorResidence>> = residences.jurisdictions;

const workingAgeClaims: Partial<Record<Jurisdiction, SeniorResidence>> = residences.workingAgeClaims;

export function seniorResidenceExample(jurisdiction: Jurisdiction) {
  return parcels[jurisdiction];
}

export function assumedSeniorResidence(scenario: UsScenario, jurisdiction: Jurisdiction) {
  if (scenario.seniorResidence !== "launch-2026") return;
  return scenario.filingUnit.adults.some(outsideWorkingAgeCoverage)
    ? parcels[jurisdiction]
    : workingAgeClaims[jurisdiction];
}

// The assumed rolls require a senior who could have qualified in 2025 and use Manchester's 65–74 band.
// Blind claimants need their own exemption facts, including the Nevada allocation.
export function assumedOwnerResidence(scenario: UsScenario, jurisdiction: Jurisdiction, schoolAge?: number) {
  const { adults } = scenario.filingUnit;
  const oldest = Math.max(...adults.map(a => a.age));
  const { from, through } = residences.ownerAgeAtYearEnd;
  // Delaware uses June of the current year. A January 1 birthday settles that
  // test even when the applicant is a year younger than the generic parcel band.
  const eligible =
    schoolAge === undefined
      ? oldest >= from
      : adults.some(a => a.age > schoolAge || (a.age === schoolAge && a.januaryFirstBirthday));
  return eligible && oldest <= through && !adults.some(a => a.legallyBlind)
    ? assumedSeniorResidence(scenario, jurisdiction)
    : undefined;
}
