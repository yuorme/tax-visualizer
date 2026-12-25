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
  njClaims?: (typeof residences.jurisdictions)["US-NJ"]["njClaims"];
  dcAnnualLease?: number;
  moOtherPtcEligibility?: boolean;
  coDisabilityBenefitsRuledOut?: boolean;
  utOwnerPriorQualifyingRent?: number;
  mtRefundsReceived?: number;
  /** Whether either spouse elected the Ohio lump sum retirement credit in an earlier year. */
  ohPriorRetirementElection?: boolean;
  ohFullYearEmployerPlan?: boolean;
  ohScheduleAMedicalOnly?: boolean;
  utRenterClaim?: { priorIncome: number; priorQualifyingRent: number; survivingSpouse?: boolean };
  sales?: string;
  alaskaSalesCardAndClaim?: boolean;
  priorRefundIncome?: number;
  alPriorIncome?: { federalTaxable: number; stateAdjusted: number };
  nhHomesteadRelief?: NonNullable<UsScenario["homeOverrides"]>["nhHomesteadRelief"];
}

const parcels: Partial<Record<Jurisdiction, SeniorResidence>> = residences.jurisdictions;

const workingAgeClaims: Partial<Record<Jurisdiction, SeniorResidence>> = residences.workingAgeClaims;

// Only publication scenarios carry these facts. A symbol cannot arrive in
// JSON from a saved draft or link, including one with the old residence tag.
export const ohioPublicationFacts = Symbol("Ohio working household");
export type ExampleScenario = UsScenario & { [ohioPublicationFacts]?: SeniorResidence };

export function ohioExample(scenario: UsScenario): ExampleScenario {
  if (scenario.filingUnit.adults.some(outsideWorkingAgeCoverage)) return scenario;
  return { ...scenario, [ohioPublicationFacts]: workingAgeClaims["US-OH"] };
}

export function seniorResidenceExample(jurisdiction: Jurisdiction) {
  return parcels[jurisdiction];
}

// Only a calculation copy can request the regular effective-rate bill as final.
export const ordinaryOwnerBill = Symbol("ordinary owner bill");
export type OwnerScenario = UsScenario & { [ordinaryOwnerBill]?: true };

export function typicalSeniorHome(scenario: UsScenario, jurisdiction: Jurisdiction): UsScenario | undefined {
  const { adults } = scenario.filingUnit;
  const oldest = Math.max(...adults.map(a => a.age));
  const { from, through } = residences.ownerAgeAtYearEnd;
  if (
    oldest < from ||
    oldest > through ||
    adults.some(a => a.legallyBlind) ||
    scenario.household.homeValue !== undefined ||
    !parcels[jurisdiction]
  )
    return;
  return { ...scenario, seniorResidence: "launch-2026" };
}

// The pinned Kansas worksheet describes its household's zero receipt alongside the parcel.
// A personal return uses only the property assumptions from that example.
export function ownerDescription(residence: SeniorResidence) {
  return residence.ksBaseYear ? residence.owner.replace("EITC receipts, ", "") : residence.owner;
}

export function assumedSeniorResidence(scenario: ExampleScenario, jurisdiction: Jurisdiction) {
  if (scenario.seniorResidence !== "launch-2026") return;
  return scenario.filingUnit.adults.some(outsideWorkingAgeCoverage) ||
    (jurisdiction === "US-WV" && scenario.filingUnit.adults.some(a => a.wvDisabled))
    ? parcels[jurisdiction]
    : jurisdiction === "US-OH"
      ? scenario[ohioPublicationFacts]
      : workingAgeClaims[jurisdiction];
}

// The assumed rolls require a senior who could have qualified in 2025 and use Manchester's 65–74 band.
// Blind claimants need their own exemption facts, including the Nevada allocation.
export function assumedOwnerResidence(scenario: UsScenario, jurisdiction: Jurisdiction) {
  const { adults } = scenario.filingUnit;
  const oldest = Math.max(...adults.map(a => a.age));
  const { from, through } = residences.ownerAgeAtYearEnd;
  // Delaware's current-year school credit is tested separately from the parcel.
  const eligible =
    jurisdiction === "US-DE" ||
    oldest >= from ||
    (jurisdiction === "US-WV" && adults.some(a => a.wvDisabled || a.januaryFirstBirthday));
  return eligible && oldest <= through && !adults.some(a => a.legallyBlind)
    ? assumedSeniorResidence(scenario, jurisdiction)
    : undefined;
}
