import assert from "node:assert/strict";
import path from "node:path";
import { type FilingUnit, parseScenario } from "../../../src/us/contracts/household.ts";
import type { FederalElection, StateBaseInput, StateElection, StateTaxBase } from "../../../src/us/contracts/stages.ts";
import type { Covered, FilingStatus, Jurisdiction, ResolvedInput } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import {
  calculateFederal,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import type { StateBaseOptions } from "../../../src/us/engine/state/base/index.ts";

export const data = loadYear(2026, path.join(import.meta.dirname, "inputs"));
export function complete<T>(result: Covered<T>): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Incomplete coverage");
  return result.value;
}
export const entry = (value: number): ResolvedInput<"USD/year"> => ({
  status: "available",
  value,
  unit: "USD/year",
  origin: "User-entered",
  estimated: false,
});

export interface GoldenCase {
  id: string;
  jurisdiction: Jurisdiction;
  wages: number[];
  status?: FilingStatus;
  stateElection?: StateElection;
  federalElection?: FederalElection;
  ownerTax?: number;
  mortgage?: number;
  gifts?: number;
  medical?: number;
  premiums?: number[];
  afterTax?: boolean;
  traditional?: number[];
  roth?: number[];
  dependents?: number;
  dependentFacts?: Partial<FilingUnit["dependents"][number]>[];
  countyRate?: number;
  cityRate?: number;
  federalSubtraction?: number;
  preliminary?: boolean;
  options?: StateBaseOptions;
  candidateOffset?: number;
  expected: (Partial<Omit<StateTaxBase, "returnLines">> & { returnLines?: Record<string, number> })[];
  expectedPreliminary?: GoldenCase["expected"];
  expectedGap?: { path: string; reason: string };
}

export function inputFor(c: Omit<GoldenCase, "expected" | "id">): StateBaseInput {
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: c.jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {
      annualMortgageInterest: c.mortgage ?? 0,
      annualCharitableGifts: c.gifts ?? 0,
      annualUnreimbursedMedical: c.medical ?? 0,
    },
    filingUnit: {
      filingStatus: c.status ?? (c.wages.length === 2 ? "married-filing-jointly" : "single"),
      eligibleForFilingStatus: true,
      adults: c.wages.map((grossAnnualWages, i) => ({
        id: `adult-${i}`,
        age: 40,
        eligibleSsn: true,
        grossAnnualWages,
        annualHealthPremium: c.premiums?.[i] ?? 0,
        healthPremiumTreatment: c.afterTax ? "after-tax" : "section125",
        traditional401kAnnual: c.traditional?.[i] ?? 0,
        roth401kAnnual: c.roth?.[i] ?? 0,
      })),
      dependents: Array.from({ length: c.dependents ?? c.dependentFacts?.length ?? 0 }, (_, i) => ({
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
        ...c.dependentFacts?.[i],
      })),
    },
  });
  const workers = complete(calculateWageBases(scenario, data.federal));
  const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === c.jurisdiction);
  assert.ok(jurisdiction);
  const column = structuredClone(jurisdiction);
  if (column.jurisdiction === "US-AL") {
    const base = column.incomeTax.base;
    assert.equal(base.status, "available");
    const program = base.programs.find(p => p.id === "al-base");
    assert.ok(program);
    // The pinned collector cases supply gifts already adjusted for Alabama's limits.
    program.params["charitable-agi-floor"] = {
      status: "available",
      value: 0,
      unit: "percent",
      evidence: program.evidence,
    };
  }
  const elections = {
    federal: c.federalElection ?? "standard",
    state: c.stateElection ?? (c.jurisdiction === "US-TN" ? "no-deduction" : "standard"),
  };
  const federalInput = {
    filingUnit: scenario.filingUnit,
    workers,
    data: data.federal,
    scenario,
    candidate: {
      elections,
      estimatedStateLocalIncomeTaxPaid: {
        status: "complete" as const,
        value: {
          value: c.options?.itemizedIncomeOrSalesTax ?? 0,
          unit: "USD/year" as const,
          estimated: true as const,
          method: "preliminary-liabilities-federal-subtraction-disabled" as const,
          evidence: [],
        },
      },
      eligibleGeneralSalesTax: entry(c.options?.itemizedIncomeOrSalesTax ?? 0),
      deductibleRealPropertyTax: entry(c.ownerTax ?? 0),
    },
  };
  const common = {
    filingUnit: scenario.filingUnit,
    workers,
    data: column,
    elections,
    quantities: {
      tenure: scenario.tenure,
      housingSubsidyStatus: "unknown" as const,
      premiumPayer: { workerId: "adult-0", origin: "User-entered" as const },
      annualTaxableSpending: entry(0),
      homeValue: { ...entry(0), unit: "USD" as const },
      monthlyQualifyingRent: { ...entry(0), unit: "USD/month" as const },
      qualifyingRentMonths: { ...entry(0), unit: "months" as const },
      rentBasis: "actual-qualifying-rent" as const,
      annualMiles: { ...entry(0), unit: "miles/year" as const },
      litresPer100Km: { ...entry(0), unit: "L/100km" as const },
      annualGasolineUsGallons: { status: "complete" as const, value: 0 },
      annualMortgageInterest: entry(c.mortgage ?? 0),
      annualCharitableGifts: entry(c.gifts ?? 0),
      annualUnreimbursedMedical: entry(c.medical ?? 0),
      workers: { status: "complete" as const, value: workers },
    },
    jurisdictionInputs: {
      combinedSalesPercent: { ...entry(0), unit: "percent" as const },
      countyEffectivePercentOfGross: { ...entry(c.countyRate ?? 0), unit: "percent" as const },
      cityEffectivePercentOfGross: { ...entry(c.cityRate ?? 0), unit: "percent" as const },
      annualOwnerTax: entry(c.ownerTax ?? 0),
      propertyReliefAlreadyIncluded: false,
      annualQualifyingRent: entry(0),
    },
  };
  return c.preliminary
    ? {
        ...common,
        pass: "preliminary",
        federal: complete(calculateFederalProvisional(federalInput)),
        federalTaxSubtraction: 0,
      }
    : {
        ...common,
        pass: "final",
        federal: { pass: "final", lines: complete(calculateFederal(federalInput)) },
        federalTaxSubtraction: c.federalSubtraction ?? 0,
      };
}

export function assertExpected(actual: readonly StateTaxBase[], expected: GoldenCase["expected"]) {
  assert.equal(actual.length, expected.length);
  expected.forEach((expectedBase, i) => {
    for (const [key, value] of Object.entries(expectedBase)) {
      if (key === "returnLines") {
        for (const [line, expectedLine] of Object.entries(value as Record<string, number>)) {
          assert.equal(actual[i].returnLines[line], expectedLine, `${i}.returnLines.${line}`);
        }
      } else {
        assert.deepEqual(actual[i][key as keyof StateTaxBase], value, `${i}.${key}`);
      }
    }
  });
}
