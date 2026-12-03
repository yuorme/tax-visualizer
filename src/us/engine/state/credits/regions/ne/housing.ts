import type { Program } from "../../../../federal/parameters.ts";
import {
  amount,
  CoverageError,
  federalLines,
  number,
  percentage,
  positive,
  propertyExcess,
  rows,
  unsubsidizedRent,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import { claimed, statusSuffix } from "./common.ts";

/** #477 calls this for Worksheet H's credit candidate, before electing deduction versus credit. */
export function newJerseyPropertyCredit(input: CreditInput, program: Program): number {
  const { params } = program;
  const suffix =
    input.base.filingStatus === "single" || input.base.filingStatus === "married-filing-separately"
      ? "single-separate"
      : "joint-head";
  if (Math.round(input.base.adjustedGrossIncome) <= number(params, `filing-threshold-${suffix}`, "USD/year")) return 0;
  const paid =
    input.quantities.tenure === "owner"
      ? amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax")
      : unsubsidizedRent(input) * percentage(params, "rent-equivalent-percent");
  if (Math.round(paid) <= 0) return 0;
  return number(
    params,
    input.base.filingStatus === "married-filing-separately" ? "same-home-separate-credit" : "credit",
    "USD/year",
  );
}

const njElection: CreditComponentDefinition = {
  order: 130,
  scope: "state-unit",
  calculate: ({ input }, program) => {
    const credit = newJerseyPropertyCredit(input, program);
    if (!credit) return { amount: 0 };
    const election = input.base.returnLines.propertyTaxCreditElected;
    if (election !== 0 && election !== 1)
      throw new CoverageError(
        "base.returnLines.propertyTaxCreditElected",
        "NJ deduction-or-credit election must be supplied by #477 (0 deduction, 1 credit)",
      );
    return { amount: election ? credit : 0 };
  },
};

export const housingCredits: CreditRegistry = {
  "ct-property-tax-credit": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "owner") return { amount: 0 };
      const income = Math.round(input.base.adjustedGrossIncome);
      const steps = Math.ceil(
        Math.max(0, income - number(params, `phaseout-${statusSuffix(input)}-start`, "USD/year")) /
          positive(
            params,
            input.base.filingStatus === "married-filing-separately" ? "phaseout-step-separate" : "phaseout-step",
            "USD/year",
          ),
      );
      const tax = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
      // Schedule 3 reduces the smaller of tax paid and maximum; liability caps it AFTER phase-out.
      return {
        amount: Math.round(
          Math.min(tax, number(params, "maximum-credit", "USD/year")) *
            Math.max(0, 1 - steps * percentage(params, "phaseout-per-step")),
        ),
      };
    },
  },
  "me-property-fairness": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const dependents = input.filingUnit.dependents.filter(claimed).length;
      const key =
        input.base.filingStatus === "single"
          ? "benefit-base-single"
          : input.base.filingStatus === "head-of-household"
            ? dependents >= number(params, "head-higher-base-minimum-dependents", "count")
              ? "benefit-base-head-two-plus-dependent"
              : "benefit-base-head-zero-one-dependent"
            : dependents
              ? "benefit-base-joint-one-plus-dependent"
              : "benefit-base-joint-childless";
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const base = number(params, key, "USD/year");
      if (Math.round(income * percentage(params, "income-share")) >= base) return { amount: 0 };
      let tax: number;
      if (input.quantities.tenure === "owner")
        tax = Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
      else {
        if (input.quantities.housingSubsidyStatus === "subsidized") return { amount: 0 };
        let rent = Math.round(unsubsidizedRent(input));
        // User-entered rent is qualifying net rent. ACS default gross rent includes unknown utilities.
        if (
          input.jurisdictionInputs.annualQualifyingRent.status === "available" &&
          input.jurisdictionInputs.annualQualifyingRent.origin === "Default"
        )
          rent -= Math.round(rent * percentage(params, "unknown-included-utilities-reduction"));
        tax = Math.round(rent * percentage(params, "rent-equivalent"));
      }
      return {
        amount: propertyExcess(
          Math.min(tax, base),
          income,
          percentage(params, "income-share"),
          number(params, "maximum-credit-under-65", "USD/year"),
        ),
      };
    },
  },
  "nh-low-moderate-property-relief": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "owner" || input.jurisdictionInputs.propertyReliefAlreadyIncluded)
        return { amount: 0 };
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const cap = number(
        params,
        input.filingUnit.filingStatus === "single" ? "single-income-cap" : "joint-head-income-cap",
        "USD/year",
      );
      if (income > cap || amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax") === 0)
        return { amount: 0 };
      throw new CoverageError(
        "nh-low-moderate-property-relief",
        "Owner relief requires the town's state-education tax rate and equalization ratio; the common total bill cannot supply them",
      );
    },
  },
  "nj-property-tax-election": njElection,
  "nj-anchor-prior-year-proxy": {
    order: 140,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      // Explicit collector proxy: current household facts stand in for prior-year income and tenure.
      const income = Math.round(input.base.adjustedGrossIncome);
      if (input.quantities.tenure === "renter") {
        if (income > number(params, "tenant-income-through", "USD/year")) return { amount: 0 };
        return { amount: unsubsidizedRent(input) > 0 ? number(params, "tenant-award", "USD/year") : 0 };
      }
      if (input.jurisdictionInputs.propertyReliefAlreadyIncluded) return { amount: 0 };
      const maximum =
        income <= number(params, "owner-full-income-through", "USD/year")
          ? number(params, "owner-full-cap", "USD/year")
          : income <= number(params, "owner-reduced-income-through", "USD/year")
            ? number(params, "owner-reduced-cap", "USD/year")
            : 0;
      return {
        amount: Math.min(
          maximum,
          Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax")),
        ),
      };
    },
  },
  "vt-owner-property-credit": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "owner" || input.jurisdictionInputs.propertyReliefAlreadyIncluded)
        return { amount: 0 };
      if (
        Math.round(federalLines(input).adjustedGrossIncome) > number(params, "income-limit", "USD/year") ||
        amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax") === 0
      )
        return { amount: 0 };
      throw new CoverageError(
        "vt-owner-property-credit",
        "Owner relief requires education/municipal bill split, town spending adjustment and common level of appraisal; aggregate owner tax cannot supply them",
      );
    },
  },
  "vt-renter-credit": {
    order: 140,
    scope: "filing-unit",
    calculate: ({ input }, program) => {
      const { params } = program;
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
      if (months < number(params, "minimum-rental-months", "months")) return { amount: 0 };
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const family = input.filingUnit.adults.length + input.filingUnit.dependents.filter(claimed).length;
      const counties = rows(params["county-schedule"], "county-schedule");
      const column = (row: ReturnType<typeof rows>[number], key: string, unit: "USD/year") => {
        const values = row[key];
        if (!Array.isArray(values) || !values.length)
          throw new CoverageError(key, "Expected county family-size columns");
        return number({ selected: values[Math.min(family, values.length) - 1] }, "selected", unit);
      };
      const cap = number(params, "credit-cap", "USD/year");
      const population = positive(params, "population-total", "count");
      const entireYear = Number(program.effective.through.slice(5, 7)) - Number(program.effective.from.slice(5, 7)) + 1;
      let award = 0;
      for (const row of counties) {
        const upper = column(row, "partial-credit-income-limits", "USD/year");
        if (income > upper) continue;
        let countyAward: number;
        if (input.quantities.housingSubsidyStatus === "unknown")
          throw new CoverageError("quantities.housingSubsidyStatus", "VT renter credit requires subsidy status");
        if (input.quantities.housingSubsidyStatus === "subsidized") {
          // Actual annual out-of-pocket rent already covers only the months paid; no second month proration.
          countyAward = Math.min(
            cap,
            Math.round(
              amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
            ) * percentage(params, "credit-fmr-percent"),
          );
        } else {
          if (amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent") <= 0)
            continue;
          const lower = column(row, "full-credit-income-limits", "USD/year");
          countyAward =
            (Math.min(
              cap,
              column(row, "maximum-awards", "USD/year") * Math.min(1, (upper - income) / (upper - lower)),
            ) *
              months) /
            entireYear;
        }
        award += (countyAward * number(row, "residents", "count")) / population;
      }
      // County defaults are an expected value, preserving the collector's unrounded population weighting.
      return { amount: award };
    },
  },
};
