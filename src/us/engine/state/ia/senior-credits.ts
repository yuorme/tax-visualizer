import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type UsScenario } from "../../../contracts/household.ts";
import { CoverageError, number, rows } from "../../federal/parameters.ts";
import { requiredCredit } from "../credits/shared.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    /** Complete claims paid during the return year. An empty array establishes no receipt. */
    iaRentReceipts?: Readonly<NonNullable<NonNullable<UsScenario["homeOverrides"]>["iaRentReceipts"]>>;
    /** Both claim years share the stated income in the launch fixture. */
    iaPriorRentIncome?: number;
  }
}

export const iowaSeniorCredit: CreditComponentDefinition = {
  order: 91,
  scope: "filing-unit",
  calculate({ input, applied }, { params }) {
    const { adults } = input.filingUnit;
    const age = number(params, "minimum-elder-age", "years");
    const boxes = adults.reduce((sum, a) => sum + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0);
    const extra = boxes * number(params, "amount-per-qualification", "USD/year");
    if (input.filingUnit.filingStatus !== "single" || !adults.some(a => a.age >= age)) return { amount: extra };
    const ordinary = input.schedule.taxBeforeCredits;
    const excess = Math.max(0, input.base.adjustedGrossIncome - number(params, "senior-single-exclusion", "USD/year"));
    const personal = requiredCredit(applied, "nonrefundable-personal-dependent-credit");
    return { amount: Math.max(extra, ordinary - personal - excess) };
  },
};

export const iowaRentReimbursement: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate({ input }, { params }) {
    const facts = input.jurisdictionInputs;
    const bands = rows(params["prior-rent-bands"], "prior-rent-bands");
    if (facts.iaRentReceipts !== undefined) {
      let total = 0;
      let uncertain = 0;
      for (const claim of facts.iaRentReceipts) {
        const row = bands.find(
          r =>
            number(r, "base-year", "count") === claim.baseYear &&
            claim.householdIncome < number(r, "income-below", "USD/year"),
        );
        if (!row) continue;
        const award =
          Math.min(
            number(params, "maximum", "USD/year"),
            number(params, "rent-fraction", "fraction") * claim.qualifyingRent,
          ) * number(row, "share", "fraction");
        if (claim.ageAtBaseYearEnd >= number(params, "ordinary-claim-age", "years")) total += award;
        else if (claim.ageAtBaseYearEnd >= number(params, "disabled-claim-age", "years")) {
          if (claim.totallyDisabledAtBaseYearEnd) total += award;
          else if (claim.totallyDisabledAtBaseYearEnd === undefined) uncertain += award;
        }
      }
      if (uncertain > materiality.annualTaxUsd)
        throw new CoverageError(
          "iaRentReceipts",
          "Iowa rent reimbursement needs certified disability on December 31 of the base year (#794)",
        );
      return { amount: total };
    }
    const priorIncome = facts.iaPriorRentIncome;
    if (priorIncome !== undefined && bands.every(r => priorIncome >= number(r, "income-below", "USD/year")))
      return { amount: 0 };
    const latestBaseYear = Math.max(...bands.map(r => number(r, "base-year", "count")));
    const minimumAge = number(params, "disabled-claim-age", "years");
    if (input.filingUnit.adults.some(a => a.age - (Number(input.data.year) - latestBaseYear) >= minimumAge))
      throw new CoverageError(
        "iaRentReceipts",
        "Iowa needs prior rent, disability or age at claim time, household income and reimbursements paid for both claim years (#794)",
      );
    return { amount: 0 };
  },
};
