import { minnesotaMinimumTax } from "../../../schedules/minnesota.ts";
import { round, ScheduleGap } from "../../../schedules/parameters.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { lesserEarnings, worksheetTax } from "./helpers.ts";

export const worksheetCredits: CreditRegistry = {
  "mn-marriage-penalty-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const lesser = lesserEarnings(input);
      const taxable = Math.round(input.base.taxableIncome);
      if (
        lesser < number(params, "minimum-lesser-earnings", "USD/year") ||
        taxable < number(params, "minimum-joint-taxable-income", "USD/year")
      )
        return { amount: 0 };
      const table = lesser < number(params, "direct-formula-lesser-earnings-from", "USD/year");
      const earningsWidth = positive(params, "lesser-earnings-table-width", "USD/year");
      const incomeWidth = positive(params, "joint-income-table-width", "USD/year");
      const tableStart = number(params, "joint-income-table-start", "USD/year");
      const income = table
        ? tableStart +
          Math.floor(
            (Math.min(taxable, number(params, "table-last-open-column-from", "USD/year")) - tableStart) / incomeWidth,
          ) *
            incomeWidth +
          incomeWidth / 2
        : taxable;
      const split = Math.max(
        0,
        (table ? Math.floor(lesser / earningsWidth) * earningsWidth + earningsWidth / 2 : lesser) -
          number(params, "half-joint-standard", "USD/year"),
      );
      if (income <= split) return { amount: 0 };
      const jointTax = table ? worksheetTax(input, "married-filing-jointly", income) : input.schedule.scheduleTax;
      // The publisher's table algorithm retains cents; direct form lines 12 and 16 are separate dollar entries.
      const brackets = table ? "brackets" : "m1ma-direct-brackets";
      const singleA = worksheetTax(input, "single", split, brackets);
      const singleB = worksheetTax(input, "single", income - split, brackets);
      const singles = table ? singleA + singleB : round(singleA) + round(singleB);
      return { amount: Math.min(number(params, "maximum", "USD/year"), Math.max(0, Math.round(jointTax - singles))) };
    },
  },
  "nd-marriage-penalty-worksheet": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const lesser = lesserEarnings(input);
      const taxable = Math.round(input.base.taxableIncome);
      if (
        taxable <= number(params, "joint-taxable-income-above", "USD/year") ||
        lesser <= number(params, "lower-spouse-qualified-income-above", "USD/year")
      )
        return { amount: 0 };
      const split = Math.max(0, lesser - number(params, "lower-spouse-standard-deduction", "USD/year"));
      const singles =
        Math.round(worksheetTax(input, "single", split)) + Math.round(worksheetTax(input, "single", taxable - split));
      return {
        amount: Math.min(
          number(params, "maximum", "USD/year"),
          Math.max(0, Math.round(worksheetTax(input, "married-filing-jointly", taxable)) - singles),
        ),
      };
    },
  },
  "mn-alternative-minimum-tax": {
    order: 0,
    scope: "state-unit",
    calculate: ({ input }, program) => {
      // Older isolated P6c callers can omit the schedule line when their return owes zero AMT.
      if (input.schedule.returnLines[program.id] === undefined) {
        try {
          const tax = minnesotaMinimumTax(
            input,
            program.params,
            federalLines(input).adjustedGrossIncome,
            input.schedule.scheduleTax,
          );
          if (tax.additional > 0)
            throw new CoverageError(program.program, "Missing M1MT line 29 from the state schedule");
        } catch (error) {
          if (error instanceof ScheduleGap) throw new CoverageError(program.program, error.message);
          throw error;
        }
      }
      return { amount: 0 };
    },
  },
};
