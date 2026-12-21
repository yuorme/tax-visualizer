import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import { section21Expenses } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { federalCareLine } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, section24Dependent } from "../../shared.ts";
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
    if (eligibility(unit, person.personId, ageLimit) === false) return [];
    const member = unit.dependents.find(d => d.id === person.personId);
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

// PIT-CG column B uses December age. Service age bounds it within one year for a custodial child.
function eligibility(unit: FilingUnit, id: string, ageLimit: number) {
  const child = unit.dependents.find(d => d.id === id);
  if (unit.adults.some(a => a.id === id) || child?.providedOverHalfOwnSupport) return false;
  // An unrelated nondependent who never lived here meets neither §152 nor the custodial-parent exception.
  if (
    child?.relationship === "other" &&
    !child.monthsInHome &&
    child.age > 0 &&
    !section24Dependent(child) &&
    !child.eitcQualifyingChild
  )
    return false;
  const yearEnd = child?.age ?? unit.nmPitRc?.custodialYearEndAges?.[id];
  if (yearEnd !== undefined) return yearEnd < ageLimit;
  const ageAtCare = unit.dependentCare?.persons.find(p => p.personId === id)?.ageAtCare;
  if (ageAtCare === undefined || ageAtCare + 1 === ageLimit) return undefined;
  return ageAtCare < ageLimit;
}

function availableDays(unit: FilingUnit, id: string, year: number) {
  const child = unit.dependents.find(d => d.id === id);
  return calendarDays(year, child?.age === 0 ? child.dcChildCare?.birthMonth : undefined);
}

function worksheetBounds(unit: FilingUnit, ageLimit: number, year: number) {
  const claim = unit.nmPitRc;
  const lower: CarePeriod[][] = [];
  const upper: CarePeriod[][] = [];
  if (claim?.qualifyingCare) {
    for (const [id, rows] of Object.entries(claim.qualifyingCare)) {
      const eligible = eligibility(unit, id, ageLimit);
      if (eligible === false) continue;
      const periods = rows.map(p => ({ days: p.days, netPaid: decimalProduct(p.days, p.dailyFee) }));
      const days = availableDays(unit, id, year);
      if (rows.reduce((sum, p) => sum + p.days, 0) > days) {
        upper.push([{ days, netPaid: decimalSum(...periods.map(p => p.netPaid)) }]);
      } else {
        upper.push(periods);
        if (eligible) lower.push(periods);
      }
    }
  } else if (claim?.allPaymentsInCareClaim) {
    if (unit.dependentCare?.caServiceLocation !== "california") upper.push(...possiblePeriods(unit, ageLimit, year));
  } else {
    // State-only expenses can belong to any eligible child, independently of federal recipients and fees.
    const ids = new Set([
      ...unit.dependents.map(d => d.id),
      ...(unit.dependentCare?.persons ?? []).map(p => p.personId),
      ...Object.keys(claim?.custodialYearEndAges ?? {}),
    ]);
    for (const id of ids) {
      if (eligibility(unit, id, ageLimit) !== false)
        upper.push([{ days: availableDays(unit, id, year), netPaid: Infinity }]);
    }
  }
  return { lower, upper };
}

export const newMexicoDayCare: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, { id, params }) => {
    const { input } = environment;
    const unit = input.filingUnit;
    if (
      pitRcIncome(input) > number(params, "modified-gross-income-maximum", "USD/year") ||
      unit.adults.some(federallyClaimable) ||
      !input.workers.some(w => w.grossAnnualWages > 0)
    )
      return { amount: 0 };
    const { lower, upper } = worksheetBounds(unit, number(params, "child-age-exclusive", "years"), input.data.year);
    const filed = federalLines(input).additionalLines;
    const claim = unit.nmPitRc;
    let gross = dayCareRebate(upper, 0, params);
    if (!claim?.qualifyingCare && !claim?.allPaymentsInCareClaim) {
      // Only named care entries can tie Form 2441 recipients to the roster. A released child can be additional.
      const people = unit.dependentCare?.persons;
      const count = filed.careQualifyingPersons ?? unit.paScheduleDC?.qualifyingExpenses.length;
      const hasExpenses =
        filed.careNetExpenses > 0 ||
        filed.careExpenseBasis > 0 ||
        filed.careTentativeCredit > 0 ||
        filed.dependentCareCredit > 0;
      if (count || (count === undefined && hasExpenses)) {
        // Shared entries may include state-only care. Only federal recipients account for a filed count.
        let identified = 0;
        if (people?.length && environment.federalData) {
          const rule = program(
            environment.federalData,
            "incomeTax",
            "us-federal-child-dependent-care-credit-v1",
            unit.filingStatus,
          );
          identified = section21Expenses(unit, rule.params).length;
        }
        const unnamed = count === undefined ? (identified ? 0 : Infinity) : Math.max(0, count - identified);
        gross = Math.min(
          number(params, "return-maximum", "USD/year"),
          gross + unnamed * number(params, "per-child-maximum", "USD/year"),
        );
      }
    }
    if (!gross) return { amount: 0 };
    const allowed =
      filed.dependentCareCredit ??
      (filed.careExpenseBasis === 0 || filed.careNetExpenses === 0
        ? 0
        : federalCareLine(environment, "dependentCareCredit"));
    const maximum = Math.max(0, gross - allowed);
    if (!maximum) return { amount: 0 };
    // A missing statement confirms no days. A partial one still supports its known recipients.
    const confirmed = dayCareRebate(lower, allowed, params);
    const minimum = claim?.additionalHouseholdIncome === undefined ? 0 : confirmed;
    const trial = input.jurisdictionInputs.nmPitRcTrial;
    if (trial) return { amount: trial.minimumCare ? minimum : maximum };
    if (decimalSum(maximum, -minimum) <= materiality.annualTaxUsd) return { amount: minimum };
    if (claim?.qualifyingCare && confirmed !== maximum)
      throw new CoverageError(
        "nmPitRc.qualifyingCare",
        "Confirm PIT-CG recipient, December age and distinct eligible service days. See https://github.com/yuorme/tax-visualizer/issues/914.",
      );
    throw new CoverageError(
      id,
      `PIT-RC could refund up to $${maximum.toLocaleString("en-US")}. Confirm ${claim?.qualifyingCare ? "the remaining PIT-RC household income" : "eligible days and fees on the PIT-CG statements"}. See https://github.com/yuorme/tax-visualizer/issues/914.`,
    );
  },
};
