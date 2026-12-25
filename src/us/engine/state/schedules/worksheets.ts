import { attainedAge, outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { StateContext, StateTaxBase } from "../../../contracts/stages.ts";
import { nyTable } from "../ny-tables.ts";
import { arkansasLowIncomeTax } from "./arkansas.ts";
import { minnesotaMinimumTax } from "./minnesota.ts";
import {
  bracketTax,
  fields,
  midpoint,
  number,
  type Program,
  rate,
  resolvedAmount,
  returnLine,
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
  // The IT-201 table matches the midpoint of every first-bracket band, including its three short rows.
  const rule = rows(params["recapture-rules"]).find(rule => income <= number(rule["taxable-through"]));
  if (input.jurisdictionInputs.nyPensionTrial && rule && agi <= number(rule["agi-over"])) {
    const tax = nyTable("state", input.base);
    if (tax !== undefined) return { scheduleTax: tax, recapture: 0, surcharges: 0 };
  }
  let basis = income;
  if (
    p.program === "ny-schedule-recapture-v2" &&
    input.filingUnit.adults.some(a => a.annualQualifyingPension) &&
    income < number(rows(params.brackets)[1].from) &&
    rule &&
    agi <= number(rule["agi-over"])
  ) {
    const table = fields(params["first-bracket-table"]);
    const first = number(table["zero-through-exclusive"]);
    const second = number(table["second-through-exclusive"]);
    const width = number(table.width);
    basis =
      income < first
        ? first / 2
        : income < second
          ? (first + second) / 2
          : income < width
            ? (second + width) / 2
            : midpoint(income, width);
  }
  const scheduleTax = bracketTax(params.brackets, basis);
  if (agi > number(params["agi-flat-tax-over"])) {
    return { scheduleTax, recapture: income * rate(params["agi-flat-tax-rate"]) - scheduleTax, surcharges: 0 };
  }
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
  if (p.program === "la-resident-schedule-v2") {
    // IT-540 line 13. Gross income in scope is wages, taxable retirement and line 6b.
    // Chart A counts age but never blindness or the enhanced Schedule 1-A deduction.
    const status = input.filingUnit.filingStatus;
    const age = number(params["filing-age"], "years");
    const seniors = input.filingUnit.adults.filter(a => attainedAge(a) >= age).length;
    const threshold =
      number(fields(params["independent-under65-wages-only-filing-threshold"])[status]) +
      seniors * number(fields(params["age-increment"])[status]);
    if (returnLine(input.base.returnLines, "federalGrossIncome") < threshold) return 0;
  } else if (params["federal-return-required-for-tax"] === true) {
    // P3 has no mandatory-filing flag. Use the collector's independent under-65 wage-only threshold.
    if (input.filingUnit.adults.some(outsideWorkingAgeCoverage))
      throw new ScheduleGap("Federal mandatory-filing test for a senior or blind filer needs verification (#696)");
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

export function dualScheduleTax(p: Program, input: ScheduleInput): Amounts & { line28: number } {
  const params = p.params;
  const rawIncome = input.base.taxableIncome;
  const income = round(rawIncome);
  const agi = round(input.base.adjustedGrossIncome);
  let line28 = income;
  // Annual returns use whole dollars. A supplied estimated-payment worksheet has its own cent-inclusive rows.
  const publishedFrom = params["regular-published-from"];
  const tableIncome = publishedFrom === undefined ? income : rawIncome;
  const width = number(params["annual-table-band-width"]);
  // From the first upper-inclusive hundred, DFA keeps that dollar in the preceding midpoint band.
  const bandIncome =
    publishedFrom === undefined && income >= number(params["annual-table-upper-inclusive-from"])
      ? income - 1
      : tableIncome;
  const evaluated = tableIncome < number(params["annual-table-exact-from"]) ? midpoint(bandIncome, width) : income;
  const high = tableIncome >= number(params["high-income-table-from"]);
  let tax = round(bracketTax(high ? params["high-income-brackets"] : params["regular-brackets"], evaluated));
  let recapture = 0;
  if (!high && publishedFrom !== undefined && rawIncome >= number(publishedFrom)) {
    const publishedRegular = rows(params["regular-published-rows"]);
    const row = publishedRegular.find(row => rawIncome >= number(row.from) && rawIncome <= number(row.through));
    if (!row) throw new ScheduleGap("No published regular-schedule row");
    // Adjoining published rows supersede the provisional annual-table midpoint throughout their ranges.
    tax = round(number(row["base-tax"]) + (rawIncome - number(row["excess-over"])) * rate(row.rate), 2);
  }
  if (high && tableIncome <= number(params["high-income-table-through"])) {
    const published = rows(params["high-income-tax-table"]).find(
      row => tableIncome >= number(row.from) && tableIncome <= number(row.through),
    );
    if (!published) throw new ScheduleGap("No published adjustment-band tax row");
    const adjustment = rows(params["high-income-bracket-adjustments"]).find(
      row => number(row.from) === number(published.from),
    );
    if (!adjustment) throw new ScheduleGap("Missing bracket adjustment for published tax band");
    recapture = -number(adjustment.amount);
    tax = number(published.tax) - recapture;
  }
  // Low-income lookup embeds the standard deduction and replaces ordinary tax; never deduct it again.
  const lowIncomeTax = arkansasLowIncomeTax(p, input, agi);
  if (lowIncomeTax !== undefined) {
    tax = lowIncomeTax;
    recapture = 0;
    line28 = agi;
  }
  return { scheduleTax: tax, recapture, surcharges: 0, line28 };
}

export function alternativeTax(p: Program, input: ScheduleInput, regular: number): number {
  const params = p.params;
  if (input.base.filingStatus === "married-filing-separately") {
    throw new ScheduleGap(
      "Iowa separate filing is outside launch scope: state status must match federal status, and P3 excludes federal MFS",
    );
  }
  if (p.program === "ia-alternate-net-income-tax-v2") {
    const age = number(params["senior-age-at-year-end"], "years");
    if (input.filingUnit.adults.some(adult => adult.age >= age)) {
      const excess = Math.max(0, input.base.adjustedGrossIncome - number(params["senior-exclusion"]));
      return Math.min(regular, round(excess * rate(params.rate)));
    }
  }
  return Math.min(regular, Math.max(0, input.base.adjustedGrossIncome - number(params.exclusion)) * rate(params.rate));
}

function duplicateComponent(lines: Readonly<Record<string, number>>, key: string, total: number): number {
  const amount = returnLine(lines, key);
  if (amount < 0 || amount > total) throw new ScheduleGap(`${key} must be between zero and its state adjustment`);
  return amount;
}

function coloradoDuplicateAdditions(input: ScheduleInput, federalIncome: number): number {
  const lines = input.base.returnLines;
  if (lines.federalAmtDuplicateAdditions !== undefined)
    return duplicateComponent(lines, "federalAmtDuplicateAdditions", input.base.additions);
  const stateTax =
    lines.stateIncomeTaxAddback !== undefined ||
    (input.elections.federal === "itemized-income-tax" && input.base.additions !== 0)
      ? duplicateComponent(lines, "stateIncomeTaxAddback", input.base.additions)
      : 0;
  if (
    input.base.election === "itemized" &&
    input.base.additions > stateTax &&
    lines.highIncomeDeductionAddback === undefined
  ) {
    throw new ScheduleGap("Missing highIncomeDeductionAddback or complete federalAmtDuplicateAdditions");
  }
  if (lines.highIncomeDeductionAddback !== undefined) {
    const highIncome = duplicateComponent(lines, "highIncomeDeductionAddback", input.base.additions - stateTax);
    if (highIncome === 0) return stateTax;
    // P6a starts from federal taxable income, then applies the separately reported state modifications.
    const federalTaxable = input.base.taxableIncome - input.base.additions + input.base.subtractions;
    // A zero federal line can conceal a negative unfloored line; require that fact rather than invent overlap.
    const unfloored =
      lines.federalUnflooredTaxableIncome !== undefined || federalTaxable <= 0
        ? returnLine(lines, "federalUnflooredTaxableIncome")
        : federalTaxable;
    const restored = Math.max(0, federalIncome - unfloored - stateTax);
    return stateTax + Math.min(highIncome, restored);
  }
  // Legacy isolated stage inputs identify the standard component directly, without a high-income component.
  return (
    stateTax +
    (input.elections.federal === "standard" && input.base.additions !== 0
      ? duplicateComponent(lines, "standardDeductionAddback", input.base.additions - stateTax)
      : 0)
  );
}

export function minimumTax(p: Program, input: ScheduleInput, regular: number) {
  const params = p.params;
  const lines = input.base.returnLines;
  if (p.program === "mn-alternative-minimum-tax")
    return minnesotaMinimumTax(input, params, returnLine(lines, "federalAdjustedGrossIncome"), regular);
  if (p.program === "co-alternative-minimum-tax") {
    const federalIncome = returnLine(lines, "federalAlternativeMinimumTaxableIncome");
    const exemption = returnLine(lines, "federalAmtExemption");
    const duplicateAdditions = coloradoDuplicateAdditions(input, federalIncome);
    // Refunds and other federally removed income must not be subtracted twice. Ordinary wages have none.
    const duplicateSubtractions =
      lines.federalAmtDuplicateSubtractions !== undefined
        ? duplicateComponent(lines, "federalAmtDuplicateSubtractions", input.base.subtractions)
        : 0;
    const income = Math.max(
      0,
      federalIncome -
        exemption +
        input.base.additions -
        duplicateAdditions -
        input.base.subtractions +
        duplicateSubtractions,
    );
    const tentative = round(income * rate(params.rate));
    return { income, exemption, tentative, additional: Math.max(0, tentative - regular) };
  }
  if (p.program === "ct-alternative-minimum") {
    if (returnLine(lines, "federalAlternativeMinimumTax") === 0)
      return { income: 0, exemption: 0, tentative: 0, additional: 0 };
    const income = returnLine(lines, "federalAlternativeMinimumTaxableIncome");
    const federalTentative = returnLine(lines, "federalTentativeMinimumTax");
    const tentative = round(
      Math.min(
        federalTentative * rate(params["tentative-federal-minimum-tax-share"]),
        Math.max(0, income) * rate(params["adjusted-federal-amti-rate-cap"]),
      ),
    );
    return { income, exemption: 0, tentative, additional: Math.max(0, tentative - regular) };
  }
  let addback = input.base.deduction;
  if (input.base.election === "itemized") {
    const medical = returnLine(lines, "medicalDeduction");
    const federalAgi = returnLine(lines, "federalAdjustedGrossIncome");
    addback =
      round(resolvedAmount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax")) +
      round(Math.min(medical, Math.max(0, federalAgi) * rate(params["medical-addback-agi-rate"]))) -
      returnLine(lines, "itemizedReduction");
  }
  // Reconstruct the unfloored Form 540 line 19 before Schedule P addbacks; adjustedGrossIncome already reflects Schedule CA adjustments.
  const income = Math.max(
    0,
    input.base.adjustedGrossIncome -
      input.base.federalTaxSubtraction -
      input.base.deduction -
      input.base.exemptions +
      addback,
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

export function buildingFundTax(p: Program, input: ScheduleInput): number {
  const threshold = number(fields(p.params["wage-only-filing-threshold"])[input.filingUnit.filingStatus]);
  if (p.program === "id-permanent-building-fund-v2") {
    const age = number(p.params["filing-age"], "years");
    const extra = number(fields(p.params["filing-age-addition"])[input.filingUnit.filingStatus]);
    const count = input.filingUnit.adults.filter(a => attainedAge(a) >= age).length;
    // IRC 6012 uses the age increment only, before state pension and benefit subtractions.
    return returnLine(input.base.returnLines, "federalAdjustedGrossIncome") >= threshold + count * extra
      ? number(p.params["annual-charge"])
      : 0;
  }
  const wages = input.workers.reduce((sum, worker) => sum + worker.federalIncomeWages, 0);
  return wages >= threshold ? number(p.params["annual-charge"]) : 0;
}
