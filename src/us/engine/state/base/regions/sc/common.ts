import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import type { StateFilingStatus } from "../../../../../contracts/values.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import {
  amount,
  byStatus,
  CoverageError,
  conformWages,
  excess,
  federalLines,
  group,
  makeBase,
  medicalExpenses,
  number,
  positive,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseOptions } from "../../types.ts";

export const wageIncome = (input: StateBaseInput) =>
  conformWages(input, { section125: true, traditional401k: true, roth401k: false });

export const bothHaveIncome = (input: StateBaseInput) => input.workers.every(worker => worker.federalIncomeWages > 0);

/** The state schedules enter expenses and the AGI floor on separate whole-dollar lines. */
export function medicalDeduction(input: StateBaseInput, floor: number) {
  return excess(Math.round(medicalExpenses(input)), Math.round(floor));
}

export function federalParameters({ input, options }: BaseRuleContext, id: string) {
  if (!options.federalData) throw new CoverageError("federalData", "Shared federal parameters required");
  return federalProgram(options.federalData, "incomeTax", id, input.filingUnit.filingStatus).params;
}

export function federalStandard(context: BaseRuleContext) {
  const schedules = group(federalParameters(context, "us-federal-ordinary-income-v1").schedules, "schedules");
  return number(group(schedules[context.input.filingUnit.filingStatus], "status"), "standard-deduction", "USD/year");
}

/** Rebuild the component worksheet under either federal election; federal nonitemizer gifts are different. */
export function federalComponents(context: BaseRuleContext) {
  const { input } = context;
  const p = federalParameters(context, "us-federal-itemized-deductions-v1");
  const agi = wageIncome(input).adjustedGrossIncome;
  const charity = group(p.charity, "charity");
  const salt = group(p.salt, "salt");
  const cap = Math.max(
    number(salt, "minimum-cap", "USD/year"),
    number(salt, "maximum-deduction", "USD/year") -
      excess(agi, number(salt, "magi-phase-down-start", "USD/year")) * number(salt, "phase-down-rate", "fraction"),
  );
  return {
    medical: medicalDeduction(input, agi * number(group(p.medical, "medical"), "agi-floor-rate", "fraction")),
    charity: Math.round(
      excess(
        Math.min(
          amount(input.quantities.annualCharitableGifts, "gifts"),
          agi * number(charity, "cash-agi-ceiling-rate", "fraction"),
        ),
        agi * number(charity, "itemized-agi-floor-rate", "fraction"),
      ),
    ),
    property: Math.round(Math.min(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"), cap)),
    mortgage: Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")),
  };
}

/** MS follows the corresponding federal AGI limitation even when the federal election is standard. */
export function highIncomeItemized(context: BaseRuleContext, total: number) {
  const p = federalParameters(context, "us-federal-itemized-deductions-v1");
  const limit = group(p["high-income-limitation"], "high-income-limitation");
  const reduction = Math.round(
    (Math.min(
      total,
      excess(
        federalLines(context.input).adjustedGrossIncome,
        byStatus(limit, "taxable-income-threshold", context.input.filingUnit.filingStatus),
      ),
    ) *
      number(limit, "numerator", "count")) /
      positive(limit, "denominator", "count"),
  );
  return { deduction: total - reduction, reduction };
}

export function roundedSpouseIncomes(input: StateBaseInput) {
  if (input.filingUnit.filingStatus !== "married-filing-jointly")
    throw new CoverageError("filing", "Separate on one return requires a federal joint unit");
  return input.filingUnit.adults.map(a =>
    Math.round(input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0),
  );
}

export function reconciledSpouseIncomes(input: StateBaseInput, total = wageIncome(input).adjustedGrossIncome) {
  const incomes = roundedSpouseIncomes(input);
  incomes[0] += total - incomes.reduce((sum, value) => sum + value, 0);
  return incomes;
}

export function requireAllocation(options: StateBaseOptions, prescribed: readonly number[], fixed: boolean) {
  const supplied = options.deductionAllocation;
  if (
    supplied &&
    (supplied.length !== prescribed.length ||
      prescribed.some(
        (value, i) => !Number.isInteger(supplied[i]) || supplied[i] < 0 || (fixed && supplied[i] !== value),
      ) ||
      supplied.reduce((sum, value) => sum + value, 0) !== prescribed.reduce((sum, value) => sum + value, 0))
  ) {
    throw new CoverageError("deductionAllocation", "Expected legal whole-dollar spouse deduction shares");
  }
  return supplied ?? prescribed;
}

export function splitBases(
  context: BaseRuleContext,
  incomes: readonly number[],
  deductions: readonly number[],
  exemptions: readonly number[] = incomes.map(() => 0),
) {
  const { input } = context;
  if (input.federalTaxSubtraction !== 0)
    throw new CoverageError("federalTaxSubtraction", "These combined filings have no federal tax subtraction");
  return input.filingUnit.adults.map((adult, i) => ({
    ...makeBase(
      input,
      {
        adjustedGrossIncome: incomes[i],
        additions: 0,
        subtractions: 0,
        deduction: deductions[i],
        exemptions: exemptions[i],
      },
      {
        separateOnOneReturn: 1,
        combinedAdjustedGrossIncome: incomes.reduce((sum, value) => sum + value, 0),
        combinedDeduction: deductions.reduce((sum, value) => sum + value, 0),
        combinedExemptions: exemptions.reduce((sum, value) => sum + value, 0),
        creditOwner: i === 0 ? 1 : 0,
      },
    ),
    unitId: `state-unit:${adult.id}`,
    adultIds: [adult.id],
    filingStatus: "married-filing-separately" as const,
  }));
}

export function standard(context: BaseRuleContext, status: StateFilingStatus = context.input.filingUnit.filingStatus) {
  return byStatus(context.program.params, "standard-deduction", status);
}
