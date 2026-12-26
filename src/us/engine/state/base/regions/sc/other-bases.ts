import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import type { StateFilingStatus } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { benefitStatements } from "../../../../federal/seniors.ts";
import { assumeStateFilingStatus } from "../../../../household/dependent-answers.ts";
import { splitCandidates } from "../../../../household/split-candidates.ts";
import { decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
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
  federalComponents,
  federalStandard,
  highIncomeItemized,
  reconciledSpouseIncomes,
  requireAllocation,
  splitBases,
  standard,
  wageIncome,
} from "./common.ts";
import { residentIncome } from "./retirement.ts";

export const louisiana: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const federal = federalLines(input);
  const resident = program.program === "la-resident-base-v2";
  const income = resident ? residentIncome(context).income : wageIncome(input);
  const { filingUnit: unit } = input;
  const benefits = benefitStatements(unit);
  const wagesAndPensions = decimalSum(
    totalIncomeWages(input.workers),
    ...unit.adults.map(a => a.annualQualifyingPension ?? 0),
  );
  // Chart A counts taxable benefits before above-the-line adjustments. Schedule E 49E
  // uses gross family receipts instead, including income outside this filing unit.
  const federalGrossIncome = Math.max(
    decimalSum(wagesAndPensions, ...benefits.map(b => b.taxable)),
    federal.adjustedGrossIncome,
    finiteAmount(federal.additionalLines.federalGrossIncome ?? 0, "federalGrossIncome"),
  );
  if (resident && !input.jurisdictionInputs.laOverFamilyLimit && unit.adults.some(a => a.laHomeAdaptations)) {
    const family = decimalSum(
      federalGrossIncome,
      ...benefits.map(b => decimalSum(b.gross, -b.taxable)),
      unit.laOtherFamilyIncome ?? 0,
    );
    if (family <= number(program.params, "adaptation-family-limit", "USD/year")) {
      const cap = number(program.params, "adaptation-maximum", "USD/year");
      const deduction = decimalSum(...unit.adults.map(a => Math.min(cap, a.laHomeAdaptations ?? 0)));
      income.subtractions = decimalSum(income.subtractions, deduction);
      income.adjustedGrossIncome = Math.max(
        0,
        Math.round(decimalSum(federal.adjustedGrossIncome, -income.subtractions)),
      );
    }
  }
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
        ...income,
        deduction: standard(context) + medical,
        exemptions: dependentExemptions(
          input,
          number(program.params, "dependent-exemption", "USD/year"),
          number(program.params, "personal-exemption", "USD/year"),
        ),
      },
      { excessMedicalDeduction: medical, ...(resident && { federalGrossIncome }) },
    ),
  ];
};

export const oklahoma: StateBaseFormula = context => {
  const { input, program } = context;
  const election = input.elections.federal === "standard" ? "standard" : "itemized";
  requireElection(input.elections.state, [election]);
  const resident = program.program === "ok-resident-base-v2" ? residentIncome(context) : undefined;
  const eligible =
    resident &&
    Math.round(federalLines(input).adjustedGrossIncome) <=
      byStatus(program.params, "special-federal-agi-limit", input.filingUnit.filingStatus);
  const extra = resident?.people.reduce((sum, p) => sum + p.boxes - Number(p.senior && !eligible), 0) ?? 0;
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
        ...(resident?.income ?? wageIncome(input)),
        deduction,
        exemptions:
          extra * number(program.params, "personal-exemption", "USD/year") +
          dependentExemptions(
            input,
            number(program.params, "dependent-exemption", "USD/year"),
            number(program.params, "personal-exemption", "USD/year"),
          ),
      },
      lines,
    ),
  ];
};

/** Coverage gap for Mississippi's unsettled birth-year Head of Family residence test (#755). */
export const mississippiNewbornResidenceGap = "filingUnit.mississippiHeadOfFamilyResidence";

/** Project materiality threshold (#640) for that gap, from the Mississippi base program's data. */
export function mississippiNewbornResidenceMateriality(data: JurisdictionData): number {
  const set = data.incomeTax.base;
  const base =
    set.status === "available"
      ? set.programs.find(p => ["ms-resident-base", "ms-resident-base-v2"].includes(p.program))
      : undefined;
  if (!base) throw new CoverageError("incomeTax.base", "Mississippi base program is missing");
  return number(base.params, "head-of-family-residence-gap-materiality", "USD/year");
}

function mississippiAmountsForStatus(
  context: BaseRuleContext,
  filingStatus: StateFilingStatus,
  itemized: { deduction: number; reduction: number } | undefined,
) {
  const { input, program } = context;
  const retired = program.program === "ms-resident-base-v2" ? residentIncome(context) : undefined;
  const extra = retired
    ? retired.people.reduce((n, p) => n + p.boxes, 0) * number(program.params, "additional-exemption", "USD/year")
    : 0;
  return {
    filingStatus,
    ...(retired?.income ?? wageIncome(input)),
    deduction: itemized?.deduction ?? standard(context, filingStatus),
    itemizedReduction: itemized?.reduction ?? 0,
    exemptions:
      extra +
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
  if (context.program.program === "ms-resident-base" && input.filingUnit.adults.some(outsideWorkingAgeCoverage))
    throw new CoverageError(
      "filingUnit.adults.age",
      "The archived Mississippi formula lacks age and blind exemptions (#696)",
    );
  // Ordinary federal Head of Household filers are assumed unmarried or legally separated,
  // matching Alabama's applicant assumption and US launch scope (married filing separately is deferred).
  if (federalStatus === "single" && residentDependent && !(assumeStateFilingStatus in input.filingUnit)) {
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
    !(assumeStateFilingStatus in input.filingUnit) &&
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
    ? highIncomeItemized(
        context,
        (context.repaymentItemization ?? 0) +
          components.medical +
          components.charity +
          components.property +
          components.mortgage,
      )
    : undefined;
  let filingStatus: StateFilingStatus =
    federalStatus === "head-of-household" && !residentDependent ? "single" : federalStatus;
  if (
    federalStatus === "head-of-household" &&
    !residentDependent &&
    dependents.some(d => (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) && d.age === 0)
  ) {
    // Household pricing replays each reading and applies the threshold to the whole household's tax (#755).
    const forced = assumeStateFilingStatus in input.filingUnit ? true : context.options.mississippiNewbornFullYear;
    if (forced !== undefined)
      return mississippiAmountsForStatus(context, forced ? "head-of-household" : "single", itemized);
    const optionalItemized =
      itemized ??
      (() => {
        const computed = covered(() => {
          const c = federalComponents(context);
          return highIncomeItemized(
            context,
            (context.repaymentItemization ?? 0) + c.medical + c.charity + c.property + c.mortgage,
          );
        });
        return computed.status === "complete" ? computed.value : undefined;
      })();
    const singleTax = mississippiOptimalTax(context, "single", optionalItemized);
    const hohTax = mississippiOptimalTax(context, "head-of-household", optionalItemized);
    if (
      singleTax === undefined ||
      hohTax === undefined ||
      Math.abs(singleTax - hohTax) >
        number(context.program.params, "head-of-family-residence-gap-materiality", "USD/year")
    ) {
      throw new CoverageError(
        mississippiNewbornResidenceGap,
        "Mississippi Head of Family does not specify whether a child born during the year meets the full-year residence test (#755)",
      );
    }
    // Within the threshold (#640) either status is acceptable: use the higher tax, Single on a tie. The federal
    // Schedule A offset keeps the household difference within it too (p731-ms-hoh.md); above it, households replay.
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
  const incomes = mississippiIncomes(context, amounts.adjustedGrossIncome);
  if (!incomes)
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

function mississippiIncomes(context: BaseRuleContext, total: number) {
  const { input } = context;
  const incomes = reconciledSpouseIncomes(input, total);
  const retirement = context.program.program === "ms-resident-base-v2" ? residentIncome(context) : undefined;
  const second = Math.round(retirement?.people[1].taxable ?? 0);
  // Reconciliation puts the residual on the first return. Restore the other recipient's payment.
  incomes[0] -= second;
  incomes[1] += second;
  return input.filingUnit.adults.every(
    (a, i) =>
      (input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0) + (retirement?.people[i].taxable ?? 0) >
      0,
  )
    ? incomes
    : undefined;
}

export const mississippi: StateBaseRuleWithCandidates = {
  calculate: calculateMississippi,
  candidates(context) {
    const amounts = mississippiAmounts(context);
    const joint = { filing: "federal-unit" as const, bases: [mississippiBase(context, amounts)] };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    const incomes = mississippiIncomes(context, amounts.adjustedGrossIncome);
    if (!incomes) return [joint];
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
