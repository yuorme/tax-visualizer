import type { StateBaseInput, StateElection, StateTaxBase } from "../../../contracts/stages.ts";
import type { StateFilingStatus } from "../../../contracts/values.ts";
import { amount, CoverageError, type Fields, group, number } from "../../federal/parameters.ts";

export { amount, CoverageError, covered, group, number, positive } from "../../federal/parameters.ts";

export const federalLines = (input: StateBaseInput) =>
  input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;

export function byStatus(fields: Fields, key: string, status: StateFilingStatus): number {
  return number(group(fields[key], key), status, "USD/year");
}

export function flag(fields: Fields, key: string): boolean {
  if (typeof fields[key] !== "boolean") throw new CoverageError(key, "Expected a boolean parameter");
  return fields[key];
}

export function finiteAmount(value: number, path: string): number {
  if (!Number.isFinite(value) || value < 0) throw new CoverageError(path, "Expected a finite nonnegative amount");
  return value;
}

/** All launch income is wages; exclusions operate on accepted P5 reductions, never requested contributions. */
export function conformWages(
  input: StateBaseInput,
  exclusions: { section125: boolean; traditional401k: boolean; roth401k: boolean },
  startingPoint: "federal-agi" | "federal-taxable" | "gross-wages" = "federal-agi",
) {
  const federal = federalLines(input);
  const gross = input.workers.reduce((sum, w) => sum + w.grossAnnualWages, 0);
  const health = input.workers.reduce((sum, w) => sum + w.section125Reduction, 0);
  const traditional = input.workers.reduce((sum, w) => sum + w.traditional401kReduction, 0);
  const roth = input.workers.reduce((sum, w) => sum + w.roth401kPayment, 0);
  const additions =
    startingPoint === "gross-wages"
      ? 0
      : (exclusions.section125 ? 0 : health) + (exclusions.traditional401k ? 0 : traditional);
  const subtractions =
    (exclusions.roth401k ? roth : 0) +
    (startingPoint === "gross-wages"
      ? (exclusions.section125 ? health : 0) + (exclusions.traditional401k ? traditional : 0)
      : 0);
  const startingIncome =
    startingPoint === "gross-wages"
      ? gross
      : startingPoint === "federal-taxable"
        ? federal.taxableIncome
        : federal.adjustedGrossIncome;
  return {
    adjustedGrossIncome: Math.round(
      (startingPoint === "gross-wages" ? gross : federal.adjustedGrossIncome) + additions - subtractions,
    ),
    additions,
    subtractions,
    ...(startingPoint === "federal-taxable"
      ? { taxableStartingIncome: Math.round(startingIncome + additions - subtractions) }
      : {}),
  };
}

export function medicalExpenses(input: StateBaseInput): number {
  return (
    amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical") +
    input.workers.reduce(
      (sum, w) =>
        sum + (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, `${w.workerId}.premium`) : 0),
      0,
    )
  );
}

export const excess = (value: number, threshold: number) => Math.max(0, value - threshold);

/** Protected categories survive both the percentage cap and the AGI reduction. */
export function limitedItemized(
  total: number,
  protectedAmount: number,
  agi: number,
  threshold: number,
  rate: number,
  subjectCap = 1,
) {
  const reduction = Math.round(Math.min(excess(total, protectedAmount) * subjectCap, excess(agi, threshold) * rate));
  return { deduction: Math.round(total) - reduction, reduction };
}

export function dependentExemptions(input: StateBaseInput, perDependent: number, perAdult = 0): number {
  const dependents = input.filingUnit.dependents.filter(
    d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible,
  ).length;
  return dependents * perDependent + input.filingUnit.adults.length * perAdult;
}

export function requireElection(election: StateElection, permitted: readonly StateElection[]): void {
  if (!permitted.includes(election)) throw new CoverageError("elections.state", "Illegal state deduction election");
}

export function makeBase(
  input: StateBaseInput,
  amounts: Pick<StateTaxBase, "adjustedGrossIncome" | "additions" | "subtractions" | "deduction" | "exemptions"> & {
    taxableStartingIncome?: number;
  },
  returnLines: StateTaxBase["returnLines"] = {},
): StateTaxBase {
  const federalTaxSubtraction = Math.round(finiteAmount(input.federalTaxSubtraction, "federalTaxSubtraction"));
  const deduction = Math.round(amounts.deduction);
  const exemptions = Math.round(amounts.exemptions);
  const federal = federalLines(input);
  const { taxableStartingIncome, ...baseAmounts } = amounts;
  return {
    ...baseAmounts,
    unitId: "state-unit",
    adultIds: input.filingUnit.adults.map(a => a.id),
    filingStatus: input.filingUnit.filingStatus,
    federalTaxSubtraction,
    deduction,
    exemptions,
    taxableIncome: Math.max(
      0,
      (taxableStartingIncome ?? amounts.adjustedGrossIncome) - federalTaxSubtraction - deduction - exemptions,
    ),
    election: input.elections.state,
    returnLines: {
      federalAdjustedGrossIncome: federal.adjustedGrossIncome,
      federalAlternativeMinimumTax: federal.alternativeMinimumTax,
      federalAlternativeMinimumTaxableIncome: federal.additionalLines.alternativeMinimumTaxableIncome,
      federalAmtExemption: federal.additionalLines.amtExemption,
      federalTentativeMinimumTax: federal.additionalLines.tentativeMinimumTax,
      ...returnLines,
    },
  };
}
