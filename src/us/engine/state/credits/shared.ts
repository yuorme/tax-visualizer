import type { Evidence, ResolvedInput, StateFilingStatus } from "../../../contracts/values.ts";
import type { ProgramSet } from "../../../data/schema.ts";
import type { Program } from "../../federal/parameters.ts";
import { amount, CoverageError, type Fields, group, number, positive, rows } from "../../federal/parameters.ts";
import { decimalSum, totalIncomeWages } from "../../wage-arithmetic.ts";
import type {
  CreditComponentDefinition,
  CreditDefinition,
  CreditEnvironment,
  CreditInput,
  PropertyBillRelief,
} from "./types.ts";

export { amount, CoverageError, group, number, positive, rows };

export function unmodelled(program: Program): boolean {
  const p = program.params;
  return p["model-enabled"] === false || p["modelled-at-launch"] === false || p["not-yet-modelled"] === true;
}

/** Find the modeled credit used by a state itemized worksheet. The credit stage validates coverage. */
export function itemizationCredit(set: ProgramSet, formula: string, status: StateFilingStatus) {
  return set.status === "available"
    ? set.programs.find(p => p.program === formula && p.filingStatuses.includes(status) && !unmodelled(p))
    : undefined;
}

export function dataRefundability(program: Program): boolean {
  if (typeof program.params.refundable !== "boolean")
    throw new CoverageError(program.id, "Expected jurisdiction refundability metadata");
  return program.params.refundable;
}

export function byStatus(params: Fields, key: string, status: StateFilingStatus): number {
  return number(group(params[key], key), status, "USD/year");
}
export function federalLines(input: Pick<CreditInput, "federal">) {
  return input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
}

/** Keep the paid expense at bill precision until the receiving form rounds it. */
export function propertyTaxAfterRelief(bill: number, relief: number): number {
  return Math.max(0, decimalSum(bill, -relief));
}
/** Use the same award in the state credit ledger and in Schedule A's net real estate tax. */
export function propertyBillCredit(
  order: number,
  propertyBillRelief: PropertyBillRelief,
  refundability?: CreditComponentDefinition["refundability"],
): CreditComponentDefinition {
  return {
    order,
    scope: "filing-unit",
    refundability,
    propertyBillRelief,
    calculate: ({ input }, program) =>
      propertyBillRelief(
        {
          ...input,
          filingStatus: input.base.filingStatus,
          adjustedGrossIncome: federalLines(input).adjustedGrossIncome,
        },
        program,
      ),
  };
}
export function earnedIncome(input: Pick<CreditInput, "workers">): number {
  return totalIncomeWages(input.workers);
}
export function section24Dependent(d: CreditInput["filingUnit"]["dependents"][number]): boolean {
  return d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible;
}
export function claimedDependents(input: Pick<CreditInput, "filingUnit">) {
  return input.filingUnit.dependents.filter(section24Dependent);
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
export function regularLiability(input: Pick<CreditInput, "schedule">): number {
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
  scope: "filing-unit",
  calculate: (environment, program) => ({ amount: federalEitc(environment, program.params) }),
};

/** Shared collected match shape: MI and OH select refundability using the same entry-level flag. */
export const federalEitcMatch: CreditDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: federalLines(input).earnedIncomeCredit * number(params, "rate", "fraction"),
  }),
};

export const verifiedZeroCredit: CreditDefinition = {
  order: 0,
  scope: "state-unit",
  refundability: program => program.params.refundable === true,
  calculate: () => ({ amount: 0 }),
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
