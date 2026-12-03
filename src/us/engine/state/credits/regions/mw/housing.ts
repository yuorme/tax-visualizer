import { amount, byStatus, CoverageError, earnedIncome, federalLines, number, positive, rows } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, dependents, tableAmount } from "./helpers.ts";

function rent(input: CreditInput): number {
  // Ordinary taxable private housing is the documented default. An explicit subsidy needs its actual adjustment.
  if (input.quantities.housingSubsidyStatus === "subsidized")
    throw new CoverageError(
      "quantities.housingSubsidyStatus",
      "Subsidized rent needs the program's qualifying rent adjustment",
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
      const fraction = Math.max(0, 1 - steps * number(params, "phaseout-fraction-per-step", "fraction"));
      if (!fraction) return { amount: 0 };
      let tax: number;
      if (input.quantities.tenure === "owner") {
        if (
          amount(input.quantities.homeValue, "quantities.homeValue") *
            number(params, "taxable-value-market-value-fraction", "fraction") >
          number(params, "owner-taxable-value-maximum", "USD")
        )
          return { amount: 0 };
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
      return { amount: Math.round(credit * fraction) };
    },
  },
  "wi-school-property-credit": {
    order: 20,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const renter = input.quantities.tenure === "renter";
      const payment = renter ? rent(input) : ownerTax(input);
      if (payment <= 0) return { amount: 0 };
      const table = rows(params[renter ? "renter-table" : "owner-table"], "school-property-table");
      const last = table.at(-1);
      if (!last) throw new CoverageError("school-property-table", "Missing school credit table");
      const credit =
        payment >= number(last, "through-exclusive", "USD/year")
          ? number(params, "maximum", "USD/year")
          : tableAmount(params, renter ? "renter-table" : "owner-table", payment);
      const cap = input.base.filingStatus === "married-filing-separately" ? "separate-maximum" : "maximum";
      return { amount: Math.min(credit, number(params, cap, "USD/year")) };
    },
  },
  "wi-homestead-tables": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (
        !input.filingUnit.adults.some(a => a.age >= number(params, "minimum-age", "years")) ||
        (!input.filingUnit.adults.some(a => a.age >= number(params, "unearned-eligibility-age", "years")) &&
          earnedIncome(input) <= 0)
      )
        return { amount: 0 };
      const income = Math.max(
        0,
        Math.round(input.base.adjustedGrossIncome + input.workers.reduce((s, w) => s + w.traditional401kReduction, 0)) -
          dependents(input).length * number(params, "dependent-income-deduction", "USD/year"),
      );
      if (income >= number(params, "household-income-exclusive-maximum", "USD/year")) return { amount: 0 };
      const tax =
        input.quantities.tenure === "owner"
          ? ownerTax(input)
          : Math.round(rent(input) * number(params, "rent-property-fraction", "fraction"));
      const excess = Math.max(
        0,
        Math.min(tax, number(params, "maximum-eligible-property-tax", "USD/year")) -
          tableAmount(params, "table-a", income),
      );
      return { amount: Math.min(number(params, "maximum-credit", "USD/year"), tableAmount(params, "table-b", excess)) };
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
      const tax = Math.round(rent(input) * number(params, "rent-tax-fraction", "fraction"));
      if (tax <= 0) return { amount: 0 };
      const row = rows(params.rows, "rows").find(
        r => income >= number(r, "from", "USD/year") && income <= number(r, "through", "USD/year"),
      );
      if (!row) throw new CoverageError("rows", "No renter household-income band");
      const worksheet = tax >= number(params, "worksheet-rent-tax-from", "USD/year");
      const width = positive(params, "rent-tax-table-width", "USD/year");
      const evaluatedTax = worksheet ? tax : Math.floor(tax / width) * width + width / 2;
      const evaluatedIncome = worksheet ? income : number(row, "income-midpoint", "USD/year");
      const contribution = evaluatedIncome * number(row, "threshold", "fraction");
      // Worksheet step 4 is a dollar entry; the published table algorithm retains midpoint precision.
      const excess = Math.max(0, evaluatedTax - (worksheet ? Math.round(contribution) : contribution));
      return {
        amount: Math.round(
          Math.min(number(row, "maximum", "USD/year"), excess * (1 - number(row, "copay", "fraction"))),
        ),
      };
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
