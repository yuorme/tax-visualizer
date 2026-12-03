import assert from "node:assert/strict";
import path from "node:path";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import type { FederalReturnLines, SharedHouseholdQuantities } from "../../../src/us/contracts/stages.ts";
import type { Covered, FilingStatus, Jurisdiction, ResolvedInput, Unit } from "../../../src/us/contracts/values.ts";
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
interface FixtureInputs {
  id: string;
  jurisdiction: Jurisdiction;
  programs?: string[];
  income: number;
  earned?: number;
  wages?: number[];
  stateAgi?: number;
  status?: FilingStatus;
  spouseColumn?: 0 | 1;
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
  subsidy?: SharedHouseholdQuantities["housingSubsidyStatus"];
  ownerTax?: number;
  homeValue?: number;
  federalEitc?: number;
  tax: number;
  taxableIncome?: number;
  exemptions?: number;
  deduction?: number;
  additions?: number;
  subtractions?: number;
  election?: "standard" | "itemized";
  federalTax?: number;
  childMonths?: number[];
  students?: boolean[];
  disabled?: boolean[];
  dependentEligible?: boolean[];
  eitcEligible?: boolean[];
  premiums?: number[];
  traditional401ks?: number[];
  charity?: number;
  medical?: number;
  recapture?: number;
  surcharge?: number;
  m1mtLine29?: number;
}
export type Fixture = FixtureInputs & ({ expected: Record<string, number>; net: number } | { gap: string });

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
        annualHealthPremium: fixture.premiums?.[i] ?? 0,
        healthPremiumTreatment: "after-tax",
        traditional401kAnnual: fixture.traditional401ks?.[i] ?? 0,
      })),
      dependents: (fixture.childAges ?? []).map((age, i) => ({
        id: `child-${i}`,
        age,
        eligibleSsn: fixture.childEligibleSsns?.[i] ?? fixture.eligibleSsn ?? true,
        monthsInHome: fixture.childMonths?.[i] ?? 12,
        relationship: fixture.dependentRelationships?.[i] ?? "child",
        fullTimeStudent: fixture.students?.[i] ?? false,
        permanentlyDisabled: fixture.disabled?.[i] ?? false,
        eitcQualifyingChild: fixture.eitcEligible?.[i] ?? fixture.childrenQualify ?? true,
        childTaxCreditQualifyingChild: (fixture.dependentEligible?.[i] ?? fixture.childrenQualify ?? true) && age < 17,
        otherDependentCreditEligible: (fixture.dependentEligible?.[i] ?? fixture.childrenQualify ?? true) && age >= 17,
      })),
    },
  });
  const workers = complete(calculateWageBases(scenario, data.federal));
  const quantities: SharedHouseholdQuantities = {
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
    annualCharitableGifts: entry(fixture.charity ?? 0, "USD/year"),
    annualUnreimbursedMedical: entry(fixture.medical ?? 0, "USD/year"),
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
    alternativeMinimumTax: 0,
    taxBeforeCredits: fixture.federalTax ?? 0,
    nonrefundableCredits: 0,
    earnedIncomeCredit: fixture.federalEitc ?? 0,
    childTaxCredit: 0,
    additionalChildTaxCredit: 0,
    otherRefundableCredits: 0,
    netIncomeTax: 0,
    additionalLines: {},
  };
  const column = fixture.spouseColumn === undefined ? undefined : scenario.filingUnit.adults[fixture.spouseColumn];
  if (fixture.spouseColumn !== undefined) assert.ok(column, fixture.id);
  const unitId = column ? `state-unit:${column.id}` : "return";
  // A supplied M1MT line 29 accompanies a whole-dollar M1 line 10.
  const regular = fixture.m1mtLine29 === undefined ? fixture.tax : Math.round(fixture.tax);
  const surcharges = (fixture.surcharge ?? 0) + (fixture.m1mtLine29 ?? 0);
  return {
    filingUnit: scenario.filingUnit,
    workers,
    quantities,
    data: jurisdiction,
    elections: { federal: "standard", state: fixture.election ?? "standard" },
    jurisdictionInputs: {
      combinedSalesPercent: entry(0, "percent"),
      countyEffectivePercentOfGross: entry(0, "percent"),
      cityEffectivePercentOfGross: entry(0, "percent"),
      annualOwnerTax: entry(fixture.ownerTax ?? 0, "USD/year"),
      propertyReliefAlreadyIncluded: true,
      annualQualifyingRent: entry(fixture.annualRent ?? 0, "USD/year"),
    },
    base: {
      unitId,
      adultIds: column ? [column.id] : scenario.filingUnit.adults.map(a => a.id),
      filingStatus: column ? "married-filing-separately" : status,
      adjustedGrossIncome: fixture.stateAgi ?? fixture.income,
      additions: fixture.additions ?? 0,
      subtractions: fixture.subtractions ?? 0,
      federalTaxSubtraction: 0,
      deduction: fixture.deduction ?? 0,
      exemptions: fixture.exemptions ?? 0,
      taxableIncome: fixture.taxableIncome ?? fixture.income,
      election: fixture.election ?? "standard",
      returnLines: {},
    },
    schedule: {
      unitId,
      scheduleTax: regular,
      recapture: fixture.recapture ?? 0,
      surcharges,
      taxBeforeCredits: regular + (fixture.recapture ?? 0) + surcharges,
      returnLines: {
        upstreamLine: 123,
        ...(fixture.m1mtLine29 !== undefined && { "mn-minimum-tax": fixture.m1mtLine29 }),
      },
    },
    federal: { pass: "final", lines: federal },
  };
}
export function near(actual: number, expected: number, label = "") {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${label}: ${actual} != ${expected}`);
}
