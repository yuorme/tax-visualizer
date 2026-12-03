import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import { totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { amount, byStatus, CoverageError, makeBase, number } from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";
import { taxPayment } from "./itemized.ts";
import { virginia } from "./rules.ts";

function itemizedShares(context: BaseRuleContext, joint: StateTaxBase): number[] {
  const { input } = context;
  const medical = joint.returnLines.medicalDeduction;
  // Income taxes are removed on line 18. Medical is protected from the overall limitation.
  if (
    !joint.returnLines.charityDeduction &&
    !amount(input.quantities.annualMortgageInterest, "annualMortgageInterest") &&
    !amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax") &&
    (input.elections.federal !== "itemized-sales-tax" || !taxPayment(context))
  ) {
    if (!medical) return [0, 0];
    const payers = input.workers.filter(
      w => w.healthPremiumTreatment === "after-tax" && amount(w.healthPremium, w.workerId) > 0,
    );
    if (payers.length === 1 && !amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical"))
      return input.filingUnit.adults.map(adult => (adult.id === payers[0].workerId ? medical : 0));
  }
  throw new CoverageError(
    "virginia.itemizedAllocation",
    "Separate Virginia returns need each spouse's allowable items or confirmation that the expenses cannot be accounted for separately for the FAGI allocation",
  );
}

function independent(context: BaseRuleContext, joint: StateTaxBase): readonly StateTaxBase[] {
  const { input, program } = context;
  if (input.filingUnit.filingStatus !== "married-filing-jointly")
    throw new CoverageError("filing", "Independent Virginia returns require a federal joint return");
  if (input.federalTaxSubtraction !== 0)
    throw new CoverageError("federalTaxSubtraction", "Virginia has no federal income tax subtraction");
  if (input.filingUnit.dependents.some(d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible))
    throw new CoverageError(
      "virginia.dependentAllocation",
      "The joint claim does not identify which spouse claims each whole dependent exemption on separate Virginia returns",
    );
  const filingStatus = "married-filing-separately";
  const threshold = byStatus(program.params, "filing-threshold", filingStatus);
  const personal = number(program.params, "per-person-exemption", "USD/year");
  const adults = input.filingUnit.adults;
  const deductions =
    joint.election === "itemized"
      ? itemizedShares(context, joint)
      : adults.map(() => byStatus(program.params, "standard-deduction", filingStatus));
  // P5 validates worker IDs. Reconcile the two line 1 entries to whole-dollar federal AGI.
  const firstWorker = input.workers.find(w => w.workerId === adults[0].id);
  if (!firstWorker || Math.round(totalIncomeWages(input.workers)) !== joint.adjustedGrossIncome)
    throw new CoverageError("workers", "Spouses' accepted wages must account for all Virginia AGI on the joint return");
  const firstIncome = Math.round(firstWorker.federalIncomeWages);
  return adults.map((adult, index) => {
    const income = index === 0 ? firstIncome : joint.adjustedGrossIncome - firstIncome;
    return {
      ...makeBase(
        input,
        {
          adjustedGrossIncome: income,
          additions: 0,
          subtractions: 0,
          deduction: deductions[index],
          exemptions: personal,
        },
        {
          independentReturn: 1,
          familyVirginiaAgi: joint.adjustedGrossIncome,
          filingThreshold: threshold,
          belowFilingThreshold: income < threshold ? 1 : 0,
        },
      ),
      unitId: `state-unit:${adult.id}`,
      adultIds: [adult.id],
      filingStatus,
    };
  });
}

export const virginiaRule: StateBaseRuleWithCandidates = {
  independentReturns: true,
  calculate(context) {
    if (context.options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Virginia spouses file independent returns");
    const bases = virginia(context);
    return context.options.filing === "independent-returns" ? independent(context, bases[0]) : bases;
  },
  candidates(context) {
    const joint = { filing: "federal-unit" as const, bases: virginia(context) };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    return [joint, { filing: "independent-returns", bases: independent(context, joint.bases[0]) }];
  },
};
