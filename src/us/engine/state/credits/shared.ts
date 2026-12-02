import type { Evidence, ResolvedInput, StateFilingStatus } from "../../../contracts/values.ts";
import { amount, CoverageError, type Fields, group, number, positive, rows } from "../../federal/parameters.ts";
import type { CreditDefinition, CreditEnvironment, CreditInput } from "./types.ts";

export { amount, CoverageError, group, number, positive, rows };

export function byStatus(params: Fields, key: string, status: StateFilingStatus): number {
  return number(group(params[key], key), status, "USD/year");
}
export function federalLines(input: CreditInput) {
  return input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
}
export function earnedIncome(input: CreditInput): number {
  return input.workers.reduce((sum, worker) => sum + worker.federalIncomeWages, 0);
}
export function qualifyingChildren(input: CreditInput) {
  // Flags attest to the otherwise unrepresented relationship, student, disability and residency tests.
  return input.filingUnit.dependents.filter(child => child.eitcQualifyingChild);
}
export function upperRow(params: Fields, key: string, income: number): Fields | undefined {
  return rows(params[key], key).find(row => income <= number(row, "agi-through", "USD/year"));
}
export function percentage(params: Fields, key: string): number {
  return number(params, key, "percent") / 100;
}
export function regularLiability(input: CreditInput): number {
  return Math.min(input.schedule.taxBeforeCredits, input.schedule.scheduleTax + input.schedule.recapture);
}

export function requiredCredit(credits: ReadonlyMap<string, number>, id: string): number {
  const credit = credits.get(id);
  if (credit === undefined) throw new CoverageError(id, "A prerequisite credit program is missing or ordered too late");
  return credit;
}

/** Shared shape for refundable/nonrefundable state percentages of the federal EITC. */
export function federalEitc(environment: CreditEnvironment, params: Fields): number {
  return federalLines(environment.input).earnedIncomeCredit * percentage(params, "federal-credit-percent");
}
export const federalEitcCredit: CreditDefinition = {
  order: 100,
  refundable: true,
  scope: "filing-unit",
  calculate: (environment, program) => ({ amount: federalEitc(environment, program.params) }),
};

/** A refundable property-tax excess, capped after applying a rate to the WHOLE income. */
export function propertyExcess(tax: number, income: number, rate: number, maximum: number): number {
  return Math.min(maximum, Math.max(0, tax - Math.round(income * rate)));
}

export function resolvedEvidence(...inputs: ResolvedInput[]): Evidence[] {
  return inputs.flatMap(input => (input.status === "available" && input.origin === "Default" ? [input.evidence] : []));
}

export function unsubsidizedRent(input: CreditInput): number {
  if (input.quantities.housingSubsidyStatus !== "unsubsidized") {
    throw new CoverageError(
      "quantities.housingSubsidyStatus",
      input.quantities.housingSubsidyStatus === "unknown"
        ? "Housing subsidy status is required for this renter credit"
        : "Rental supplement amount and public/tax-exempt housing eligibility are unavailable",
    );
  }
  return amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent");
}

/** Decimal truncation specified by a form, with a small binary representation correction. */
export function truncate(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.trunc(value * scale + Number.EPSILON * Math.max(1, value * scale)) / scale;
}
