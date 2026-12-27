import type { FederalCalculator, FederalProvisionalCalculator } from "../../contracts/stages.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { form2441 } from "./care.ts";
import { federalCredits } from "./credits.ts";
import { deductions } from "./deductions.ts";
import { byStatus, CoverageError, covered, number, program, validateWorkerIds } from "./parameters.ts";
import { calculateFederalPayroll } from "./payroll.ts";
import {
  excessBenefitRepayment,
  legacySeniorProgram,
  missingDisabilityWages,
  type NontaxableBenefitBound,
  seniorProgram,
  taxableSocialSecurityBenefits,
} from "./seniors.ts";
import { earnedIncomeCredit, regularIncomeTax } from "./tables.ts";

export { calculateFederalPayroll } from "./payroll.ts";
export { calculateWageBases } from "./wages.ts";

/** Integration/UI coverage copy. None of these assumptions are represented as published tax parameters. */
export const federalCoverage = {
  assumptions: [
    "Senior returns cover wages, taxable qualified pensions, Social Security and equivalent tier 1 benefits. Omitted statements mean no benefits of that kind. Schedule R assumes no line 13b benefits or disability retirement income.",
    "A negative combined Box 5 uses the entered part included in earlier years' income and the earlier years' tax decrease. Publication 915 takes the smaller tax of the Schedule A deduction and the I.R.C. 1341 credit, which is available with the standard deduction and is compared after all other credits.",
    "Every household member has a timely TIN; eligibleSsn means an employment-valid SSN issued before the deadline, otherwise a timely ITIN.",
    "Adults are assumed independent unless claimability is established. Form 8880 assumes adults are nonstudents unless the household reports full-time enrollment. A contributor's deemed care month with no reason requires a student answer if it changes the credit (#696). Distributions are limited to entered qualifying pensions.",
    "Current-year employer FICA wages proxy for prior-year Roth catch-up testing; over-limit entries allocate traditional contributions first, move mandatory catch-up to Roth, then accept entered Roth up to the remaining limit.",
    "Adults are US citizens or qualified aliens and elect to receive eligible refunded credits.",
    "Dependent qualification flags attest to relationship, support, residency, citizenship, student, disability and other unrepresented facts; CTC-qualified children and ODC-eligible dependents meet ODC's non-identification conditions.",
    "Care expenses are work-related net payments for qualifying persons. Enter wages after any filed dependent-care exclusion. Payroll elections and taxable excess benefits need additional facts (#667).",
    "The medical entry covers other eligible expenses, with accepted after-tax worker premiums added once and pre-tax premiums excluded.",
    "Entered mortgage interest is already eligible acquisition-debt interest for regular tax and AMT; gifts are eligible current-year cash gifts without carryovers.",
  ],
  provisional:
    "IRS tax/EITC lookup layout and refund-status form remain draft; verify against final publications before publication.",
} as const;

const supportedIncomePrograms = new Set([
  legacySeniorProgram,
  seniorProgram,
  "us-federal-ordinary-income-v1",
  "us-federal-eitc-v1",
  "us-federal-child-credits-v1",
  "us-federal-savers-credit-v1",
  "us-federal-amt-v1",
  "us-federal-itemized-deductions-v1",
  "us-federal-table-layout-v1",
  "us-federal-retirement-deferrals-v1",
  "us-federal-section125-v1",
  "us-federal-child-dependent-care-credit-v1",
]);

/** Calculate one candidate. Election minimization and preliminary state/local SALT estimation belong to P8b. */
export const calculateFederal = (
  { filingUnit, workers, data, scenario, candidate }: Parameters<FederalCalculator>[0],
  nontaxableBenefitBound?: NontaxableBenefitBound,
): ReturnType<FederalCalculator> =>
  covered(() => {
    if (data.incomeTax.status !== "available") throw new CoverageError("incomeTax", data.incomeTax.reason);
    for (const rule of data.incomeTax.programs) {
      if (!rule.filingStatuses.includes(filingUnit.filingStatus)) continue;
      if (
        !supportedIncomePrograms.has(rule.program) &&
        !(rule.program === "us-federal-dependent-care-fsa-v1" && rule.params.modelled === false)
      ) {
        throw new CoverageError(rule.program, "Unsupported federal income program");
      }
    }
    validateWorkerIds(filingUnit, workers);
    if (filingUnit.adults.some(a => a.ohExemptionAllowableToAnother === false && a.claimableAsDependent === undefined))
      throw new CoverageError(
        "claimableAsDependent",
        "Confirm federal claimability separately from the Ohio exemption (#664)",
      );
    const wages = totalIncomeWages(workers);
    // Employer disability retirement is already included in gross pension receipts. Form 1040 line 1h
    // changes earned income through minimum retirement age without changing AGI or the payroll ledger.
    const earnedIncome = decimalSum(
      wages,
      ...filingUnit.adults.map(a => {
        if (missingDisabilityWages(a))
          throw new CoverageError(
            "disabilityLine1h",
            "Enter disability pay through minimum retirement age on Form 1040 line 1h, or zero (#696)",
          );
        if (a.disabilityLine1h && !a.disabilityPayrollExempt)
          throw new CoverageError(
            "disabilityPayrollExempt",
            "Confirm disability pay is exempt from payroll taxes. Taxable sick pay needs separate payroll facts (#696)",
          );
        return a.disabilityLine1h ?? 0;
      }),
    );
    const wagesAndPensions = decimalSum(wages, ...filingUnit.adults.map(a => a.annualQualifyingPension ?? 0));
    const baseAgi = decimalSum(
      wagesAndPensions,
      taxableSocialSecurityBenefits(filingUnit, data),
      candidate.taxablePropertyTaxRecovery ?? 0,
    );
    const federalReturn = (repaymentDeduction: number) => {
      const returnScenario = { ...scenario, filingUnit };
      // The recovery proxy stands in for the prior-year return, which had no current repayment deduction.
      const proxy = deductions(returnScenario, candidate, baseAgi, data, filingUnit.filingStatus, workers);
      const agi = proxy.propertyTaxRecovery ? decimalSum(baseAgi, proxy.propertyTaxRecovery) : baseAgi;
      const deduction =
        proxy.propertyTaxRecovery || repaymentDeduction
          ? deductions(
              returnScenario,
              { ...candidate, priorYearPropertyTaxRefund: 0 },
              agi,
              data,
              filingUnit.filingStatus,
              workers,
              repaymentDeduction,
            )
          : proxy;
      // Keep fractional cents through the recovery and its offsetting deduction at tax-table boundaries.
      const enhanced = deduction.senior?.enhanced ?? 0;
      const ownerRecovery =
        scenario.tenure === "owner" && candidate.priorYearPropertyTaxRefund && candidate.taxablePropertyTaxRecovery;
      const taxableIncome = Math.max(
        0,
        proxy.propertyTaxRecovery || ownerRecovery || enhanced || repaymentDeduction
          ? decimalSum(baseAgi, proxy.propertyTaxRecovery, -deduction.deduction, -enhanced)
          : agi - deduction.deduction,
      );
      const regular = regularIncomeTax(taxableIncome, filingUnit.filingStatus, data);
      const amt = program(data, "incomeTax", "us-federal-amt-v1", filingUnit.filingStatus).params;
      // Form 6251 line 2b removes taxable property-tax recoveries from regular AGI.
      // Form 6251 adds back both the standard deduction and the Schedule 1-A senior deduction.
      const amti = decimalSum(baseAgi, -(candidate.taxablePropertyTaxRecovery ?? 0), -deduction.amtDeduction);
      const amtExemption = Math.max(
        0,
        byStatus(amt, "exemption", filingUnit.filingStatus) -
          Math.max(0, amti - byStatus(amt, "exemption-phaseout-start", filingUnit.filingStatus)) *
            number(amt, "exemption-phaseout-rate", "fraction"),
      );
      const amtTaxableExcess = Math.max(0, amti - amtExemption);
      const amtRateBoundary = number(amt, "upper-rate-start", "USD/year");
      const lowerRate = number(amt, "lower-rate", "fraction");
      const upperRate = number(amt, "upper-rate", "fraction");
      const tentativeMinimumTax =
        Math.min(amtTaxableExcess, amtRateBoundary) * lowerRate +
        Math.max(0, amtTaxableExcess - amtRateBoundary) * upperRate;
      let alternativeMinimumTax = 0;
      if (tentativeMinimumTax > 0) {
        // Keep the reported worksheet lines stable. Wisconsin Schedule I needs decimal
        // arithmetic for the line 11 comparison to distinguish a tie from positive AMT.
        const excess = decimalSum(amti, -amtExemption);
        const line9 = decimalSum(
          decimalProduct(Math.min(excess, amtRateBoundary), lowerRate),
          decimalProduct(Math.max(0, decimalSum(excess, -amtRateBoundary)), upperRate),
        );
        const income = Math.max(0, decimalSum(agi, -deduction.line10Deduction, -enhanced));
        const line10 = regularIncomeTax(income, filingUnit.filingStatus, data, true);
        alternativeMinimumTax = Math.max(0, decimalSum(line9, -line10));
      }
      const taxBeforeCredits = regular + alternativeMinimumTax;
      const earned = earnedIncomeCredit(filingUnit, earnedIncome, agi, data);
      const employeeFica = () => {
        const payroll = calculateFederalPayroll({ filingUnit, workers, data });
        // Schedule 8812 line 21 consumes only these employee taxes, not unrelated payroll programs.
        return ["federal-social-security", "federal-medicare", "federal-additional-medicare"].reduce((sum, id) => {
          const line = payroll.find(line => line.id === id);
          if (!line || (line.status !== "calculated" && line.status !== "estimated")) {
            throw new CoverageError(id, line && "reason" in line ? line.reason : "Payroll amount unavailable");
          }
          return sum + line.amount;
        }, 0);
      };
      const care = form2441(filingUnit, workers, agi, taxBeforeCredits, data);
      const afterCare = taxBeforeCredits - (care?.dependentCareCredit ?? 0);
      // Schedule R takes the liability after care. Education, Form 8880 and Schedule 8812 follow.
      const elderlyCredit = deduction.senior?.elderlyCredit(afterCare, nontaxableBenefitBound) ?? 0;
      const educationCredit = Math.min(afterCare - elderlyCredit, filingUnit.nonrefundableEducationCredit ?? 0);
      const credits = federalCredits(
        filingUnit,
        workers,
        agi,
        afterCare - elderlyCredit - educationCredit,
        earned,
        employeeFica,
        data,
        earnedIncome,
      );
      const nonrefundableCredits =
        (care?.dependentCareCredit ?? 0) +
        elderlyCredit +
        educationCredit +
        credits.saversCredit +
        credits.childTaxCredit;
      const refundableAmericanOpportunityCredit = filingUnit.refundableAmericanOpportunityCredit ?? 0;
      const refundableCredits = earned + credits.additionalChildTaxCredit + refundableAmericanOpportunityCredit;
      return {
        adjustedGrossIncome: agi,
        modifiedAdjustedGrossIncome: agi,
        taxableIncome,
        deduction: deduction.deduction,
        allowedSalt: deduction.allowedSalt,
        regularIncomeTax: regular,
        alternativeMinimumTax,
        taxBeforeCredits,
        nonrefundableCredits,
        earnedIncomeCredit: earned,
        childTaxCredit: credits.childTaxCredit,
        additionalChildTaxCredit: credits.additionalChildTaxCredit,
        otherRefundableCredits: refundableAmericanOpportunityCredit,
        netIncomeTax: taxBeforeCredits - nonrefundableCredits - refundableCredits,
        additionalLines: {
          ...(deduction.senior && {
            additionalStandardDeduction:
              candidate.elections.federal === "standard" ? deduction.senior.additionalStandard : 0,
            enhancedSeniorDeduction: enhanced,
            elderlyCredit,
          }),
          ...(educationCredit && { nonrefundableEducationCredit: educationCredit }),
          ...(refundableAmericanOpportunityCredit && { refundableAmericanOpportunityCredit }),
          ...(candidate.priorYearPropertyTaxRefund && {
            schedule1Line8z: candidate.taxablePropertyTaxRecovery ?? proxy.propertyTaxRecovery,
          }),
          federalIncomeWages: wages,
          earnedIncome,
          saltCap: deduction.saltCap,
          medicalDeduction: deduction.medicalDeduction,
          ...(deduction.excludedPremiums && { excludedMedicalPremiums: deduction.excludedPremiums }),
          charityDeduction: deduction.charityDeduction,
          mortgageDeduction: deduction.mortgageDeduction,
          itemizedBeforeLimitation: deduction.itemizedBeforeLimitation,
          section68Reduction: deduction.section68Reduction,
          alternativeMinimumTaxableIncome: amti,
          amtExemption,
          amtTaxableExcess,
          tentativeMinimumTax,
          ...credits,
          ...care,
          // Schedule 3-A: no opted-out/disallowed benefit under the explicit common-case assumption.
          schedule3aDisallowedBenefit: 0,
        },
      };
    };
    const repayment = excessBenefitRepayment(filingUnit, data);
    if (!repayment) return federalReturn(0);
    // Publication 915: tax is the smaller of method 1 (Schedule A deduction) and method 2 (the tax without
    // it, less the I.R.C. 1341 credit on Schedule 3 line 13z); a tie takes the deduction. Only an itemized
    // candidate can take the deduction. Method 2 is available with either election.
    const withoutDeduction = federalReturn(0);
    const repaymentLines = { excessBenefitRepayment: repayment.deduction };
    const credited = {
      ...withoutDeduction,
      netIncomeTax: withoutDeduction.netIncomeTax - repayment.credit,
      additionalLines: { ...withoutDeduction.additionalLines, ...repaymentLines, claimOfRightCredit: repayment.credit },
    };
    if (candidate.elections.federal === "standard") return credited;
    const deducted = federalReturn(repayment.deduction);
    return deducted.netIncomeTax <= credited.netIncomeTax
      ? {
          ...deducted,
          additionalLines: {
            ...deducted.additionalLines,
            ...repaymentLines,
            claimOfRightDeduction: repayment.deduction,
          },
        }
      : credited;
  });

/** Breaks the first-pass SALT dependency explicitly; sales/property SALT remain available to that election. */
export const calculateFederalProvisional = (
  input: Parameters<FederalProvisionalCalculator>[0],
  nontaxableBenefitBound?: NontaxableBenefitBound,
): ReturnType<FederalProvisionalCalculator> => {
  const result = calculateFederal(
    {
      ...input,
      candidate: {
        ...input.candidate,
        estimatedStateLocalIncomeTaxPaid: {
          status: "complete",
          value: {
            value: 0,
            unit: "USD/year",
            estimated: true,
            method: "preliminary-liabilities-federal-subtraction-disabled",
            evidence: [],
          },
        },
      },
    },
    nontaxableBenefitBound,
  );
  return result.status === "complete"
    ? { status: "complete", value: { pass: "preliminary", linesBeforeIncomeTaxSalt: result.value } }
    : result;
};
