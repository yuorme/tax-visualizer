import type { Fields } from "../../../../federal/parameters.ts";
import { group, number, positive, rows } from "../../shared.ts";

/** The current-year column of Form 511-EIC, lines 15–20, before the Schedule 511-G percentage. */
export function worksheetEic(params: Fields, joint: boolean, children: number, earned: number, agi: number): number {
  const key = joint ? "joint-columns" : "nonjoint-columns";
  const columns = rows(params[key], key);
  const column = columns[Math.min(children, columns.length - 1)];
  const minimum = number(params, "minimum-income", "USD/year");
  const limit = number(column, "income-below", "USD/year");
  if (earned < minimum || earned >= limit || agi >= limit) return 0;

  const bands = group(column.bands, "bands");
  const width = positive(params, "band-width", "USD/year");
  const lookup = (income: number) => {
    const from = Math.max(minimum, Math.floor(income / width) * width);
    return number(bands, `from-${from}`, "USD/year");
  };
  const earnedCredit = lookup(earned);
  if (agi === earned || agi < number(column, "agi-lookup-from", "USD/year")) return earnedCredit;
  return Math.min(earnedCredit, lookup(agi));
}
