import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { Jurisdiction } from "../../../../../contracts/values.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { CoverageError, federalLines, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";
import { wageIncome } from "./common.ts";

type Adult = FilingUnit["adults"][number];

export function pensionType(adult: Adult, state: Jurisdiction) {
  if (state === "US-AL") return adult.alPension;
  if (state === "US-AR") return adult.arPension;
}

export function residentIncome({ input, program }: BaseRuleContext, waived: readonly string[] = []) {
  const { adults } = input.filingUnit;
  const state = input.data.jurisdiction;
  const income = wageIncome(input);
  const age = number(program.params, "senior-age", "years");
  const people = adults.map(a => {
    const pension = a.annualQualifyingPension ?? 0;
    const kind = pensionType(a, state) ?? input.jurisdictionInputs.southCentralPensions?.[a.id];
    const special = kind && kind !== "ordinary";
    if (pension && state !== "US-MS" && !kind && !input.jurisdictionInputs.ordinaryPrivatePension)
      throw new CoverageError("annualQualifyingPension", "Identify the pension type for each recipient (#696)");
    const senior = attainedAge(a) >= age;
    const exempt = state === "US-MS" || special;
    const line18 = state === "US-AR" && !exempt && pension > 0 && !waived.includes(a.id);
    const exclusion = exempt
      ? pension
      : line18 || (state === "US-AL" && senior)
        ? Math.min(pension, number(program.params, "retirement-exclusion", "USD/year"))
        : 0;
    const boxes = Number(senior) + Number(!!a.legallyBlind);
    return {
      id: a.id,
      senior,
      exclusion,
      line18,
      boxes,
      special: state === "US-AR" && senior && !line18,
      military: pension > 0 && kind === "military",
    };
  });
  const benefits = taxableBenefitTotal(input.filingUnit);
  income.subtractions = decimalSum(benefits, ...people.map(p => p.exclusion));
  income.adjustedGrossIncome = Math.round(decimalSum(federalLines(input).adjustedGrossIncome, -income.subtractions));
  // The all-source test includes exempt benefits. Table lookup itself uses line 25.
  const otherIncome = decimalSum(
    ...benefitStatements(input.filingUnit).map(b => b.gross),
    -benefits,
    ...people.map(p => p.exclusion),
  );
  return { income, people, otherIncome };
}
