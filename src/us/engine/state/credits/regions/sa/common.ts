import type { Fields, Program } from "../../../../federal/parameters.ts";
import { CoverageError, number, percentage, rows } from "../../shared.ts";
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

/** Marginal contributions accumulate over income slices, unlike the shared whole-income excess shape. */
export function contribution(params: Fields, income: number): number {
  const bands = rows(params["income-contribution-bands"], "income-contribution-bands");
  return bands.reduce((sum, band, i) => {
    const from = number(band, "from", "USD/year");
    const next = bands[i + 1];
    const through = next ? number(next, "from", "USD/year") : Infinity;
    return sum + Math.max(0, Math.min(income, through) - from) * percentage(band, "rate");
  }, 0);
}

/** Missing prior-year wages/housing and assets use the ordinary-household assumptions documented with coverage. */
export function housingIncome(input: CreditInput): number {
  return Math.max(0, Math.round(input.workers.reduce((sum, w) => sum + w.grossAnnualWages, 0)));
}

export function assumption(program: Program, derivation: string) {
  return [{ ...program.evidence, basis: "derived" as const, estimated: true, derivation }];
}
