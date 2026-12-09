import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import { splitCandidates } from "../../../../household/split-candidates.ts";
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

function mississippiAmounts(context: BaseRuleContext) {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const components = input.elections.state === "itemized" ? federalComponents(context) : undefined;
  // Twelve is the calendar conversion from years to months, not a monetary tax parameter.
  const residentDependent = input.filingUnit.dependents.some(
    d => (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) && d.monthsInHome === 12,
  );
  const { filingStatus: federalStatus, dependents } = input.filingUnit;
  // Pub. 501's married-living-apart test requires a resident child the taxpayer could claim,
  // including a qualifying child whose dependency claim may have been released to the other parent.
  const possibleMarriedHead = dependents.some(d => {
    if (!["child", "stepchild", "foster-child"].includes(d.relationship)) return false;
    // Only a biological or adoptive custodial parent can release a dependency claim (Pub. 501).
    const possibleRelease = d.relationship === "child" && d.eitcQualifyingChild && !d.providedOverHalfOwnSupport;
    if (!(d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible || possibleRelease)) return false;
    // A birth, adoption or foster placement can qualify even with zero completed months.
    if (d.age === 0 || d.relationship === "child" || d.relationship === "foster-child") return true;
    // July 1 through December 30 spans 183 nights but only five completed months.
    return d.monthsInHome + 1 >= 12 / 2;
  });
  if (federalStatus === "head-of-household" && (!dependents.length || possibleMarriedHead)) {
    throw new CoverageError(
      "filingUnit.mississippiMaritalStatus",
      "Mississippi needs the taxpayer's marital or legal separation status and, if married, whether the spouses lived apart all year",
    );
  }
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
  const filingStatus = federalStatus === "head-of-household" && !residentDependent ? "single" : federalStatus;
  const itemized = components
    ? highIncomeItemized(context, components.medical + components.charity + components.property + components.mortgage)
    : undefined;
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

function mississippiBase(context: BaseRuleContext, amounts: ReturnType<typeof mississippiAmounts>) {
  const { filingStatus, itemizedReduction, ...baseAmounts } = amounts;
  return {
    ...makeBase(context.input, baseAmounts, { itemizedReduction }),
    filingStatus,
  };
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
