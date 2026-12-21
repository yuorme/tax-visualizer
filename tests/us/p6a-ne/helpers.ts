import assert from "node:assert/strict";
import path from "node:path";
import { beforeEach } from "node:test";
import { complete } from "../../../scripts/us/test-fixtures/complete.ts";
import { yearCopies } from "../../../scripts/us/test-fixtures/year-copies.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { FederalElection, StateBaseInput, StateElection, StateTaxBase } from "../../../src/us/contracts/stages.ts";
import type { Datum, FilingStatus, Jurisdiction, ResolvedInput } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import {
  calculateFederal,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import type { StateBaseOptions } from "../../../src/us/engine/state/base/index.ts";

export { complete };

const copy = yearCopies(loadYear(2026, path.join(import.meta.dirname, "inputs")));
export let data = copy();
beforeEach(() => {
  data = copy();
});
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
  federalSubtraction?: number;
  preliminary?: boolean;
  tenure?: "owner" | "renter";
  rent?: number;
  options?: StateBaseOptions;
  expected: (Partial<Omit<StateTaxBase, "returnLines">> & { returnLines?: Record<string, number> })[];
}

export function inputFor(
  c: Omit<GoldenCase, "expected" | "id">,
  ownerEstimate?: { homeValue: number; rate: Datum<"fraction"> },
): StateBaseInput {
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: c.jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: c.tenure ?? "owner",
    household: {
      homeValue: ownerEstimate?.homeValue,
      ...(c.tenure !== "renter" && { annualMortgageInterest: c.mortgage ?? 0 }),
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
      dependents: Array.from({ length: c.dependents ?? 0 }, (_, i) => ({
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
  const workers = complete(calculateWageBases(scenario, data.federal));
  const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === c.jurisdiction);
  assert.ok(jurisdiction);
  const elections = {
    federal: c.federalElection ?? "standard",
    state:
      c.stateElection ??
      (["US-CT", "US-MA", "US-NH", "US-NJ", "US-PA"].includes(c.jurisdiction) ? "no-deduction" : "standard"),
  };
  const common = {
    filingUnit: scenario.filingUnit,
    workers,
    data: structuredClone(jurisdiction),
    elections,
    quantities: {
      tenure: scenario.tenure,
      housingSubsidyStatus: "unknown" as const,
      premiumPayer: { workerId: "adult-0", origin: "User-entered" as const },
      annualTaxableSpending: entry(0),
      homeValue: { ...entry(scenario.household.homeValue ?? 0), unit: "USD" as const },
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
      countyEffectivePercentOfGross: { ...entry(0), unit: "percent" as const },
      cityEffectivePercentOfGross: { ...entry(0), unit: "percent" as const },
      annualOwnerTax: entry(c.ownerTax ?? 0),
      propertyReliefAlreadyIncluded: false,
      annualQualifyingRent: entry(c.rent ?? 0),
    },
  };
  if (ownerEstimate) {
    common.data.housing.ownerEffectiveRate = ownerEstimate.rate;
    common.jurisdictionInputs.annualOwnerTax = resolveJurisdictionInputs({ scenario, ...common }).annualOwnerTax;
  }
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
      deductibleRealPropertyTax: common.jurisdictionInputs.annualOwnerTax,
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
