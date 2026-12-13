import { CoverageError, number, rows } from "../../federal/parameters.ts";
import { byStatus } from "../credits/shared.ts";
import type { CreditRegistry } from "../credits/types.ts";
import { roundProduct } from "../federal-deduction/rounding.ts";

export const utahSeniorCredits: CreditRegistry = {
  // TC-40 line 19 exempts the remaining line 20 liability after the taxpayer credit.
  "ut-qualified-exempt-v1": {
    order: 11,
    scope: "filing-unit",
    calculate: ({ input, applied }) => ({
      amount:
        input.base.taxableIncome <= input.base.returnLines.qualifiedExemptThreshold
          ? Math.max(0, input.schedule.taxBeforeCredits - (applied.get("ut-taxpayer-credit") ?? 0))
          : 0,
    }),
  },
  "ut-retirement-or-social-security-v1": {
    order: 15,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const status = input.base.filingStatus;
      const adults = input.filingUnit.adults;
      const phaseout = (key: string) =>
        roundProduct(
          Math.max(0, input.base.adjustedGrossIncome - byStatus(p, key, status)),
          number(p, "phaseout-rate", "fraction"),
        );
      const eligible = adults.filter(a => input.data.year - a.age <= number(p, "latest-birth-year", "count")).length;
      const retirement =
        eligible * number(p, "maximum-per-eligible-claimant", "USD/year") - phaseout("retirement-phaseout-start");
      const taxableBenefits = adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.taxable ?? 0), 0);
      const benefits =
        roundProduct(Math.round(taxableBenefits), number(p, "benefit-rate", "fraction")) -
        phaseout("benefits-phaseout-start");
      return { amount: Math.max(0, retirement, benefits) };
    },
  },
  "ut-renter-refund-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (
        input.quantities.tenure !== "renter" ||
        !input.filingUnit.adults.some(a => a.age - 1 >= number(p, "renter-prior-age", "years"))
      )
        return { amount: 0 };
      const claim = input.jurisdictionInputs.utRenterClaim;
      if (!claim)
        throw new CoverageError("utRenterRefund", "TC-90CB needs prior household income and qualifying rent (#794)");
      const band = rows(p["renter-income-bands"], "renter-income-bands").find(
        b => claim.priorIncome <= number(b, "through", "USD/year"),
      );
      return {
        amount: band
          ? Math.min(
              number(band, "maximum", "USD/year"),
              roundProduct(claim.priorQualifyingRent, number(band, "rate", "fraction")),
            )
          : 0,
      };
    },
  },
};
