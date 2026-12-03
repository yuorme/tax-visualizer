import type { Fields, Program } from "../../../../federal/parameters.ts";
import { CoverageError, number } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

export function dependents(input: CreditInput) {
  return input.filingUnit.dependents.filter(d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible);
}

export function familySize(input: CreditInput): number {
  return input.filingUnit.adults.length + dependents(input).length;
}

export function householdSize(input: CreditInput): number {
  return input.filingUnit.adults.length + input.filingUnit.dependents.filter(d => d.monthsInHome > 0).length;
}

export function poverty(params: Fields, size: number): number {
  return (
    number(params, "poverty-first-person", "USD/year") +
    Math.max(0, size - 1) * number(params, "poverty-additional-person", "USD/year")
  );
}

export function companion(input: CreditInput, collection: "base" | "schedule", id: string): Program {
  const set = input.data.incomeTax[collection];
  if (set.status !== "available") throw new CoverageError(collection, set.reason);
  const matches = set.programs.filter(p => p.program === id && p.filingStatuses.includes(input.base.filingStatus));
  if (matches.length !== 1) throw new CoverageError(id, "Expected exactly one applicable companion program");
  return matches[0];
}

export function assumption(program: Program, derivation: string) {
  return [{ ...program.evidence, basis: "derived" as const, estimated: true, derivation }];
}
