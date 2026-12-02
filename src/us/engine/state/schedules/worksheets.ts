import type { StateContext, StateTaxBase } from "../../../contracts/stages.ts";
import {
  bracketTax,
  fields,
  midpoint,
  number,
  type Program,
  rate,
  requiredTable,
  round,
  rows,
  ScheduleGap,
} from "./parameters.ts";

export type ScheduleInput = StateContext & { base: StateTaxBase };
export interface Amounts {
  scheduleTax: number;
  recapture: number;
  surcharges: number;
}

export function recaptureTax(p: Program, input: ScheduleInput): Amounts {
  const params = p.params;
  const income = input.base.taxableIncome;
  const agi = input.base.adjustedGrossIncome;
  const scheduleTax = bracketTax(params.brackets, income);
  if (agi > number(params["agi-flat-tax-over"])) {
    return { scheduleTax, recapture: income * rate(params["agi-flat-tax-rate"]) - scheduleTax, surcharges: 0 };
  }
  const rule = rows(params["recapture-rules"]).find(rule => income <= number(rule["taxable-through"]));
  if (!rule || agi <= number(rule["agi-over"])) return { scheduleTax, recapture: 0, surcharges: 0 };
  const width = number(params["recapture-width"]);
  if (width <= 0) throw new ScheduleGap("Recapture width must be positive");
  const fraction = round(
    Math.min(1, (agi - number(rule["agi-over"])) / width),
    number(params["recapture-fraction-decimals"], "count"),
  );
  const flat = rate(rule["flat-rate-first-worksheet"]);
  const recapture =
    flat > 0
      ? (income * flat - scheduleTax) * fraction
      : number(rule["recapture-base"]) + number(rule["incremental-benefit"]) * fraction;
  return { scheduleTax, recapture, surcharges: 0 };
}

export function addbackTax(p: Program, input: ScheduleInput): Amounts {
  const params = p.params;
  const agi = input.base.adjustedGrossIncome;
  const step = number(params["addback-step"]);
  if (step <= 0) throw new ScheduleGap("Addback step must be positive");
  const steps = Math.min(
    number(params["addback-steps-maximum"], "count"),
    Math.ceil(Math.max(0, agi - number(params["addback-agi-over"])) / step),
  );
  const table = rows(params["recapture-table"]);
  const row = table.find(row => agi > number(row["agi-over"]) && agi <= number(row["agi-through"]));
  const recapture = row
    ? number(row.amount)
    : agi === 0
      ? 0
      : agi > number(table.at(-1)?.["agi-through"])
        ? number(params["recapture-last-open-amount"])
        : undefined;
  if (recapture === undefined) throw new ScheduleGap("AGI outside recapture table coverage");
  return {
    scheduleTax: round(bracketTax(params.brackets, input.base.taxableIncome)),
    recapture: steps * number(params["addback-per-step"]) + recapture,
    surcharges: 0,
  };
}

export function annualMarginalTax(p: Program, input: ScheduleInput): number {
  const params = p.params;
  let income = input.base.taxableIncome;
  if (params["federal-return-required-for-tax"] === true) {
    // P3 has no mandatory-filing flag. Use the collector's independent under-65 wage-only threshold.
    if (input.filingUnit.adults.some(a => a.age >= 65))
      throw new ScheduleGap("Federal mandatory-filing test for older adults is not supplied");
    const threshold = number(
      fields(params["independent-under65-wages-only-filing-threshold"])[input.filingUnit.filingStatus],
    );
    const wages = input.workers.reduce((sum, worker) => sum + worker.federalIncomeWages, 0);
    if (wages < threshold) return 0;
  }
  if (params["annual-table-band-width"]) {
    const ceiling = number(params["high-income-threshold"]);
    if (income >= ceiling) {
      const top = rows(params.brackets).at(-1);
      return round(number(params["high-income-base-tax"]) + (income - ceiling) * rate(top?.rate));
    }
    if (income === 0) return 0;
    if (income < number(params["small-band-ceiling"])) {
      const width = number(params["first-band-width"]);
      const taxes = params["first-two-band-taxes"];
      if (!Array.isArray(taxes) || width <= 0) throw new ScheduleGap("Missing initial annual-table bands");
      return number(taxes[Math.floor(income / width)]);
    }
    income = midpoint(income, number(params["annual-table-band-width"]));
  } else if (params["tax-table-ceiling"] && income < number(params["tax-table-ceiling"])) {
    income = midpoint(income, number(params["table-band-width"]));
  }
  return round(bracketTax(params.brackets, income));
}

export function dualScheduleTax(p: Program, input: ScheduleInput): Amounts {
  const params = p.params;
  const income = round(input.base.taxableIncome);
  const agi = round(input.base.adjustedGrossIncome);
  const width = number(params["annual-table-band-width"]);
  const evaluated = income <= number(params["annual-table-exact-above"]) ? midpoint(income, width) : income;
  const high = income > number(params["regular-income-ceiling"]);
  let tax = round(bracketTax(high ? params["high-income-brackets"] : params["regular-brackets"], evaluated));
  let recapture = 0;
  if (high) {
    const row = rows(params["high-income-bracket-adjustments"]).find(
      row => income >= number(row.from) && income <= number(row.through),
    );
    recapture = row ? -number(row.amount) : 0;
  }
  // Low-income lookup embeds the standard deduction and replaces ordinary tax; never deduct it again.
  if (input.base.election !== "itemized" && input.base.filingStatus !== "married-filing-separately") {
    const dependents = input.filingUnit.dependents.length;
    const group =
      input.base.filingStatus === "single"
        ? "single"
        : input.base.filingStatus === "head-of-household"
          ? dependents < 2
            ? "head-of-household-zero-or-one-dependent"
            : "head-of-household-two-plus-dependents"
          : dependents < 2
            ? "joint-zero-or-one-dependent"
            : "joint-two-plus-dependents";
    const table = rows(params["low-income-tables"]).find(table => table.group === group);
    if (!table) throw new ScheduleGap("Missing eligible low-income table");
    const entries = rows(table.rows);
    if (agi <= number(entries.at(-1)?.through)) {
      tax = requiredTable(table.rows, agi);
      recapture = 0;
    }
  }
  return { scheduleTax: tax, recapture, surcharges: 0 };
}

export function alternativeTax(p: Program, input: ScheduleInput, regular: number): number {
  const params = p.params;
  if (input.base.filingStatus === "married-filing-separately") {
    throw new ScheduleGap("Alternate net-income tax requires both state spouses' combined net income and allocation");
  }
  return Math.min(regular, Math.max(0, input.base.adjustedGrossIncome - number(params.exclusion)) * rate(params.rate));
}

export function minimumTax(p: Program, input: ScheduleInput, regular: number) {
  const params = p.params;
  if (p.program !== "ca-alternative-minimum-tax") {
    throw new ScheduleGap("Federal AMTI, exemption and tentative minimum tax are absent from StateScheduleCalculator");
  }
  // Standard-deduction wages have no Schedule P preferences beyond the deduction addback.
  if (input.base.election === "itemized") {
    throw new ScheduleGap(
      "Schedule P itemized medical/property addbacks and high-income adjustment require additional base return lines",
    );
  }
  const income = Math.max(
    0,
    input.base.adjustedGrossIncome + input.base.additions - input.base.subtractions - input.base.federalTaxSubtraction,
  );
  const exemption = Math.max(
    0,
    number(fields(params.exemption)[input.base.filingStatus]) -
      Math.max(0, income - number(fields(params["exemption-phaseout-start"])[input.base.filingStatus])) *
        rate(params["exemption-phaseout-rate"]),
  );
  const tentative = round(Math.max(0, income - exemption) * rate(params.rate));
  return { income, exemption, tentative, additional: Math.max(0, tentative - regular) };
}
