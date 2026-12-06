import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { federalCareLine } from "../../form-2441-match.ts";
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

function possiblePeriods(unit: FilingUnit, ageLimit: number, year: number): CarePeriod[][] {
  const annual = (netPaid: number, firstMonth = 1) => [
    { days: (Date.UTC(year + 1, 0) - Date.UTC(year, firstMonth - 1)) / 86400000, netPaid },
  ];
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

export const newMexicoDayCare: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, { id, params }) => {
    const { input } = environment;
    const unit = input.filingUnit;
    const mgi = Math.max(pitRcIncome(input), Math.round(federalLines(input).adjustedGrossIncome));
    if (
      unit.dependentCare?.caServiceLocation === "california" ||
      mgi > number(params, "modified-gross-income-maximum", "USD/year") ||
      unit.adults.some(federallyClaimable) ||
      !input.workers.some(w => w.grossAnnualWages > 0)
    )
      return { amount: 0 };
    const children = possiblePeriods(unit, number(params, "child-age-exclusive", "years"), input.data.year);
    const maximum = dayCareRebate(children, 0, params);
    if (!maximum) return { amount: 0 };
    const allowed = federalCareLine(environment, "dependentCareCredit");
    if (allowed >= maximum) return { amount: 0 };
    throw new CoverageError(
      id,
      `PIT-RC could refund up to $${maximum - allowed}. Confirm year-end age and dependency, qualifying days and fees by child, New Mexico provider, employment or spouse disability during care, household support, modified gross income and public assistance. See https://github.com/yuorme/tax-visualizer/issues/693.`,
    );
  },
};
