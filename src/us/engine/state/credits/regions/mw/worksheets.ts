import { round } from "../../../schedules/parameters.ts";
import { amount, byStatus, CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, lesserEarnings, worksheetTax } from "./helpers.ts";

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
    calculate: ({ input }, { params }) => {
      // This collected entry belongs in P6b. The existing P6c contract only subtracts credits.
      const agi = Math.round(federalLines(input).adjustedGrossIncome);
      // In the ordinary wage base, the only M1M subtraction is the standard filer's line 13
      // charitable subtraction. M1MT line 18 carries that amount from P6a.
      let deductions = Math.round(input.base.subtractions);
      if (input.base.additions !== 0 || (input.base.election === "itemized" && deductions !== 0))
        throw new CoverageError("mn-alternative-minimum-tax", "Unidentified Minnesota AMT adjustments");
      if (input.base.election === "itemized") {
        const medical = Math.round(
          amount(input.quantities.annualUnreimbursedMedical, "quantities.annualUnreimbursedMedical") +
            afterTaxPremiums(input),
        );
        const gifts = Math.min(
          Math.round(amount(input.quantities.annualCharitableGifts, "quantities.annualCharitableGifts")),
          Math.round(agi * number(params, "charity-ceiling-rate", "fraction")),
        );
        deductions =
          Math.max(0, medical - Math.round(agi * number(params, "medical-floor-rate", "fraction"))) +
          Math.max(0, gifts - Math.round(agi * number(params, "charity-floor-rate", "fraction")));
      } else if (input.base.election !== "standard") {
        throw new CoverageError("base.election", "Minnesota AMT requires the elected standard or itemized deduction");
      }
      const income = Math.max(0, agi - deductions);
      const exemption = Math.max(
        0,
        byStatus(params, "exemption", input.base.filingStatus) -
          Math.round(
            Math.max(0, income - byStatus(params, "phaseout-start", input.base.filingStatus)) *
              number(params, "phaseout-rate", "fraction"),
          ),
      );
      const tentative = Math.round(Math.max(0, income - exemption) * number(params, "rate", "fraction"));
      if (tentative > Math.round(input.schedule.scheduleTax))
        throw new CoverageError(
          "mn-alternative-minimum-tax",
          "Minnesota AMT may be owed. The shared schedule stage must determine the additional tax (#495)",
        );
      return { amount: 0 };
    },
  },
};
