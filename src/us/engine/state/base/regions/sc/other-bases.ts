import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import type { StateFilingStatus } from "../../../../../contracts/values.ts";
import { splitCandidates } from "../../../../household/split-candidates.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import {
  byStatus,
  CoverageError,
  covered,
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
  highIncomeItemized,
  reconciledSpouseIncomes,
  requireAllocation,
  splitBases,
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
    const paid =
      input.pass === "preliminary" && input.elections.federal === "itemized-income-tax"
        ? 0
        : finiteAmount(context.options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax");
    const excluded = Math.round(Math.min(paid, federal.allowedSalt));
    const total = Math.round(federal.deduction) - excluded;
    const subject = excess(total, medical + charity);
    const capped = Math.min(subject, number(program.params, "itemized-cap", "USD/year"));
    // Schedule 511-D line 11 carries line 3 unchanged when line 6 does not exceed the cap.
    deduction =
      subject > number(program.params, "itemized-cap", "USD/year") ? capped + medical + charity : Math.max(0, total);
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

// Pre-launch US materiality policy (AGENTS.md / docs/SCOPE.md, until #640), not a statutory tax parameter.
// No shared materiality helper or data value exists in src/ or data/ yet; extract if another rule needs it.
const US_PRELAUNCH_MATERIALITY_USD = 15;

function mississippiAmountsForStatus(
  context: BaseRuleContext,
  filingStatus: StateFilingStatus,
  itemized: { deduction: number; reduction: number } | undefined,
) {
  const { input, program } = context;
  return {
    filingStatus,
    ...wageIncome(input),
    deduction: itemized?.deduction ?? standard(context, filingStatus),
    itemizedReduction: itemized?.reduction ?? 0,
    exemptions:
      byStatus(program.params, "personal-exemption", filingStatus) +
      dependentExemptions(input, number(program.params, "dependent-exemption", "USD/year")),
  };
}

function mississippiBase(context: BaseRuleContext, amounts: ReturnType<typeof mississippiAmountsForStatus>) {
  const { filingStatus, itemizedReduction, ...baseAmounts } = amounts;
  return {
    ...makeBase(context.input, baseAmounts, { itemizedReduction }),
    filingStatus,
  };
}

function mississippiTaxForElection(
  context: BaseRuleContext,
  election: "standard" | "itemized",
  filingStatus: "single" | "head-of-household",
  itemized: { deduction: number; reduction: number } | undefined,
): number | undefined {
  const candidateInput =
    context.input.elections.state === election
      ? context.input
      : { ...context.input, elections: { ...context.input.elections, state: election } };
  const candidateContext = candidateInput === context.input ? context : { ...context, input: candidateInput };
  const base = mississippiBase(
    candidateContext,
    mississippiAmountsForStatus(candidateContext, filingStatus, election === "itemized" ? itemized : undefined),
  );
  const schedule = calculateStateSchedule({ ...candidateInput, base });
  if (schedule.status !== "complete") return undefined;
  const credits = createStateCreditCalculator({ federalData: context.options.federalData })({
    ...candidateInput,
    base,
    schedule: schedule.value,
  });
  return credits.status === "complete" ? credits.value.netIncomeTax : undefined;
}

function mississippiOptimalTax(
  context: BaseRuleContext,
  filingStatus: "single" | "head-of-household",
  itemized: { deduction: number; reduction: number } | undefined,
): number | undefined {
  const standardTax = mississippiTaxForElection(context, "standard", filingStatus, undefined);
  if (standardTax === undefined) return undefined;
  if (!itemized) return standardTax;
  const itemizedTax = mississippiTaxForElection(context, "itemized", filingStatus, itemized);
  return itemizedTax === undefined ? undefined : Math.min(standardTax, itemizedTax);
}

function mississippiAmounts(context: BaseRuleContext) {
  const { input } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const components = input.elections.state === "itemized" ? federalComponents(context) : undefined;
  // Twelve is the calendar conversion from years to months, not a monetary tax parameter.
  const residentDependent = input.filingUnit.dependents.some(
    d => (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) && d.monthsInHome === 12,
  );
  const { filingStatus: federalStatus, dependents } = input.filingUnit;
  // Ordinary federal Head of Household filers are assumed unmarried or legally separated,
  // matching Alabama's applicant assumption and US launch scope (married filing separately is deferred).
  if (federalStatus === "single" && residentDependent) {
    throw new CoverageError(
      "filingUnit.headOfFamilyMaintenance",
      "Mississippi Head of Family may apply to this federal single unit; household maintenance is unknown",
    );
  }
  // Pub. 501 allows a federal head to maintain a dependent parent's separate home.
  // "other" includes parents and nephews. Use age and qualifying-child facts to rule out a parent.
  if (
    federalStatus === "head-of-household" &&
    residentDependent &&
    dependents.some(
      d =>
        d.relationship === "other" &&
        d.monthsInHome < 12 &&
        d.otherDependentCreditEligible &&
        d.age > input.filingUnit.adults[0].age &&
        !d.eitcQualifyingChild &&
        !d.childTaxCreditQualifyingChild,
    )
  ) {
    throw new CoverageError(
      "filingUnit.headOfFamilyMaintenance",
      "Mississippi needs to know whether the taxpayer maintains the home shared with the full-year dependent",
    );
  }
  const itemized = components
    ? highIncomeItemized(context, components.medical + components.charity + components.property + components.mortgage)
    : undefined;
  let filingStatus: StateFilingStatus =
    federalStatus === "head-of-household" && !residentDependent ? "single" : federalStatus;
  if (
    federalStatus === "head-of-household" &&
    !residentDependent &&
    dependents.some(d => (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) && d.age === 0)
  ) {
    const optionalItemized =
      itemized ??
      (() => {
        const computed = covered(() => {
          const c = federalComponents(context);
          return highIncomeItemized(context, c.medical + c.charity + c.property + c.mortgage);
        });
        return computed.status === "complete" ? computed.value : undefined;
      })();
    const singleTax = mississippiOptimalTax(context, "single", optionalItemized);
    const hohTax = mississippiOptimalTax(context, "head-of-household", optionalItemized);
    if (
      singleTax === undefined ||
      hohTax === undefined ||
      Math.abs(singleTax - hohTax) > US_PRELAUNCH_MATERIALITY_USD
    ) {
      throw new CoverageError(
        "filingUnit.mississippiHeadOfFamilyResidence",
        "Mississippi Head of Family does not specify whether a child born during the year meets the full-year residence test (#755)",
      );
    }
    // Lower-risk default when the difference is within the materiality threshold; Single breaks ties.
    filingStatus = singleTax >= hohTax ? "single" : "head-of-household";
  }
  return mississippiAmountsForStatus(context, filingStatus, itemized);
}

/** Line 17 combines opposite signed columns and taxes a positive net in Column A only. */
function mississippiTaxable(signed: readonly number[], into: number[]): void {
  if (signed.some(value => value < 0)) {
    into[0] = Math.max(
      0,
      signed.reduce((sum, value) => sum + value, 0),
    );
    into[1] = 0;
  } else for (let i = 0; i < signed.length; i++) into[i] = signed[i];
}

function reconcileMississippi(bases: readonly StateTaxBase[]): readonly StateTaxBase[] {
  const signed = bases.map(base => base.adjustedGrossIncome - base.deduction - base.exemptions);
  const taxable: number[] = [];
  mississippiTaxable(signed, taxable);
  return bases.map((base, i) => ({
    ...base,
    taxableIncome: taxable[i],
    returnLines: { ...base.returnLines, signedTaxableIncome: signed[i] },
  }));
}

const calculateMississippi: StateBaseRuleWithCandidates["calculate"] = context => {
  const amounts = mississippiAmounts(context);
  if (context.options.filing !== "separate-on-one-return") return [mississippiBase(context, amounts)];
  const incomes = reconciledSpouseIncomes(context.input);
  if (!bothHaveIncome(context.input))
    throw new CoverageError("filing", "Mississippi combined separate computations require both spouses to have income");
  const half = Math.floor(amounts.deduction / incomes.length);
  const exemptions = Math.floor(amounts.exemptions / incomes.length);
  return reconcileMississippi(
    splitBases(context, incomes, requireAllocation(context.options, [half, amounts.deduction - half], false), [
      exemptions,
      amounts.exemptions - exemptions,
    ]),
  );
};

export const mississippi: StateBaseRuleWithCandidates = {
  calculate: calculateMississippi,
  candidates(context) {
    const amounts = mississippiAmounts(context);
    const joint = { filing: "federal-unit" as const, bases: [mississippiBase(context, amounts)] };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    const incomes = reconciledSpouseIncomes(context.input);
    if (!bothHaveIncome(context.input)) return [joint];
    // Taxable vectors depend only on D_i + E_i. A canonical legal decomposition covers each once,
    // avoiding the equivalent Cartesian product of deduction and exemption shares.
    const total = amounts.deduction + amounts.exemptions;
    const seed = splitBases(context, incomes, [amounts.deduction, 0], [amounts.exemptions, 0]);
    const shares = (first: number) => {
      const d = Math.min(first, amounts.deduction);
      return { d, e: first - d };
    };
    // The household search reads each candidate's taxable incomes by index (#734).
    const signed = seed.map(() => 0);
    return splitCandidates(
      () => [{ ...joint }],
      total + 1,
      (first, into) => {
        const { d, e } = shares(first);
        for (let i = 0; i < seed.length; i++)
          signed[i] =
            seed[i].adjustedGrossIncome -
            (i === 0 ? d : amounts.deduction - d) -
            (i === 0 ? e : amounts.exemptions - e);
        mississippiTaxable(signed, into);
      },
      first => {
        const { d, e } = shares(first);
        return {
          filing: "separate-on-one-return" as const,
          bases: reconcileMississippi(
            seed.map((base, i) => ({
              ...base,
              deduction: i === 0 ? d : amounts.deduction - d,
              exemptions: i === 0 ? e : amounts.exemptions - e,
            })),
          ),
        };
      },
    );
  },
};
