import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import {
  amount,
  CoverageError,
  conformWages,
  excess,
  finiteAmount,
  group,
  makeBase,
  medicalExpenses,
  number,
} from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export const eligibleDependents = (input: StateBaseInput) =>
  input.filingUnit.dependents.filter(d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible);

export function income({ input, program }: BaseRuleContext) {
  if (program.params.section125 !== "follows-federal-w2" || program.params.traditional401k !== "follows-federal-w2") {
    throw new CoverageError(program.program, "Unsupported wage conformity");
  }
  return conformWages(input, { section125: true, traditional401k: true, roth401k: false });
}

export const propertyTax = (input: StateBaseInput) =>
  Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax"));
export const mortgage = (input: StateBaseInput) =>
  Math.round(amount(input.quantities.annualMortgageInterest, "annualMortgageInterest"));
export const gifts = (input: StateBaseInput) =>
  Math.round(amount(input.quantities.annualCharitableGifts, "annualCharitableGifts"));

/** Current cash ceiling for eligible public-charity gifts; no carryovers or special organizations. */
export function cashGifts(context: BaseRuleContext, currentFederalFloor: boolean) {
  const gift = gifts(context.input);
  if (gift === 0) return 0;
  if (!context.options.federalData)
    throw new CoverageError("federalData", "Cash gifts require IRC charitable parameters");
  const p = federalProgram(
    context.options.federalData,
    "incomeTax",
    "us-federal-itemized-deductions-v1",
    context.input.filingUnit.filingStatus,
  ).params;
  const charity = group(p.charity, "charity");
  const agi = income(context).adjustedGrossIncome;
  return excess(
    Math.min(gift, Math.round(agi * number(charity, "cash-agi-ceiling-rate", "fraction"))),
    currentFederalFloor ? Math.round(agi * number(charity, "itemized-agi-floor-rate", "fraction")) : 0,
  );
}
export const afterTaxPremiums = (input: StateBaseInput) =>
  Math.round(
    input.workers.reduce(
      (sum, w) => sum + (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0),
      0,
    ),
  );

/** These forms require the larger deduction; the caller must submit a legal election, never substitute one. */
export function largerElection(context: BaseRuleContext, standard: number, itemized: number) {
  const { state } = context.input.elections;
  if ((state === "itemized" && itemized < standard) || (state === "standard" && standard < itemized)) {
    throw new CoverageError("elections.state", "This return requires the larger permitted deduction");
  }
  return state === "itemized" ? itemized : standard;
}

export function incomeTaxPayment(context: BaseRuleContext) {
  const paid = Math.round(finiteAmount(context.options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax"));
  // P5 deliberately excludes income-tax SALT from its preliminary deduction; there is none to remove.
  return context.input.pass === "preliminary" ? 0 : paid;
}

export function medicalDeduction(input: StateBaseInput, agi: number, floor: number) {
  return excess(Math.round(medicalExpenses(input)), Math.round(agi * floor));
}

export function base(context: BaseRuleContext, deduction: number, exemptions: number, subtraction = 0) {
  const wages = income(context);
  return makeBase(context.input, {
    ...wages,
    adjustedGrossIncome: wages.adjustedGrossIncome - subtraction,
    subtractions: wages.subtractions + subtraction,
    deduction,
    exemptions,
  });
}
