import { program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { missouriPremiumAdjustments } from "../../../federal-deduction/index.ts";
import { roundPercent, roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import {
  amount,
  byStatus,
  CoverageError,
  federalLines,
  finiteAmount,
  group,
  makeBase,
  number,
  requireElection,
} from "../../shared.ts";
import type { StateBaseRuleWithCandidates } from "../../types.ts";
import { base, income, incomeTaxPayment, propertyTax } from "./common.ts";

const calculate: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input, program, options } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  let deduction = standard;
  if (input.elections.state === "itemized") {
    if (input.elections.federal === "standard") {
      throw new CoverageError("elections.state", "Federal standard requires state standard");
    }
    if (!options.federalData)
      throw new CoverageError("federalData", "Missouri itemization requires federal payroll data");
    const payroll = calculateFederalPayroll({
      filingUnit: input.filingUnit,
      workers: input.workers,
      data: options.federalData,
    });
    const ss = federalProgram(
      options.federalData,
      "payroll",
      "us-federal-social-security-v1",
      input.filingUnit.filingStatus,
    ).params;
    const socialSecurity = input.workers.reduce(
      (sum, w) =>
        sum +
        Math.round(
          Math.min(w.socialSecurityWages, number(ss, "wage-base-per-worker", "USD/year")) *
            number(ss, "employee-rate", "fraction"),
        ),
      0,
    );
    let medicare = 0;
    for (const id of ["federal-medicare", "federal-additional-medicare"]) {
      const line = payroll.find(l => l.id === id);
      if (!line || (line.status !== "calculated" && line.status !== "estimated")) {
        throw new CoverageError(id, "Missouri itemization requires complete employee FICA");
      }
      medicare += line.amount;
    }
    const federal = federalLines(input);
    const incomeTax = input.elections.federal === "itemized-income-tax" ? incomeTaxPayment(context) : 0;
    // MO-A worksheet lines 1 and 2 transfer Schedule A lines 5d (total taxes) and 5a (income tax) separately.
    const taxes = Math.round(incomeTax + propertyTax(input));
    const paid = Math.round(incomeTax);
    const cityEarnings =
      paid > 0
        ? roundShare(
            input.workers.reduce((sum, w) => sum + w.grossAnnualWages, 0),
            amount(input.jurisdictionInputs.cityEffectivePercentOfGross, "cityEffectivePercentOfGross"),
            100,
          )
        : 0;
    const salt = group(
      federalProgram(
        options.federalData,
        "incomeTax",
        "us-federal-itemized-deductions-v1",
        input.filingUnit.filingStatus,
      ).params.salt,
      "salt",
    );
    const worksheetRequired =
      taxes > number(salt, "maximum-deduction", "USD/year") ||
      (taxes > number(salt, "minimum-cap", "USD/year") &&
        Math.round(federal.modifiedAdjustedGrossIncome) > number(salt, "magi-phase-down-start", "USD/year"));
    const netIncomeTax = Math.max(0, paid - cityEarnings);
    // MO-A worksheet line 7 multiplies the whole-dollar SALT on line 6 by the whole percent on line 5.
    const removed = worksheetRequired
      ? roundShare(Math.round(federal.allowedSalt), roundPercent(netIncomeTax, taxes), 100)
      : netIncomeTax;
    deduction = Math.max(0, Math.round(federal.deduction) + socialSecurity + Math.round(medicare) - removed);
  }
  const exemptions =
    input.filingUnit.filingStatus === "head-of-household"
      ? number(p, "head-of-household-additional-exemption", "USD/year")
      : number(p, "personal-exemption", "USD/year");
  const premiumAdjustments = missouriPremiumAdjustments({ ...input, federal: federalLines(input) });
  const totalPremiumAdjustment = premiumAdjustments.reduce((sum, premium) => sum + premium, 0);
  if (input.filingUnit.filingStatus !== "married-filing-jointly") {
    if (options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Combined filing needs two spouses");
    return [base(context, deduction, exemptions, totalPremiumAdjustment)];
  }
  const combined = income(context).adjustedGrossIncome - totalPremiumAdjustment;
  const adultAdjustments: number[] = [];
  const incomes = input.filingUnit.adults.map(a => {
    const workerIndex = input.workers.findIndex(w => w.workerId === a.id);
    const worker = input.workers[workerIndex];
    if (!worker) throw new CoverageError("workers", "Missing spouse wage base");
    adultAdjustments.push(premiumAdjustments[workerIndex]);
    return Math.round(worker.federalIncomeWages) - premiumAdjustments[workerIndex];
  });
  incomes[0] += combined - incomes.reduce((sum, value) => sum + value, 0);
  // MO-1040 assigns 0%/100% when only one spouse has negative income.
  const firstPercent = combined > 0 ? Math.min(100, roundPercent(Math.max(0, incomes[0]), combined)) : 100;
  const firstShare = firstPercent / 100;
  const deductions = [roundProduct(deduction, firstShare), 0];
  deductions[1] = deduction - deductions[0];
  if (
    options.deductionAllocation &&
    (options.deductionAllocation.length !== deductions.length ||
      options.deductionAllocation.some((v, i) => v !== deductions[i]))
  ) {
    throw new CoverageError("deductionAllocation", "Only the prescribed AGI allocation is permitted");
  }
  const subtraction = Math.round(finiteAmount(input.federalTaxSubtraction, "federalTaxSubtraction"));
  const federalShares = [roundProduct(subtraction, firstShare), 0];
  federalShares[1] = subtraction - federalShares[0];
  const taxableSubtotal = Math.max(0, combined - deduction - subtraction);
  return incomes.map((agi, i) => ({
    ...makeBase(
      input.pass === "final" ? { ...input, federalTaxSubtraction: federalShares[i] } : input,
      {
        adjustedGrossIncome: agi,
        additions: 0,
        subtractions: adultAdjustments[i],
        deduction: deductions[i],
        exemptions: 0,
      },
      {
        combinedAdjustedGrossIncome: combined,
        combinedDeduction: deduction,
        combinedFederalTaxSubtraction: subtraction,
        combinedTaxableSubtotal: taxableSubtotal,
        spouseAgiShare: (i === 0 ? firstPercent : 100 - firstPercent) / 100,
        separateOnOneReturn: 1,
        creditOwner: i === 0 ? 1 : 0,
      },
    ),
    taxableIncome: roundProduct(taxableSubtotal, (i === 0 ? firstPercent : 100 - firstPercent) / 100),
    unitId: `state-unit:${input.filingUnit.adults[i].id}`,
    adultIds: [input.filingUnit.adults[i].id],
    filingStatus: "married-filing-separately" as const,
  }));
};

/** Missouri combined filing always supplies two tax bases; it is not an optional joint schedule. */
export const missouri: StateBaseRuleWithCandidates = {
  calculate,
  candidates(context) {
    return [{ filing: "federal-unit", bases: calculate(context) }];
  },
};
