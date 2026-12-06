import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { federalCareLine, hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditComponentDefinition } from "../../types.ts";
import { pitRcIncome } from "./common.ts";

type CarePeriod = { days: number; netPaid: number };

// Each period has a single daily fee. The same arithmetic gives an upper bound when days
// are calendar days available and netPaid is the total across potentially different fees.
export function dayCareRebate(children: CarePeriod[][], federalAllowed: number, params: Fields) {
  const daily = number(params, "daily-expense-cap", "USD");
  const rate = number(params, "expense-rate", "fraction");
  const perChild = number(params, "per-child-maximum", "USD/year");
  const awards = children.map(periods => {
    const eligible = decimalSum(...periods.map(p => Math.min(p.netPaid, daily * p.days)));
    return Math.min(perChild, decimalProduct(eligible, rate));
  });
  const line19 = Math.round(Math.min(number(params, "return-maximum", "USD/year"), decimalSum(...awards)));
  return Math.max(0, line19 - federalAllowed);
}

function calendarDays(year: number, firstMonth = 1) {
  return (Date.UTC(year + 1, 0) - Date.UTC(year, firstMonth - 1)) / 86400000;
}

function possiblePeriods(unit: FilingUnit, ageLimit: number, year: number): CarePeriod[][] {
  const annual = (netPaid: number, firstMonth = 1) => [{ days: calendarDays(year, firstMonth), netPaid }];
  if (unit.paScheduleDC) return unit.paScheduleDC.qualifyingExpenses.map(netPaid => annual(netPaid));
  return (unit.dependentCare?.persons ?? []).flatMap(person => {
    if (unit.adults.some(a => a.id === person.personId)) return [];
    const member = unit.dependents.find(d => d.id === person.personId);
    if (member?.providedOverHalfOwnSupport || (member?.age ?? person.ageAtCare) >= ageLimit) return [];
    const firstMonth = member?.age === 0 ? (member.dcChildCare?.birthMonth ?? 1) : 1;
    if (typeof person.netExpenses === "number") return [annual(person.netExpenses, firstMonth)];
    const byMonth = new Map<number, number>();
    for (const payment of person.netExpenses) {
      if (payment.qualifiedDcFacility || payment.serviceMonth < firstMonth) continue;
      const month = payment.serviceMonth;
      byMonth.set(month, decimalSum(byMonth.get(month) ?? 0, payment.amountPaid));
    }
    return [
      Array.from(byMonth, ([month, netPaid]) => ({ days: new Date(Date.UTC(year, month, 0)).getUTCDate(), netPaid })),
    ];
  });
}

function statementPeriods(
  unit: FilingUnit,
  entries: NonNullable<NonNullable<FilingUnit["nmPitRc"]>["qualifyingCare"]>,
  ageLimit: number,
  year: number,
) {
  return Object.entries(entries).flatMap(([id, periods]) => {
    const child = unit.dependents.find(d => d.id === id);
    const person = unit.dependentCare?.persons.find(p => p.personId === id);
    // A listed non-roster recipient attests the PIT-RC custody exception and December age.
    if (unit.adults.some(a => a.id === id) || child?.providedOverHalfOwnSupport) return [];
    const age = child?.age ?? person?.ageAtCare;
    if (age === undefined)
      throw new CoverageError(
        "nmPitRc.qualifyingCare",
        "Identify the PIT-CG child on the household or custodial care roster. See https://github.com/yuorme/tax-visualizer/issues/693.",
      );
    if (age >= ageLimit) return [];
    const firstMonth = child?.age === 0 ? child.dcChildCare?.birthMonth : undefined;
    if (periods.reduce((sum, p) => sum + p.days, 0) > calendarDays(year, firstMonth))
      throw new CoverageError(
        "nmPitRc.qualifyingCare",
        "PIT-CG days exceed the child's available calendar days. See https://github.com/yuorme/tax-visualizer/issues/693.",
      );
    return [periods.map(p => ({ days: p.days, netPaid: decimalProduct(p.days, p.dailyFee) }))];
  });
}

export const newMexicoDayCare: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, { id, params }) => {
    const { input } = environment;
    const unit = input.filingUnit;
    const claim = unit.nmPitRc;
    if (
      (!claim?.qualifyingCare && unit.dependentCare?.caServiceLocation === "california") ||
      pitRcIncome(input) > number(params, "modified-gross-income-maximum", "USD/year") ||
      unit.adults.some(federallyClaimable) ||
      !input.workers.some(w => w.grossAnnualWages > 0)
    )
      return { amount: 0 };
    const ageLimit = number(params, "child-age-exclusive", "years");
    const filed = federalLines(input).additionalLines;
    let maximum: number;
    if (claim?.qualifyingCare) {
      maximum = dayCareRebate(statementPeriods(unit, claim.qualifyingCare, ageLimit, input.data.year), 0, params);
    } else if (!unit.dependentCare?.persons.length && !unit.paScheduleDC && hasForm2441Lines(filed)) {
      // A standalone federal worksheet need not identify who received the care or how many days it covered.
      maximum = Math.min(
        number(params, "return-maximum", "USD/year"),
        (filed.careQualifyingPersons ?? Infinity) * number(params, "per-child-maximum", "USD/year"),
        filed.careNetExpenses === undefined
          ? Infinity
          : Math.round(decimalProduct(filed.careNetExpenses, number(params, "expense-rate", "fraction"))),
      );
    } else {
      maximum = dayCareRebate(possiblePeriods(unit, ageLimit, input.data.year), 0, params);
    }
    if (!maximum) return { amount: 0 };
    const allowed =
      filed.dependentCareCredit ??
      (filed.careExpenseBasis === 0 ? 0 : federalCareLine(environment, "dependentCareCredit"));
    if (allowed >= maximum) return { amount: 0 };
    if (claim?.qualifyingCare && claim.additionalHouseholdIncome !== undefined) return { amount: maximum - allowed };
    throw new CoverageError(
      id,
      `PIT-RC could refund up to $${(maximum - allowed).toLocaleString("en-US")}. Confirm ${claim?.qualifyingCare ? "the remaining PIT-RC household income" : "eligible days and fees on the PIT-CG statements"}. See https://github.com/yuorme/tax-visualizer/issues/693.`,
    );
  },
};
