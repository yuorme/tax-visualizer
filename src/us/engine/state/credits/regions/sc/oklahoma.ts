import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { CoverageError, group, number, positive, rows } from "../../shared.ts";

// An omitted line gives the largest credit consistent with the other line, to bound an incomplete election.
function worksheetLimit(params: Fields, joint: boolean, children: number, earned?: number, agi?: number): number {
  const key = joint ? "joint-columns" : "nonjoint-columns";
  const columns = rows(params[key], key);
  const column = columns[Math.min(children, columns.length - 1)];
  const minimum = number(params, "minimum-income", "USD/year");
  const limit = number(column, "income-below", "USD/year");
  if ((earned !== undefined && (earned < minimum || earned >= limit)) || (agi !== undefined && agi >= limit)) return 0;

  const bands = group(column.bands, "bands");
  const width = positive(params, "band-width", "USD/year");
  const lookup = (income: number) => {
    const from = Math.max(minimum, Math.floor(income / width) * width);
    return number(bands, `from-${from}`, "USD/year");
  };
  const earnedCredit =
    earned === undefined ? Math.max(...Object.keys(bands).map(key => number(bands, key, "USD/year"))) : lookup(earned);
  if (agi === undefined || agi === earned || agi < number(column, "agi-lookup-from", "USD/year")) return earnedCredit;
  return Math.min(earnedCredit, lookup(agi));
}

/** Either complete column of Form 511-EIC, lines 15–20, before the Schedule 511-G percentage. */
export function worksheetEic(params: Fields, joint: boolean, children: number, earned: number, agi: number): number {
  return worksheetLimit(params, joint, children, earned, agi);
}

export function electedEic(
  params: Fields,
  joint: boolean,
  children: number,
  prior: NonNullable<FilingUnit["okPriorYearEic"]>,
  current: number,
  stateAward: (worksheet: number) => number,
): number {
  const earned = prior.earnedIncome === undefined ? undefined : Math.round(prior.earnedIncome);
  const agi = prior.agi === undefined ? undefined : Math.round(prior.agi);
  const award = stateAward(worksheetLimit(params, joint, children, earned, agi));
  if (award <= current) return current;
  if (earned === undefined || agi === undefined) {
    const field = earned === undefined ? "earnedIncome" : "agi";
    throw new CoverageError(
      `okPriorYearEic.${field}`,
      `Enter prior-year ${field === "agi" ? "AGI" : "earned income"} for Form 511-EIC. See https://github.com/yuorme/tax-visualizer/issues/738.`,
    );
  }
  return award;
}
