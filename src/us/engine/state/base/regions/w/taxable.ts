import { program as federalProgram } from "../../../../federal/parameters.ts";
import { coloradoRetirement } from "../../../co/retirement.ts";
import { montanaPropertyExpenseAddback } from "../../../credits/regions/w/housing.ts";
import { montanaSubtractions } from "../../../mt/retirement.ts";
import { amount, byStatus, conformWages, excess, federalLines, group, makeBase, number } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import {
  cashGiftDeduction,
  conforming,
  federalParameters,
  incomeTaxAddback,
  localIncomeTax,
  matchElection,
  standard,
} from "./common.ts";

export const montana: StateBaseFormula = context => {
  matchElection(context);
  const { input } = context;
  const income = conformWages(input, conforming, "federal-taxable");
  const stateIncomeTaxAddback = Math.round(incomeTaxAddback(context));
  const propertyExpenseAddback = montanaPropertyExpenseAddback(input);
  const { seniorSubtraction, railroad } = montanaSubtractions(context);
  const exemptPension = input.jurisdictionInputs.pensionFullyExempt
    ? Math.round(input.filingUnit.adults.reduce((sum, a) => sum + (a.annualQualifyingPension ?? 0), 0))
    : 0;
  const addback = stateIncomeTaxAddback + propertyExpenseAddback;
  return [
    makeBase(
      input,
      {
        ...income,
        taxableStartingIncome:
          (income.taxableStartingIncome ?? 0) + addback - seniorSubtraction - railroad - exemptPension,
        subtractions: income.subtractions + seniorSubtraction + railroad + exemptPension,
        additions: income.additions + addback,
        deduction: 0,
        exemptions: 0,
      },
      {
        stateIncomeTaxAddback,
        propertyExpenseAddback,
        ...(seniorSubtraction && { seniorSubtraction }),
        ...(railroad && { railroad }),
      },
    ),
  ];
};

/** DR 0104 line 1 retains losses that the federal taxable-income line floors at zero. */
function coloradoFederalStart(federal: ReturnType<typeof federalLines>) {
  if (federal.taxableIncome > 0) return Math.round(federal.taxableIncome);
  const centsPerDollar = 100;
  const deductionCents = Math.round(
    (federal.deduction + (federal.additionalLines.enhancedSeniorDeduction ?? 0)) * centsPerDollar,
  );
  const agiCents = Math.round(federal.adjustedGrossIncome * centsPerDollar);
  const loss = Math.round((deductionCents - agiCents) / centsPerDollar);
  return loss > 0 ? -loss : 0;
}

export const colorado: StateBaseFormula = context => {
  matchElection(context);
  const { input, program, options } = context;
  const p = program.params;
  const federal = federalLines(input);
  const income = conformWages(input, conforming, "federal-taxable");
  const signedFederalTaxableIncome = coloradoFederalStart(federal);
  const retirement = program.program === "co-federal-taxable-base-v2" ? coloradoRetirement(context) : 0;
  const stateTax = Math.round(incomeTaxAddback(context, localIncomeTax(context)));
  const standardOrItemized = input.elections.federal === "standard" ? standard(context) : Math.round(federal.deduction);
  const highIncome =
    income.adjustedGrossIncome > number(p, "high-income-deduction-addback-agi-over", "USD/year")
      ? Math.round(
          excess(
            standardOrItemized - stateTax,
            byStatus(p, "high-income-deduction-limit", input.filingUnit.filingStatus),
          ),
        )
      : 0;
  let charity = 0;
  const gifts = amount(input.quantities.annualCharitableGifts, "gifts");
  if (input.elections.federal === "standard" && gifts > 0) {
    federalParameters(context);
    if (options.federalData) {
      const charitable = group(
        federalProgram(
          options.federalData,
          "incomeTax",
          "us-federal-itemized-deductions-v1",
          input.filingUnit.filingStatus,
        ).params.charity,
        "charity",
      );
      charity = Math.round(
        excess(
          cashGiftDeduction(
            gifts,
            Math.round(federal.adjustedGrossIncome),
            number(charitable, "cash-agi-ceiling-rate", "fraction"),
            number(p, "nonitemizer-charity-agi-floor", "fraction"),
          ),
          number(p, "nonitemizer-charity-floor", "USD/year"),
        ),
      );
    }
  }
  return [
    makeBase(
      input,
      {
        ...income,
        taxableStartingIncome: signedFederalTaxableIncome + stateTax + highIncome - charity - retirement,
        additions: income.additions + stateTax + highIncome,
        subtractions: income.subtractions + charity + retirement,
        deduction: 0,
        exemptions: 0,
      },
      {
        ...(retirement && { retirementSubtraction: retirement }),
        signedFederalTaxableIncome,
        stateIncomeTaxAddback: stateTax,
        highIncomeDeductionAddback: highIncome,
        charitableSubtraction: charity,
      },
    ),
  ];
};
