import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, earnedIncome, federalLines, number, resolvedEvidence, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, CreditResult } from "../../types.ts";

export function datumArray(p: Fields, key: string, length?: number) {
  const values = p[key];
  if (!Array.isArray(values) || !values.length) throw new CoverageError(key, "Expected nonempty datum array");
  if (length !== undefined && values.length !== length)
    throw new CoverageError(`${key}[${Math.min(values.length, length)}]`, `Expected ${length} table entries`);
  return values;
}
export function arrayNumber(
  p: Fields,
  key: string,
  index: number,
  unit: "USD/year" | "fraction",
  length?: number,
): number {
  const path = `${key}[${index}]`;
  return number({ [path]: datumArray(p, key, length)[index] }, path, unit);
}
export function bandRate(p: Fields, key: string, income: number, fallback = 0): number {
  const row = rows(p[key], key).find(r => income <= number(r, "through", "USD/year"));
  return row ? number(row, "rate", "fraction") : fallback;
}
type PitRcClaim = Pick<CreditInput, "filingUnit" | "jurisdictionInputs" | "quantities">;

/** The launch residence alone doesn't attest to the receipts or the origin of an edited bill. */
export function statewidePitRc(
  { filingUnit: unit, jurisdictionInputs: inputs, quantities }: PitRcClaim,
  program?: string,
) {
  if (
    unit.nmRebateCounty !== undefined ||
    unit.nmPitRc?.additionalHouseholdIncome !== undefined ||
    unit.nmPitRc?.pensionBasis !== undefined ||
    unit.adults.some(a => a.annualQualifyingPension || outsideWorkingAgeCoverage(a))
  )
    return false;
  // The original wage-only programs model a statewide projection. Personal returns use v2.
  if (program === "nm-low-income-comprehensive-rebate" || program === "nm-county-low-income-property-rebate")
    return true;
  if (!inputs.westLaunchClaims) return false;
  if (quantities.tenure === "renter") return unit.nmPitRcRent === undefined;
  const bill = inputs.annualOwnerTax;
  const value = quantities.homeValue;
  return (
    unit.nmLotRent === undefined &&
    bill.status === "available" &&
    bill.origin === "Default" &&
    value.status === "available" &&
    value.origin === "Default"
  );
}

export function missingPensionBasis(unit: CreditInput["filingUnit"]) {
  return (
    unit.nmPitRc?.pensionBasis === undefined &&
    unit.adults.some(a => a.annualQualifyingPension || outsideWorkingAgeCoverage(a))
  );
}

export function confirmPitRcReceipts(unit: CreditInput["filingUnit"]) {
  if (missingPensionBasis(unit))
    throw new CoverageError(
      "nmPitRc.pensionBasis",
      "Confirm untaxed pension receipts, including wholly exempt pensions, for PIT-RC line 5. See https://github.com/yuorme/tax-visualizer/issues/914.",
    );
  if (unit.nmPitRc?.additionalHouseholdIncome === undefined)
    throw new CoverageError(
      "nmPitRc.additionalHouseholdIncome",
      "Confirm other PIT-RC household income, including zero. See https://github.com/yuorme/tax-visualizer/issues/914.",
    );
}

/** PIT-RC lines 4, 5 and 11 include gross wages, pensions and nonmedical plan distributions. */
export function pitRcIncome(
  input: Pick<CreditInput, "workers" | "filingUnit" | "jurisdictionInputs"> & Partial<Pick<CreditInput, "federal">>,
): number {
  const unit = input.filingUnit;
  // Unbounded additional receipts can put the entire schedule above every income limit.
  if (input.jurisdictionInputs.nmPitRcTrial?.highReceipts) return Infinity;
  const exclude = input.jurisdictionInputs.nmPitRcTrial?.excludePremium;
  const cents = input.workers.reduce(
    (sum, w) => sum + roundProduct(w.grossAnnualWages, 100) - (exclude ? roundProduct(w.section125Reduction, 100) : 0),
    0,
  );
  const wages = Math.round(cents / 100);
  const pensions = Math.round(
    decimalSum(
      unit.nmPitRc?.pensionBasis ?? 0,
      ...unit.adults.flatMap(a => [
        a.annualQualifyingPension ?? 0,
        a.socialSecurityBenefits?.gross ?? 0,
        a.railroadEquivalentBenefits?.gross ?? 0,
      ]),
    ),
  );
  const filed = input.federal && federalLines({ federal: input.federal });
  const benefits = Math.max(
    (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0,
    filed?.additionalLines.careExcludedBenefits ?? 0,
  );
  // The remaining household income may overlap filed AGI. Section 129 benefits are outside both wage and AGI bases.
  const household = wages + pensions + (unit.nmPitRc?.additionalHouseholdIncome ?? 0);
  return Math.max(household, Math.round(filed?.adjustedGrossIncome ?? 0)) + benefits;
}
/** Sum accepted payroll amounts in cents before rounding any household income line to dollars. */
export function wageCents(w: CreditInput["workers"][number]): number {
  return Math.max(
    0,
    roundProduct(w.grossAnnualWages, 100) -
      roundProduct(w.section125Reduction, 100) -
      roundProduct(w.traditional401kReduction, 100),
  );
}
export function taxableWages(input: Pick<CreditInput, "workers">): number {
  return input.workers.reduce((sum, w) => sum + wageCents(w), 0) / 100;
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
  return roundedFederalAgi(input, federalLines(input).adjustedGrossIncome);
}
export function roundedFederalAgi(input: Pick<CreditInput, "workers">, agi: number): number {
  // P5's wage-only AGI is a floating payroll sum. Preserve independently supplied federal return lines.
  return Math.round(agi === earnedIncome(input) ? taxableWages(input) : agi);
}
/** Wage and return lines arrive as numbers. Carry the resolved defaults behind their payroll deductions. */
export function payrollEvidence(input: Pick<CreditInput, "workers">) {
  return input.workers.flatMap(w =>
    w.section125Reduction > 0
      ? resolvedEvidence(w.traditional401k, w.healthPremium)
      : resolvedEvidence(w.traditional401k),
  );
}
export function ownerBill(input: Pick<CreditInput, "jurisdictionInputs">): number {
  return amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax");
}
export function zeroPropertyBase(input: Pick<CreditInput, "quantities" | "jurisdictionInputs">): boolean {
  const bill = input.jurisdictionInputs.annualOwnerTax;
  const value = input.quantities.homeValue;
  return (bill.status === "available" && bill.value === 0) || (value.status === "available" && value.value === 0);
}
export function alreadyRelieved(input: Pick<CreditInput, "jurisdictionInputs">): boolean {
  const bill = input.jurisdictionInputs.annualOwnerTax;
  return (
    bill.status === "available" &&
    (bill.origin === "User-entered" || input.jurisdictionInputs.seniorLaunchParcel === true) &&
    input.jurisdictionInputs.propertyReliefAlreadyIncluded
  );
}

export function stateEitcMatch(federalCredit: number, params: Fields): number {
  return Math.round(federalCredit * number(params, "fraction-of-federal-eitc", "fraction"));
}

export const ordinaryMatch: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, program) => ({
    amount: stateEitcMatch(federalLines(input).earnedIncomeCredit, program.params),
    evidence: payrollEvidence(input),
  }),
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
    taxableWages(input),
    federalAgi(input),
    federalData,
  );
  return { amount, evidence: payrollEvidence(input) };
}

export function childBand(input: CreditInput, p: Fields, key: string, count: number): number {
  const row = rows(p[key], key).find(r => federalAgi(input) <= number(r, "agi-through", "USD/year"));
  return count * (row ? number(row, "per-child", "USD/year") : number(p, "above-last-band", "USD/year"));
}
