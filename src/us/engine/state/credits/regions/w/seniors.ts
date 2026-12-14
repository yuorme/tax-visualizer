import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge } from "../../../../../contracts/household.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, number, positive } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { arrayNumber, datumArray, ownerBill, pitRcIncome, taxableWages } from "./common.ts";

export const seniorCredits: CreditRegistry = {
  "az-property-refund-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const unit = input.filingUnit;
      const senior = unit.adults.some(a => attainedAge(a) >= number(p, "minimum-age", "years"));
      if (!senior && !unit.azTitleXvi && !(unit.azTitleXvi === undefined && unit.adults.some(a => a.legallyBlind)))
        return { amount: 0 };
      const owner = input.quantities.tenure === "owner";
      if (
        !owner &&
        amount(input.quantities.qualifyingRentMonths, "qualifyingRentMonths") <
          number(p, "required-rental-months", "months")
      )
        return { amount: 0 };
      const paid = owner ? ownerBill(input) : unit.azForm201;
      if (paid === 0) return { amount: 0 };

      const awards = datumArray(p, "awards");
      const pensions = unit.adults.reduce(
        (sum, a) =>
          sum +
          (a.azPension === "railroad" || (!a.azPension && input.jurisdictionInputs.pensionFullyExempt)
            ? 0
            : (a.annualQualifyingPension ?? 0)),
        0,
      );
      const income = unit.azPtcHouseholdIncome ?? Math.round(taxableWages(input) + pensions);
      const award = (column: "shared" | "alone") => {
        const first = number(p, `${column}-first-through`, "USD/year");
        const step = positive(p, `${column}-step`, "USD/year");
        const band = Math.max(0, Math.ceil((income - first) / step));
        return band >= awards.length ? 0 : arrayNumber(p, "awards", band, "USD/year");
      };
      const shared = unit.adults.length + unit.dependents.length > 1 || unit.azSharedHome;
      const credit = award(shared ? "shared" : "alone");
      if (shared === undefined && !input.jurisdictionInputs.westLaunchClaims && award("shared") !== credit)
        throw new CoverageError("azSharedHome", "Confirm whether anyone shared the home for Form 140PTC (#794)");
      if (!credit) return { amount: 0 };
      if (!senior && unit.azTitleXvi === undefined)
        throw new CoverageError("azTitleXvi", "Confirm Title XVI SSI eligibility for Form 140PTC (#794)");
      if (unit.azPtcHouseholdIncome === undefined && !input.jurisdictionInputs.westLaunchClaims)
        throw new CoverageError(
          "azPtcHouseholdIncome",
          "Enter Form 140PTC household income excluding Social Security and railroad benefits (#794)",
        );
      if (paid === undefined)
        throw new CoverageError("azForm201", "Enter the tax allocation from Form 201 for full-year rent (#794)");
      return { amount: Math.min(Math.round(paid), credit) };
    },
  },
  "nm-senior-medical-credit-v1": {
    order: 115,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      amount: input.base.returnLines.seniorMedicalExemption ? number(p, "credit", "USD/year") : 0,
    }),
  },
  "nm-senior-property-rebate-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (!input.filingUnit.adults.some(a => a.age >= number(p, "minimum-age", "years"))) return { amount: 0 };
      const income = pitRcIncome(input);
      const band = Math.max(0, Math.ceil(income / positive(p, "income-step", "USD/year")) - 1);
      if (band >= datumArray(p, "maximum-liability").length) return { amount: 0 };
      const maximum = arrayNumber(p, "maximum-liability", band, "USD/year");
      const cap = number(p, "rebate-cap", "USD/year");
      const renter = input.quantities.tenure === "renter";
      const bill = renter
        ? roundProduct(
            Math.round(
              input.filingUnit.nmPitRcRent ??
                amount(input.jurisdictionInputs.annualQualifyingRent, "annualQualifyingRent"),
            ),
            number(p, "rent-share", "fraction"),
          )
        : Math.round(ownerBill(input));
      const rebate = Math.min(cap, Math.max(0, bill - maximum));
      if (
        renter &&
        input.filingUnit.nmPitRcRent === undefined &&
        !input.jurisdictionInputs.westLaunchClaims &&
        (input.quantities.rentBasis === "acs-gross-rent-proxy" ||
          (input.quantities.housingSubsidyStatus !== "unsubsidized" && cap - rebate > materiality.annualTaxUsd))
      )
        throw new CoverageError(
          "monthlyQualifyingRent",
          "PIT-RC needs taxable qualifying rent including any government subsidy (#794)",
        );
      return { amount: rebate };
    },
  },
};
