import { CoverageError, conformWages, makeBase, number, requireElection } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula, StateBaseRuleWithCandidates } from "../../types.ts";

const calculate: StateBaseFormula = ({ input, options, program }: BaseRuleContext) => {
  requireElection(input.elections.state, ["no-deduction"]);
  const conformity = { section125: true, traditional401k: false, roth401k: false };
  const income = conformWages(input, conformity, "gross-wages");
  const combined = makeBase(input, {
    ...income,
    deduction: number(program.params, "standard-deduction", "USD/year"),
    exemptions: number(program.params, "personal-dependent-exemption", "USD/year"),
  });
  if (options.filing !== "separate-on-one-return") {
    return [
      {
        ...combined,
        filingStatus: input.filingUnit.filingStatus === "head-of-household" ? "single" : combined.filingStatus,
      },
    ];
  }
  if (input.filingUnit.filingStatus !== "married-filing-jointly") {
    throw new CoverageError("filing", "Separate state returns require a joint federal household");
  }
  if (
    options.deductionAllocation &&
    (options.deductionAllocation.length !== input.filingUnit.adults.length ||
      options.deductionAllocation.some(a => a !== 0))
  ) {
    throw new CoverageError("deductionAllocation", "No deductions to allocate on the separate PA returns");
  }
  const spouses = input.filingUnit.adults.map(adult => {
    const worker = input.workers.find(w => w.workerId === adult.id);
    if (!worker) throw new CoverageError("workers", "Missing adult wage base");
    return conformWages({ ...input, workers: [worker] }, conformity, "gross-wages");
  });
  spouses[0].adjustedGrossIncome +=
    combined.adjustedGrossIncome - spouses.reduce((sum, s) => sum + s.adjustedGrossIncome, 0);
  return input.filingUnit.adults.map((adult, i) => ({
    ...combined,
    ...spouses[i],
    unitId: `state-unit:${adult.id}`,
    adultIds: [adult.id],
    filingStatus: "married-filing-separately" as const,
    federalTaxSubtraction: i === 0 ? combined.federalTaxSubtraction : 0,
    taxableIncome: Math.max(0, spouses[i].adjustedGrossIncome - (i === 0 ? combined.federalTaxSubtraction : 0)),
    returnLines: {
      ...combined.returnLines,
      separateStateReturns: 1,
      combinedAdjustedGrossIncome: combined.adjustedGrossIncome,
      combinedDeduction: combined.deduction,
      creditOwner: i === 0 ? 1 : 0,
    },
  }));
};

/** The API's split selector groups two actual PA returns; it does not assert a PA combined-return form. */
export const pennsylvania: StateBaseRuleWithCandidates = {
  calculate,
  candidates(context) {
    const ordinary = { filing: "federal-unit" as const, bases: calculate(context) };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [ordinary];
    return [
      ordinary,
      {
        filing: "separate-on-one-return",
        bases: calculate({ ...context, options: { ...context.options, filing: "separate-on-one-return" } }),
      },
    ];
  },
};
