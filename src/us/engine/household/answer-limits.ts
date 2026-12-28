import { propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { amount, covered, type Fields, number, rows } from "../federal/parameters.ts";
import { calculateWageBases } from "../federal/wages.ts";
import { itemizationCredit } from "../state/credits/shared.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

// Payroll caps each request by pay and age. Traditional goes first, Roth uses the remaining room.
function minimumWages(s: UsScenario, federal: FederalData, mo: boolean) {
  const unit = s.filingUnit;
  const floor = unit.adults.map(() => Infinity);
  for (const treatment of ["section125", "after-tax"] as const) {
    const adults = unit.adults.map(a => ({
      ...a,
      annualHealthPremium: a.annualHealthPremium ?? a.grossAnnualWages,
      healthPremiumTreatment: a.healthPremiumTreatment ?? treatment,
      traditional401kAnnual: a.traditional401kAnnual ?? a.grossAnnualWages,
    }));
    const wages = calculateWageBases({ ...s, filingUnit: { ...unit, adults } }, federal);
    if (wages.status !== "complete") return;
    wages.value.forEach((w, i) => {
      // MO Form 5695 can subtract after-tax premiums, rounded separately per earner.
      const premium = mo && w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0;
      floor[i] = Math.min(floor[i], w.federalIncomeWages - Math.round(premium));
    });
    if (!mo) break;
  }
  return Math.round(decimalSum(...floor));
}

function missouriReceipts(s: UsScenario, p: Fields, income: number) {
  const senior = s.filingUnit.adults.some(a => a.age >= number(p, "senior-age", "years"));
  if (!senior && !(s.home === "US-MO" && s.homeOverrides?.moPtcEligible)) return false;
  const joint = s.filingUnit.filingStatus === "married-filing-jointly";
  const owner = s.tenure === "owner";
  if (joint)
    income -= number(p, owner ? "joint-full-year-owner-income-exemption" : "joint-other-income-exemption", "USD/year");
  return income <= number(p, `${joint ? "joint" : "single"}-${owner ? "owner" : "other"}-income-ceiling`, "USD/year");
}

function montanaReceipts(s: UsScenario, p: Fields, income: number) {
  const months = s.household.qualifyingRentMonths;
  return (
    s.filingUnit.adults.some(a => a.age >= number(p, "minimum-age", "years")) &&
    (s.tenure === "owner" || months === undefined || months >= number(p, "minimum-housing-months", "months")) &&
    income < number(p, "gross-household-income-limit-exclusive", "USD/year")
  );
}

export function propertyReceiptsMoot(s: UsScenario, data: JurisdictionData, federal: FederalData) {
  const state = data.jurisdiction;
  if (state !== "US-MO" && state !== "US-MT") return false;
  if (
    s.tenure === "owner"
      ? propertyBill(s, state) === 0
      : s.household.monthlyQualifyingRent === 0 || s.household.qualifyingRentMonths === 0
  )
    return true;
  const mo = state === "US-MO";
  const formula = mo ? "mo-property-tax-credit-v1" : "mt-elderly-homeowner-renter-v2";
  const rule = itemizationCredit(data.housingCredits, formula, s.filingUnit.filingStatus);
  if (!rule) return false;

  const check = covered(() => {
    const income = minimumWages(s, federal, mo);
    if (income === undefined) return true;
    return mo ? missouriReceipts(s, rule.params, income) : montanaReceipts(s, rule.params, income);
  });
  return check.status === "complete" && !check.value;
}

export function paCityCanMatter(s: UsScenario, data: JurisdictionData) {
  const c = s.pa1000 ?? (s.home === "US-PA" ? s.homeOverrides?.pa1000 : undefined);
  const p = itemizationCredit(data.housingCredits, "pa-property-tax-rent-rebate-v2", s.filingUnit.filingStatus)?.params;
  if (!p) return true;
  const check = covered(() => {
    const oldest = Math.max(...s.filingUnit.adults.map(a => a.age));
    const claimant = c?.claimantAge ?? oldest;
    const eligible =
      Math.max(oldest, claimant, c?.coResidentSpouseAge ?? 0) >= number(p, "ordinary-minimum-age", "years") ||
      (c?.widowedDuringYear && claimant >= number(p, "widow-widower-minimum-age", "years")) ||
      (c?.permanentlyDisabledUnableToWork && claimant >= number(p, "disabled-minimum-age", "years"));
    // The highest possible line 13 gives the lowest base and the most room below the burden threshold.
    const cap = number(p, "supplement-income-cap", "USD/year");
    const income = c?.householdIncomeLine13 ?? cap;
    if (!eligible || income > cap) return false;
    const band = rows(p["income-bands-through"], "income-bands-through").find(
      b => income <= number(b, "income-through", "USD/year"),
    );
    const burden = decimalProduct(income, number(p, "supplement-tax-burden-percent", "percent")) / 100;
    const paid = c?.qualifyingPropertyTaxPaid ?? burden;
    return !band || (paid <= burden && paid > number(band, "rebate", "USD/year"));
  });
  return check.status !== "complete" || check.value;
}
