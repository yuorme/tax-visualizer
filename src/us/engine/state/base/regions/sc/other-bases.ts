import {
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  makeBase,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula, StateBaseRuleWithCandidates } from "../../types.ts";
import {
  bothHaveIncome,
  federalComponents,
  federalStandard,
  requireAllocation,
  splitBases,
  spouseIncomes,
  standard,
  wageIncome,
} from "./common.ts";

export const louisiana: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const federal = federalLines(input);
  const medical =
    input.elections.federal === "standard"
      ? 0
      : Math.round(
          excess(finiteAmount(federal.additionalLines.medicalDeduction, "medicalDeduction"), federalStandard(context)),
        );
  return [
    makeBase(
      input,
      {
        ...wageIncome(input),
        deduction: standard(context) + medical,
        exemptions: dependentExemptions(
          input,
          number(program.params, "dependent-exemption", "USD/year"),
          number(program.params, "personal-exemption", "USD/year"),
        ),
      },
      { excessMedicalDeduction: medical },
    ),
  ];
};

export const oklahoma: StateBaseFormula = context => {
  const { input, program } = context;
  const election = input.elections.federal === "standard" ? "standard" : "itemized";
  requireElection(input.elections.state, [election]);
  let deduction = standard(context);
  let lines = {};
  if (election === "itemized") {
    const federal = federalLines(input);
    const medical = Math.round(finiteAmount(federal.additionalLines.medicalDeduction, "medicalDeduction"));
    const charity = Math.round(finiteAmount(federal.additionalLines.charityDeduction, "charityDeduction"));
    const paid = finiteAmount(context.options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax");
    const excluded = Math.round(Math.min(paid, federal.allowedSalt));
    const total = Math.round(federal.deduction) - excluded;
    const subject = excess(total, medical + charity);
    const capped = Math.min(subject, number(program.params, "itemized-cap", "USD/year"));
    deduction = capped + medical + charity;
    lines = {
      excludedIncomeOrSalesTax: excluded,
      medicalDeduction: medical,
      charityDeduction: charity,
      cappedItemizedDeduction: capped,
    };
  }
  return [
    makeBase(
      input,
      {
        ...wageIncome(input),
        deduction,
        exemptions: dependentExemptions(
          input,
          number(program.params, "dependent-exemption", "USD/year"),
          number(program.params, "personal-exemption", "USD/year"),
        ),
      },
      lines,
    ),
  ];
};

function mississippiAmounts(context: BaseRuleContext) {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const components = input.elections.state === "itemized" ? federalComponents(context) : undefined;
  return {
    ...wageIncome(input),
    deduction: components
      ? components.medical + components.charity + components.property + components.mortgage
      : standard(context),
    exemptions:
      byStatus(program.params, "personal-exemption", input.filingUnit.filingStatus) +
      dependentExemptions(input, number(program.params, "dependent-exemption", "USD/year")),
  };
}

const calculateMississippi: StateBaseRuleWithCandidates["calculate"] = context => {
  const amounts = mississippiAmounts(context);
  if (context.options.filing !== "separate-on-one-return") return [makeBase(context.input, amounts)];
  const incomes = spouseIncomes(context.input);
  if (!bothHaveIncome(context.input))
    throw new CoverageError("filing", "Mississippi combined separate computations require both spouses to have income");
  const half = Math.floor(amounts.deduction / incomes.length);
  const exemptions = Math.floor(amounts.exemptions / incomes.length);
  return splitBases(context, incomes, requireAllocation(context.options, [half, amounts.deduction - half], false), [
    exemptions,
    amounts.exemptions - exemptions,
  ]);
};

export const mississippi: StateBaseRuleWithCandidates = {
  calculate: calculateMississippi,
  candidates(context) {
    const amounts = mississippiAmounts(context);
    const joint = { filing: "federal-unit" as const, bases: [makeBase(context.input, amounts)] };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    const incomes = spouseIncomes(context.input);
    if (!bothHaveIncome(context.input)) return [joint];
    // Taxable vectors depend only on D_i + E_i. A canonical legal decomposition covers each once,
    // avoiding the equivalent Cartesian product of deduction and exemption shares.
    const total = amounts.deduction + amounts.exemptions;
    const seed = splitBases(context, incomes, [amounts.deduction, 0], [amounts.exemptions, 0]);
    return {
      *[Symbol.iterator]() {
        yield joint;
        for (let first = 0; first <= total; first++) {
          const d = Math.min(first, amounts.deduction);
          const e = first - d;
          yield {
            filing: "separate-on-one-return" as const,
            bases: seed.map((base, i) => ({
              ...base,
              deduction: i === 0 ? d : amounts.deduction - d,
              exemptions: i === 0 ? e : amounts.exemptions - e,
              taxableIncome: Math.max(0, incomes[i] - (i === 0 ? first : total - first)),
            })),
          };
        }
      },
    };
  },
};
