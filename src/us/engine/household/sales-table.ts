import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../contracts/household.ts";
import type { SalesTablePrices } from "../../contracts/stages.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold } from "../household.ts";
import { njIncomeRange } from "../state/base/regions/ne/new-jersey.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

/** Enter shopper spending once so pricing a candidate never starts another table lookup. */
function fixedCellReturns(scenario: UsScenario, data: UsYearData, spending: number, eligibleHomeSalesTax?: number) {
  const fixed = { ...scenario, household: { ...scenario.household, annualTaxableSpending: spending } };
  const salesTaxOverride =
    eligibleHomeSalesTax === undefined
      ? undefined
      : { home: scenario.home, year: scenario.year, eligibleGeneralSalesTax: eligibleHomeSalesTax };
  return calculateHousehold(fixed, data, { salesTaxOverride }).results;
}

type CellPrices = Record<number, number | null> & { income?: number[] };

export function priceSalesCells(
  scenario: UsScenario,
  data: UsYearData,
  cells: readonly number[],
  headingRate: number,
  eligibleHomeSalesTax?: number,
) {
  const prices: SalesTablePrices = {};
  for (const cell of cells) {
    for (const { jurisdiction, tax, incomeTax } of fixedCellReturns(
      scenario,
      data,
      cell / headingRate,
      eligibleHomeSalesTax,
    )) {
      prices[jurisdiction] ??= {};
      const column: CellPrices = prices[jurisdiction];
      if (scenario.home === "US-NJ" && jurisdiction === scenario.home && incomeTax.status === "complete") {
        const range = njIncomeRange(incomeTax.value);
        if (range) {
          column.income ??= [];
          column.income.push(...range);
        }
      }
      column[cell] =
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
  prices: CellPrices | undefined,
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
  if (deltas.length && deltas.length !== cells.length) return true;
  // NJ already bounded the same blanks in each fixed-cell return. Allow the
  // largest income tax change and shopper tax change independently.
  // With no priced returns keep independent sales coverage.
  if (!deltas.length || prices?.income) {
    const bounds = prices?.income ?? [0];
    const income = decimalSum(Math.max(...bounds), -Math.min(...bounds));
    const sales = decimalProduct(decimalSum(Math.max(...cells), -Math.min(...cells)), ratePercent);
    return decimalSum(sales, decimalProduct(income, scale)) > decimalProduct(materiality.annualTaxUsd, scale);
  }
  return decimalSum(Math.max(...deltas), -Math.min(...deltas)) > decimalProduct(materiality.annualTaxUsd, scale);
}
