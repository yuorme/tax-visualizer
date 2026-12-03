import { amount, byStatus, CoverageError, federalLines, number, positive, truncate } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, lesserEarnings, worksheetTax } from "./helpers.ts";

export const worksheetCredits: CreditRegistry = {
  "wi-itemized-deduction-credit": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      // Form 1 line 3 precedes the Schedule SB health subtraction. Schedule 1 apportions deductible medical costs.
      const agi = Math.round(federalLines(input).adjustedGrossIncome + input.base.additions);
      const premium = Math.round(afterTaxPremiums(input));
      const medical = Math.round(
        amount(input.quantities.annualUnreimbursedMedical, "quantities.annualUnreimbursedMedical"),
      );
      const totalMedical = medical + premium;
      const allowedMedical = Math.max(0, totalMedical - Math.round(agi * number(params, "medical-floor", "fraction")));
      const premiumRatio = totalMedical
        ? truncate(premium / totalMedical, number(params, "medical-ratio-decimals", "count"))
        : 0;
      const premiumShare = Math.round(allowedMedical * premiumRatio);
      const healthSubtraction = Math.min(agi, premium);
      const eligibleMedical = allowedMedical - premiumShare + Math.max(0, premiumShare - healthSubtraction);
      const charity = Math.min(
        Math.round(amount(input.quantities.annualCharitableGifts, "quantities.annualCharitableGifts")),
        Math.round(agi * number(params, "charity-ceiling-rate", "fraction")),
      );
      const eligible =
        eligibleMedical +
        charity +
        Math.round(amount(input.quantities.annualMortgageInterest, "quantities.annualMortgageInterest"));
      return { amount: Math.round(Math.max(0, eligible - input.base.deduction) * number(params, "rate", "fraction")) };
    },
  },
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
      const singleA = worksheetTax(input, "single", split);
      const singleB = worksheetTax(input, "single", income - split);
      const singles = table ? singleA + singleB : Math.round(singleA) + Math.round(singleB);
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
          Math.max(0, Math.round(input.schedule.scheduleTax) - singles),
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
      const medical = Math.round(
        amount(input.quantities.annualUnreimbursedMedical, "quantities.annualUnreimbursedMedical") +
          afterTaxPremiums(input),
      );
      const medicalDeduction = Math.max(
        0,
        medical - Math.round(agi * number(params, "medical-floor-rate", "fraction")),
      );
      const gifts = Math.min(
        amount(input.quantities.annualCharitableGifts, "quantities.annualCharitableGifts"),
        agi * number(params, "charity-ceiling-rate", "fraction"),
      );
      const charity = Math.max(0, Math.round(gifts - agi * number(params, "charity-floor-rate", "fraction")));
      const income = Math.max(0, agi + input.base.additions - medicalDeduction - charity);
      const exemption = Math.max(
        0,
        byStatus(params, "exemption", input.base.filingStatus) -
          Math.round(
            Math.max(0, income - byStatus(params, "phaseout-start", input.base.filingStatus)) *
              number(params, "phaseout-rate", "fraction"),
          ),
      );
      const tentative = Math.round(Math.max(0, income - exemption) * number(params, "rate", "fraction"));
      if (tentative > input.schedule.taxBeforeCredits)
        throw new CoverageError(
          "mn-alternative-minimum-tax",
          "Positive Minnesota AMT must be added by the shared schedule stage; the credit contract cannot add tax",
        );
      return { amount: 0 };
    },
  },
};
