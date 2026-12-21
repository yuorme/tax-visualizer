import assert from "node:assert/strict";
import path from "node:path";
import { beforeEach } from "node:test";
import { yearCopies } from "../../../scripts/us/test-fixtures/year-copies.ts";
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
import type { CreditInput } from "../../../src/us/engine/state/credits/index.ts";

let copy: ReturnType<typeof yearCopies> | undefined;
let archived: ReturnType<typeof loadYear> | undefined;
beforeEach(() => {
  archived = undefined;
});
export function archivedYear() {
  copy ??= yearCopies(loadYear(2026, path.join(import.meta.dirname, "inputs")));
  archived ??= copy();
  return archived;
}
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
  stateAdultIds?: string[];
  stateStatus?: StateFilingStatus;
  status?: FilingStatus;
  adultAge?: number;
  adultAges?: number[];
  eligibleSsn?: boolean;
  childEligibleSsns?: boolean[];
  childAges?: number[];
  dependentRelationships?: FilingUnit["dependents"][number]["relationship"][];
  childrenQualify?: boolean;
  tenure?: "owner" | "renter";
  months?: number;
  annualRent?: number;
  ownerTax?: number;
  homeValue?: number;
  federalEitc?: number;
  tax: number;
  taxable?: number;
  premium?: number;
  traditional401k?: number;
  federalChild?: number;
  federalAdditionalChild?: number;
  childMonths?: number[];
  childStudents?: boolean[];
  childDisabled?: boolean[];
  childOtherDependents?: boolean[];
  recapture?: number;
  surcharge?: number;
  expected: Record<string, number>;
  net: number;
}

/** Synthetic P6a/P6b lines isolate P6c arithmetic. Wage bases still use the production P5 function. */
export function input(fixture: Fixture, year = archivedYear()): CreditInput {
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
        annualHealthPremium: fixture.premium ?? 0,
        traditional401kAnnual: fixture.traditional401k ?? 0,
        roth401kAnnual: 0,
      })),
      dependents: (fixture.childAges ?? []).map((age, i) => ({
        id: `child-${i}`,
        age,
        eligibleSsn: fixture.childEligibleSsns?.[i] ?? fixture.eligibleSsn ?? true,
        monthsInHome: fixture.childMonths?.[i] ?? 12,
        relationship: fixture.dependentRelationships?.[i] ?? "child",
        fullTimeStudent: fixture.childStudents?.[i] ?? false,
        permanentlyDisabled: fixture.childDisabled?.[i] ?? false,
        eitcQualifyingChild: fixture.childrenQualify ?? true,
        childTaxCreditQualifyingChild: fixture.childrenQualify ?? true,
        otherDependentCreditEligible: fixture.childOtherDependents?.[i] ?? false,
      })),
    },
  });
  const workers = complete(calculateWageBases(scenario, year.federal));
  const quantities: SharedHouseholdQuantities = {
    tenure: scenario.tenure,
    housingSubsidyStatus: "unsubsidized",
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
  const original = year.jurisdictions.find(j => j.jurisdiction === fixture.jurisdiction);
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
    alternativeMinimumTax: 0,
    taxBeforeCredits: 0,
    nonrefundableCredits: 0,
    earnedIncomeCredit: fixture.federalEitc ?? 0,
    childTaxCredit: fixture.federalChild ?? 0,
    additionalChildTaxCredit: fixture.federalAdditionalChild ?? 0,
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
      annualOwnerTax: entry(fixture.ownerTax ?? 0, "USD/year"),
      propertyReliefAlreadyIncluded: true,
      annualQualifyingRent: entry(fixture.annualRent ?? 0, "USD/year"),
    },
    base: {
      unitId: "return",
      adultIds: fixture.stateAdultIds ?? scenario.filingUnit.adults.map(a => a.id),
      filingStatus: fixture.stateStatus ?? status,
      adjustedGrossIncome: fixture.stateAgi ?? fixture.income,
      additions: 0,
      subtractions: 0,
      federalTaxSubtraction: 0,
      deduction: 0,
      exemptions: 0,
      taxableIncome: fixture.taxable ?? fixture.income,
      election: "standard",
      returnLines: {},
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
