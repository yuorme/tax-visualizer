import { covered, type Fields, program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { cashGiftDeduction } from "../../../base/regions/w/common.ts";
import { round } from "../../../schedules/parameters.ts";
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

function ownerHouseholdIncome({ input, federalData }: CreditEnvironment): number {
  // HI-144 line d uses Box 1 for each worker. Line p deducts employee FICA only on wages included on d.
  const wages = earnedIncome(input);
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
  return Math.max(0, Math.round(wages) - round(withheld));
}

function incomeShare(params: Fields, key: string, income: number) {
  const band = rows(params[key], key).findLast(row => income >= number(row, "from", "USD/year"));
  if (!band) throw new CoverageError(key, "Missing Vermont circuit-breaker income band");
  return decimalProduct(income, number(band, "rate", "percent"), 0.01);
}

function homesteadCredit(environment: CreditEnvironment, params: Fields): number {
  const { quantities, jurisdictionInputs } = environment.input;
  if (quantities.tenure !== "owner") return 0;
  const bill = jurisdictionInputs.annualOwnerTax;
  const parcel = jurisdictionInputs.vtHomestead;
  // A zero gross levy establishes zero tax. A prior credit can pay any part of a net bill.
  if (!parcel && !jurisdictionInputs.propertyReliefAlreadyIncluded && bill.status === "available" && bill.value === 0)
    return 0;
  const limit = number(params, "income-limit", "USD/year");
  // Without a parcel, wages below the limit establish the town-facts gap even without federal payroll data.
  const wages = Math.round(earnedIncome(environment.input));
  const income =
    parcel?.householdIncomeLineZ ?? (!parcel && wages <= limit ? wages : ownerHouseholdIncome(environment));
  if (income > limit) return 0;
  if (!parcel && bill.status !== "available") throw new CoverageError("jurisdictionInputs.annualOwnerTax", bill.reason);
  const { filingUnit } = environment.input;
  if (parcel?.householdIncomeLineZ === undefined && filingUnit.dependents.some(member => member.monthsInHome > 0))
    throw new CoverageError(
      "vtHomestead.householdIncomeLineZ",
      "Confirm HI-144 line z including income from other household members",
    );
  const {
    listedHousesiteValue,
    commonLevelOfAppraisal,
    educationRatePercent,
    municipalRatePercent,
    incomeSpendingAdjustment,
  } = parcel ?? {};
  if (
    listedHousesiteValue === undefined ||
    commonLevelOfAppraisal === undefined ||
    educationRatePercent === undefined ||
    municipalRatePercent === undefined ||
    incomeSpendingAdjustment === undefined
  )
    throw new CoverageError(
      "vt-owner-property-credit",
      "Owner relief requires the listed housesite value, both bill rates, common level of appraisal and town income spending adjustment",
    );

  // Convert each statutory equalized-value limit to listed dollars before applying the local bill rate.
  const educationTax = (limit: string) =>
    decimalProduct(
      Math.min(listedHousesiteValue, decimalProduct(number(params, limit, "USD"), commonLevelOfAppraisal)),
      educationRatePercent,
      0.01,
    );
  const higher = income >= number(params, "higher-income-start", "USD/year");
  const eligibleTax = educationTax(higher ? "higher-income-value-limit" : "other-value-limit");
  const incomeTax = decimalProduct(income, percentage(params, "income-percentage-base"), incomeSpendingAdjustment);
  let education = Math.max(0, decimalSum(eligibleTax, -incomeTax));
  let municipal = 0;
  if (income <= number(params, "low-income-ceiling", "USD/year")) {
    // §6066(a)(4) credits only the excess remaining after the basic credit, so take the larger total.
    education = Math.max(
      education,
      educationTax("low-income-value-reduction"),
      decimalSum(eligibleTax, -incomeShare(params, "education-circuit-bands", income)),
    );
    const municipalTax = decimalProduct(listedHousesiteValue, municipalRatePercent, 0.01);
    municipal = Math.max(0, decimalSum(municipalTax, -incomeShare(params, "municipal-income-bands", income)));
  }
  return round(
    decimalSum(
      Math.min(education, number(params, "education-credit-cap", "USD/year")),
      Math.min(municipal, number(params, "municipal-credit-cap", "USD/year")),
    ),
    2,
  );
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
      const entitlement = covered(() => homesteadCredit(environment, params));
      if (entitlement.status === "complete" && entitlement.value === 0) return { amount: 0 };
      return {
        amount: 0,
        deferredPropertyBill: { fiscalYear: number(params, "bill-fiscal-year", "count"), entitlement },
      };
    },
  },
  "vt-renter-credit": {
    order: 140,
    scope: "filing-unit",
    refundability: () => true,
    calculate: ({ input }, { params }) => {
      if (input.quantities.tenure !== "renter") return { amount: 0 };
      const months = amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths");
      if (months < number(params, "minimum-rental-months", "months")) return { amount: 0 };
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
        let award: number;
        if (input.quantities.housingSubsidyStatus === "subsidized") {
          const unitNetRent = input.jurisdictionInputs.vtAnnualUnitNetRent;
          if (unitNetRent === undefined && sharedHome)
            throw new CoverageError(
              "jurisdictionInputs.vtAnnualUnitNetRent",
              "Shared subsidized housing requires the apartment's total annual net rent from LRC-140",
            );
          if (unitNetRent === undefined && input.quantities.rentBasis === "acs-gross-rent-proxy")
            throw new CoverageError(
              "jurisdictionInputs.annualQualifyingRent",
              "Subsidized Vermont renters need the apartment's total net rent after subsidies",
            );
          const rent =
            unitNetRent ??
            amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent");
          award = Math.min(cap, rent * rate);
        } else {
          if (!amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"))
            continue;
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
