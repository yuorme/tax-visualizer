import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import type { Jurisdiction } from "../../../../../contracts/values.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { federalLines, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";
import { wageIncome } from "./common.ts";

type Adult = FilingUnit["adults"][number];

function pensionType(adult: Adult, state: Jurisdiction) {
  if (state === "US-AL") return adult.alPension;
  if (state === "US-AR") return adult.arPension;
  if (state === "US-MS") return adult.msPension;
}

type Pensions = NonNullable<JurisdictionInputs["southCentralPensions"]>;

/** Both standalone and household returns must test the same possible payment types per recipient. */
export function pensionChoices(unit: FilingUnit, inputs: JurisdictionInputs, program: BaseRuleContext["program"]) {
  const state =
    program.program === "al-resident-base-v2" ? "US-AL" : program.program === "ar-resident-base-v2" ? "US-AR" : "US-MS";
  let choices: Pensions[] = [{}];
  for (const a of unit.adults) {
    if (!a.annualQualifyingPension || pensionType(a, state)) continue;
    // Actual age at the start of the payment year. Even someone turning 60 can have early payments.
    const early =
      state !== "US-AL" && a.age - Number(!a.januaryFirstBirthday) < number(program.params, "ira-age", "years");
    const types: Pensions[string][] = ["ordinary"];
    if (!inputs.ordinaryPrivatePension && state !== "US-MS") {
      types.push("railroad");
      if (state === "US-AR") types.push("military");
    }
    // MS 35.III.2.07 ¶102 also tests eligibility for other retirement income when
    // deferred compensation is paid. Age alone cannot establish that fact.
    if (early || (state === "US-MS" && !inputs.ordinaryPrivatePension)) types.push("taxable");
    if (types.length > 1) choices = choices.flatMap(c => types.map(kind => ({ ...c, [a.id]: kind })));
  }
  return choices;
}

export function residentIncome({ input, program }: BaseRuleContext, waived: readonly string[] = []) {
  const { adults } = input.filingUnit;
  const state = input.data.jurisdiction;
  const income = wageIncome(input);
  const age = number(program.params, "senior-age", "years");
  const people = adults.map(a => {
    const fullyExempt = input.jurisdictionInputs.southCentralExemptShare?.[a.id] ?? 0;
    const pension = decimalSum(a.annualQualifyingPension ?? 0, -fullyExempt);
    const kind = pensionType(a, state) ?? input.jurisdictionInputs.southCentralPensions?.[a.id];
    const senior = attainedAge(a) >= age;
    const military = kind === "military" && pension > 0 && !waived.includes(a.id);
    const exempt =
      (state === "US-MS" && kind !== "taxable") || kind === "railroad" || military || kind === "defined-benefit";
    const line18 = state === "US-AR" && (!kind || kind === "ordinary") && pension > 0 && !waived.includes(a.id);
    const exclusion = exempt
      ? pension
      : line18 || (state === "US-AL" && senior)
        ? Math.min(pension, number(program.params, "retirement-exclusion", "USD/year"))
        : 0;
    const boxes = Number(senior) + Number(!!a.legallyBlind);
    return {
      id: a.id,
      senior,
      exclusion: decimalSum(fullyExempt, exclusion),
      taxable: decimalSum(pension, -exclusion),
      line18,
      boxes,
      special: state === "US-AR" && senior && !line18,
      military,
    };
  });
  const benefits = taxableBenefitTotal(input.filingUnit);
  income.subtractions = decimalSum(benefits, ...people.map(p => p.exclusion));
  income.adjustedGrossIncome = Math.round(decimalSum(federalLines(input).adjustedGrossIncome, -income.subtractions));
  // Line 25 already removed taxable SSA and RRB. Restore gross benefits and exempt pension income once.
  const otherIncome = decimalSum(
    ...benefitStatements(input.filingUnit).map(b => b.gross),
    ...people.map(p => p.exclusion),
  );
  return { income, people, otherIncome };
}
