// Fast spouse-split scan (#734). Mississippi and DC price every whole-dollar split of a deduction (and Mississippi's
// exemptions) between the spouses' columns, tens of thousands of candidates per election. Each candidate's
// schedule tax depends only on each column's taxable income, so the scan reads taxable incomes by index and prices
// them with the schedule's own brackets; it builds and fully prices only the candidates the search keeps.
import type { StateBaseInput, StateTaxBase } from "../../contracts/stages.ts";
import type { Parameter } from "../../data/schema.ts";
import { number, rate, round, rows, ScheduleGap } from "../state/schedules/parameters.ts";
import { dcTableLayout } from "./dc-schedule.ts";

/** Schedule tax for one taxable income, or undefined where the fast path cannot match P6b. */
export type ScheduleTaxAt = (taxableIncome: number) => number | undefined;

/**
 * P6b's bracketTax with no rounding method, as a closure. Each band's starting tax accumulates in the same order
 * with the same operations, so the result is identical. Published base amounts and invalid layouts return undefined.
 */
function bandTax(value: Parameter | undefined): ScheduleTaxAt | undefined {
  try {
    const brackets = rows(value);
    const bands: { from: number; through: number; rate: number; tax: number }[] = [];
    let tax = 0;
    let previous = -Infinity;
    let ended = false;
    for (const [index, bracket] of brackets.entries()) {
      if (bracket["base-tax"] !== undefined || bracket["tax-at-floor"] !== undefined) return undefined;
      const from = number(bracket.from);
      const next = brackets[index + 1];
      const through =
        bracket.through === "unlimited"
          ? Infinity
          : bracket.through
            ? number(bracket.through)
            : next
              ? number(next.from)
              : Infinity;
      if (ended || from <= previous || through <= from || (next && through !== number(next.from))) return undefined;
      previous = from;
      const bracketRate = rate(bracket.rate);
      bands.push({ from, through, rate: bracketRate, tax });
      tax += Math.max(0, through - from) * bracketRate;
      ended = through === Infinity;
    }
    return income => {
      for (const band of bands)
        if (income <= band.through && income >= band.from) return band.tax + (income - band.from) * band.rate;
      return undefined;
    };
  } catch (error) {
    if (error instanceof ScheduleGap) return undefined;
    throw error;
  }
}

function tableColumn(value: Parameter | undefined): number[] | undefined {
  try {
    return rows(value).map(row => number(row.tax));
  } catch (error) {
    if (error instanceof ScheduleGap) return undefined;
    throw error;
  }
}

/**
 * One split column's P6b taxBeforeCredits as a function of its taxable income, for schedules that read nothing
 * else that varies between splits. Returns undefined for any other schedule; the caller then prices each candidate.
 * Covers MS's us-marginal-brackets without tables or filing tests, and DC's D-40 table and brackets.
 */
export function columnScheduleTax(input: StateBaseInput, base: StateTaxBase): ScheduleTaxAt | undefined {
  const set = input.data.incomeTax.schedule;
  const credits = input.data.incomeTax.credits;
  if (set.status !== "available" || !Number.isFinite(base.adjustedGrossIncome)) return undefined;
  if (credits.status === "available" && credits.programs.some(p => p.program === "mn-alternative-minimum-tax"))
    return undefined;
  const programs = set.programs.filter(p => p.filingStatuses.includes(base.filingStatus));
  if (programs.length !== 1) return undefined;
  const [program] = programs;
  const year = input.data.year;
  if (program.effective.from !== `${year}-01-01` || program.effective.through !== `${year}-12-31`) return undefined;
  const params = program.params;
  const bands = bandTax(params.brackets);
  if (!bands) return undefined;
  // P6b zeroes the schedule below the filing threshold; recapture and surcharges stay zero for these programs.
  const below = base.returnLines.belowFilingThreshold === 1;
  const bracketed: ScheduleTaxAt = income => {
    const tax = bands(income);
    return tax === undefined ? undefined : below ? 0 : round(tax);
  };
  const valid = (income: number) => Number.isFinite(income) && income >= 0;

  if (program.program === "us-marginal-brackets") {
    if (
      params["federal-return-required-for-tax"] === true ||
      params["annual-table-band-width"] ||
      params["tax-table-ceiling"]
    )
      return undefined;
    return income => (valid(income) ? bracketed(income) : undefined);
  }

  if (program.program === "dc-resident-schedule-v1") {
    const layout = dcTableLayout(input);
    if (!layout || base.filingStatus !== "married-filing-separately") return undefined;
    const { width, ceiling } = layout;
    const table = tableColumn(params["tax-table-rows"]);
    if (
      !table ||
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(ceiling) ||
      ceiling < 0 ||
      table.length !== Math.floor(ceiling / width) + 1 ||
      !Number.isSafeInteger(table.length * width)
    )
      return undefined;
    // dcTableLayout proved safe-integer bin width, ceiling and starts i * width through min((i + 1) * width - 1,
    // ceiling) with no holes, so P6b's lookup for a whole-dollar income at or below ceiling matches floor(income / width).
    return income => {
      if (!valid(income)) return undefined;
      if (income > ceiling) return bracketed(income);
      if (!Number.isInteger(income)) return undefined;
      return below ? 0 : table[Math.floor(income / width)];
    };
  }
  return undefined;
}

/**
 * The split search's record: the first split at each distinct schedule subtotal (kept only when `distinct`),
 * and the first splits at the lowest and highest subtotals. Ties keep the earlier split.
 */
export class SplitRecord<T> {
  readonly payments = new Map<number, T>();
  best: T | undefined;
  largest: T | undefined;
  lowest = Infinity;
  highest = -Infinity;
  constructor(private readonly distinct: boolean) {}

  add(subtotal: number, item: T) {
    if (this.distinct && !this.payments.has(subtotal)) this.payments.set(subtotal, item);
    if (subtotal > this.highest) {
      this.highest = subtotal;
      this.largest = item;
    }
    if (subtotal < this.lowest) {
      this.lowest = subtotal;
      this.best = item;
    }
  }
}
