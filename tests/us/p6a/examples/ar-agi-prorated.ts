import { amount, conformWages, makeBase, requireElection } from "../../../../src/us/engine/state/base/shared.ts";
import type { StateBaseRuleWithCandidates } from "../../../../src/us/engine/state/base/types.ts";
import { requireFixedAllocation, splitBases, spouseIncomes } from "./spouses.ts";

// Only the mortgage/property-tax slice demonstrates AR3 proration; #459 owns the full Arkansas rule.
const calculate: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input, options } = context;
  requireElection(input.elections.state, ["itemized"]);
  const income = conformWages(input, { section125: true, traditional401k: true, roth401k: false });
  const deduction = Math.round(
    amount(input.quantities.annualMortgageInterest, "mortgage") +
      amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"),
  );
  if (options.filing === "separate-on-one-return") {
    const incomes = spouseIncomes(input);
    // AR3 line 33 rounds the AGI share to a whole percent before line 34 multiplies it.
    const ratio =
      income.adjustedGrossIncome > 0 ? Math.round((incomes[0] / income.adjustedGrossIncome) * 100) / 100 : 0;
    const first = Math.round(deduction * ratio);
    const deductions = [first, deduction - first];
    requireFixedAllocation(options, deductions);
    return splitBases(context, incomes, deductions);
  }
  return [makeBase(input, { ...income, deduction, exemptions: 0 })];
};

export const arAgiProrated: StateBaseRuleWithCandidates = {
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
