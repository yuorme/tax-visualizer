import type { Fields } from "../../../../federal/parameters.ts";
import { benefitStatements } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, federalLines, number, positive, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

function qualifyingPayment(input: CreditInput): number {
  const { pa1000, annualOwnerTax, annualQualifyingRent } = input.jurisdictionInputs;
  const field = input.quantities.tenure === "owner" ? "qualifyingPropertyTaxPaid" : "qualifyingRentPaid";
  const paid = pa1000?.[field];
  if (paid !== undefined) return paid;
  if (
    input.quantities.tenure === "owner" &&
    annualOwnerTax.status === "available" &&
    annualOwnerTax.origin === "User-entered"
  )
    return annualOwnerTax.value;
  if (input.quantities.tenure === "renter" && input.quantities.rentBasis === "actual-qualifying-rent")
    return amount(annualQualifyingRent, "annualQualifyingRent");
  throw new CoverageError(`pa1000.${field}`, "Enter eligible property taxes or rent actually paid");
}

// PA-1000 lines 4–13 count half of Box 5 and gross pension receipts, not Form 1040 AGI.
// Only the launch example establishes no basis, no other receipts and full-year co-residence.
function claimInput(input: CreditInput, params: Fields): CreditInput | undefined {
  const j = input.jurisdictionInputs;
  const claim = j.pa1000;
  const adults = input.filingUnit.adults;
  const renter = input.quantities.tenure === "renter";
  const launch = j.northeastLaunchClaims && !claim && (renter || j.seniorLaunchParcel);
  const senior = number(params, "ordinary-minimum-age", "years");
  const byAge = adults.some(a => a.age >= senior);
  const eligible = byAge || (claim?.claimantAge ?? 0) >= senior || (claim?.coResidentSpouseAge ?? 0) >= senior;
  if (renter && claim?.landlordPaidTaxOrPilt === false) return input;
  const payment = renter
    ? (claim?.qualifyingRentPaid ??
      (input.quantities.rentBasis === "actual-qualifying-rent" && j.annualQualifyingRent.status === "available"
        ? j.annualQualifyingRent.value
        : undefined))
    : (claim?.qualifyingPropertyTaxPaid ??
      (j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : undefined));
  const wages = decimalSum(...adults.map(a => a.grossAnnualWages));
  const bands = rows(params["income-bands-through"], "income-bands-through");
  const ceiling = number(bands[bands.length - 1], "income-through", "USD/year");
  const knownZero = payment === 0 || (claim?.householdIncomeLine13 ?? wages) > ceiling;
  if (knownZero) return;
  if (
    !eligible &&
    !j.northeastLaunchClaims &&
    claim?.claimantAge === undefined &&
    !claim?.widowedDuringYear &&
    !claim?.permanentlyDisabledUnableToWork
  ) {
    if (adults.some(a => a.legallyBlind) && claim?.permanentlyDisabledUnableToWork === undefined)
      throw new CoverageError(
        "pa1000.permanentlyDisabledUnableToWork",
        "Confirm PA-1000 permanent disability or SSI eligibility (#794)",
      );
    if (
      adults.length === 1 &&
      adults[0].age >= number(params, "widow-widower-minimum-age", "years") &&
      claim?.widowedDuringYear === undefined
    )
      throw new CoverageError("pa1000.widowedDuringYear", "Confirm PA-1000 widow or widower eligibility (#794)");
  }
  if (!launch || !eligible) {
    if (!byAge || (claim?.claimantAge === undefined && claim?.coResidentSpouseAge === undefined)) return input;
    // Old saves could specify ages independently. Never suppress an actual senior spouse.
    return {
      ...input,
      jurisdictionInputs: {
        ...j,
        pa1000: { ...claim, claimantAge: adults[0].age, coResidentSpouseAge: adults[1]?.age },
      },
    };
  }
  const benefits = benefitStatements(input.filingUnit);
  if (benefits.some(b => b.nontaxable === undefined))
    throw new CoverageError("nontaxable", "Enter net benefits for PA-1000 (#794)");
  const included = 100 - number(params, "social-security-excluded-percent", "percent");
  const income = decimalSum(
    wages,
    ...adults.map(a => a.annualQualifyingPension ?? 0),
    ...benefits.map(b => roundProduct(Math.max(0, decimalSum(b.taxable, b.nontaxable ?? 0)), included) / 100),
  );
  const paid = renter
    ? { landlordPaidTaxOrPilt: true, qualifyingRentPaid: amount(j.annualQualifyingRent, "annualQualifyingRent") }
    : { supplementalCityResident: false, qualifyingPropertyTaxPaid: amount(j.annualOwnerTax, "annualOwnerTax") };
  return { ...input, jurisdictionInputs: { ...j, pa1000: { ...paid, householdIncomeLine13: income } } };
}

const rebate: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    if (params["senior-household-program"]) {
      const priced = claimInput(input, params);
      if (!priced) return { amount: 0 };
      input = priced;
    }
    const claim = input.jurisdictionInputs.pa1000;
    const [applicant, spouse] = input.filingUnit.adults;
    const age = claim?.claimantAge ?? applicant.age;
    const spouseAge = claim?.coResidentSpouseAge ?? spouse?.age;
    const senior = number(params, "ordinary-minimum-age", "years");
    const eligible =
      age >= senior ||
      (spouseAge !== undefined && spouseAge >= senior) ||
      (claim?.widowedDuringYear && age >= number(params, "widow-widower-minimum-age", "years")) ||
      (claim?.permanentlyDisabledUnableToWork && age >= number(params, "disabled-minimum-age", "years"));
    const renter = input.quantities.tenure === "renter";
    if (!eligible || (renter && claim?.landlordPaidTaxOrPilt === false)) return { amount: 0 };
    const income = claim?.householdIncomeLine13;
    if (income === undefined)
      throw new CoverageError(
        "pa1000.householdIncomeLine13",
        "Enter PA-1000 line 13 including the co-resident spouse's income",
      );
    const band = rows(params["income-bands-through"], "income-bands-through").find(
      row => income <= number(row, "income-through", "USD/year"),
    );
    if (!band) return { amount: 0 };
    const payment = qualifyingPayment(input);
    const maximum = number(band, "rebate", "USD/year");
    if (renter) {
      const equivalent = roundProduct(payment, number(params, "rent-as-property-tax-percent", "percent")) / 100;
      if (equivalent > 0 && claim?.landlordPaidTaxOrPilt === undefined)
        throw new CoverageError("pa1000.landlordPaidTaxOrPilt", "Confirm landlord property tax or payment in lieu");
      return { amount: Math.min(maximum, equivalent) };
    }
    const base = Math.min(payment, maximum);
    if (base === payment || income > number(params, "supplement-income-cap", "USD/year")) return { amount: base };
    const highBurden =
      decimalProduct(payment, 100) > decimalProduct(income, number(params, "supplement-tax-burden-percent", "percent"));
    if (!highBurden && claim?.supplementalCityResident === undefined)
      throw new CoverageError(
        "pa1000.supplementalCityResident",
        "Confirm residence in Philadelphia, Pittsburgh or Scranton",
      );
    const supplement =
      highBurden || claim?.supplementalCityResident
        ? roundProduct(base, number(params, "supplement-base-credit-percent", "percent")) / 100
        : 0;
    return { amount: Math.min(payment, decimalSum(base, supplement)) };
  },
};
export const pennsylvaniaCredits: CreditRegistry = {
  "pa-property-tax-rent-rebate": rebate,
  "pa-property-tax-rent-rebate-v2": rebate,
  "pa-schedule-dc": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const federal = federalLines(input);
      const lines = federal.additionalLines;
      // Earlier saves may explicitly decline the PA claim. All claimants must receive federal line 11.
      if (!lines.dependentCareCredit || input.filingUnit.paScheduleDC?.receivedFederalCredit === false)
        return { amount: 0 };
      const persons = lines.careQualifyingPersons === 1 ? "one" : "two-plus";
      const cap = number(params, `expense-cap-${persons}`, "USD/year");
      const basis = Math.min(
        Math.round(lines.careNetExpenses),
        lines.careEarnedIncomeLimit,
        Math.max(0, cap - lines.careExcludedBenefits),
      );
      const excess = Math.max(
        0,
        Math.round(federal.adjustedGrossIncome) - number(params, "federal-full-rate-agi-through", "USD/year"),
      );
      const steps = Math.ceil(excess / positive(params, "federal-rate-agi-step", "USD/year"));
      const rate = Math.max(
        number(params, "federal-minimum-applicable-percent", "percent"),
        number(params, "federal-maximum-applicable-percent", "percent") -
          steps * number(params, "federal-rate-reduction-points", "percent"),
      );
      const line9a = roundedPercentOf(basis, rate);
      const statutoryCredit = roundedPercentOf(line9a, number(params, "federal-credit-percent", "percent"));
      const lowerBand = Math.round(input.base.taxableIncome) <= number(params, "chart-income-through", "USD/year");
      const chartCap = number(params, `chart-cap-${lowerBand ? "through" : "over"}-${persons}`, "USD/year");
      return { amount: Math.min(statutoryCredit, chartCap) };
    },
  },
};
