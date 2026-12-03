import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  makeBase,
  medicalExpenses,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";
import { bothHaveIncome, requireAllocation, splitBases, spouseIncomes, wageIncome } from "./common.ts";

function fixedCandidates(
  calculate: StateBaseRuleWithCandidates["calculate"],
  requireTwoIncomes = false,
): StateBaseRuleWithCandidates {
  return {
    calculate,
    candidates(context) {
      const joint = { filing: "federal-unit" as const, bases: calculate(context) };
      if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
      if (requireTwoIncomes && !bothHaveIncome(context.input)) return [joint];
      return [
        joint,
        {
          filing: "separate-on-one-return",
          bases: calculate({ ...context, options: { ...context.options, filing: "separate-on-one-return" } }),
        },
      ];
    },
  };
}

function exemption(context: BaseRuleContext) {
  return dependentExemptions(
    context.input,
    number(context.program.params, "dependent-exemption", "USD/year"),
    number(context.program.params, "personal-exemption", "USD/year"),
  );
}

export const arkansas = fixedCandidates(context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  if (input.elections.state === "itemized" && String(input.filingUnit.filingStatus) === "married-filing-separately")
    throw new CoverageError("filing", "AR3 requires both spouses' AGI and combined deductions; supply a joint unit");
  const income = wageIncome(input);
  const p = program.params;
  const medical =
    input.elections.state === "itemized"
      ? Math.round(
          excess(
            medicalExpenses(input),
            (income.adjustedGrossIncome * number(p, "medical-agi-floor", "percent")) / 100,
          ),
        )
      : 0;
  const deduction =
    input.elections.state === "standard"
      ? Math.min(income.adjustedGrossIncome, byStatus(p, "standard-deduction", input.filingUnit.filingStatus))
      : medical +
        Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
        Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")) +
        Math.round(amount(input.quantities.annualCharitableGifts, "gifts"));
  if (options.filing !== "separate-on-one-return")
    return [makeBase(input, { ...income, deduction, exemptions: exemption(context) }, { medicalDeduction: medical })];
  const incomes = spouseIncomes(input);
  const percent = income.adjustedGrossIncome > 0 ? Math.round((incomes[0] * 100) / income.adjustedGrossIncome) : 0;
  const first =
    input.elections.state === "standard"
      ? Math.min(incomes[0], byStatus(p, "standard-deduction", "married-filing-separately"))
      : Math.round((deduction * percent) / 100);
  const second =
    input.elections.state === "standard"
      ? Math.min(incomes[1], byStatus(p, "standard-deduction", "married-filing-separately"))
      : deduction - first;
  const allocations = requireAllocation(options, [first, second], true);
  return splitBases(context, incomes, allocations);
});

export const kentucky = fixedCandidates(context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const income = wageIncome(input);
  const deduction =
    input.elections.state === "standard"
      ? number(p, "standard-deduction-per-return", "USD/year")
      : Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
        Math.round(amount(input.quantities.annualCharitableGifts, "gifts"));
  if (options.filing !== "separate-on-one-return")
    return [makeBase(input, { ...income, deduction, exemptions: exemption(context) })];
  const incomes = spouseIncomes(input);
  if (!bothHaveIncome(input))
    throw new CoverageError("filing", "Kentucky combined separate filing requires both spouses to have income");
  const first =
    input.elections.state === "standard"
      ? number(p, "separate-combined-standard-per-spouse", "USD/year")
      : Math.round(deduction * (income.adjustedGrossIncome > 0 ? incomes[0] / income.adjustedGrossIncome : 0));
  const allocations = requireAllocation(
    options,
    [first, input.elections.state === "standard" ? first : deduction - first],
    true,
  );
  return splitBases(context, incomes, allocations);
}, true);
