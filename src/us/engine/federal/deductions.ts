import { attainedAge, type FilingUnit, type UsScenario } from "../../contracts/household.ts";
import type { DeductionCandidate, WorkerWageBases } from "../../contracts/stages.ts";
import type { FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import {
  amount,
  byStatus,
  CoverageError,
  type Fields,
  group,
  number,
  positive,
  program,
  resolve,
  rows,
} from "./parameters.ts";

import { seniorReturn } from "./seniors.ts";

/** Schedule A limit on one insured person's qualified long-term care premiums, by age at year end. */
export function longTermCareLimit(
  insured: FilingUnit["adults"][number] | FilingUnit["dependents"][number],
  medical: Fields,
) {
  const tier = rows(medical["long-term-care-age-limits"], "long-term-care-age-limits").find(
    row => !row["age-through"] || attainedAge(insured) <= number(row, "age-through", "years"),
  );
  if (!tier) throw new CoverageError("long-term-care-age-limits", "Missing Schedule A age limit");
  return number(tier, "limit", "USD/year");
}

function excludedMedicalPremiums(unit: FilingUnit, medical: Fields): number {
  const premiums = unit.ohMedicalPremiums;
  if (!premiums) return 0;
  if (premiums.withoutMedicareOrEmployerPlan && premiums.federalEligibleLine1 === undefined)
    throw new CoverageError("federalEligibleLine1", "Enter the portion of Ohio line 1 eligible for Schedule A (#666)");
  const excludedHealth = decimalSum(premiums.withoutMedicareOrEmployerPlan, -(premiums.federalEligibleLine1 ?? 0));
  if (!premiums.longTermCare) return excludedHealth;
  if (
    premiums.federalEligibleLongTermCare === undefined ||
    premiums.federalEligibleLongTermCare > premiums.longTermCare
  )
    throw new CoverageError(
      "federalEligibleLongTermCare",
      "Enter the federally qualifying portion of the long-term care premiums paid (#666)",
    );
  if (!premiums.federalEligibleLongTermCare) return decimalSum(excludedHealth, premiums.longTermCare);
  const people = [...unit.adults, ...unit.dependents];
  const insured =
    premiums.longTermCareInsuredId === undefined && people.length === 1
      ? people[0]
      : people.find(person => person.id === premiums.longTermCareInsuredId);
  if (!insured)
    throw new CoverageError(
      "longTermCareInsuredId",
      "Identify the sole federally eligible insured; multiple insureds need separate limits (#666)",
    );
  const eligible = Math.min(premiums.federalEligibleLongTermCare, longTermCareLimit(insured, medical));
  return decimalSum(excludedHealth, premiums.longTermCare, -eligible);
}

export function deductions(
  scenario: UsScenario,
  candidate: DeductionCandidate,
  agi: number,
  data: FederalData,
  status: FilingStatus,
  workers: readonly WorkerWageBases[],
  // Schedule A line 17 repayment of benefits previously included in income (Publication 915), itemizers only.
  repaymentDeduction = 0,
) {
  const senior = seniorReturn(scenario.filingUnit, data, agi, workers);
  const p = program(data, "incomeTax", "us-federal-itemized-deductions-v1", status).params;
  const medical = group(p.medical, "medical");
  const excludedPremiums = excludedMedicalPremiums(scenario.filingUnit, medical);
  const ordinary = program(data, "incomeTax", "us-federal-ordinary-income-v1", status).params;
  const standardDeduction = () => {
    const basic = number(
      group(group(ordinary.schedules, "schedules")[status], status),
      "standard-deduction",
      "USD/year",
    );
    return Math.min(basic, senior?.dependentLimit ?? basic) + (senior?.additionalStandard ?? 0);
  };
  // The standard election already eliminates regular tax. Do not extrapolate
  // dependent credit eligibility to positive taxable returns.
  if (senior?.dependentLimit !== undefined && agi > standardDeduction() + senior.enhanced)
    throw new CoverageError("claimableAsDependent", "Dependent senior or blind filer needs credit verification (#696)");
  const charity = group(p.charity, "charity");
  const gifts = amount(resolve(scenario.household.annualCharitableGifts, data.defaults.annualCharitableGifts), "gifts");
  if (candidate.elections.federal === "standard") {
    const cashDeduction = Math.min(
      gifts,
      agi * number(charity, "cash-agi-ceiling-rate", "fraction"),
      byStatus(charity, "nonitemizer-cash-limit", status),
    );
    const standard = standardDeduction();
    return {
      deduction: standard + cashDeduction,
      senior,
      allowedSalt: 0,
      propertyTaxRecovery: 0,
      saltCap: 0,
      medicalDeduction: 0,
      excludedPremiums,
      charityDeduction: cashDeduction,
      mortgageDeduction: 0,
      itemizedBeforeLimitation: 0,
      section68Reduction: 0,
      amtDeduction: cashDeduction,
      line10Deduction: decimalSum(standard, cashDeduction),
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
  if (
    premiums &&
    decimalSum(premiums.longTermCare, premiums.withoutMedicareOrEmployerPlan) >
      decimalSum(otherMedical, afterTaxPremiums)
  )
    throw new CoverageError("ohMedicalPremiums", "Premiums exceed the entered after-tax medical payments");
  const medicalDeduction = Math.max(
    0,
    decimalSum(
      otherMedical,
      afterTaxPremiums,
      -excludedPremiums,
      -decimalProduct(agi, number(medical, "agi-floor-rate", "fraction")),
    ),
  );
  const charityDeduction = Math.max(
    0,
    decimalSum(
      Math.min(gifts, decimalProduct(agi, number(charity, "cash-agi-ceiling-rate", "fraction"))),
      -decimalProduct(agi, number(charity, "itemized-agi-floor-rate", "fraction")),
    ),
  );
  const otherItemized = allowedSalt + mortgageDeduction + medicalDeduction + charityDeduction;
  // A cents repayment can complete a whole-dollar tax-table boundary; keep its sum exact.
  const itemizedBeforeLimitation = repaymentDeduction ? decimalSum(otherItemized, repaymentDeduction) : otherItemized;
  const limitation = group(p["high-income-limitation"], "high-income-limitation");
  const section68Reduction =
    (Math.min(itemizedBeforeLimitation, Math.max(0, agi - byStatus(limitation, "taxable-income-threshold", status))) *
      number(limitation, "numerator", "count")) /
    positive(limitation, "denominator", "count");
  const deduction = itemizedBeforeLimitation - section68Reduction;
  let propertyTaxRecovery = 0;
  if (candidate.priorYearPropertyTaxRefund && candidate.taxablePropertyTaxRecovery === undefined) {
    // Pub. 525 Worksheets 2a and 2 use the proxy return before the recovery enters AGI.
    const refund = Math.min(candidate.priorYearPropertyTaxRefund, propertyTax);
    const refundAfterSaltCap = decimalSum(refund, -totalSalt, allowedSalt);
    propertyTaxRecovery = Math.max(0, Math.min(refundAfterSaltCap, decimalSum(deduction, -standardDeduction())));
  }
  // Form 6251 disallows SALT and ignores section 68. Line 10 compares regular tax
  // with both adjustments restored, retaining the decimal components through the sum.
  const amtDeduction = decimalSum(mortgageDeduction, medicalDeduction, charityDeduction, repaymentDeduction);
  const line10Deduction = decimalSum(
    amtDeduction,
    Math.min(saltCap, decimalSum(electedTax, propertyTax)),
    -section68Reduction,
  );
  return {
    deduction,
    senior,
    allowedSalt,
    propertyTaxRecovery,
    saltCap,
    medicalDeduction,
    excludedPremiums,
    charityDeduction,
    mortgageDeduction,
    itemizedBeforeLimitation,
    section68Reduction,
    // Section 67(b)(9) excludes claim-of-right deductions from the expenses section 56(b)(1)(A) disallows.
    amtDeduction,
    line10Deduction,
  };
}
