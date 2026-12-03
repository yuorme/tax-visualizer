import { program as federalProgram } from "../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../federal/tables.ts";
import {
  amount,
  CoverageError,
  earnedIncome,
  federalEitc,
  federalLines,
  number,
  percentage,
  propertyExcess,
  qualifyingChildren,
  resolvedEvidence,
  rows,
  unsubsidizedRent,
} from "./shared.ts";
import type { CreditRegistry } from "./types.ts";

export const districtCredits: CreditRegistry = {
  "dc-eitc-with-children-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input, federalData } = environment;
      if (!qualifyingChildren(input).length) return { amount: 0 };
      // DC Code 47-1806.04(f)(1)(D) permits timely ITINs for filers, spouses and children.
      const itin =
        input.filingUnit.adults.some(a => !a.eligibleSsn) || qualifyingChildren(input).some(c => !c.eligibleSsn);
      if (!itin) return { amount: Math.round(federalEitc(environment, params)) };
      if (!federalData) throw new CoverageError("federalData", "DC ITIN EITC requires shared federal parameters");
      const unit = {
        ...input.filingUnit,
        adults: input.filingUnit.adults.map(a => ({ ...a, eligibleSsn: true })),
        dependents: input.filingUnit.dependents.map(d => ({ ...d, eligibleSsn: true })),
      };
      const federal = earnedIncomeCredit(
        unit,
        earnedIncome(input),
        federalLines(input).adjustedGrossIncome,
        federalData,
      );
      return { amount: Math.round(federal * percentage(params, "federal-credit-percent")) };
    },
  },
  "dc-eitc-without-children-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      if (
        qualifyingChildren(input).length ||
        !input.filingUnit.adults.some(
          a => a.age >= number(params, "minimum-age", "years") && a.age < number(params, "age-under", "years"),
        )
      )
        return { amount: 0 };
      const earned = earnedIncome(input);
      if (earned <= 0) return { amount: 0 };
      if (!federalData)
        throw new CoverageError(
          "federalData",
          "DC childless EITC requires shared federal parameters; use createStateCreditCalculator({ federalData })",
        );
      const eitc = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", input.filingUnit.filingStatus);
      const childless = rows(eitc.params.categories, "categories").find(
        row => number(row, "qualifying-children", "count") === 0,
      );
      if (!childless) throw new CoverageError("categories", "No federal childless EITC category");
      const tentative = Math.min(
        earned * percentage(params, "phasein-rate"),
        number(childless, "maximum-credit", "USD/year"),
      );
      const maximum = childless["maximum-credit"];
      return {
        amount: Math.round(
          Math.max(
            0,
            tentative -
              Math.max(
                0,
                Math.max(earned, federalLines(input).adjustedGrossIncome) -
                  number(params, "phaseout-start", "USD/year"),
              ) *
                percentage(params, "phaseout-rate"),
          ),
        ),
        evidence: typeof maximum === "object" && "evidence" in maximum ? [maximum.evidence] : [],
      };
    },
  },
  "dc-child-tax-credit-conservative-default-v1": {
    order: 110,
    scope: "filing-unit",
    calculate: (_environment, { params }) => ({ amount: number(params, "annual-default", "USD/year") }),
  },
  "dc-schedule-h-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params, effective }) => {
      const income = Math.max(0, Math.round(federalLines(input).adjustedGrossIncome));
      if (income > number(params, "non-senior-income-cap", "USD/year")) return { amount: 0 };
      if (input.quantities.tenure === "renter") {
        const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
        const entireYear = Number(effective.through.slice(5, 7)) - Number(effective.from.slice(5, 7)) + 1;
        if (months !== entireYear)
          throw new CoverageError(
            "quantities.qualifyingRentMonths",
            "Full-year ownership or tenancy cannot be established from partial-year qualifying rent; remaining tenure history is unavailable",
          );
      }
      const tax =
        input.quantities.tenure === "owner"
          ? Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"))
          : Math.round(Math.round(unsubsidizedRent(input)) * percentage(params, "rent-property-tax-percent"));
      const band = rows(params["income-contribution-bands"], "income-contribution-bands").findLast(
        row => income >= number(row, "from", "USD/year"),
      );
      if (!band) throw new CoverageError("income-contribution-bands", "No applicable Schedule H income band");
      // The owner bill is net of bill relief. Schedule H is a separate income-tax refund, even when that flag is true.
      return {
        amount: propertyExcess(tax, income, percentage(band, "rate"), number(params, "maximum", "USD/year")),
        evidence: resolvedEvidence(
          input.quantities.tenure === "owner"
            ? input.jurisdictionInputs.annualOwnerTax
            : input.jurisdictionInputs.annualQualifyingRent,
        ),
      };
    },
  },
};
