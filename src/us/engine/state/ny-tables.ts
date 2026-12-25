import tables from "../../../../data/us/2026/ny-pension-tables.json" with { type: "json" };
import type { StateTaxBase } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { type Fields, group, number, rows } from "../federal/parameters.ts";
import { roundProduct } from "./federal-deduction/rounding.ts";

// IT-201 lines 39 and 47a. Use the published rows for the entire pension
// comparison, including the displayed answer. The first three rows are short.
export function nyTable(kind: "state" | "city", base: StateTaxBase) {
  const rows = tables[kind];
  const income = base.taxableIncome;
  let low = 0,
    high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (income < rows[mid][1]) high = mid;
    else low = mid + 1;
  }
  const column = base.filingStatus === "married-filing-jointly" ? 3 : base.filingStatus === "head-of-household" ? 4 : 2;
  return rows[low]?.[column];
}

export function schoolReduction(params: Fields, schedule: Fields, income: number) {
  const threshold = number(rows(schedule.brackets, "brackets")[1], "from", "USD/year");
  if (income > number(params, "reduction-through", "USD/year")) return 0;
  return income <= threshold
    ? roundProduct(income, number(params, "first-reduction", "fraction"))
    : number(schedule, "reduction-base", "USD/year") +
        roundProduct(income - threshold, number(params, "excess-reduction", "fraction"));
}

export const maxNyInteriorSteps = 16;

// Bounded timing comparisons cap interior pricings by table-step count so each run stays under 50 ms.
export function nyInteriorWithin(
  data: JurisdictionData,
  exempt: StateTaxBase,
  taxable: StateTaxBase,
  care: boolean,
  limit = maxNyInteriorSteps,
) {
  const steps: number[] = [];
  for (const sub of nyInterior(data, exempt, taxable, care)) {
    if (steps.length >= limit) return;
    steps.push(sub);
  }
  return steps;
}

// The two recipients' feasible shares add to a single interval on IT-201.
// Within a pair of table rows the only downward step as taxable income rises
// is the rounded school reduction. Visit both sides of each change. Where
// the deduction or care can move independently, price each interior dollar.
export function* nyInterior(data: JurisdictionData, exempt: StateTaxBase, taxable: StateTaxBase, care: boolean) {
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule || exempt.subtractions <= taxable.subtractions + 1) return;
  const params = group(rule.params["ny-resident-local-v1"], "ny-resident-local-v1");
  const status = taxable.filingStatus === "married-filing-separately" ? "single" : taxable.filingStatus;
  const schedule = group(params[status], status);
  const fixed = !care && exempt.deduction === taxable.deduction && !taxable.returnLines.itemizedLine40;
  const band = (income: number) => {
    const base = { ...taxable, taxableIncome: income };
    const state = nyTable("state", base);
    return state === undefined
      ? income
      : [state, nyTable("city", base), schoolReduction(params, schedule, income)].join("/");
  };
  let last = taxable.subtractions;
  let previous = band(taxable.taxableIncome);
  for (let sub = last + 1; sub <= exempt.subtractions; sub++) {
    const income = Math.max(0, taxable.taxableIncome - (sub - taxable.subtractions));
    const current = fixed ? band(income) : sub;
    if (current !== previous) {
      if (sub - 1 > last) yield sub - 1;
      if (sub < exempt.subtractions) yield sub;
      last = sub;
      previous = current;
    }
    if (fixed && !income) break;
  }
}
