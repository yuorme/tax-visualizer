import { program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { calculateFederalSubtraction, missouriPremiumAdjustments } from "../../../federal-deduction/index.ts";
import { roundPercent, roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { moAdditionalStandard, moRetirement, priceMoBounds } from "../../../mo/retirement.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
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

const classifiedBase: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input, program, options } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  const premiumAdjustments = missouriPremiumAdjustments({ ...input, federal: federalLines(input) });
  const totalPremiumAdjustment = premiumAdjustments.reduce((sum, premium) => sum + premium, 0);
  const line6 = income(context).adjustedGrossIncome - totalPremiumAdjustment;
  const seniorRules = program.program === "mo-combined-return-v2";
  const standardWithBoxes = standard + (seniorRules ? moAdditionalStandard(input, p) : 0);
  let deduction = standardWithBoxes;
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
    // MO-A retains the city withholding from Schedule A. Only an explicit rate is on gross pay.
    const rate = input.jurisdictionInputs.cityEffectivePercentOfGross;
    const cityEarnings =
      paid > 0
        ? roundShare(
            rate.status === "available" && rate.origin === "Default"
              ? totalIncomeWages(input.workers)
              : decimalSum(...input.workers.map(w => w.grossAnnualWages)),
            amount(rate, "cityEffectivePercentOfGross"),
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
  const retirement = seniorRules
    ? moRetirement(input, p, line6, deduction, standardWithBoxes, options.federalData)
    : undefined;
  const { moChart, moAudit } = input.jurisdictionInputs;
  const retirementExemption = retirement?.exemption ?? 0;
  const joint = input.filingUnit.filingStatus === "married-filing-jointly";
  // Only the income-tax election feeds preliminary chart tax back into Schedule A.
  // Credits against this payment are fixed or limited to liability. MO-PTS is a separate award.
  const track =
    moAudit &&
    !moChart &&
    input.pass === "preliminary" &&
    input.elections.federal === "itemized-income-tax" &&
    !moAudit.preliminary.has(input.elections.state);
  const beforeRelief = line6 - deduction - (joint ? 0 : exemptions) - Math.round(input.federalTaxSubtraction);
  const subtotal = (relief: number) => Math.max(0, decimalSum(beforeRelief, -relief));
  const chartTax = (base: ReturnType<typeof makeBase>, taxableIncome: number) => {
    const schedule = calculateStateSchedule({ ...input, base: { ...base, taxableIncome } });
    if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
    return schedule.value.taxBeforeCredits;
  };
  if (!joint) {
    if (options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Combined filing needs two spouses");
    const result = base(
      context,
      deduction,
      exemptions + retirementExemption,
      totalPremiumAdjustment + (retirement?.modifications ?? 0),
    );
    if (track) moAudit.preliminary.set(input.elections.state, relief => chartTax(result, subtotal(relief)));
    if (moChart) result.taxableIncome = subtotal(moChart.relief);
    return [result];
  }
  const combined = decimalSum(line6, -(retirement?.modifications ?? 0));
  const adultAdjustments: number[] = [];
  const incomes = input.filingUnit.adults.map((a, i) => {
    const workerIndex = input.workers.findIndex(w => w.workerId === a.id);
    const worker = input.workers[workerIndex];
    if (!worker) throw new CoverageError("workers", "Missing spouse wage base");
    const recipient = retirement?.recipients[i];
    const adjustment = decimalSum(premiumAdjustments[workerIndex], recipient?.modification ?? 0);
    adultAdjustments.push(adjustment);
    const gross = decimalSum(
      worker.federalIncomeWages,
      recipient?.income ?? 0,
      a.railroadEquivalentBenefits?.taxable ?? 0,
    );
    return decimalSum(Math.round(gross), -adjustment);
  });
  // The first spouse takes the rounding residual. Preserve exact ties at a half percent.
  incomes[0] = decimalSum(combined, -incomes[1]);
  // MO-1040 assigns 0%/100% when only one spouse has negative income.
  const firstPercent =
    moChart?.percent ?? (combined > 0 ? Math.min(100, roundPercent(Math.max(0, incomes[0]), combined)) : 100);
  if (moAudit) {
    moAudit.joint ??= { combined, firstIncome: incomes[0] };
    moAudit.percent.min = Math.min(moAudit.percent.min, firstPercent);
    moAudit.percent.max = Math.max(moAudit.percent.max, firstPercent);
  }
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
  const taxableSubtotal = moChart
    ? subtotal(moChart.relief)
    : Math.max(0, decimalSum(combined, -deduction, -retirementExemption, -subtraction));
  const column = (amount: number, percent: number, i: number) =>
    roundProduct(amount, (i === 0 ? percent : 100 - percent) / 100);
  const bases = incomes.map((agi, i) => ({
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
        ...(retirement && { pensionAndSocialSecurityExemption: retirementExemption }),
        combinedDeduction: deduction,
        combinedFederalTaxSubtraction: subtraction,
        combinedTaxableSubtotal: taxableSubtotal,
        spouseAgiShare: (i === 0 ? firstPercent : 100 - firstPercent) / 100,
        separateOnOneReturn: 1,
        creditOwner: i === 0 ? 1 : 0,
      },
    ),
    taxableIncome: column(taxableSubtotal, firstPercent, i),
    unitId: `state-unit:${input.filingUnit.adults[i].id}`,
    adultIds: [input.filingUnit.adults[i].id],
    filingStatus: "married-filing-separately" as const,
  }));
  if (track)
    moAudit.preliminary.set(input.elections.state, (relief, percent) =>
      bases.reduce((sum, b, i) => sum + chartTax(b, column(subtotal(relief), percent, i)), 0),
    );
  return bases;
};

const calculate: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input } = context;
  if (context.program.program !== "mo-combined-return-v2" || input.federalCareSource === "household")
    return classifiedBase(context);
  type Bases = ReturnType<typeof classifiedBase>;
  const netTaxForBases = (bases: Bases, facts: typeof input.jurisdictionInputs) => {
    const selectedUnits = bases.map(unitBase => {
      const schedule = calculateStateSchedule({ ...input, base: unitBase, jurisdictionInputs: facts });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      return { base: unitBase, schedule: schedule.value };
    });
    const credits = createStateCreditCalculator({ federalData: context.options.federalData, selectedUnits });
    let total = 0;
    for (const unit of selectedUnits) {
      const tax = credits({ ...input, ...unit, jurisdictionInputs: facts });
      if (tax.status === "incomplete") throw new CoverageError(tax.gaps[0].path, tax.gaps[0].reason);
      total = decimalSum(total, tax.value.netIncomeTax);
    }
    return total;
  };

  return priceMoBounds(input.filingUnit, input.jurisdictionInputs, (facts, modified) => {
    const variant = { ...input, jurisdictionInputs: facts };
    // Keep the caller's filed line 12 unless a Part 1 subtraction changes the AGI lookup.
    if (modified && variant.pass === "final") {
      const deduction = calculateFederalSubtraction({ ...variant, federal: variant.federal.lines });
      if (deduction.status === "incomplete") throw new CoverageError(deduction.gaps[0].path, deduction.gaps[0].reason);
      variant.federalTaxSubtraction = deduction.value;
    }
    const result = classifiedBase({ ...context, input: variant });
    return { result, score: () => netTaxForBases(result, facts) };
  });
};

/** Missouri combined filing always supplies two tax bases; it is not an optional joint schedule. */
export const missouri: StateBaseRuleWithCandidates = {
  calculate,
  candidates(context) {
    return [{ filing: "federal-unit", bases: calculate(context) }];
  },
};
