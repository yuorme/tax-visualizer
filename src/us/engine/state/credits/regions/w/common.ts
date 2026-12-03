import type { Fields } from "../../../../federal/parameters.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import {
  amount,
  CoverageError,
  earnedIncome,
  federalEitcMatch,
  federalLines,
  number,
  resolvedEvidence,
  rows,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, CreditResult } from "../../types.ts";

export function arrayNumber(
  p: Fields,
  key: string,
  index: number,
  unit: "USD/year" | "fraction",
  mode: "exact" | "capped-count" = "exact",
): number {
  const values = p[key];
  if (!Array.isArray(values) || !values.length) throw new CoverageError(key, "Expected nonempty datum array");
  const slot = mode === "capped-count" ? Math.min(index, values.length - 1) : index;
  const path = `${key}[${slot}]`;
  return number({ [path]: values[slot] }, path, unit);
}
export function bandRate(p: Fields, key: string, income: number, fallback = 0): number {
  const row = rows(p[key], key).find(r => income <= number(r, "through", "USD/year"));
  return row ? number(row, "rate", "fraction") : fallback;
}
export function people(input: CreditInput): number {
  return input.filingUnit.adults.length + input.filingUnit.dependents.length;
}
export function grossWages(input: CreditInput): number {
  return Math.round(input.workers.reduce((sum, w) => sum + w.grossAnnualWages, 0));
}
/** Preserve the collected decimal rate when subtracting stepped reductions before the form rounds. */
export function roundedSteppedCredit(full: number, steps: number, rate: number): number {
  const [coefficient, exponent = "0"] = rate.toString().split("e");
  const [integer, decimals = ""] = coefficient.split(".");
  const places = decimals.length - Number(exponent);
  const numerator = BigInt(integer + decimals) * 10n ** BigInt(Math.max(0, -places));
  const denominator = 10n ** BigInt(Math.max(0, places));
  const remaining = denominator - BigInt(steps) * numerator;
  return remaining <= 0n ? 0 : roundShare(full, Number(remaining), Number(denominator));
}
export function federalAgi(input: CreditInput): number {
  return Math.round(federalLines(input).adjustedGrossIncome);
}
/** Wage and return lines arrive as numbers. Carry the resolved defaults behind their payroll deductions. */
export function payrollEvidence(input: CreditInput) {
  return input.workers.flatMap(w =>
    w.section125Reduction > 0
      ? resolvedEvidence(w.traditional401k, w.healthPremium)
      : resolvedEvidence(w.traditional401k),
  );
}
export function ownerBill(input: CreditInput): number {
  return amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax");
}
export function alreadyRelieved(input: CreditInput): boolean {
  const bill = input.jurisdictionInputs.annualOwnerTax;
  return (
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    input.jurisdictionInputs.propertyReliefAlreadyIncluded
  );
}

/** Adapt the collector's fraction field to the shared match shape, retaining its datum evidence. */
export const ordinaryMatch: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, program) => {
    const match = federalEitcMatch as CreditComponentDefinition;
    const result = match.calculate(environment, {
      ...program,
      params: { rate: program.params["fraction-of-federal-eitc"] },
    });
    return { amount: Math.round(result.amount), evidence: payrollEvidence(environment.input) };
  },
};

/** State exceptions reuse the national EITC table rather than approximating a denied federal award. */
export function notionalEitc(environment: CreditEnvironment, childlessMinimum?: number): CreditResult {
  const { input, federalData } = environment;
  const unit = input.filingUnit;
  const itin =
    unit.adults.some(a => !a.eligibleSsn) || unit.dependents.some(d => d.eitcQualifyingChild && !d.eligibleSsn);
  const childless = !unit.dependents.some(d => d.eitcQualifyingChild);
  const federalMatch = () => ({ amount: federalLines(input).earnedIncomeCredit, evidence: payrollEvidence(input) });
  if (!itin && (!childless || childlessMinimum === undefined)) return federalMatch();
  if (!federalData) throw new CoverageError("federalData", "State EITC exceptions require national parameters");
  const p = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", unit.filingStatus).params;
  const minimum = number(p, "childless-minimum-age", "years");
  if (!itin && unit.adults.some(a => a.age >= minimum && a.age < number(p, "childless-maximum-age-exclusive", "years")))
    return federalMatch();
  const eligibleAge = childlessMinimum ?? minimum;
  if (
    childless &&
    !unit.adults.some(a => a.age >= eligibleAge && a.age < number(p, "childless-maximum-age-exclusive", "years"))
  )
    return { amount: 0 };
  const amount = earnedIncomeCredit(
    {
      ...unit,
      adults: unit.adults.map(a => ({
        ...a,
        eligibleSsn: true,
        age: childless && a.age >= eligibleAge ? Math.max(a.age, minimum) : a.age,
      })),
      dependents: unit.dependents.map(d => ({ ...d, eligibleSsn: true })),
    },
    earnedIncome(input),
    federalAgi(input),
    federalData,
  );
  return { amount, evidence: payrollEvidence(input) };
}

export function childBand(input: CreditInput, p: Fields, key: string, count: number): number {
  const row = rows(p[key], key).find(r => federalAgi(input) <= number(r, "agi-through", "USD/year"));
  return count * (row ? number(row, "per-child", "USD/year") : number(p, "above-last-band", "USD/year"));
}
