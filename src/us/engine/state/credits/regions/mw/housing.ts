import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { michiganSpecialExemptions } from "../../../base/regions/mw/simple.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { michiganNet } from "../../../mi-oh-claims.ts";
import { amount, byStatus, CoverageError, federalLines, number, positive, requiredCredit, rows } from "../../shared.ts";
import type { CreditEnvironment, CreditInput, CreditRegistry } from "../../types.ts";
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

function michiganResources(input: CreditInput, federal: CreditEnvironment["federalData"]) {
  const adjustment = decimalSum(input.filingUnit.miOtherReceipts ?? 0, -(input.filingUnit.miAdditionalPremiums ?? 0));
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const net = michiganNet(input, federal, agi);
  return Math.max(0, agi + Math.round(net) + Math.round(adjustment) - Math.round(afterTaxPremiums(input)));
}

function heatingExemptions(input: CreditInput) {
  const base = input.data.incomeTax.base;
  const rule = base.status === "available" && base.programs.find(p => p.program === "mi-resident-income-v2");
  if (!rule) throw new CoverageError("incomeTax.base", "Missing Michigan exemption parameters");
  return input.filingUnit.adults.length + dependents(input).length + michiganSpecialExemptions(input, rule.params);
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
    calculate: ({ input, federalData }, { params }) => {
      const claim = input.jurisdictionInputs.miHomeHeating;
      const income = michiganResources(input, federalData);
      // For a missing claim, test ordinary household exemptions and the largest
      // eligible separate bill. This bounds both methods without awarding a credit.
      const exemptions = claim?.exemptions ?? heatingExemptions(input);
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
      if (claim?.billing === "included-in-rent") {
        standard = roundProduct(standard, number(params, "heat-included-rent-multiplier", "fraction"));
      } else if (income <= heatingTableAmount(params, "alternative-income-ceilings", exemptions)) {
        const cap = number(params, "alternative-heating-cost-cap", "USD/year");
        const costs = claim ? Math.min(Math.round(claim.billedCosts), cap) : cap;
        const contribution = roundProduct(income, number(params, "alternative-income-rate", "fraction"));
        alternative = roundProduct(
          Math.max(0, costs - contribution),
          number(params, "alternative-credit-rate", "fraction"),
        );
      }
      const amount = roundProduct(Math.max(standard, alternative), number(params, "funding-proration", "fraction"));
      if (!claim && amount > 0) return { amount: 0, assumption: "No heating credit" };
      return { amount };
    },
  },
  "mi-farmland-preservation-credit": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input, applied, federalData }, { params }) => {
      const claim = input.jurisdictionInputs.miFarmland;
      if (!claim) return { amount: 0 };
      const agreementTax = Math.round(claim.agreementTax);
      const contribution = roundProduct(
        michiganResources(input, federalData),
        number(params, "income-floor-rate", "fraction"),
      );
      const remainingTax =
        agreementTax +
        Math.round(claim.otherEligibleTax) -
        requiredCredit(applied, applied.has("mi-homestead-v2") ? "mi-homestead-v2" : "mi-homestead-circuit-breaker");
      return { amount: Math.max(0, Math.min(agreementTax - contribution, remainingTax)) };
    },
  },
  "property-tax-fraction-nonrefundable": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (
        input.quantities.tenure !== "owner" ||
        Math.round(federalLines(input).adjustedGrossIncome) > byStatus(params, "maximum-agi", input.base.filingStatus)
      )
        return { amount: 0 };
      const rate = number(params, "rate", "fraction");
      const eligible = Math.round(input.filingUnit.ilEligiblePropertyTax ?? Infinity);
      // Schedule ICR is Illinois's first nonrefundable credit. The bill can change the
      // applied amount by at most the smaller of the qualifying credit and the liability.
      if (
        input.jurisdictionInputs.annualOwnerTax.status === "missing" &&
        Math.min(input.schedule.taxBeforeCredits, Math.round(eligible * rate)) <= materiality.annualTaxUsd
      )
        return { amount: 0 };
      return { amount: Math.round(Math.min(ownerTax(input), eligible) * rate) };
    },
  },
  "mi-homestead-circuit-breaker": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params, program }) => {
      const current = program === "mi-homestead-v2";
      const { adults, miPreviousMonthlyRent } = input.filingUnit;
      const senior = current && adults.some(a => attainedAge(a) >= number(params, "senior-age", "years"));
      const blind = current ? adults.filter(a => a.legallyBlind).length : 0;
      const full = blind || (current && adults.some(a => a.miSpecialExemption));
      const owner = input.quantities.tenure === "owner";
      const income = michiganResources(input, federalData);
      const steps = Math.ceil(
        Math.max(0, income - number(params, "phaseout-start", "USD/year")) /
          positive(params, "phaseout-step", "USD/year"),
      );
      const remaining = Math.max(
        0,
        decimalSum(1, -decimalProduct(steps, number(params, "phaseout-fraction-per-step", "fraction"))),
      );
      const maximum = number(params, "maximum", "USD/year");
      if (!remaining) return { amount: 0 };
      let tax: number;
      let alternate = 0;
      let blindCredit = 0;
      if (owner) {
        tax = ownerTax(input);
        if (!tax) return { amount: 0 };
        const taxableValue =
          input.jurisdictionInputs.miHomesteadTaxableValueExcludingFarmland ??
          roundProduct(
            amount(input.quantities.homeValue, "quantities.homeValue"),
            number(params, "taxable-value-market-value-fraction", "fraction"),
          );
        if (taxableValue > number(params, "owner-taxable-value-maximum", "USD")) return { amount: 0 };
        if (blind) {
          const allowance = blind * number(params, "blind-value", "USD");
          blindCredit = taxableValue <= allowance ? tax : roundShare(tax, allowance, taxableValue);
        }
      } else {
        const paid = rent(input);
        tax = roundProduct(paid, number(params, "rent-tax-fraction", "fraction"));
        if (senior && !input.jurisdictionInputs.miNoAlternateRent) {
          const previous =
            miPreviousMonthlyRent === undefined
              ? paid
              : Math.round(decimalProduct(miPreviousMonthlyRent, number(params, "months-per-year", "months")));
          alternate = Math.max(
            0,
            Math.min(previous, paid) - roundProduct(income, number(params, "alternate-rent-share", "fraction")),
          );
        }
      }
      let floor = number(params, "household-income-threshold-fraction", "fraction");
      let rate = number(params, "credit-fraction", "fraction");
      if (senior || full) {
        const step = positive(params, "senior-step", "USD/year");
        if (income <= number(params, "reduced-floor-through", "USD/year"))
          floor = decimalProduct(
            Math.max(0, Math.ceil((income - number(params, "zero-floor-through", "USD/year")) / step)),
            number(params, "reduced-floor-step", "fraction"),
          );
        const bands = Math.max(0, Math.ceil((income - number(params, "full-credit-through", "USD/year")) / step));
        rate = full
          ? 1
          : Math.max(rate, decimalSum(1, -decimalProduct(bands, number(params, "senior-reduction", "fraction"))));
      }
      const regular = roundProduct(Math.max(0, tax - roundProduct(income, floor)), rate);
      const assistance = current
        ? Math.round(
            (input.jurisdictionInputs.miAllReceiptsAssistance
              ? input.filingUnit.miOtherReceipts
              : input.filingUnit.miPublicAssistance) ?? 0,
          )
        : 0;
      const capped = Math.min(maximum, Math.max(regular, blindCredit));
      // MCL 206.520(7) caps the reduction at the aid received, even when the credit exceeds resources.
      const prorated = !assistance ? capped : income ? roundShare(capped, Math.max(0, income - assistance), income) : 0;
      const line42 = Math.max(capped - assistance, prorated);
      const phased = roundProduct(line42, remaining);
      // Worksheet 5 compares the rent excess with the already phased regular award.
      return { amount: Math.min(maximum, Math.max(phased, alternate)) };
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
