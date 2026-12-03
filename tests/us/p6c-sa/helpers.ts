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
import { createHouseholdDefaultsResolver, resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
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
  healthPremiums?: number[];
  healthTreatments?: ("section125" | "after-tax")[];
  traditional401k?: number[];
  roth401k?: number[];
  additions?: number;
  stateAgi?: number;
  status?: FilingStatus;
  stateStatus?: StateFilingStatus;
  stateAdultIndex?: number;
  stateDeduction?: number;
  election?: "standard" | "itemized";
  combinedAgi?: number;
  combinedDeduction?: number;
  adultAge?: number;
  adultAges?: number[];
  eligibleSsn?: boolean;
  childEligibleSsns?: boolean[];
  childAges?: number[];
  childMonths?: number[];
  otherDependents?: boolean;
  dependentRelationships?: FilingUnit["dependents"][number]["relationship"][];
  childrenQualify?: boolean;
  tenure?: "owner" | "renter";
  months?: number;
  annualRent?: number;
  useDefaultRent?: boolean;
  ownerTax?: number;
  homeValue?: number;
  federalEitc?: number;
  tax: number;
  taxable?: number;
  subsidy?: "unknown" | "subsidized" | "unsubsidized";
  reliefIncluded?: boolean;
  federalAmt?: number;
  recapture?: number;
  surcharge?: number;
  expected: Record<string, number>;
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
    housingSubsidyStatus: fixture.subsidy,
    household: { qualifyingRentMonths: fixture.months },
    filingUnit: {
      filingStatus: status,
      eligibleForFilingStatus: true,
      adults: wages.map((grossAnnualWages, i) => ({
        id: `adult-${i}`,
        age: fixture.adultAges?.[i] ?? fixture.adultAge ?? 40,
        eligibleSsn: fixture.eligibleSsn ?? true,
        grossAnnualWages,
        annualHealthPremium: fixture.healthPremiums?.[i] ?? 0,
        healthPremiumTreatment: fixture.healthTreatments?.[i],
        traditional401kAnnual: fixture.traditional401k?.[i],
        roth401kAnnual: fixture.roth401k?.[i],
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
        otherDependentCreditEligible: fixture.otherDependents ?? false,
      })),
    },
  });
  const workers = complete(calculateWageBases(scenario, data.federal));
  const quantities: SharedHouseholdQuantities = fixture.useDefaultRent
    ? createHouseholdDefaultsResolver(calculateWageBases)(scenario, data)
    : {
        tenure: scenario.tenure,
        housingSubsidyStatus: fixture.subsidy ?? "unsubsidized",
        premiumPayer: { workerId: "adult-0", origin: "User-entered" },
        annualTaxableSpending: entry(0, "USD/year"),
        homeValue: entry(fixture.homeValue ?? 80000, "USD"),
        monthlyQualifyingRent: entry((fixture.annualRent ?? 0) / (fixture.months ?? 12), "USD/month"),
        qualifyingRentMonths: entry(fixture.months ?? 12, "months"),
        rentBasis: "actual-qualifying-rent",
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
    alternativeMinimumTax: fixture.federalAmt ?? 0,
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
    elections: {
      federal: fixture.election === "itemized" ? "itemized-income-tax" : "standard",
      state: fixture.election ?? "standard",
    },
    jurisdictionInputs: fixture.useDefaultRent
      ? resolveJurisdictionInputs({ scenario, quantities, data: jurisdiction })
      : {
          combinedSalesPercent: entry(0, "percent"),
          countyEffectivePercentOfGross: entry(0, "percent"),
          cityEffectivePercentOfGross: entry(0, "percent"),
          annualOwnerTax: entry(fixture.ownerTax ?? 0, "USD/year"),
          propertyReliefAlreadyIncluded: fixture.reliefIncluded ?? true,
          annualQualifyingRent: entry(fixture.annualRent ?? 0, "USD/year"),
        },
    base: {
      unitId: "return",
      adultIds:
        fixture.stateAdultIndex === undefined
          ? scenario.filingUnit.adults.map(a => a.id)
          : [scenario.filingUnit.adults[fixture.stateAdultIndex].id],
      filingStatus: fixture.stateStatus ?? status,
      adjustedGrossIncome: fixture.stateAgi ?? fixture.income,
      additions: fixture.additions ?? 0,
      subtractions: 0,
      federalTaxSubtraction: 0,
      deduction: fixture.stateDeduction ?? 0,
      exemptions: 0,
      taxableIncome: fixture.taxable ?? fixture.income,
      election: fixture.election ?? "standard",
      returnLines:
        fixture.stateAdultIndex === undefined
          ? {}
          : {
              separateOnOneReturn: 1,
              combinedAdjustedGrossIncome: fixture.combinedAgi ?? fixture.income,
              combinedDeduction: fixture.combinedDeduction ?? 0,
            },
    },
    schedule: {
      unitId: "return",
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
