import kyItemized from "../../../../../../../data/us/2026/south-central/ky-itemized.json" with { type: "json" };
import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { StateFilingStatus } from "../../../../../contracts/values.ts";
import { assumeStateFilingStatus, ordinaryDependent } from "../../../../household/dependent-answers.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { arkansasLowIncomeTax } from "../../../schedules/arkansas.ts";
import { ScheduleGap } from "../../../schedules/parameters.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  federalLines,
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
import arkansasHousehold from "./data/years/2026/arkansas-household.json" with { type: "json" };
import { filedTax } from "./filed.ts";
import { residentIncome } from "./retirement.ts";

// A split-specific filing or allocation limit still leaves the ordinary return available.
class UnavailableSpouseSplit extends CoverageError {}

function fixedCandidates(calculate: StateBaseRuleWithCandidates["calculate"]): StateBaseRuleWithCandidates {
  return {
    calculate,
    candidates(context) {
      const joint = { filing: "federal-unit" as const, bases: calculate(context) };
      if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
      try {
        const filing = "separate-on-one-return" as const;
        const bases = calculate({ ...context, options: { ...context.options, filing } });
        return [joint, { filing, bases }];
      } catch (error) {
        if (error instanceof UnavailableSpouseSplit) return [joint];
        throw error;
      }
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

type Dependent = FilingUnit["dependents"][number];
const claimedDependent = (d: Dependent) => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible;
const directChild = (d: Dependent) => ["child", "stepchild", "descendant"].includes(d.relationship);

function arkansasResidentQualifier(d: Dependent) {
  if (d.monthsInHome <= 12 / 2) return false;
  if (d.relationship === "foster-child") return claimedDependent(d) && d.monthsInHome === 12;
  // A part-year federal dependent who was alive all year must be a relative.
  // Household membership alone (all year or since birth) does not establish Box 3 kinship.
  if (d.relationship === "other") return claimedDependent(d) && d.age > 0 && d.monthsInHome < 12;
  return claimedDependent(d) || (directChild(d) && d.age < arkansasHousehold.ageOfMajority.value);
}

function arkansasStatus(unit: FilingUnit) {
  const { filingStatus, dependents } = unit;
  if (filingStatus !== "single" && filingStatus !== "head-of-household") return filingStatus;
  if (!dependents.length) return filingStatus;
  if (assumeStateFilingStatus in unit) {
    const resident = dependents.some(d => ordinaryDependent(d).resident && (directChild(d) || claimedDependent(d)));
    return resident ? filingStatus : "single";
  }

  if (dependents.some(arkansasResidentQualifier)) {
    if (filingStatus === "head-of-household") return filingStatus;
    throw new CoverageError(
      "filingUnit.arkansasHomeMaintenance",
      "Arkansas needs to know whether the taxpayer paid over half the cost of maintaining the shared home",
    );
  }
  // Subject 104 and the Box 3 principal-home rule allow residence from birth.
  const unresolvedNewborn = dependents.some(d => {
    if (d.age !== 0 || d.relationship === "other") return false;
    if (d.relationship === "foster-child") return claimedDependent(d);
    return d.monthsInHome <= 12 / 2 && (directChild(d) || claimedDependent(d));
  });
  if (unresolvedNewborn) {
    throw new CoverageError(
      "filingUnit.arkansasNewbornResidence",
      "Arkansas needs to know whether the taxpayer maintained the newborn's principal home from birth",
    );
  }
  if (dependents.some(d => d.relationship === "other" && claimedDependent(d))) {
    throw new CoverageError(
      "filingUnit.arkansasQualifyingPerson",
      "Arkansas needs the dependent's relationship and, for a parent living elsewhere, whether the taxpayer maintained that home",
    );
  }
  if (dependents.some(d => directChild(d) && d.monthsInHome > 12 / 2)) {
    throw new CoverageError(
      "filingUnit.arkansasQualifyingPerson",
      filingStatus === "single"
        ? "Arkansas needs the resident nondependent child's marital status and whether the taxpayer paid over half the cost of the shared home"
        : "Arkansas needs the resident nondependent child's marital status",
    );
  }
  // For the Arkansas status test, an ordinary federal head is assumed unmarried (or considered unmarried)
  // and to have paid the majority of shared-home costs. Only that applicant falls back from Box 3 to Single.
  return filingStatus === "head-of-household" ? "single" : filingStatus;
}

function arkansasFiling(waived: readonly string[], regularTable = false) {
  return fixedCandidates(context => {
    const { input, program, options } = context;
    requireElection(input.elections.state, ["standard", "itemized"]);
    if (input.elections.state === "itemized" && String(input.filingUnit.filingStatus) === "married-filing-separately")
      throw new CoverageError("filing", "AR3 requires both spouses' AGI and combined deductions; supply a joint unit");
    const retirement = program.program === "ar-resident-base-v2" ? residentIncome(context, waived) : undefined;
    const income = retirement?.income ?? wageIncome(input);
    const p = program.params;
    const status = arkansasStatus(input.filingUnit);
    const incomes = options.filing === "separate-on-one-return" ? roundedSpouseIncomes(input) : undefined;
    if (incomes && retirement)
      for (const [i, person] of retirement.people.entries()) incomes[i] += Math.round(person.taxable);
    const claim = input.filingUnit.dependentCare ?? input.filingUnit.paScheduleDC;
    const excluded =
      claim?.excludedDependentCareBenefits ?? federalLines(input).additionalLines.careExcludedBenefits ?? 0;
    const addition =
      excluded && (retirement || program.program === "ar-deduction-election-care-v1")
        ? Math.max(0, excluded - number(p, "care-exclusion-limit", "USD/year"))
        : 0;
    let firstAddition = 0;
    if (addition) {
      income.adjustedGrossIncome += addition;
      income.additions += addition;
      if (incomes) {
        const first = input.filingUnit.ar2441?.firstSpouseWageAddition;
        if (first === undefined || first > addition)
          throw new CoverageError(
            "ar2441.firstSpouseWageAddition",
            "Allocate the Arkansas-taxable W-2 benefits between the spouse columns. See https://github.com/yuorme/tax-visualizer/issues/669.",
          );
        firstAddition = first;
        incomes[0] += first;
        incomes[1] += addition - first;
      }
    }
    const agi = incomes ? incomes[0] + incomes[1] : income.adjustedGrossIncome;
    function retirementLines(column?: number): Record<string, number> {
      if (!retirement) return {};
      const people = column === undefined ? retirement.people : [retirement.people[column]];
      const boxes = people.reduce((n, p) => n + p.boxes + Number(p.special), 0);
      const lines: Record<string, number> = {};
      if (regularTable) lines.arRegularTable = 1;
      if (boxes) lines.arAdditionalBoxes = boxes;
      if (waived.length)
        lines.arWaived = waived.reduce(
          (mask, id) => mask | (1 << input.filingUnit.adults.findIndex(a => a.id === id)),
          0,
        );
      if (retirement.people.some(p => p.line18 || p.military)) lines.arPensionExemption = 1;
      if (retirement.otherIncome) lines.arAllSourceIncome = Math.round(agi + retirement.otherIncome);
      return lines;
    }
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
        { ...retirementLines(), medicalDeduction: medical, ...(addition && { careWageAddition: addition }) },
      );
      return [{ ...base, filingStatus: status }];
    }
    if (input.elections.state === "itemized" && deduction > 0 && agi === 0)
      throw new UnavailableSpouseSplit(
        "deductionAllocation",
        "Arkansas AR3 cannot prorate deductions with zero combined column AGI",
      );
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
    const bases = splitBases(context, incomes, allocations);
    return bases.map((base, i) => ({
      ...base,
      additions: i === 0 ? firstAddition : addition - firstAddition,
      returnLines: { ...base.returnLines, ...retirementLines(i), ...(addition && { careWageAddition: addition }) },
    }));
  });
}

// Line 7A permits an individual senior to trade line 18 for 65 Special. Line 26 separately
// permits all ages to forgo every disqualifying exclusion for a qualifying low-income return.
function arkansasChoices(context: BaseRuleContext) {
  const choices: { ids: string[]; jointOnly?: boolean; regularTable?: boolean }[] = [{ ids: [] }];
  const { input, options } = context;
  if (context.program.program !== "ar-resident-base-v2") return choices;
  const { people } = residentIncome(context);
  for (const p of people)
    if (p.line18 && p.senior) choices.push(...choices.map(({ ids }) => ({ ids: [...ids, p.id] })));
  if (input.elections.state !== "standard" || options.filing === "separate-on-one-return") return choices;
  const all = people.filter(p => p.military || p.line18).map(p => p.id);
  const [base] = arkansasFiling(all).calculate(context);
  const schedule = input.data.incomeTax.schedule;
  const table =
    schedule.status === "available" &&
    schedule.programs.find(p => p.program === "ar-two-schedules-and-low-income-table");
  if (!table) throw new CoverageError("incomeTax.schedule", "Arkansas needs the low income table for line 26");
  try {
    if (arkansasLowIncomeTax(table, { ...input, base }, base.adjustedGrossIncome) !== undefined) {
      // Only the return without disqualifying exclusions can use either table. The senior
      // subsets above already include that return unless another exclusion must be waived.
      if (people.some(p => p.military || (p.line18 && !p.senior))) choices.push({ ids: all, jointOnly: true });
      choices.push({ ids: all, jointOnly: true, regularTable: true });
    }
  } catch (error) {
    if (error instanceof ScheduleGap) throw new CoverageError("incomeTax.schedule", error.message);
    throw error;
  }
  return choices;
}

export const arkansas: StateBaseRuleWithCandidates = {
  calculate(context) {
    const choices = arkansasChoices(context);
    let best = arkansasFiling([]).calculate(context);
    if (choices.length === 1) return best;
    let tax = filedTax(context, best);
    for (const { ids, regularTable } of choices.slice(1)) {
      const bases = arkansasFiling(ids, regularTable).calculate(context);
      const next = filedTax(context, bases);
      if (next < tax) {
        best = bases;
        tax = next;
      }
    }
    return best;
  },
  candidates(context) {
    return arkansasChoices(context).flatMap(({ ids, jointOnly, regularTable }) =>
      jointOnly
        ? [{ filing: "federal-unit" as const, bases: arkansasFiling(ids, regularTable).calculate(context) }]
        : Array.from(arkansasFiling(ids).candidates(context)),
    );
  },
};

function kentuckyColumns(context: BaseRuleContext, resident: ReturnType<typeof residentIncome>) {
  const { input, options } = context;
  const { adults } = input.filingUnit;
  if (input.filingUnit.filingStatus !== "married-filing-jointly")
    throw new CoverageError("filing", "Separate on one return requires a federal joint unit");
  const filed = options.kyFederalAgiByAdult;
  const benefits = adults.map(a =>
    decimalSum(a.socialSecurityBenefits?.taxable ?? 0, a.railroadEquivalentBenefits?.taxable ?? 0),
  );
  const columns = adults.map((a, i) =>
    filed
      ? filed[a.id]
      : decimalSum(
          input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0,
          a.annualQualifyingPension ?? 0,
          benefits[i],
        ),
  );
  if (
    columns.some(v => !Number.isFinite(v)) ||
    Math.round(decimalSum(...columns)) !== Math.round(federalLines(input).adjustedGrossIncome)
  )
    throw new CoverageError(
      "kyFederalAgiByAdult",
      "Allocate federal AGI including adjustments to each spouse on Kentucky 740 line 5 (#696)",
    );
  return columns.map((agi, i) => ({
    hasIncome:
      agi > 0 ||
      !!adults[i].annualQualifyingPension ||
      benefits[i] > 0 ||
      input.workers.some(w => w.workerId === adults[i].id && w.federalIncomeWages > 0),
    income: Math.round(decimalSum(agi, -benefits[i], -resident.people[i].exclusion)),
  }));
}

// One Kentucky Schedule A applies §170 before allocating deductions to Form 740 columns.
function kentuckyItemized({ input, repaymentItemization }: BaseRuleContext, agi: number) {
  const { charity } = kyItemized;
  const gifts = amount(input.quantities.annualCharitableGifts, "gifts");
  const base = Math.max(0, agi);
  const ceiling = decimalProduct(base, charity.cashCeilingRate);
  const floor = decimalProduct(base, charity.floorRate);
  const allowed = Math.round(Math.max(0, decimalSum(Math.min(gifts, ceiling), -floor)));
  const interest = Math.round(amount(input.quantities.annualMortgageInterest, "mortgage"));
  return (repaymentItemization ?? 0) + interest + allowed;
}

function kentuckyLimitedDeduction(total: number, agi: number, status: StateFilingStatus) {
  const { limitation } = kyItemized;
  const excess = Math.max(0, agi - limitation.threshold[status]);
  return total - Math.round((Math.min(total, excess) * limitation.numerator) / limitation.denominator);
}

export const kentucky = fixedCandidates(context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const resident = program.program === "ky-resident-base-v2" ? residentIncome(context) : undefined;
  const income = resident?.income ?? wageIncome(input);
  const split = options.filing === "separate-on-one-return";
  const columns = split && resident ? kentuckyColumns(context, resident) : undefined;
  // Form 740 line 9 is rounded by column on a combined separate return.
  const agi = columns ? columns[0].income + columns[1].income : income.adjustedGrossIncome;
  const itemized = input.elections.state === "itemized" ? kentuckyItemized(context, agi) : undefined;
  if (!split) {
    const deduction =
      itemized === undefined
        ? number(p, "standard-deduction-per-return", "USD/year")
        : kentuckyLimitedDeduction(itemized, agi, input.filingUnit.filingStatus);
    const base = makeBase(input, { ...income, deduction, exemptions: exemption(context) });
    return [{ ...base, filingStatus: base.filingStatus === "head-of-household" ? "single" : base.filingStatus }];
  }
  const incomes = columns?.map(c => c.income) ?? reconciledSpouseIncomes(input, income.adjustedGrossIncome);
  // Status 2 tests income before the per-recipient Schedule M subtractions.
  if (!(columns ? columns.every(c => c.hasIncome) : bothHaveIncome(input)))
    throw new UnavailableSpouseSplit(
      "filing",
      "Kentucky combined separate filing requires both spouses to have income",
    );
  const total = incomes.reduce((sum, agi) => sum + Math.max(0, agi), 0);
  // 103 KAR 17:020 §3: each column applies §68 to its own rounded Schedule A share.
  const shares = incomes.map(agi => {
    if (itemized === undefined) return number(p, "separate-combined-standard-per-spouse", "USD/year");
    if (agi <= 0) return 0;
    const share = Math.round((itemized * agi) / total);
    return kentuckyLimitedDeduction(share, agi, "married-filing-separately");
  });
  return splitBases(context, incomes, requireAllocation(options, shares, true));
});
