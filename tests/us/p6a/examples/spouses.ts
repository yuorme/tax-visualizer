import type { StateBaseInput } from "../../../../src/us/contracts/stages.ts";
import { CoverageError, conformWages, makeBase } from "../../../../src/us/engine/state/base/shared.ts";
import type { BaseRuleContext, StateBaseOptions } from "../../../../src/us/engine/state/base/types.ts";

// Test-only rendering support, not a regional implementation or an optimizer.
export function spouseIncomes(input: StateBaseInput): number[] {
  const incomes = input.filingUnit.adults.map(adult =>
    Math.round(input.workers.find(worker => worker.workerId === adult.id)?.federalIncomeWages ?? 0),
  );
  const combined = conformWages(input, { section125: true, traditional401k: true, roth401k: false });
  incomes[0] += combined.adjustedGrossIncome - incomes.reduce((sum, income) => sum + income, 0);
  return incomes;
}

export function requireFixedAllocation(options: StateBaseOptions, allocation: readonly number[]) {
  if (options.deductionAllocation?.some((share, i) => share !== allocation[i])) {
    throw new CoverageError("deductionAllocation", "This example permits only the prescribed spouse allocation");
  }
  if (options.deductionAllocation && options.deductionAllocation.length !== allocation.length) {
    throw new CoverageError("deductionAllocation", "Expected one prescribed share per spouse");
  }
}

export function splitBases(context: BaseRuleContext, incomes: readonly number[], deductions: readonly number[]) {
  const { input } = context;
  if (input.filingUnit.filingStatus !== "married-filing-jointly") {
    throw new CoverageError("filing", "The example's combined return requires a federal joint unit");
  }
  return input.filingUnit.adults.map((adult, i) => {
    const spouseInput =
      input.pass === "final" ? { ...input, federalTaxSubtraction: i === 0 ? input.federalTaxSubtraction : 0 } : input;
    return {
      ...makeBase(
        spouseInput,
        { adjustedGrossIncome: incomes[i], additions: 0, subtractions: 0, deduction: deductions[i], exemptions: 0 },
        {
          combinedAdjustedGrossIncome: incomes.reduce((sum, income) => sum + income, 0),
          combinedDeduction: deductions.reduce((sum, deduction) => sum + deduction, 0),
          separateOnOneReturn: 1,
          creditOwner: i === 0 ? 1 : 0,
        },
      ),
      unitId: `example-unit:${adult.id}`,
      adultIds: [adult.id],
      filingStatus: "married-filing-separately" as const,
    };
  });
}
