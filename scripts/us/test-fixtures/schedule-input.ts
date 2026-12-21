import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { FederalElection, StateScheduleCalculator } from "../../../src/us/contracts/stages.ts";
import type { Jurisdiction, ResolvedInput, StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";

export interface Fixture {
  id: string;
  jurisdiction: Jurisdiction;
  filingStatus?: StateFilingStatus;
  taxableIncome: number;
  agi?: number;
  deduction?: number;
  election?: "standard" | "itemized" | "no-deduction";
  dependents?: number;
  wages?: number[];
  pilot?: boolean;
  omitPrograms?: string[];
  returnLines?: Record<string, number>;
  ownerTax?: number;
  federalElection?: FederalElection;
  additions?: number;
  subtractions?: number;
  expected?: { scheduleTax?: number; recapture?: number; surcharges?: number; taxBeforeCredits: number };
  expectedLines?: Record<string, number>;
  gap?: string;
  calculation: string;
}
const entry = (value: number): ResolvedInput<"USD/year"> => ({
  status: "available",
  value,
  unit: "USD/year",
  origin: "User-entered",
  estimated: false,
});
const unavailable = { status: "missing", reason: "Schedule does not consume this fixture quantity" } as const;
export function scheduleInput(f: Fixture, jurisdiction: JurisdictionData): Parameters<StateScheduleCalculator>[0] {
  const filingStatus = f.filingStatus ?? "single";
  const agi = f.agi ?? f.taxableIncome;
  const wages = f.wages ?? (filingStatus === "married-filing-jointly" ? [agi / 2, agi / 2] : [agi]);
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: f.jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: filingStatus === "married-filing-separately" ? "married-filing-jointly" : filingStatus,
      eligibleForFilingStatus: true,
      adults: (filingStatus === "married-filing-separately" && wages.length === 1 ? [...wages, 0] : wages).map(
        (grossAnnualWages, i) => ({ id: `adult-${i}`, age: 40, eligibleSsn: true, grossAnnualWages }),
      ),
      dependents: Array.from({ length: f.dependents ?? 0 }, (_, i) => ({
        id: `child-${i}`,
        age: 10,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      })),
    },
  });
  const workers = scenario.filingUnit.adults.map(adult => ({
    workerId: adult.id,
    grossAnnualWages: adult.grossAnnualWages,
    federalIncomeWages: adult.grossAnnualWages,
    socialSecurityWages: adult.grossAnnualWages,
    medicareWages: adult.grossAnnualWages,
    section125Reduction: 0,
    traditional401kReduction: 0,
    roth401kPayment: 0,
    healthPremium: entry(0),
    healthPremiumTreatment: "section125" as const,
    treatmentOrigin: "User-entered" as const,
    traditional401k: entry(0),
    roth401k: entry(0),
  }));
  const money = { ...unavailable, unit: "USD/year" as const };
  return {
    filingUnit: scenario.filingUnit,
    workers,
    data: jurisdiction,
    elections: { federal: f.federalElection ?? "standard", state: f.election ?? "standard" },
    base: {
      unitId: "state-return",
      adultIds: filingStatus === "married-filing-separately" ? ["adult-0"] : scenario.filingUnit.adults.map(a => a.id),
      filingStatus,
      adjustedGrossIncome: agi,
      additions: f.additions ?? 0,
      subtractions: f.subtractions ?? 0,
      federalTaxSubtraction: 0,
      deduction: f.deduction ?? agi - f.taxableIncome,
      exemptions: 0,
      taxableIncome: f.taxableIncome,
      election: f.election ?? "standard",
      returnLines: { federalAdjustedGrossIncome: agi, ...f.returnLines },
    },
    quantities: {
      tenure: "owner",
      housingSubsidyStatus: "unknown",
      premiumPayer: { workerId: "adult-0", origin: "Default" },
      annualTaxableSpending: money,
      homeValue: { ...unavailable, unit: "USD" },
      monthlyQualifyingRent: { ...unavailable, unit: "USD/month" },
      qualifyingRentMonths: { ...unavailable, unit: "months" },
      rentBasis: "actual-qualifying-rent",
      annualMiles: { ...unavailable, unit: "miles/year" },
      litresPer100Km: { ...unavailable, unit: "L/100km" },
      annualGasolineUsGallons: { status: "incomplete", gaps: [] },
      annualMortgageInterest: money,
      annualCharitableGifts: money,
      annualUnreimbursedMedical: money,
      workers: { status: "complete", value: workers },
    },
    jurisdictionInputs: {
      combinedSalesPercent: { ...unavailable, unit: "percent" },
      countyEffectivePercentOfGross: { ...unavailable, unit: "percent" },
      cityEffectivePercentOfGross: { ...unavailable, unit: "percent" },
      annualOwnerTax: f.ownerTax === undefined ? money : entry(f.ownerTax),
      propertyReliefAlreadyIncluded: false,
      annualQualifyingRent: money,
    },
  };
}
