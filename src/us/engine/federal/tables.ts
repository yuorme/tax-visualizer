import { attainedAge, type FilingUnit, federallyClaimable } from "../../contracts/household.ts";
import type { FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, group, number, positive, program, rows } from "./parameters.ts";

function scheduleTax(income: number, status: FilingStatus, data: FederalData, forAmt = false): number {
  const p = program(data, "incomeTax", "us-federal-ordinary-income-v1", status).params;
  const schedule = group(group(p.schedules, "schedules")[status], status);
  const brackets = rows(schedule.brackets, "brackets");
  const bracket = brackets.findLast(b => income >= number(b, "income-from", "USD/year"));
  if (!bracket) throw new CoverageError("brackets", "No applicable income bracket");
  const base = number(bracket, "tax-at-lower-bound", "USD/year");
  const from = number(bracket, "income-from", "USD/year");
  const rate = number(bracket, "rate", "fraction");
  return forAmt ? decimalSum(base, decimalProduct(decimalSum(income, -from), rate)) : base + (income - from) * rate;
}

/** IRS lookup amounts below the table ceiling; schedule arithmetic above it. No rounding of entered wages. */
export function regularIncomeTax(income: number, status: FilingStatus, data: FederalData, forAmt = false): number {
  const table = program(data, "incomeTax", "us-federal-table-layout-v1", status).params;
  if (income >= number(table, "regular-tax-table-income-ceiling-exclusive", "USD/year")) {
    return scheduleTax(income, status, data, forAmt);
  }
  const low = rows(table["regular-tax-table-low-rows"], "regular-tax-table-low-rows").find(
    row =>
      income >= number(row, "income-from", "USD/year") && income < number(row, "income-through-exclusive", "USD/year"),
  );
  if (low) return number(low, "tax", "USD/year");
  const band = rows(table["regular-tax-table-bands"], "regular-tax-table-bands").find(
    row =>
      income >= number(row, "income-from", "USD/year") && income < number(row, "income-through-exclusive", "USD/year"),
  );
  if (!band) throw new CoverageError("regular-tax-table-bands", "No applicable tax table band");
  const from = number(band, "income-from", "USD/year");
  const width = positive(band, "band-width", "USD/year");
  const midpoint = from + Math.floor((income - from) / width) * width + width / 2;
  return Math.round(scheduleTax(midpoint, status, data));
}

export function earnedIncomeCredit(unit: FilingUnit, earned: number, agi: number, data: FederalData): number {
  const p = program(data, "incomeTax", "us-federal-eitc-v1", unit.filingStatus).params;
  // The first IRS row starts at the first positive whole dollar; this gate never rounds wage bases.
  if (Math.floor(earned) <= 0 || !unit.adults.every(a => a.eligibleSsn)) return 0;
  // The explicit qualifying-child fact supplies the relationship, age, student, disability and residence tests.
  const qualifyingChildren = unit.dependents.filter(d => d.eitcQualifyingChild);
  if (!qualifyingChildren.length && unit.adults.some(federallyClaimable)) return 0;
  const children = qualifyingChildren.filter(d => d.eligibleSsn).length;
  if (
    !qualifyingChildren.length &&
    !unit.adults.some(
      a =>
        // Publication 596 rule 11 counts the day before the lower birthday and the actual upper birthday.
        attainedAge(a) >= number(p, "childless-minimum-age", "years") &&
        a.age < number(p, "childless-maximum-age-exclusive", "years"),
    )
  )
    return 0;
  return eitcTableAmount(unit.filingStatus, children, earned, agi, data);
}

/** Schedule N uses the same table with a separately established child count and D-40 line 4 income. */
export function eitcTableAmount(
  status: FilingStatus,
  children: number,
  earned: number,
  agi: number,
  data: FederalData,
) {
  if (Math.floor(earned) <= 0) return 0;
  const p = program(data, "incomeTax", "us-federal-eitc-v1", status).params;
  const category = rows(p.categories, "categories").find(c =>
    c["children-comparison"] === "at-least"
      ? children >= number(c, "qualifying-children", "count")
      : children === number(c, "qualifying-children", "count"),
  );
  if (!category) throw new CoverageError("categories", "No applicable EITC child category");
  const end = byStatus(category, "phaseout-complete", status);
  if (Math.max(earned, agi) >= end) return 0;
  const layout = program(data, "incomeTax", "us-federal-table-layout-v1", status).params;
  const width = positive(layout, "eitc-table-band-width", "USD/year");
  const start = byStatus(category, "phaseout-start", status);
  const maximum = number(category, "maximum-credit", "USD/year");
  const lookup = (income: number, phaseIn: boolean) => {
    const from = Math.floor(income / width) * width;
    // IRS assigns the maximum to any row intersecting the plateau, including either transition row.
    const maximumStart = number(category, "earned-income-at-maximum", "USD/year");
    if (from + width > maximumStart && from <= start) return maximum;
    // Partial final rows average only the eligible interval, as verified against publisher footnotes.
    const midpoint = (from + Math.min(from + width, end)) / 2;
    const initial = phaseIn ? Math.min(maximum, midpoint * number(category, "phase-in-rate", "fraction")) : maximum;
    return Math.round(
      Math.max(
        0,
        Math.min(initial, maximum - Math.max(0, midpoint - start) * number(category, "phase-out-rate", "fraction")),
      ),
    );
  };
  // Worksheet A: AGI below the phaseout start does not trigger a second table lookup.
  return Math.min(lookup(earned, true), agi > start ? lookup(agi, false) : maximum);
}
