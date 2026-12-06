import assert from "node:assert/strict";
import path from "node:path";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { DeductionCandidate, FederalElection } from "../../../src/us/contracts/stages.ts";
import type { Covered, FilingStatus, ResolvedInput } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateFederal, calculateWageBases } from "../../../src/us/engine/federal/index.ts";

export const data = loadYear(2026, path.join(import.meta.dirname, "inputs")).federal;
export const entry = (value: number): ResolvedInput<"USD/year"> => ({
  status: "available",
  value,
  unit: "USD/year",
  origin: "User-entered",
  estimated: false,
});
export function complete<T>(result: Covered<T>): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Missing coverage");
  return result.value;
}
export function scenario(
  wages: number[] = [100000],
  status: FilingStatus = wages.length === 2 ? "married-filing-jointly" : "single",
): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home: "US-TX",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: status,
      eligibleForFilingStatus: true,
      dependents: [],
      adults: wages.map((grossAnnualWages, i) => ({
        id: `adult-${i}`,
        age: 40,
        careFullTimeStudent: false,
        eligibleSsn: true,
        grossAnnualWages,
        annualHealthPremium: 0,
      })),
    },
  });
}
export function child(id: string, extras: Partial<UsScenario["filingUnit"]["dependents"][number]> = {}) {
  return {
    id,
    age: 10,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child" as const,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    ...extras,
  };
}
export function candidate(
  election: FederalElection = "standard",
  income = 0,
  sales = 0,
  property = 0,
): DeductionCandidate {
  return {
    elections: { federal: election, state: "standard" },
    estimatedStateLocalIncomeTaxPaid: {
      status: "complete",
      value: {
        value: income,
        unit: "USD/year",
        estimated: true,
        method: "preliminary-liabilities-federal-subtraction-disabled",
        evidence: [],
      },
    },
    eligibleGeneralSalesTax: entry(sales),
    deductibleRealPropertyTax: entry(property),
  };
}
export function calculate(s: UsScenario, c = candidate(), federal = data) {
  return complete(
    calculateFederal({
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, federal)),
      data: federal,
      scenario: s,
      candidate: c,
    }),
  );
}
export function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);
}
