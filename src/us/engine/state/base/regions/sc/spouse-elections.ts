import type { FilingUnit } from "../../../../../contracts/household.ts";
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

export const arkansas = fixedCandidates(context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  if (input.elections.state === "itemized" && String(input.filingUnit.filingStatus) === "married-filing-separately")
    throw new CoverageError("filing", "AR3 requires both spouses' AGI and combined deductions; supply a joint unit");
  const income = wageIncome(input);
  const p = program.params;
  const status = arkansasStatus(input.filingUnit);
  const incomes = options.filing === "separate-on-one-return" ? roundedSpouseIncomes(input) : undefined;
  const claim = input.filingUnit.dependentCare ?? input.filingUnit.paScheduleDC;
  const excluded =
    claim?.excludedDependentCareBenefits ?? federalLines(input).additionalLines.careExcludedBenefits ?? 0;
  const addition =
    excluded && program.program === "ar-deduction-election-care-v1"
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
      { medicalDeduction: medical, ...(addition && { careWageAddition: addition }) },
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
  return addition
    ? bases.map((base, i) => ({
        ...base,
        additions: i === 0 ? firstAddition : addition - firstAddition,
        returnLines: { ...base.returnLines, careWageAddition: addition },
      }))
    : bases;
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
    throw new UnavailableSpouseSplit(
      "filing",
      "Kentucky combined separate filing requires both spouses to have income",
    );
  if (input.elections.state === "itemized" && deduction > 0 && income.adjustedGrossIncome === 0)
    throw new UnavailableSpouseSplit(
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
});
