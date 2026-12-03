import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, byStatus, CoverageError, federalLines, number, positive, rows } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, dependents } from "./helpers.ts";

function rent(input: CreditInput): number {
  // Ordinary taxable private housing is the documented default. An explicit subsidy needs its actual adjustment.
  if (input.quantities.housingSubsidyStatus === "subsidized" && input.quantities.rentBasis !== "actual-qualifying-rent")
    throw new CoverageError(
      "quantities.housingSubsidyStatus",
      "Subsidized private housing requires actual tenant-paid qualifying rent",
    );
  return Math.round(amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"));
}

function ownerTax(input: CreditInput): number {
  return Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
}

export const housingCredits: CreditRegistry = {
  "property-tax-fraction-nonrefundable": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        input.quantities.tenure === "owner" &&
        Math.round(federalLines(input).adjustedGrossIncome) <= byStatus(params, "maximum-agi", input.base.filingStatus)
          ? Math.round(ownerTax(input) * number(params, "rate", "fraction"))
          : 0,
    }),
  },
  "mi-homestead-circuit-breaker": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const income = Math.max(
        0,
        Math.round(federalLines(input).adjustedGrossIncome) - Math.round(afterTaxPremiums(input)),
      );
      const steps = Math.ceil(
        Math.max(0, income - number(params, "phaseout-start", "USD/year")) /
          positive(params, "phaseout-step", "USD/year"),
      );
      // Subtract in whole percent units to preserve half-dollar ties on the final return line.
      const percentPerStep = number(params, "phaseout-fraction-per-step", "fraction") * 100;
      const remainingPercent = Math.max(0, 100 - steps * percentPerStep);
      if (!remainingPercent) return { amount: 0 };
      let tax: number;
      if (input.quantities.tenure === "owner") {
        const taxableValue = roundProduct(
          amount(input.quantities.homeValue, "quantities.homeValue"),
          number(params, "taxable-value-market-value-fraction", "fraction"),
        );
        if (taxableValue > number(params, "owner-taxable-value-maximum", "USD")) return { amount: 0 };
        tax = ownerTax(input);
      } else tax = Math.round(rent(input) * number(params, "rent-tax-fraction", "fraction"));
      const excess = Math.max(
        0,
        tax - Math.round(income * number(params, "household-income-threshold-fraction", "fraction")),
      );
      const credit = Math.min(
        number(params, "maximum", "USD/year"),
        Math.round(excess * number(params, "credit-fraction", "fraction")),
      );
      return { amount: Math.round((credit * remainingPercent) / 100) };
    },
  },
  "mn-renter-income-copay-schedule": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const subtractions = params["dependent-subtractions"];
      if (!Array.isArray(subtractions) || !subtractions.length)
        throw new CoverageError("dependent-subtractions", "Missing subtraction amounts");
      const count = dependents(input).length;
      const index = Math.min(count, subtractions.length - 1);
      const deduction =
        number({ value: subtractions[index] }, "value", "USD/year") +
        Math.max(0, count - index) * number(params, "additional-dependent-subtraction", "USD/year");
      const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome) - deduction);
      if (income >= number(params, "exclusive-income-limit", "USD/year")) return { amount: 0 };
      const qualifyingRent = rent(input);
      if (qualifyingRent <= 0) return { amount: 0 };
      const tax = Math.round(qualifyingRent * number(params, "rent-tax-fraction", "fraction"));
      const row = rows(params.rows, "rows").find(
        r => income >= number(r, "from", "USD/year") && income <= number(r, "through", "USD/year"),
      );
      if (!row) throw new CoverageError("rows", "No renter household-income band");
      const worksheet = tax >= number(params, "worksheet-rent-tax-from", "USD/year");
      const width = positive(params, "rent-tax-table-width", "USD/year");
      const evaluatedTax = worksheet ? tax : Math.floor(tax / width) * width + width / 2;
      const evaluatedIncome = worksheet ? income : number(row, "income-midpoint", "USD/year");
      const threshold = number(row, "threshold", "fraction");
      // Worksheet step 4 is a dollar entry; the published table algorithm retains midpoint precision.
      const contribution = worksheet ? roundProduct(evaluatedIncome, threshold) : evaluatedIncome * threshold;
      const excess = Math.max(0, evaluatedTax - contribution);
      const credit = roundProduct(excess, 1 - number(row, "copay", "fraction"));
      return { amount: Math.min(number(row, "maximum", "USD/year"), credit) };
    },
  },
  "eligible-property-tax-refund": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        input.quantities.tenure === "owner"
          ? Math.round(
              ownerTax(input) *
                number(params, "default-eligible-fraction-of-total-bill", "fraction") *
                number(params, "rate", "fraction"),
            )
          : 0,
    }),
  },
};
