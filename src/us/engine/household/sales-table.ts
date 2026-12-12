import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../contracts/household.ts";
import type { SalesTablePrices } from "../../contracts/stages.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold } from "../household.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

/** Enter shopper spending once so pricing a candidate never starts another table lookup. */
export function fixedCellReturns(
  scenario: UsScenario,
  data: UsYearData,
  spending: number,
  eligibleHomeSalesTax?: number,
) {
  const fixed = { ...scenario, household: { ...scenario.household, annualTaxableSpending: spending } };
  const salesTaxOverride =
    eligibleHomeSalesTax === undefined
      ? undefined
      : { home: scenario.home, year: scenario.year, eligibleGeneralSalesTax: eligibleHomeSalesTax };
  return calculateHousehold(fixed, data, { salesTaxOverride }).results;
}

export function priceSalesCells(
  scenario: UsScenario,
  data: UsYearData,
  cells: readonly number[],
  headingRate: number,
  eligibleHomeSalesTax?: number,
) {
  const prices: SalesTablePrices = {};
  for (const cell of cells) {
    for (const { jurisdiction, tax } of fixedCellReturns(scenario, data, cell / headingRate, eligibleHomeSalesTax)) {
      prices[jurisdiction] ??= {};
      prices[jurisdiction][cell] =
        tax.netYearlyTax === null
          ? null
          : decimalSum(...tax.lines.filter(l => l.id !== "sales").map(l => l.amount ?? 0));
    }
  }
  return prices;
}

/** Compare signed annual totals before dividing by the printed heading, preserving an exact materiality tie. */
export function materialSalesRange(
  cells: readonly number[],
  prices: Record<number, number | null> | undefined,
  headingRate: number,
  ratePercent: number,
) {
  const scale = decimalProduct(100, headingRate);
  const first = cells[0];
  const base = prices?.[first] ?? 0;
  const deltas = [];
  for (const cell of cells) {
    const subtotal = prices?.[cell];
    if (subtotal != null)
      deltas.push(
        decimalSum(
          decimalProduct(decimalSum(cell, -first), ratePercent),
          decimalProduct(decimalSum(subtotal, -base), scale),
        ),
      );
  }
  // Other coverage gaps can prevent evaluating any return. Keep independent sales coverage in that case.
  if (!deltas.length)
    return (
      decimalProduct(decimalSum(Math.max(...cells), -Math.min(...cells)), ratePercent) >
      decimalProduct(materiality.annualTaxUsd, scale)
    );
  if (deltas.length !== cells.length) return true;
  return decimalSum(Math.max(...deltas), -Math.min(...deltas)) > decimalProduct(materiality.annualTaxUsd, scale);
}
