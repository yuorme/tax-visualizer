import { program as federalProgram } from "../../../../federal/parameters.ts";
import {
  amount,
  byStatus,
  CoverageError,
  excess,
  federalLines,
  finiteAmount,
  group,
  medicalExpenses,
  number,
  positive,
} from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export function federalParameters({ input, options }: BaseRuleContext, id = "us-federal-itemized-deductions-v1") {
  if (!options.federalData) throw new CoverageError("federalData", "Sourced federal parameters required");
  return federalProgram(options.federalData, "incomeTax", id, input.filingUnit.filingStatus).params;
}

/** Recompute supported categories even when the federal candidate uses its standard deduction. */
export function categories(context: BaseRuleContext, medicalFloor?: number) {
  const { input } = context;
  const p = federalParameters(context);
  const agi = federalLines(input).adjustedGrossIncome;
  const charity = group(p.charity, "charity");
  return {
    medical: Math.round(
      excess(
        medicalExpenses(input),
        medicalFloor ?? agi * number(group(p.medical, "medical"), "agi-floor-rate", "fraction"),
      ),
    ),
    charity: Math.round(
      excess(
        Math.min(
          amount(input.quantities.annualCharitableGifts, "gifts"),
          agi * number(charity, "cash-agi-ceiling-rate", "fraction"),
        ),
        agi * number(charity, "itemized-agi-floor-rate", "fraction"),
      ),
    ),
    mortgage: Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")),
    property: Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax")),
  };
}

export function taxPayment({ options }: BaseRuleContext) {
  return Math.round(finiteAmount(options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax"));
}

export function saltCap(context: BaseRuleContext) {
  const p = group(federalParameters(context).salt, "salt");
  return Math.max(
    number(p, "minimum-cap", "USD/year"),
    number(p, "maximum-deduction", "USD/year") -
      excess(federalLines(context.input).modifiedAdjustedGrossIncome, number(p, "magi-phase-down-start", "USD/year")) *
        number(p, "phase-down-rate", "fraction"),
  );
}

/** DE/MD remove income tax after federal SALT allocation; a sourced resident-state cap retains resident income tax. */
export function federalItemized(context: BaseRuleContext, stateSaltCap?: number) {
  const c = categories(context);
  const cap = stateSaltCap ?? saltCap(context);
  const tax = taxPayment(context);
  const allowedSalt = Math.min(cap, c.property + tax);
  const incomeTax =
    stateSaltCap !== undefined || context.input.elections.federal === "itemized-sales-tax"
      ? 0
      : excess(allowedSalt, c.property);
  const total = allowedSalt + c.medical + c.charity + c.mortgage + (context.repaymentItemization ?? 0);
  const p = group(federalParameters(context)["high-income-limitation"], "high-income-limitation");
  const reduction =
    (Math.min(
      total,
      excess(
        federalLines(context.input).adjustedGrossIncome,
        byStatus(p, "taxable-income-threshold", context.input.filingUnit.filingStatus),
      ),
    ) *
      number(p, "numerator", "count")) /
    positive(p, "denominator", "count");
  // Remove only the income tax that survived the same proportional federal limitation.
  const incomeRemoval = total > 0 ? incomeTax * (1 - reduction / total) : 0;
  return {
    deduction: Math.round(Math.max(0, total - reduction - incomeRemoval)),
    lines: {
      itemizedBeforeLimitation: total,
      federalItemizedReduction: Math.round(reduction),
      incomeTaxRemoval: Math.round(incomeRemoval),
    },
  };
}
