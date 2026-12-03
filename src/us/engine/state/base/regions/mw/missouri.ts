import { program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import {
  byStatus,
  CoverageError,
  federalLines,
  finiteAmount,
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
    const paid = input.elections.federal === "itemized-income-tax" ? incomeTaxPayment(context) : 0;
    const taxes = paid + propertyTax(input);
    // MO-A worksheet: net income taxes / total uncapped SALT, times allowed SALT; no §68 reversal.
    const removed = taxes > 0 ? Math.round((paid / taxes) * federal.allowedSalt) : 0;
    deduction = Math.max(0, Math.round(federal.deduction) + socialSecurity + Math.round(medicare) - removed);
    if (deduction < standard)
      throw new CoverageError("elections.state", "Itemization is smaller than the permitted standard deduction");
  }
  const exemptions =
    input.filingUnit.filingStatus === "head-of-household"
      ? number(p, "head-of-household-additional-exemption", "USD/year")
      : number(p, "personal-exemption", "USD/year");
  if (input.filingUnit.filingStatus !== "married-filing-jointly") {
    if (options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Combined filing needs two spouses");
    return [base(context, deduction, exemptions)];
  }
  const combined = income(context).adjustedGrossIncome;
  const incomes = input.filingUnit.adults.map(a => {
    const worker = input.workers.find(w => w.workerId === a.id);
    if (!worker) throw new CoverageError("workers", "Missing spouse wage base");
    return Math.round(worker.federalIncomeWages);
  });
  incomes[0] += combined - incomes.reduce((sum, value) => sum + value, 0);
  const firstShare = combined > 0 ? Math.round((incomes[0] / combined) * 100) / 100 : 1;
  const deductions = [Math.round(deduction * firstShare), 0];
  deductions[1] = deduction - deductions[0];
  if (
    options.deductionAllocation &&
    (options.deductionAllocation.length !== deductions.length ||
      options.deductionAllocation.some((v, i) => v !== deductions[i]))
  ) {
    throw new CoverageError("deductionAllocation", "Only the prescribed AGI allocation is permitted");
  }
  const subtraction = Math.round(finiteAmount(input.federalTaxSubtraction, "federalTaxSubtraction"));
  const federalShares = [Math.round(subtraction * firstShare), 0];
  federalShares[1] = subtraction - federalShares[0];
  return incomes.map((agi, i) => ({
    ...makeBase(
      input.pass === "final" ? { ...input, federalTaxSubtraction: federalShares[i] } : input,
      { adjustedGrossIncome: agi, additions: 0, subtractions: 0, deduction: deductions[i], exemptions: 0 },
      {
        combinedAdjustedGrossIncome: combined,
        combinedDeduction: deduction,
        combinedFederalTaxSubtraction: subtraction,
        spouseAgiShare: i === 0 ? firstShare : 1 - firstShare,
        separateOnOneReturn: 1,
        creditOwner: i === 0 ? 1 : 0,
      },
    ),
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
