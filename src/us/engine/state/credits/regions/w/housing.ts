import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, federalLines, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import {
  alreadyRelieved,
  arrayNumber,
  bandRate,
  federalAgi,
  grossWages,
  ownerBill,
  payrollEvidence,
  taxableWages,
  zeroPropertyBase,
} from "./common.ts";
import { ptapBenefit } from "./ptap.ts";

export const housingCredits: CreditRegistry = {
  "hi-low-income-renter-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const evidence = payrollEvidence(input);
      if (Math.round(input.base.adjustedGrossIncome) >= number(p, "agi-limit-exclusive", "USD/year"))
        return { amount: 0, evidence };
      const rent = Math.round(
        amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
      );
      if (rent <= number(p, "rent-minimum-exclusive", "USD/year")) return { amount: 0, evidence };
      const count =
        input.filingUnit.adults.length +
        input.filingUnit.dependents.filter(d => d.monthsInHome > number(p, "presence-months-over", "months")).length +
        input.filingUnit.adults.filter(a => a.age >= number(p, "extra-exemption-age-from", "years")).length;
      return { amount: count * number(p, "per-qualified-person", "USD/year"), evidence };
    },
  },
  "mt-property-tax-assistance": {
    order: 5,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
      const rate = bandRate(
        p,
        input.base.filingStatus === "single" ? "single-income-bands" : "joint-hoh-income-bands",
        federalAgi(input),
      );
      const evidence = payrollEvidence(input);
      if (!rate || zeroPropertyBase(input)) return { amount: 0, evidence };
      const value = amount(input.quantities.homeValue, "quantities.homeValue");
      return { amount: ptapBenefit(value, ownerBill(input), rate, p), evidence };
    },
  },
  "mt-elderly-homeowner-renter-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input, applied }, { params: p }) => {
      if (!input.filingUnit.adults.some(a => a.age >= number(p, "minimum-age", "years"))) return { amount: 0 };
      const f = federalLines(input);
      const income =
        Math.round(taxableWages(input)) +
        f.earnedIncomeCredit +
        f.additionalChildTaxCredit +
        f.otherRefundableCredits +
        requiredCredit(applied, "mt-earned-income-credit");
      const evidence = payrollEvidence(input);
      if (income >= number(p, "gross-household-income-limit-exclusive", "USD/year")) return { amount: 0, evidence };
      const net = Math.max(0, Math.round(income) - number(p, "income-exclusion", "USD/year"));
      const reduction = roundProduct(
        net,
        bandRate(p, "income-reduction-bands", net, number(p, "income-reduction-top-rate", "fraction")),
      );
      let tax: number;
      if (input.quantities.tenure === "renter") {
        const rent = input.jurisdictionInputs.annualQualifyingRent;
        if (rent.status === "available" && rent.value === 0) return { amount: 0, evidence };
        if (
          amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths") <
          number(p, "minimum-housing-months", "months")
        )
          return { amount: 0, evidence };
        tax = roundProduct(
          Math.round(amount(rent, "jurisdictionInputs.annualQualifyingRent")),
          number(p, "rent-equivalent-fraction", "fraction"),
        );
      } else tax = Math.round(Math.max(0, ownerBill(input) - requiredCredit(applied, "mt-property-tax-assistance")));
      return {
        amount: roundProduct(
          Math.min(number(p, "maximum-credit", "USD/year"), Math.max(0, tax - reduction)),
          bandRate(p, "credit-multiplier-bands", Math.round(income)),
        ),
        evidence,
      };
    },
  },
  "nm-county-low-income-property-rebate": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
      const rate = bandRate(p, "income-bands", grossWages(input));
      if (!rate) return { amount: 0 };
      return {
        amount:
          Math.min(number(p, "maximum-rebate", "USD/year"), roundProduct(Math.round(ownerBill(input)), rate)) *
          number(p, "population-weighted-eligibility", "fraction"),
      };
    },
  },
  "wa-senior-property-exemption": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (
        input.quantities.tenure !== "owner" ||
        alreadyRelieved(input) ||
        !input.filingUnit.adults.some(
          a => a.age - number(p, "year-end-age-offset", "years") >= number(p, "minimum-age", "years"),
        )
      )
        return { amount: 0 };
      // Form 63-0036 starts with federal AGI; unrepresented additions/deductions are assumed absent.
      const income = federalAgi(input);
      const evidence = payrollEvidence(input);
      const counties = rows(p["county-weights-and-limits"], "county-weights-and-limits").filter(
        county => income <= arrayNumber(county, "income-thresholds", 2, "USD/year"),
      );
      if (!counties.length || zeroPropertyBase(input)) return { amount: 0, evidence };
      const value = amount(input.quantities.homeValue, "quantities.homeValue");
      const bill = ownerBill(input);
      let total = 0;
      for (const county of counties) {
        const fullyExempt =
          county["local-fully-exempt-regular-rate"] === undefined
            ? 0
            : number(county, "local-fully-exempt-regular-rate", "fraction");
        let exemptValue = 0;
        if (income <= arrayNumber(county, "income-thresholds", 0, "USD/year"))
          exemptValue = Math.min(
            value,
            Math.max(
              number(p, "lowest-tier-minimum-exempt-value", "USD"),
              value * number(p, "lowest-tier-exempt-fraction", "fraction"),
            ),
          );
        else if (income <= arrayNumber(county, "income-thresholds", 1, "USD/year"))
          exemptValue = Math.min(
            value,
            number(p, "middle-tier-maximum-exempt-value", "USD"),
            Math.max(
              number(p, "middle-tier-minimum-exempt-value", "USD"),
              value * number(p, "middle-tier-exempt-fraction", "fraction"),
            ),
          );
        const exemptTax =
          value *
            (number(p, "state-part2-rate-proxy", "fraction") +
              number(county, "local-excess-rate", "fraction") +
              fullyExempt) +
          exemptValue *
            (number(p, "state-part1-rate-proxy", "fraction") +
              Math.max(0, number(county, "local-regular-rate", "fraction") - fullyExempt));
        total += Math.min(bill, exemptTax) * number(county, "weight", "fraction");
      }
      return { amount: total, evidence };
    },
  },
  "wy-property-tax-refund": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
      const adults = input.filingUnit.adults;
      if (!adults.some(a => a.eligibleSsn)) return { amount: 0 };
      // Federal total income is W-2 box 1 in the covered wage-only household; specified other income is absent.
      const income = Math.round(taxableWages(input));
      const evidence = payrollEvidence(input);
      const counties = rows(p["county-weights-and-limits"], "county-weights-and-limits").filter(
        county => income <= number(county, "reduced-refund-income-through", "USD/year"),
      );
      if (!counties.length) return { amount: 0, evidence };
      const bill = ownerBill(input);
      if (bill > 0 && adults.some(a => !a.eligibleSsn))
        throw new CoverageError(
          "filingUnit.adults",
          "Wyoming requires the property refund applicant's SSN; the applicant is unidentified on this mixed-ID return",
        );
      let total = 0;
      for (const county of counties) {
        const multiplier =
          income <= number(county, "full-refund-income-through", "USD/year")
            ? 1
            : number(p, "upper-tier-multiplier", "fraction");
        total +=
          Math.min(bill * number(p, "fraction-of-bill", "fraction"), number(county, "refund-cap", "USD/year")) *
          multiplier *
          number(county, "weight", "fraction");
      }
      return { amount: Math.min(bill, total), evidence };
    },
  },
};
