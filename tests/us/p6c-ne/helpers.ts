import assert from "node:assert/strict";
import path from "node:path";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import type { FederalReturnLines, SharedHouseholdQuantities } from "../../../src/us/contracts/stages.ts";
import type {
  Covered,
  FilingStatus,
  Jurisdiction,
  ResolvedInput,
  StateFilingStatus,
  Unit,
} from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { type CreditInput, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";

export const data = loadYear(2026, path.join(import.meta.dirname, "inputs"));
export const calculate = createStateCreditCalculator({ federalData: data.federal });
export function complete<T>(result: Covered<T>): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Missing credit coverage");
  return result.value;
}
export function entry<U extends Unit>(value: number, unit: U): ResolvedInput<U> {
  return { status: "available", value, unit, origin: "User-entered", estimated: false };
}
export interface Fixture {
  id: string;
  jurisdiction: Jurisdiction;
  programs?: string[];
  income: number;
  earned?: number;
  wages?: number[];
  stateAgi?: number;
  taxableIncome?: number;
  status?: FilingStatus;
  stateStatus?: StateFilingStatus;
  splitAdult?: 0 | 1;
  adultAge?: number;
  adultAges?: number[];
  eligibleSsn?: boolean;
  childEligibleSsns?: boolean[];
  childAges?: number[];
  childMonths?: number[];
  otherDependents?: boolean[];
  dependentRelationships?: FilingUnit["dependents"][number]["relationship"][];
  childrenQualify?: boolean;
  tenure?: "owner" | "renter";
  months?: number;
  annualRent?: number;
  rentBasis?: SharedHouseholdQuantities["rentBasis"];
  annualRentDefault?: boolean;
  monthsDefault?: boolean;
  ownerTax?: number | null;
  reliefIncluded?: boolean;
  propertyElection?: number;
  subsidy?: "unsubsidized" | "subsidized" | "unknown";
  section125?: number;
  traditional401k?: number;
  federalEitc?: number;
  tax: number;
  recapture?: number;
  surcharge?: number;
  expected: Record<string, number>;
  absentCredits?: string[];
  net: number;
}

/** Synthetic P6a/P6b lines isolate P6c arithmetic. Wage bases still use the production P5 function. */
export function input(fixture: Fixture): CreditInput {
  const earned = fixture.earned ?? fixture.income;
  const status = fixture.status ?? "single";
  const wages = fixture.wages ?? (status === "married-filing-jointly" ? [earned, 0] : [earned]);
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: fixture.jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: fixture.tenure ?? "owner",
    household: {},
    filingUnit: {
      filingStatus: status,
      eligibleForFilingStatus: true,
      adults: wages.map((grossAnnualWages, i) => ({
        id: `adult-${i}`,
        age: fixture.adultAges?.[i] ?? fixture.adultAge ?? 40,
        eligibleSsn: fixture.eligibleSsn ?? true,
        grossAnnualWages,
        annualHealthPremium: i === 0 ? (fixture.section125 ?? 0) : 0,
        traditional401kAnnual: i === 0 ? (fixture.traditional401k ?? 0) : 0,
      })),
      dependents: (fixture.childAges ?? []).map((age, i) => ({
        id: `child-${i}`,
        age,
        eligibleSsn: fixture.childEligibleSsns?.[i] ?? fixture.eligibleSsn ?? true,
        monthsInHome: fixture.childMonths?.[i] ?? 12,
        relationship: fixture.dependentRelationships?.[i] ?? "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: fixture.childrenQualify ?? true,
        childTaxCreditQualifyingChild: fixture.childrenQualify ?? true,
        otherDependentCreditEligible: fixture.otherDependents?.[i] ?? false,
      })),
    },
  });
  const workers = complete(calculateWageBases(scenario, data.federal));
  const adultIds = scenario.filingUnit.adults.map(a => a.id);
  const splitId = fixture.splitAdult === undefined ? undefined : adultIds[fixture.splitAdult];
  const unitId = splitId ? `state-unit:${splitId}` : "return";
  const quantities: SharedHouseholdQuantities = {
    tenure: scenario.tenure,
    housingSubsidyStatus: fixture.subsidy ?? "unsubsidized",
    premiumPayer: { workerId: "adult-0", origin: "User-entered" },
    annualTaxableSpending: entry(0, "USD/year"),
    homeValue: entry(80000, "USD"),
    monthlyQualifyingRent: entry((fixture.annualRent ?? 0) / (fixture.months ?? 12), "USD/month"),
    qualifyingRentMonths: entry(fixture.months ?? 12, "months"),
    rentBasis: fixture.rentBasis ?? "actual-qualifying-rent",
    annualMiles: entry(0, "miles/year"),
    litresPer100Km: entry(0, "L/100km"),
    annualGasolineUsGallons: { status: "complete", value: 0 },
    annualMortgageInterest: entry(0, "USD/year"),
    annualCharitableGifts: entry(0, "USD/year"),
    annualUnreimbursedMedical: entry(0, "USD/year"),
    workers: { status: "complete", value: workers },
  };
  const original = data.jurisdictions.find(j => j.jurisdiction === fixture.jurisdiction);
  assert.ok(original);
  const jurisdiction = structuredClone(original);
  const defaultEvidence = {
    sources: ["p4-ne-me-fairness-2025"],
    vintage: "2026",
    basis: "derived" as const,
    estimated: true,
    derivation:
      "Test monthly qualifying rent multiplied by default qualifying months; rent basis remains independent of provenance.",
  };
  if (fixture.monthsDefault)
    quantities.qualifyingRentMonths = {
      status: "available",
      value: fixture.months ?? 12,
      unit: "months",
      origin: "Default",
      evidence: defaultEvidence,
    };
  if (fixture.programs) {
    for (const collection of [jurisdiction.incomeTax.credits]) {
      assert.equal(collection.status, "available");
      if (collection.status !== "available") throw new Error("No programs");
      collection.programs = collection.programs.filter(p => fixture.programs?.includes(p.program));
    }
    const housing = jurisdiction.housingCredits;
    assert.equal(housing.status, "available");
    if (housing.status !== "available") throw new Error("No housing programs");
    housing.programs = housing.programs.filter(p => fixture.programs?.includes(p.program));
    // Empty available collections are synthetic engine inputs, not persisted loader fixtures.
  }
  const federal: FederalReturnLines = {
    adjustedGrossIncome: fixture.income,
    modifiedAdjustedGrossIncome: fixture.income,
    taxableIncome: 0,
    deduction: 0,
    allowedSalt: 0,
    regularIncomeTax: 0,
    alternativeMinimumTax: 0,
    taxBeforeCredits: 0,
    nonrefundableCredits: 0,
    earnedIncomeCredit: fixture.federalEitc ?? 0,
    childTaxCredit: 0,
    additionalChildTaxCredit: 0,
    otherRefundableCredits: 0,
    netIncomeTax: 0,
    additionalLines: {},
  };
  return {
    filingUnit: scenario.filingUnit,
    workers,
    quantities,
    data: jurisdiction,
    elections: { federal: "standard", state: "standard" },
    jurisdictionInputs: {
      combinedSalesPercent: entry(0, "percent"),
      countyEffectivePercentOfGross: entry(0, "percent"),
      cityEffectivePercentOfGross: entry(0, "percent"),
      annualOwnerTax:
        fixture.ownerTax === null
          ? { status: "missing", unit: "USD/year", reason: "Owner bill unavailable" }
          : entry(fixture.ownerTax ?? 0, "USD/year"),
      propertyReliefAlreadyIncluded: fixture.reliefIncluded ?? true,
      annualQualifyingRent: fixture.annualRentDefault
        ? {
            status: "available",
            value: fixture.annualRent ?? 0,
            unit: "USD/year",
            origin: "Default",
            evidence: defaultEvidence,
          }
        : entry(fixture.annualRent ?? 0, "USD/year"),
    },
    base: {
      unitId,
      adultIds: splitId ? [splitId] : adultIds,
      filingStatus: splitId ? "married-filing-separately" : (fixture.stateStatus ?? status),
      adjustedGrossIncome: fixture.stateAgi ?? fixture.income,
      additions: 0,
      subtractions: 0,
      federalTaxSubtraction: 0,
      deduction: 0,
      exemptions: 0,
      taxableIncome: fixture.taxableIncome ?? fixture.income,
      election: "standard",
      returnLines: fixture.propertyElection === undefined ? {} : { propertyTaxCreditElected: fixture.propertyElection },
    },
    schedule: {
      unitId,
      scheduleTax: fixture.tax,
      recapture: fixture.recapture ?? 0,
      surcharges: fixture.surcharge ?? 0,
      taxBeforeCredits: fixture.tax + (fixture.recapture ?? 0) + (fixture.surcharge ?? 0),
      returnLines: { upstreamLine: 123 },
    },
    federal: { pass: "final", lines: federal },
  };
}
export function near(actual: number, expected: number, label = "") {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${label}: ${actual} != ${expected}`);
}
