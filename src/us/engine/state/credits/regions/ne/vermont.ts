import { type Fields, program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { cashGiftDeduction } from "../../../base/regions/w/common.ts";
import {
  amount,
  CoverageError,
  earnedIncome,
  federalLines,
  group,
  number,
  percentage,
  positive,
  qualifyingChildren,
  rows,
} from "../../shared.ts";
import type { CreditEnvironment, CreditInput, CreditRegistry } from "../../types.ts";
import { claimed, extendedEitc, roundedPercentOf } from "./common.ts";
import residence from "./data/years/2026/vermont-residence.json" with { type: "json" };

const monthsPerYear = 12;

function qualifyingChild(
  child: CreditInput["filingUnit"]["dependents"][number],
  params: Fields,
  filerLacksSsn: boolean,
): boolean {
  // The ID exception can put an otherwise qualifying child on the federal other-dependent line.
  const idException = (!child.eligibleSsn || filerLacksSsn) && child.otherDependentCreditEligible;
  if (!child.childTaxCreditQualifyingChild && !idException) return false;
  if (child.relationship === "other" || child.age > number(params, "age-at-most", "years")) return false;
  // Ordinary newborns lived here since birth. For a short foster placement the qualifying-child
  // attestation supplies the unrepresented residence-since-placement facts.
  return (
    child.monthsInHome > monthsPerYear / 2 ||
    child.age === 0 ||
    (child.relationship === "foster-child" && child.monthsInHome > 0 && child.eitcQualifyingChild)
  );
}

function aboveOwnerIncomeLimit({ input, federalData }: CreditEnvironment, limit: number): boolean {
  // HI-144 line d uses Box 1 for each worker. Line p deducts employee FICA only on wages included on d.
  const wages = earnedIncome(input);
  if (Math.round(wages) <= limit) return false;
  if (!federalData) throw new CoverageError("federalData", "HI-144 requires employee payroll parameters");
  const workers = input.workers.map(w => ({
    ...w,
    socialSecurityWages: w.federalIncomeWages,
    medicareWages: w.federalIncomeWages,
  }));
  const payroll = calculateFederalPayroll({ filingUnit: input.filingUnit, workers, data: federalData });
  let withheld = 0;
  for (const line of payroll) {
    if (line.status !== "calculated" && line.status !== "estimated")
      throw new CoverageError(line.id, "HI-144 requires employee FICA on reported wages");
    withheld += line.amount;
  }
  return Math.round(wages) - Math.round(withheld) > limit;
}

function familyColumn(row: Fields, key: string, family: number, unit: "USD/month" | "USD/year") {
  const values = row[key];
  if (!Array.isArray(values) || !values.length) throw new CoverageError(key, "Missing Vermont family-size columns");
  // HUD rents stop at four bedrooms. The income table continues through eight exemptions.
  return number({ selected: values[Math.min(family, values.length) - 1] }, "selected", unit);
}

export const vermontCredits: CreditRegistry = {
  "vt-child-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const filerLacksSsn = input.filingUnit.adults.every(adult => !adult.eligibleSsn);
      const children = input.filingUnit.dependents.filter(child =>
        qualifyingChild(child, params, filerLacksSsn),
      ).length;
      const excess = Math.max(
        0,
        Math.round(federalLines(input).adjustedGrossIncome) - number(params, "phaseout-start", "USD/year"),
      );
      const steps = Math.ceil(excess / positive(params, "phaseout-step", "USD/year"));
      return {
        amount:
          children *
          Math.max(
            0,
            number(params, "per-child", "USD/year") -
              steps * number(params, "reduction-per-step-per-child", "USD/year"),
          ),
      };
    },
  },
  "vt-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: roundedPercentOf(
        extendedEitc(environment, params, { adultItin: true, childItin: true }),
        number(
          params,
          qualifyingChildren(environment.input).length
            ? "federal-credit-percent-with-children"
            : "federal-credit-percent-without-children",
          "percent",
        ),
      ),
    }),
  },
  "vt-general-charitable-credit": {
    order: 20,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const gifts = amount(input.quantities.annualCharitableGifts, "quantities.annualCharitableGifts");
      if (!gifts) return { amount: 0 };
      if (!federalData)
        throw new CoverageError("federalData", "Vermont charitable gifts require the IRC 170 cash limit");
      const deductions = federalProgram(
        federalData,
        "incomeTax",
        "us-federal-itemized-deductions-v1",
        input.filingUnit.filingStatus,
      );
      const charity = group(deductions.params.charity, "charity");
      const allowed = cashGiftDeduction(
        gifts,
        Math.round(federalLines(input).adjustedGrossIncome),
        number(charity, "cash-agi-ceiling-rate", "fraction"),
        number(charity, "itemized-agi-floor-rate", "fraction"),
      );
      const eligible = Math.min(allowed, number(params, "eligible-gift-cap", "USD/year"));
      return {
        amount: Math.min(
          number(params, "credit-cap", "USD/year"),
          roundedPercentOf(eligible, number(params, "rate", "percent")),
        ),
      };
    },
  },
  "vt-owner-property-credit": {
    order: 130,
    scope: "filing-unit",
    refundability: () => true,
    calculate: (environment, { params }) => {
      const { input } = environment;
      if (input.quantities.tenure !== "owner" || input.jurisdictionInputs.propertyReliefAlreadyIncluded)
        return { amount: 0 };
      const bill = input.jurisdictionInputs.annualOwnerTax;
      if (bill.status === "available" && bill.value === 0) return { amount: 0 };
      if (aboveOwnerIncomeLimit(environment, number(params, "income-limit", "USD/year"))) return { amount: 0 };
      if (bill.status !== "available") throw new CoverageError("jurisdictionInputs.annualOwnerTax", bill.reason);
      throw new CoverageError(
        "vt-owner-property-credit",
        "Owner relief requires the education and municipal bill amounts, town spending adjustment and equalized housesite value",
      );
    },
  },
  "vt-renter-credit": {
    order: 140,
    scope: "filing-unit",
    refundability: () => true,
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
      if (months < residence.minimumRentalMonths.value) return { amount: 0 };
      const income = Math.round(federalLines(input).adjustedGrossIncome);
      const family = input.filingUnit.adults.length + input.filingUnit.dependents.filter(claimed).length;
      const cap = number(params, "credit-cap", "USD/year");
      const rate = percentage(params, "credit-fmr-percent");
      const sharedHome = input.filingUnit.dependents.some(d => !claimed(d) && d.monthsInHome > 0);
      const share = sharedHome ? percentage(params, "co-resident-credit-percent") : 1;
      let weighted = 0;
      for (const county of rows(params["county-schedule"], "county-schedule")) {
        const upper = familyColumn(county, "partial-credit-income-limits", family, "USD/year");
        if (income > upper) continue;
        const rent = amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent");
        if (!rent) continue;
        let award: number;
        if (input.quantities.housingSubsidyStatus === "subsidized") {
          if (input.quantities.rentBasis === "acs-gross-rent-proxy")
            throw new CoverageError(
              "jurisdictionInputs.annualQualifyingRent",
              "Subsidized Vermont renters need tenant-paid rent",
            );
          award = Math.min(cap, rent * rate);
        } else {
          // Ordinary tenancy when subsidy status is unspecified. RCC-146 prorates the annual county credit.
          const lower = familyColumn(county, "full-credit-income-limits", family, "USD/year");
          const monthlyRent = familyColumn(county, "monthly-fair-market-rents", family, "USD/month");
          const fraction = income <= lower ? 1 : (upper - income) / (upper - lower);
          award = (Math.min(cap, monthlyRent * monthsPerYear * rate * fraction) * months) / monthsPerYear;
        }
        weighted += award * share * number(county, "residents", "count");
      }
      return { amount: weighted / positive(params, "population-total", "count") };
    },
  },
};
