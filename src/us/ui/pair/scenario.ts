// P12: turn the US editor's household into the P11 pair profile, or say why it falls outside that profile.
// The pair compares two alternative residences for the same household, so anything that only one engine models
// (US-only claims, itemized deductions, retirement income, local overrides) keeps the household out of the pair
// instead of silently dropping from one side.
import type { UsScenario } from "../../contracts/household.ts";
import type { Currency } from "../../engine/pair/fx.ts";
import type { PairScenario } from "../../engine/pair/index.ts";

export const PAIR_HOME = "US-CA";
export const provinces = [
  ["AB", "Alberta"],
  ["BC", "British Columbia"],
  ["MB", "Manitoba"],
  ["NB", "New Brunswick"],
  ["NL", "Newfoundland and Labrador"],
  ["NS", "Nova Scotia"],
  ["NT", "Northwest Territories"],
  ["NU", "Nunavut"],
  ["ON", "Ontario"],
  ["PE", "Prince Edward Island"],
  ["QC", "Quebec"],
  ["SK", "Saskatchewan"],
  ["YT", "Yukon"],
] as const satisfies readonly (readonly [PairScenario["province"], string])[];
export type Province = PairScenario["province"];
export const provinceName = (code: Province) => provinces.find(([c]) => c === code)?.[1] ?? code;

export interface PairChoice {
  province: Province;
  displayCurrency: Currency;
  /**
   * Entered only when the Canadian result turns on an earner's birthday, keyed by adult ID. The view keeps these for
   * one household (see householdKey) and never stores them, so a month cannot reach another household.
   */
  birthMonths: ReadonlyMap<string, number>;
}

/** Identifies the editor's household: any change to it starts without entered birth months. */
export const householdKey = (us: UsScenario) => JSON.stringify(us);

export type PairProfile = { status: "ready"; scenario: PairScenario } | { status: "outside"; reasons: string[] };

const adultKeys = new Set([
  "id",
  "age",
  "eligibleSsn",
  "grossAnnualWages",
  "annualHealthPremium",
  "healthPremiumTreatment",
]);
const unitKeys = new Set(["filingStatus", "eligibleForFilingStatus", "caRenterEligible", "adults", "dependents"]);
const childKeys = new Set([
  "id",
  "age",
  "eligibleSsn",
  "monthsInHome",
  "relationship",
  "fullTimeStudent",
  "permanentlyDisabled",
  "eitcQualifyingChild",
  "childTaxCreditQualifyingChild",
  "otherDependentCreditEligible",
]);
const householdKeys = new Set([
  "annualTaxableSpending",
  "homeValue",
  "monthlyQualifyingRent",
  "qualifyingRentMonths",
  "annualMiles",
  "litresPer100Km",
]);
const overrideKeys = new Set(["home", "year", "annualPropertyBill", "propertyReliefAlreadyIncluded"]);
const extra = (value: object, allowed: Set<string>) =>
  Object.entries(value)
    // An absent entry or a false attestation claims nothing.
    .filter(([key, entry]) => entry !== undefined && entry !== false && !allowed.has(key))
    .map(([key]) => key);

/**
 * Explain each part of the household that the pair cannot place on both sides. Ages and the child credits are checked
 * in the worker against P11's own schema and mapping, and anything else the schema rejects comes back as a reason.
 */
export function pairProfile(us: UsScenario, choice: PairChoice): PairProfile {
  const reasons: string[] = [];
  if (us.home !== PAIR_HOME) reasons.push("Choose California as the home jurisdiction.");
  const unit = us.filingUnit;
  if (unit.filingStatus === "head-of-household" && unit.dependents.length === 0)
    reasons.push("Head of household needs a dependent child in the pair; choose single or add the child.");
  if (extra(unit, unitKeys).length)
    reasons.push("Remove care, education and other US-only filing entries; the pair has no Canadian match for them.");
  for (const [i, adult] of unit.adults.entries()) {
    const n = i + 1;
    if (extra(adult, adultKeys).length)
      reasons.push(`Earner ${n} has retirement, 401(k) or other entries the pair does not model in Canada.`);
  }
  for (const [i, child] of unit.dependents.entries()) {
    const n = i + 1;
    const ownChild =
      child.relationship === "child" &&
      child.monthsInHome === 12 &&
      !child.fullTimeStudent &&
      !child.permanentlyDisabled &&
      child.eitcQualifyingChild &&
      extra(child, childKeys).length === 0;
    if (!ownChild)
      reasons.push(`Dependent ${n} must be your own child, at home all 12 months and an EITC qualifying child.`);
  }
  if (us.housingSubsidyStatus !== undefined) reasons.push("Clear the housing subsidy entry; it is US-only.");
  if (extra(us.household, householdKeys).length)
    reasons.push("Clear mortgage interest, charitable gifts and medical costs; the pair does not itemize them.");
  // Owners can report California pad rent separately from the shared home value.
  const owner = us.tenure === "owner";
  if (!owner && us.household.qualifyingRentMonths !== undefined && us.household.qualifyingRentMonths !== 12)
    reasons.push("Rent must cover all 12 months.");
  if (us.homeOverrides && extra(us.homeOverrides, overrideKeys).length)
    reasons.push("Clear California local overrides other than an actual property bill.");
  // The pair excludes individualized relief on a gross bill. An entered zero bill has no tax left to reduce.
  const bill = owner ? us.homeOverrides?.annualPropertyBill : undefined;
  if (bill !== 0 && us.homeOverrides?.propertyReliefAlreadyIncluded === false)
    reasons.push(
      "Set “Property relief included in bill” back to its default; the pair assumes the bill includes relief.",
    );
  if (reasons.length) return { status: "outside", reasons };

  const h = us.household;
  const month = (id: string) => choice.birthMonths.get(id);
  const scenario: PairScenario = {
    year: us.year,
    province: choice.province,
    // The US editor enters amounts in whole US dollars.
    inputCurrency: "USD",
    displayCurrency: choice.displayCurrency,
    usFilingStatus: unit.filingStatus,
    eligibleForUsFilingStatus: unit.eligibleForFilingStatus,
    ...(unit.caRenterEligible !== undefined && { caRenterEligible: unit.caRenterEligible }),
    ...(owner &&
      h.monthlyQualifyingRent !== undefined && {
        caPadRent: { monthly: h.monthlyQualifyingRent, months: h.qualifyingRentMonths },
      }),
    adults: unit.adults.map(a => ({
      id: a.id,
      age: a.age,
      ...(month(a.id) !== undefined && { birthMonth: month(a.id) }),
      eligibleSsn: a.eligibleSsn,
      grossAnnualWages: a.grossAnnualWages,
      ...(a.annualHealthPremium !== undefined && { annualHealthPremium: a.annualHealthPremium }),
      ...(a.healthPremiumTreatment && { healthPremiumTreatment: a.healthPremiumTreatment }),
    })),
    children: unit.dependents.map(c => ({ id: c.id, age: c.age, eligibleSsn: c.eligibleSsn })),
    tenure: us.tenure,
    household: {
      ...(h.annualTaxableSpending !== undefined && { annualTaxableSpending: h.annualTaxableSpending }),
      ...(owner && h.homeValue !== undefined && { homeValue: h.homeValue }),
      ...(!owner && h.monthlyQualifyingRent !== undefined && { monthlyRent: h.monthlyQualifyingRent }),
      ...(h.annualMiles !== undefined && { annualDistance: h.annualMiles, distanceUnit: "miles" as const }),
      ...(h.litresPer100Km !== undefined && { litresPer100Km: h.litresPer100Km }),
    },
    ...(bill !== undefined && { actualPropertyBill: { side: "US" as const, annualAmount: bill } }),
  };
  return { status: "ready", scenario };
}
