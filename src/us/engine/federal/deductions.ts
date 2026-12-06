import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { DeductionCandidate, WorkerWageBases } from "../../contracts/stages.ts";
import type { FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { amount, byStatus, CoverageError, group, number, positive, program, resolve } from "./parameters.ts";

export function excessLongTermCarePremiums(unit: FilingUnit): number {
  const premiums = unit.ohMedicalPremiums;
  if (!premiums?.longTermCare) return 0;
  if (
    premiums.federalEligibleLongTermCare === undefined ||
    premiums.federalEligibleLongTermCare > premiums.longTermCare
  )
    throw new CoverageError(
      "federalEligibleLongTermCare",
      "Enter Schedule A eligible premiums after the per-insured age limits (#666)",
    );
  return decimalSum(premiums.longTermCare, -premiums.federalEligibleLongTermCare);
}

/** Allocate the two fully deductible Ohio lines between already-entered payroll and nonpayroll costs. */
export function classifiedPayrollPremiums(
  split: FilingUnit["ohMedicalPremiums"],
  payroll: number,
  other: number,
): number {
  if (!split) return 0;
  const fromPayroll = decimalSum(
    split.withoutMedicareOrEmployerPlan,
    split.longTermCare,
    -split.includedInOtherMedical,
  );
  if (
    fromPayroll < 0 ||
    fromPayroll > payroll ||
    decimalSum(split.includedInOtherMedical, split.line3IncludedInOtherMedical ?? 0) > other
  )
    throw new CoverageError("ohMedicalPremiums", "Premium categories must reconcile to the entered after-tax costs");
  return fromPayroll;
}

export function deductions(
  scenario: UsScenario,
  candidate: DeductionCandidate,
  agi: number,
  data: FederalData,
  status: FilingStatus,
  workers: readonly WorkerWageBases[],
) {
  const p = program(data, "incomeTax", "us-federal-itemized-deductions-v1", status).params;
  const ordinary = program(data, "incomeTax", "us-federal-ordinary-income-v1", status).params;
  const charity = group(p.charity, "charity");
  const gifts = amount(resolve(scenario.household.annualCharitableGifts, data.defaults.annualCharitableGifts), "gifts");
  if (candidate.elections.federal === "standard") {
    const cashDeduction = Math.min(
      gifts,
      agi * number(charity, "cash-agi-ceiling-rate", "fraction"),
      byStatus(charity, "nonitemizer-cash-limit", status),
    );
    return {
      deduction:
        number(group(group(ordinary.schedules, "schedules")[status], status), "standard-deduction", "USD/year") +
        cashDeduction,
      allowedSalt: 0,
      propertyTaxRecovery: 0,
      saltCap: 0,
      medicalDeduction: 0,
      charityDeduction: cashDeduction,
      mortgageDeduction: 0,
      itemizedBeforeLimitation: 0,
      section68Reduction: 0,
      amtDeduction: cashDeduction,
    };
  }
  const salt = group(p.salt, "salt");
  const saltCap = Math.max(
    number(salt, "minimum-cap", "USD/year"),
    number(salt, "maximum-deduction", "USD/year") -
      Math.max(0, agi - number(salt, "magi-phase-down-start", "USD/year")) *
        number(salt, "phase-down-rate", "fraction"),
  );
  let electedTax: number;
  if (candidate.elections.federal === "itemized-income-tax") {
    const paid = candidate.estimatedStateLocalIncomeTaxPaid;
    if (paid.status === "incomplete")
      throw new CoverageError("estimatedStateLocalIncomeTaxPaid", paid.gaps.map(g => g.reason).join("; "));
    electedTax = paid.value.value;
  } else if (candidate.elections.federal === "itemized-sales-tax") {
    electedTax = amount(candidate.eligibleGeneralSalesTax, "eligibleGeneralSalesTax");
  } else {
    throw new CoverageError("elections.federal", "Unsupported federal deduction election");
  }
  const propertyTax = amount(candidate.deductibleRealPropertyTax, "deductibleRealPropertyTax");
  const totalSalt = electedTax + propertyTax;
  const allowedSalt = Math.min(saltCap, totalSalt);
  const mortgageDeduction = amount(
    resolve(scenario.household.annualMortgageInterest, data.defaults.annualMortgageInterest),
    "mortgageInterest",
  );
  // The household entry covers other medical expenses; accepted after-tax premiums enter exactly once.
  const afterTaxPremiums = workers.reduce(
    (sum, worker) =>
      sum +
      (worker.healthPremiumTreatment === "after-tax"
        ? amount(worker.healthPremium, `${worker.workerId}.healthPremium`)
        : 0),
    0,
  );
  const otherMedical = amount(
    resolve(scenario.household.annualUnreimbursedMedical, data.defaults.annualUnreimbursedMedical),
    "unreimbursedMedical",
  );
  const premiums = scenario.filingUnit.ohMedicalPremiums;
  if (premiums?.longTermCare) classifiedPayrollPremiums(premiums, afterTaxPremiums, otherMedical);
  const medicalDeduction = Math.max(
    0,
    decimalSum(otherMedical, afterTaxPremiums, -excessLongTermCarePremiums(scenario.filingUnit)) -
      agi * number(group(p.medical, "medical"), "agi-floor-rate", "fraction"),
  );
  const charityDeduction = Math.max(
    0,
    Math.min(gifts, agi * number(charity, "cash-agi-ceiling-rate", "fraction")) -
      agi * number(charity, "itemized-agi-floor-rate", "fraction"),
  );
  const itemizedBeforeLimitation = allowedSalt + mortgageDeduction + medicalDeduction + charityDeduction;
  const limitation = group(p["high-income-limitation"], "high-income-limitation");
  const section68Reduction =
    (Math.min(itemizedBeforeLimitation, Math.max(0, agi - byStatus(limitation, "taxable-income-threshold", status))) *
      number(limitation, "numerator", "count")) /
    positive(limitation, "denominator", "count");
  const deduction = itemizedBeforeLimitation - section68Reduction;
  let propertyTaxRecovery = 0;
  if (candidate.priorYearPropertyTaxRefund) {
    // Pub. 525 Worksheets 2a and 2 use the proxy return before the recovery enters AGI.
    const standard = number(
      group(group(ordinary.schedules, "schedules")[status], status),
      "standard-deduction",
      "USD/year",
    );
    const refund = Math.min(candidate.priorYearPropertyTaxRefund, propertyTax);
    const refundAfterSaltCap = decimalSum(refund, -totalSalt, allowedSalt);
    propertyTaxRecovery = Math.max(0, Math.min(refundAfterSaltCap, decimalSum(deduction, -standard)));
  }
  return {
    deduction,
    allowedSalt,
    propertyTaxRecovery,
    saltCap,
    medicalDeduction,
    charityDeduction,
    mortgageDeduction,
    itemizedBeforeLimitation,
    section68Reduction,
    // AMT disallows SALT and ignores section 68; it retains the other supported deductions.
    amtDeduction: mortgageDeduction + medicalDeduction + charityDeduction,
  };
}
