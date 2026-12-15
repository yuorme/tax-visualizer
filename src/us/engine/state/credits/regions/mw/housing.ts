import { attainedAge } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, byStatus, CoverageError, federalLines, number, positive, requiredCredit, rows } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, dependents } from "./helpers.ts";

export function rent(input: CreditInput): number {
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

function michiganResources(input: CreditInput) {
  return Math.max(0, Math.round(federalLines(input).adjustedGrossIncome) - Math.round(afterTaxPremiums(input)));
}

function heatingTableAmount(params: Fields, key: string, exemptions: number, increment?: string) {
  const table = params[key];
  if (!Array.isArray(table) || !table.length) throw new CoverageError(key, "Expected heating credit exemption table");
  const row = Math.min(table.length, Math.max(1, exemptions)) - 1;
  const extra = increment ? Math.max(0, exemptions - table.length) * number(params, increment, "USD/year") : 0;
  return number({ [key]: table[row] }, key, "USD/year") + extra;
}

export const housingCredits: CreditRegistry = {
  "mi-home-heating-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const claim = input.jurisdictionInputs.miHomeHeating;
      if (!claim) return { amount: 0 };
      const income = michiganResources(input);
      const { exemptions } = claim;
      const ceiling = heatingTableAmount(params, "standard-income-ceilings", exemptions, "additional-exemption-income");
      let standard = 0;
      if (income <= ceiling) {
        const allowance = heatingTableAmount(
          params,
          "standard-allowances",
          exemptions,
          "additional-exemption-allowance",
        );
        standard = Math.max(0, allowance - roundProduct(income, number(params, "standard-income-rate", "fraction")));
      }
      let alternative = 0;
      if (claim.billing === "included-in-rent") {
        standard = roundProduct(standard, number(params, "heat-included-rent-multiplier", "fraction"));
      } else if (income <= heatingTableAmount(params, "alternative-income-ceilings", exemptions)) {
        const costs = Math.min(
          Math.round(claim.billedCosts),
          number(params, "alternative-heating-cost-cap", "USD/year"),
        );
        const contribution = roundProduct(income, number(params, "alternative-income-rate", "fraction"));
        alternative = roundProduct(
          Math.max(0, costs - contribution),
          number(params, "alternative-credit-rate", "fraction"),
        );
      }
      return { amount: roundProduct(Math.max(standard, alternative), number(params, "funding-proration", "fraction")) };
    },
  },
  "mi-farmland-preservation-credit": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input, applied }, { params }) => {
      const claim = input.jurisdictionInputs.miFarmland;
      if (!claim) return { amount: 0 };
      const agreementTax = Math.round(claim.agreementTax);
      const contribution = roundProduct(michiganResources(input), number(params, "income-floor-rate", "fraction"));
      const remainingTax =
        agreementTax + Math.round(claim.otherEligibleTax) - requiredCredit(applied, "mi-homestead-circuit-breaker");
      return { amount: Math.max(0, Math.min(agreementTax - contribution, remainingTax)) };
    },
  },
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
      const income = michiganResources(input);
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
        const taxableValue =
          input.jurisdictionInputs.miHomesteadTaxableValueExcludingFarmland ??
          roundProduct(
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
    calculate: ({ input }, { params, program }) => {
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const subtraction =
        program === "mn-renter-income-copay-v2" &&
        (input.filingUnit.mnRenterDisabled ||
          input.jurisdictionInputs.mnDisabledClaim ||
          input.filingUnit.adults.some(
            a => a.legallyBlind || a.mnDisabilityIncome || attainedAge(a) >= number(params, "senior-age", "years"),
          ))
          ? number(params, "senior-subtraction", "USD/year")
          : 0;
      const subtractions = params["dependent-subtractions"];
      if (!Array.isArray(subtractions) || !subtractions.length)
        throw new CoverageError("dependent-subtractions", "Missing subtraction amounts");
      const count = dependents(input).length;
      const index = Math.min(count, subtractions.length - 1);
      const deduction =
        number({ value: subtractions[index] }, "value", "USD/year") +
        Math.max(0, count - index) * number(params, "additional-dependent-subtraction", "USD/year");
      const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome) - deduction - subtraction);
      if (income >= number(params, "exclusive-income-limit", "USD/year")) return { amount: 0 };
      const qualifyingRent = rent(input);
      if (qualifyingRent <= 0) return { amount: 0 };
      const tax = roundProduct(qualifyingRent, number(params, "rent-tax-fraction", "fraction"));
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
