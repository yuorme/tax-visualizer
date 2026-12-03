import type { FilingUnit } from "../../../../../contracts/household.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  makeBase,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";
import {
  bothHaveIncome,
  medicalDeduction,
  reconciledSpouseIncomes,
  requireAllocation,
  roundedSpouseIncomes,
  splitBases,
  wageIncome,
} from "./common.ts";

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

function arkansasStatus(unit: FilingUnit) {
  const { filingStatus, dependents } = unit;
  if (filingStatus !== "head-of-household" || !dependents.some(d => d.relationship === "foster-child"))
    return filingStatus;

  // AR1000F Box 3: an ordinary resident dependent qualifies, but a foster placement must cover the entire year.
  for (const d of dependents) {
    const dependent = d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible;
    const fullYear = d.relationship === "foster-child" || d.relationship === "other";
    if (dependent && (fullYear ? d.monthsInHome === 12 : d.monthsInHome > 12 / 2)) return filingStatus;
  }
  if (
    dependents.some(
      d => d.relationship === "other" && (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible),
    )
  ) {
    throw new CoverageError(
      "filingUnit.arkansasQualifyingPerson",
      "Arkansas needs the dependent's relationship and, for a parent living elsewhere, whether the taxpayer maintained that home",
    );
  }
  if (dependents.some(d => ["child", "stepchild", "descendant"].includes(d.relationship) && d.monthsInHome > 12 / 2)) {
    throw new CoverageError(
      "filingUnit.arkansasQualifyingPerson",
      "Arkansas needs the resident nondependent child's marital status",
    );
  }
  return "single";
}

export const arkansas = fixedCandidates(context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  if (input.elections.state === "itemized" && String(input.filingUnit.filingStatus) === "married-filing-separately")
    throw new CoverageError("filing", "AR3 requires both spouses' AGI and combined deductions; supply a joint unit");
  const income = wageIncome(input);
  const p = program.params;
  const status = arkansasStatus(input.filingUnit);
  const incomes = options.filing === "separate-on-one-return" ? roundedSpouseIncomes(input) : undefined;
  const agi = incomes ? incomes[0] + incomes[1] : income.adjustedGrossIncome;
  const medical =
    input.elections.state === "itemized"
      ? medicalDeduction(input, (agi * number(p, "medical-agi-floor", "percent")) / 100)
      : 0;
  const deduction =
    input.elections.state === "standard"
      ? Math.min(agi, byStatus(p, "standard-deduction", status))
      : medical +
        Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
        Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")) +
        Math.round(amount(input.quantities.annualCharitableGifts, "gifts"));
  if (!incomes) {
    const base = makeBase(
      input,
      { ...income, deduction, exemptions: exemption(context) },
      { medicalDeduction: medical },
    );
    return [{ ...base, filingStatus: status }];
  }
  const percent = agi > 0 ? Math.round((incomes[0] * 100) / agi) : 0;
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
  if (options.filing !== "separate-on-one-return") {
    const base = makeBase(input, { ...income, deduction, exemptions: exemption(context) });
    return [{ ...base, filingStatus: base.filingStatus === "head-of-household" ? "single" : base.filingStatus }];
  }
  const incomes = reconciledSpouseIncomes(input);
  if (!bothHaveIncome(input))
    throw new CoverageError("filing", "Kentucky combined separate filing requires both spouses to have income");
  if (input.elections.state === "itemized" && deduction > 0 && income.adjustedGrossIncome === 0)
    throw new CoverageError(
      "deductionAllocation",
      "Kentucky needs actual payment ownership when both AGI columns round to zero",
    );
  const shares = incomes.map(agi =>
    input.elections.state === "standard"
      ? number(p, "separate-combined-standard-per-spouse", "USD/year")
      : deduction > 0
        ? Math.round((deduction * agi) / income.adjustedGrossIncome)
        : 0,
  );
  return splitBases(context, incomes, requireAllocation(options, shares, true));
}, true);
