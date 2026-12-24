import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../contracts/household.ts";
import type { SalesTablePrices } from "../../contracts/stages.ts";
import type { UsYearData } from "../../data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../household.ts";
import { njElectionRange } from "../state/base/regions/ne/new-jersey.ts";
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

type CellPrices = Record<number, number | null> & { offsets?: Record<number, number[]> };

export function priceSalesCells(
  scenario: UsScenario,
  data: UsYearData,
  cells: readonly number[],
  headingRate: number,
  eligibleHomeSalesTax?: number,
  trials?: ReadonlyMap<number, readonly HouseholdJurisdictionResult[]>,
) {
  const prices: SalesTablePrices = {};
  for (const cell of cells) {
    const bars = trials?.get(cell) ?? fixedCellReturns(scenario, data, cell / headingRate, eligibleHomeSalesTax);
    for (const { jurisdiction, tax, incomeTax } of bars) {
      prices[jurisdiction] ??= {};
      const column: CellPrices = prices[jurisdiction];
      column[cell] =
        tax.netYearlyTax === null
          ? null
          : decimalSum(...tax.lines.filter(l => l.id !== "sales").map(l => l.amount ?? 0));
      if (trials?.has(cell) && jurisdiction === scenario.home && incomeTax.status === "complete") {
        const range = njElectionRange(incomeTax.value);
        if (range && range.low !== range.high) {
          column.offsets ??= {};
          column.offsets[cell] = [range.low, range.high].map(score => decimalSum(score, -incomeTax.value.score));
        }
      }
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
  let priced = 0;
  for (const cell of cells) {
    const subtotal = prices?.[cell];
    if (subtotal == null) continue;
    priced++;
    for (const offset of prices?.offsets?.[cell] ?? [0])
      deltas.push(
        decimalSum(
          decimalProduct(decimalSum(cell, -first), ratePercent),
          decimalProduct(decimalSum(subtotal, -base, offset), scale),
        ),
      );
  }
  // Other coverage gaps can prevent evaluating any return. Keep independent sales coverage in that case.
  if (!deltas.length)
    return (
      decimalProduct(decimalSum(Math.max(...cells), -Math.min(...cells)), ratePercent) >
      decimalProduct(materiality.annualTaxUsd, scale)
    );
  if (priced !== cells.length) return true;
  return decimalSum(Math.max(...deltas), -Math.min(...deltas)) > decimalProduct(materiality.annualTaxUsd, scale);
}
