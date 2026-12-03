import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { CoverageError, number, positive } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, SelectedCreditUnit } from "../../types.ts";

function claimedDependent(child: FilingUnit["dependents"][number]): boolean {
  if (!child.childTaxCreditQualifyingChild && !child.otherDependentCreditEligible) return false;
  // Page 9 names relatives and separately allows full-year household members.
  if (child.monthsInHome < 12) {
    if (child.relationship === "other" || (child.relationship === "foster-child" && child.age === 0))
      throw new CoverageError(
        "filingUnit.dependents",
        "Arkansas needs the specific relationship or full-year household membership",
      );
    if (child.relationship === "foster-child") return false;
  }
  if (!child.eligibleSsn)
    throw new CoverageError(
      "filingUnit.dependents",
      "Arkansas line 7B identification and foreign-dependent eligibility are unresolved for this ITIN claim",
    );
  return true;
}

function personalAmount(input: CreditInput, { base, schedule }: SelectedCreditUnit, params: Fields): number {
  const status = base.filingStatus;
  const adult = number(
    params,
    status === "married-filing-jointly"
      ? "joint-adult-credit"
      : status === "head-of-household"
        ? "head-of-household-adult-credit"
        : "adult-credit",
    "USD/year",
  );
  const dependents = base.adultIds.includes(input.filingUnit.adults[0].id)
    ? input.filingUnit.dependents.filter(claimedDependent).length
    : 0;
  // P6b selects its two-plus table from the household list. Line 28 distinguishes that lookup
  // from an ordinary return with the standard deduction. Its group must agree with line 7B.
  if (
    (status === "married-filing-jointly" || status === "head-of-household") &&
    base.election === "standard" &&
    input.filingUnit.dependents.length >= 2 &&
    dependents < 2 &&
    schedule.returnLines.arLine28 === Math.round(base.adjustedGrossIncome) &&
    schedule.returnLines.arLine28 !== Math.round(base.taxableIncome)
  )
    throw new CoverageError(
      "schedule.arLowIncomeTable",
      "The selected two-plus-dependent low-income table conflicts with the Arkansas line 7B claims",
    );
  return adult + dependents * number(params, "dependent-credit", "USD/year");
}

function additionalAmount({ base, schedule }: SelectedCreditUnit, params: Fields): number {
  const line = schedule.returnLines.arLine28;
  if (!Number.isFinite(line))
    throw new CoverageError(
      "schedule.returnLines.arLine28",
      "The selected Arkansas schedule must supply AR1000F line 28",
    );
  const income = Math.round(line);
  if (income > number(params, "zero-above", "USD/year")) return 0;
  const steps = Math.ceil(
    Math.max(0, income - number(params, "full-credit-through", "USD/year")) /
      positive(params, "phaseout-step", "USD/year"),
  );
  const credit = Math.max(
    0,
    number(params, "maximum", "USD/year") - steps * number(params, "reduction-per-step", "USD/year"),
  );
  return base.filingStatus === "married-filing-jointly"
    ? credit * positive(params, "joint-multiplier", "multiplier")
    : credit;
}

function spouseColumn({ input, selectedUnits }: CreditEnvironment): SelectedCreditUnit | undefined {
  if (
    input.base.adultIds.length === input.filingUnit.adults.length &&
    input.base.filingStatus !== "married-filing-separately"
  )
    return undefined;
  const spouse = selectedUnits?.find(unit => unit.base.unitId !== input.base.unitId);
  if (
    !spouse ||
    input.filingUnit.filingStatus !== "married-filing-jointly" ||
    spouse.base.filingStatus !== "married-filing-separately" ||
    input.base.filingStatus !== "married-filing-separately"
  )
    throw new CoverageError("selectedUnits", "Arkansas status 4 needs both selected spouse columns on the same return");
  return spouse;
}

// Each column uses its own credit first. Transfer every unused cent to the other column.
// The shared calculator still caps the resulting offset at each column's remaining liability.
function allocate(own: number, spouse: number, ownRoom: number, spouseRoom: number): number {
  return (Math.min(own * 100, ownRoom) + Math.max(0, spouse * 100 - spouseRoom)) / 100;
}

export const personal: CreditComponentDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: (environment, { params }) => {
    const { input } = environment;
    const own = personalAmount(input, input, params);
    const spouse = spouseColumn(environment);
    if (!spouse) return { amount: own };
    return {
      amount: allocate(
        own,
        personalAmount(input, spouse, params),
        roundProduct(input.schedule.taxBeforeCredits, 100),
        roundProduct(spouse.schedule.taxBeforeCredits, 100),
      ),
    };
  },
};

export const additionalLowIncome: CreditComponentDefinition = {
  order: 20,
  scope: "state-unit",
  calculate: (environment, { params }) => {
    const { input } = environment;
    const own = additionalAmount(input, params);
    const spouse = spouseColumn(environment);
    if (!spouse) return { amount: own };
    // Reserve line 34 in its originating columns before distributing the line 36 worksheet.
    const credits = input.data.incomeTax.credits;
    const prior = credits.status === "available" && credits.programs.find(p => p.program === "ar-personal-tax-credit");
    if (!prior || environment.applied.get(prior.program) === undefined)
      throw new CoverageError(
        "ar-personal-tax-credit",
        "Arkansas needs the preceding personal credit for the combined cap",
      );
    const room = (unit: SelectedCreditUnit) =>
      Math.max(0, roundProduct(unit.schedule.taxBeforeCredits, 100) - personalAmount(input, unit, prior.params) * 100);
    return { amount: allocate(own, additionalAmount(spouse, params), room(input), room(spouse)) };
  },
};
