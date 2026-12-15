import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { arkansasDependentClaims } from "../../../schedules/arkansas.ts";
import { CoverageError, number, positive } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, SelectedCreditUnit } from "../../types.ts";

function personalAmount(input: CreditInput, { base }: SelectedCreditUnit, params: Fields): number {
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
  const dependents = base.adultIds.includes(input.filingUnit.adults[0].id) ? input.filingUnit.dependents : [];
  const { confirmed, unresolved, reason } = arkansasDependentClaims(dependents);
  if (unresolved) throw new CoverageError("filingUnit.dependents", reason);
  const extra = base.returnLines.arAdditionalBoxes;
  const additional = extra ? extra * number(params, "additional-box-credit", "USD/year") : 0;
  return adult + additional + confirmed * number(params, "dependent-credit", "USD/year");
}

export function additionalAmount({ base, schedule }: SelectedCreditUnit, params: Fields): number {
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
    spouse?.base.filingStatus !== "married-filing-separately" ||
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
    if (environment.applied.has("ar-dependent-care-v1:ordinary")) {
      // Line 35 spends the primary column first. Line 36 starts at the other end of the same combined liability.
      const primary = input.base.adultIds.includes(input.filingUnit.adults[0].id);
      const secondary = primary ? spouse : input;
      const otherColumn = primary ? input : spouse;
      const secondaryPersonal =
        personalAmount(input, secondary, prior.params) +
        Math.max(0, personalAmount(input, otherColumn, prior.params) - otherColumn.schedule.taxBeforeCredits);
      const secondaryRoom = Math.max(0, secondary.schedule.taxBeforeCredits - secondaryPersonal);
      const award = own + additionalAmount(spouse, params);
      return { amount: primary ? Math.max(0, award - secondaryRoom) : Math.min(award, secondaryRoom) };
    }
    return { amount: allocate(own, additionalAmount(spouse, params), room(input), room(spouse)) };
  },
};
