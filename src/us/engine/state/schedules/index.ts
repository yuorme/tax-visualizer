import type { StateScheduleCalculator, StateScheduleTax } from "../../../contracts/stages.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import {
  bracketTax,
  fields,
  midpoint,
  number,
  type Program,
  rate,
  requiredTable,
  returnLine,
  round,
  rows,
  ScheduleGap,
} from "./parameters.ts";
import {
  addbackTax,
  alternativeTax,
  annualMarginalTax,
  buildingFundTax,
  dualScheduleTax,
  minimumTax,
  recaptureTax,
  type ScheduleInput,
} from "./worksheets.ts";

/** Program IDs select rule shapes; jurisdiction and year never select a formula. */
function primaryTax(p: Program, input: ScheduleInput, m1Return: boolean): number | undefined {
  const params = p.params;
  const income = input.base.taxableIncome;
  switch (p.program) {
    case "verified-zero":
      if (params.amount === undefined && params.rate === undefined)
        throw new ScheduleGap("Missing explicit verified zero");
      if (params.amount !== undefined && number(params.amount) !== 0)
        throw new ScheduleGap("Verified-zero amount is nonzero");
      if (params.rate !== undefined && rate(params.rate) !== 0) throw new ScheduleGap("Verified-zero rate is nonzero");
      return 0;
    case "az-flat-income-tax":
    case "co-flat-income-tax":
    case "pa-flat-wages":
      return round(income * rate(params.rate));
    case "ut-resident-schedule-v1":
      return round(income * rate(params.rate), number(params["tax-decimal-places"], "count"));
    case "ut-flat-income-tax":
      return income * rate(params.rate);
    case "id-flat-income-tax":
      return round(
        Math.max(0, income - number(fields(params["zero-tax-band"])[input.base.filingStatus])) * rate(params.rate),
      );
    case "la-resident-schedule-v2":
    case "us-marginal-brackets":
      return annualMarginalTax(p, input);
    case "wi-form-one-schedule-v1": {
      if (income < number(params["table-below"])) return requiredTable(params["tax-table-rows"], income);
      const band = rows(params.brackets).findLast(row => income >= number(row.from));
      return Math.round(decimalSum(decimalProduct(income, rate(band?.rate)), -number(band?.["worksheet-subtraction"])));
    }
    case "ks-resident-schedule-v1": {
      if (income < number(params["table-below"])) {
        return requiredTable(params["tax-table-rows"], income, input.base.filingStatus);
      }
      // K-40 line 8 applies the upper rate to all of line 7, then subtracts the printed dollar amount.
      const top = rows(params.brackets).at(-1);
      const tax = income * rate(top?.rate) - number(params["worksheet-subtraction"]);
      return round(tax, number(params["tax-decimal-places"], "count"));
    }
    case "marginal-brackets": {
      // Some collectors retain only estimated-payment schedules, with the pending resident table noted in data.
      const cutoff =
        params["tax-table-rows"] !== undefined || params["table-below"] !== undefined
          ? number(params["table-below"])
          : undefined;
      if (cutoff !== undefined && income < cutoff) {
        return requiredTable(params["tax-table-rows"], income, input.base.filingStatus);
      }
      return m1Return
        ? round(bracketTax(params.brackets, income, "cents-on-base"))
        : bracketTax(params.brackets, income);
    }
    case "brackets-with-published-base-tax":
      return typeof params.calculation === "string" && params.calculation.includes("whole dollars")
        ? round(bracketTax(params.brackets, income))
        : bracketTax(params.brackets, income);
    case "zero-band-with-base-tax":
      return income <= number(params["zero-through"])
        ? 0
        : number(params["base-tax"]) + (income - number(params["zero-through"])) * rate(params["excess-rate"]);
    case "ca-schedule-single":
    case "ca-schedule-head-of-household":
    case "ca-schedule-married-filing-jointly":
      return income > number(params["use-only-above"])
        ? round(bracketTax(params.brackets, income, "cents-on-excess"))
        : undefined;
    case "ca-published-tax-table": {
      if (income === 0) return number(params["zero-taxable-income-tax"]);
      const last = rows(params.rows).at(-1);
      return income <= number(last?.through) ? requiredTable(params.rows, income, input.base.filingStatus) : undefined;
    }
    case "hi-schedule-single":
    case "hi-schedule-head-of-household":
    case "hi-schedule-married-filing-jointly":
      return income >= number(params["table-below"]) ? round(bracketTax(params.brackets, income)) : undefined;
    case "hi-published-tax-table":
      return income < number(params["table-below"])
        ? requiredTable(params.rows, income, input.base.filingStatus)
        : undefined;
    case "mt-resident-schedule-v1":
      return round(bracketTax(params.brackets, income), number(params["tax-decimal-places"], "count"));
    case "nm-resident-schedule-v1": {
      const places = number(params["tax-decimal-places"], "count");
      if (income > number(params["table-through"]))
        return round(bracketTax(params["worksheet-brackets"], income), places);
      if (income <= number(params["zero-tax-through"])) return 0;
      // PIT-TRT labels its bands “more than … but not over”. Each upper dollar stays in its row.
      const width = number(params["table-bin"]);
      if (width <= 0) throw new ScheduleGap("Tax-table band width must be positive");
      const rowMidpoint = (Math.ceil(income / width) - 0.5) * width;
      return round(bracketTax(params.brackets, rowMidpoint), places);
    }
    case "mt-schedule-single":
    case "mt-schedule-head-of-household":
    case "mt-schedule-married-filing-jointly":
    case "nm-schedule-single":
    case "nm-schedule-head-of-household":
    case "nm-schedule-married-filing-jointly":
      return bracketTax(params.brackets, income);
    case "or-schedule-single":
    case "or-schedule-head-of-household":
    case "or-schedule-married-filing-jointly":
      return round(bracketTax(params.brackets, income));
    case "nj-resident-schedule-v1": {
      if (income >= number(params["table-below"])) return bracketTax(params.brackets, income);
      const taxable = midpoint(income, number(params["table-band-width"]));
      // The resident table accumulates marginal rates across bands, including Schedule B's $70,000 boundary.
      return round(bracketTax(params.brackets, taxable, "marginal-rates"));
    }
    // Pinned NJ test inputs still select the original estimated-payment schedules.
    case "nj-schedule-a":
    case "nj-schedule-b":
    case "ri-uniform-schedule":
      return bracketTax(params.brackets, income);
    case "de-resident-schedule-v1": {
      const taxable = income < number(params["table-below"]) ? midpoint(income, number(params["table-bin"])) : income;
      return round(bracketTax(params.brackets, taxable, "cents-on-excess"));
    }
    case "dc-resident-schedule-v1":
      return income <= number(params["table-through"])
        ? requiredTable(params["tax-table-rows"], income)
        : round(bracketTax(params.brackets, income));
    case "md-single-schedule-v1":
    case "md-joint-head-schedule-v1":
      if (input.base.returnLines.belowFilingThreshold === 1) return 0;
      return income < number(params["table-below"])
        ? requiredTable(params["tax-table-rows"], income)
        : round(bracketTax(params.brackets, income));
    case "sc-two-bracket-wage-tax-v1":
    case "wv-full-schedule-v1":
      return income < number(params["table-below"])
        ? requiredTable(params["tax-table-rows"], income)
        : round(bracketTax(params.brackets, income));
    case "wv-separate-schedule-v1":
    case "va-resident-schedule-v1":
    case "ga-flat-wage-tax-v1":
    case "nc-flat-wage-tax-v1":
    case "fl-verified-zero-wage-tax-v1":
      return round(bracketTax(params.brackets, income));
    default:
      throw new ScheduleGap(`Unsupported schedule program: ${p.program}`);
  }
}

function calculate(input: ScheduleInput): StateScheduleTax {
  const set = input.data.incomeTax.schedule;
  if (set.status !== "available") throw new ScheduleGap(set.reason);
  if (
    !Number.isFinite(input.base.taxableIncome) ||
    input.base.taxableIncome < 0 ||
    !Number.isFinite(input.base.adjustedGrossIncome)
  ) {
    throw new ScheduleGap("State tax base must contain finite, nonnegative taxable income and finite AGI");
  }
  const programs = set.programs.filter(p => p.filingStatuses.includes(input.base.filingStatus));
  // The Midwest collector originally filed M1MT with credits. Run either data layout here exactly once.
  const credits = input.data.incomeTax.credits;
  if (credits.status === "available" && !programs.some(p => p.program === "mn-alternative-minimum-tax")) {
    for (const p of credits.programs) {
      if (p.program === "mn-alternative-minimum-tax" && p.filingStatuses.includes(input.base.filingStatus))
        programs.push({ ...p, stage: "state-schedule" });
    }
  }
  const m1Return = programs.some(p => p.program === "mn-alternative-minimum-tax");
  if (!programs.length) throw new ScheduleGap("No schedule covers the state filing status");
  const begin = `${input.data.year}-01-01`;
  const end = `${input.data.year}-12-31`;
  const result: StateScheduleTax = {
    unitId: input.base.unitId,
    scheduleTax: 0,
    recapture: 0,
    surcharges: 0,
    taxBeforeCredits: 0,
    returnLines: {},
  };
  const lines: Record<string, number> = {};
  const deferred: Program[] = [];
  let primaries = 0;
  let roundTotal = false;
  for (const p of programs) {
    if (p.effective.from !== begin || p.effective.through !== end)
      throw new ScheduleGap(`${p.id}: partial-year schedule is unsupported`);
    try {
      switch (p.program) {
        case "ca-alternative-minimum-tax":
        case "mn-alternative-minimum-tax":
        case "co-alternative-minimum-tax":
        case "ct-alternative-minimum":
        case "alternate-net-income-tax":
        case "ia-alternate-net-income-tax-v2":
        case "id-permanent-building-fund-v2":
        case "id-permanent-building-fund":
          deferred.push(p);
          continue;
        case "ca-behavioral-health-tax": {
          const tax = round(Math.max(0, input.base.taxableIncome - number(p.params.threshold)) * rate(p.params.rate));
          result.surcharges += tax;
          lines.creditsCannotOffsetSurcharges = tax;
          lines[p.id] = tax;
          continue;
        }
        case "ny-schedule-recapture-v2":
        case "ny-schedule-recapture": {
          const amounts = recaptureTax(p, input);
          Object.assign(result, amounts);
          roundTotal = true;
          break;
        }
        case "ct-schedule-addback-recapture":
          Object.assign(result, addbackTax(p, input));
          break;
        case "ar-two-schedules-and-low-income-table": {
          const { line28, ...amounts } = dualScheduleTax(p, input);
          lines.arLine28 = line28;
          Object.assign(result, amounts);
          break;
        }
        case "ma-wage-schedule": {
          const income = input.base.taxableIncome;
          let wageTaxBase = income;
          if (income <= number(p.params["table-through"])) {
            const width = number(p.params["table-band-width"]);
            if (width <= 0) throw new ScheduleGap("Tax-table band width must be positive");
            // Form 1's table includes the upper dollar of each band.
            wageTaxBase = income < number(p.params["zero-tax-below"]) ? 0 : (Math.ceil(income / width) - 0.5) * width;
          }
          result.scheduleTax = round(wageTaxBase * rate(p.params["wage-rate"]));
          result.surcharges = round(
            Math.max(0, income - number(p.params["surtax-over-taxable"])) * rate(p.params["surtax-rate"]),
          );
          break;
        }
        case "me-brackets-surcharge":
          result.scheduleTax = round(bracketTax(p.params.brackets, input.base.taxableIncome));
          result.surcharges = round(
            Math.max(0, input.base.taxableIncome - number(p.params["surcharge-over-taxable"])) *
              rate(p.params["surcharge-rate"]),
          );
          break;
        case "vt-resident-schedule-v1":
        case "vt-schedule-single":
        case "vt-schedule-head-of-household":
        case "vt-schedule-married-filing-jointly":
        case "vt-schedule-married-filing-separately": {
          const federalAgi = returnLine(input.base.returnLines, "federalAdjustedGrossIncome");
          const minimumApplies = federalAgi > number(p.params["minimum-tax-agi-over"]);
          const residentReturn = p.program === "vt-resident-schedule-v1";
          let taxable = input.base.taxableIncome;
          // IN-111 line 8 compares against the rate schedule when the minimum tax applies.
          if (residentReturn && !minimumApplies && taxable < number(p.params["table-below"])) {
            taxable =
              taxable < number(p.params["zero-tax-below"]) ? 0 : midpoint(taxable, number(p.params["table-bin"]));
          }
          const regularTax = bracketTax(p.params.brackets, taxable);
          result.scheduleTax = residentReturn ? round(regularTax) : regularTax;
          if (minimumApplies) {
            const minimum = federalAgi * rate(p.params["minimum-rate"]);
            result.surcharges = Math.max(0, (residentReturn ? round(minimum) : minimum) - result.scheduleTax);
          }
          break;
        }
        default: {
          const amount = primaryTax(p, input, m1Return);
          if (amount === undefined) continue;
          // P6a owns the income measure, filing-status threshold and its inclusive/exclusive boundary.
          result.scheduleTax = input.base.returnLines.belowFilingThreshold === 1 ? 0 : amount;
        }
      }
      primaries++;
      lines[p.id] = result.scheduleTax + result.recapture + result.surcharges;
    } catch (error) {
      if (error instanceof ScheduleGap) throw new ScheduleGap(`${p.id}: ${error.message}`);
      throw error;
    }
  }
  if (primaries !== 1) throw new ScheduleGap(`Expected one applicable primary schedule, received ${primaries}`);
  // NY rounds after the worksheet; ordinary rounding must not appear as bracket-benefit recapture.
  if (roundTotal) {
    const total = round(result.scheduleTax + result.recapture);
    result.scheduleTax = round(result.scheduleTax);
    result.recapture = total - result.scheduleTax;
    for (const p of programs.filter(
      p => p.program === "ny-schedule-recapture" || p.program === "ny-schedule-recapture-v2",
    ))
      lines[p.id] = total;
  }
  for (const p of deferred) {
    try {
      if (p.program === "alternate-net-income-tax" || p.program === "ia-alternate-net-income-tax-v2") {
        const alternate = alternativeTax(p, input, result.scheduleTax);
        lines[p.id] = alternate;
        result.scheduleTax = alternate;
      } else if (p.program === "id-permanent-building-fund" || p.program === "id-permanent-building-fund-v2") {
        const tax = buildingFundTax(p, input);
        result.surcharges += tax;
        lines[p.id] = tax;
        lines.creditsCannotOffsetSurcharges = (lines.creditsCannotOffsetSurcharges ?? 0) + tax;
      } else {
        const tax = minimumTax(p, input, result.scheduleTax + result.recapture);
        result.surcharges += tax.additional;
        lines[p.id] = tax.additional;
        lines[`${p.id}-income`] = tax.income;
        lines[`${p.id}-exemption`] = tax.exemption;
        lines[`${p.id}-tentative`] = tax.tentative;
        // Only California protects this surcharge from nonrefundable credits.
        const protectedTax = p.program === "ca-alternative-minimum-tax" ? tax.additional : 0;
        lines.creditsCannotOffsetSurcharges = (lines.creditsCannotOffsetSurcharges ?? 0) + protectedTax;
      }
    } catch (error) {
      if (error instanceof ScheduleGap) throw new ScheduleGap(`${p.id}: ${error.message}`);
      throw error;
    }
  }
  result.taxBeforeCredits = result.scheduleTax + result.recapture + result.surcharges;
  result.returnLines = lines;
  return result;
}

/** P6b implements P3's state-return-unit seam; missing parameters never become zero liability. */
export const calculateStateSchedule: StateScheduleCalculator = input => {
  try {
    return { status: "complete", value: calculate(input) };
  } catch (error) {
    if (!(error instanceof ScheduleGap)) throw error;
    return {
      status: "incomplete",
      gaps: [{ path: `${input.data.jurisdiction}.incomeTax.schedule`, reason: error.message }],
    };
  }
};
