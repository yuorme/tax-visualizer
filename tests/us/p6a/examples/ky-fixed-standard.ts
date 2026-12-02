import { conformWages, makeBase, number, requireElection } from "../../../../src/us/engine/state/base/shared.ts";
import type { StateBaseRuleWithCandidates } from "../../../../src/us/engine/state/base/types.ts";
import { requireFixedAllocation, splitBases, spouseIncomes } from "./spouses.ts";

// Only demonstrates KY's standard-deduction candidate shape; #459 owns the real regional rule.
const calculate: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input, options, program } = context;
  requireElection(input.elections.state, ["standard"]);
  if (options.filing === "separate-on-one-return") {
    const incomes = spouseIncomes(input);
    const deductions = incomes.map(() => number(program.params, "separate-combined-standard-per-spouse", "USD/year"));
    requireFixedAllocation(options, deductions);
    return splitBases(context, incomes, deductions);
  }
  return [
    makeBase(input, {
      ...conformWages(input, { section125: true, traditional401k: true, roth401k: false }),
      deduction: number(program.params, "standard-deduction-per-return", "USD/year"),
      exemptions: 0,
    }),
  ];
};

export const kyFixedStandard: StateBaseRuleWithCandidates = {
  calculate,
  candidates(context) {
    const joint = { filing: "federal-unit" as const, bases: calculate(context) };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    return [
      joint,
      {
        filing: "separate-on-one-return",
        bases: calculate({ ...context, options: { ...context.options, filing: "separate-on-one-return" } }),
      },
    ];
  },
};
