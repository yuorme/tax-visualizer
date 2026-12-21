import type { launchCases } from "./cases.ts";
import { deferredWorksheetCredits, separateCredits } from "./scope.ts";

type Case = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;

// These regional worksheets add columns only on the homes with findings.
// Select them from the manifest even if an entire overlay row disappears.
const reviewedFields = new Set([
  "review-az-care",
  "az-federal-care-credit",
  "az-dependent-credit",
  "az-increased-excise-credit",
  "az-property-refund",
  "review-mi-refund",
  "mn-marriage",
  "mn-renter-credit",
  "review-mn-net",
]);
export function appliesToHome(field: string, reviewed: boolean) {
  return reviewed || !reviewedFields.has(field);
}

// Select obligations from the declaration, independently of the observed
// awards and row keys. A program absent from a return cannot prove a zero.
const ordinary = new Set([
  ...Object.keys(separateCredits),
  ...Object.keys(deferredWorksheetCredits),
  "ar-personal-credit",
  "ar-additional-credit",
  "az-dependent-credit",
  "az-increased-excise-credit",
  "az-property-refund",
  "ct-personal",
  "ct-property-tax-credit",
  "ct-earned-income",
  "review-ct-grant",
  "de-ordinary-housing-relief-default",
  "de-personal-credit",
  "de-dependent-care",
  "de-eitc-election-nonrefundable",
  "de-eitc-election-refundable",
  "ga-low-income-credit",
  "ga-eligible-itemizer",
  "ga-dependent-care",
  "ga-qualifying-child-under-six",
  "ky-personal",
  "ky-family-size",
  "la-eitc",
  "ma-low-income",
  "ma-earned-income",
  "ma-child-family",
  "ma-senior-circuit-breaker",
  "md-eitc-reconciliation-nonrefundable",
  "md-eitc-reconciliation-refundable",
  "md-poverty-credit",
  "md-senior-credit",
  "md-child-credit",
  "me-earned-income",
  "me-dependent-credit",
  "me-sales-fairness",
  "me-property-fairness",
  "mi-home-heating",
  "review-mi-refund",
  "mn-renter-credit",
  "ms-common-case-credits",
  "nc-ordinary-wage-credit-default",
  "nj-earned-income",
  "nj-child-credit",
  "nj-property-tax-election",
  "nj-anchor-prior-year-proxy",
  "nj-senior-property-programs",
  "ny-household",
  "ny-earned-income",
  "ny-empire-child",
  "ny-real-property-credit",
  "or-exemption",
  "or-eic",
  "or-kids",
  "ri-child-dependent-care",
  "ri-earned-income",
  "sc-capped-eitc",
  "sc-dependent-care",
  "va-low-income-credit",
  "va-refundable-eitc",
  "va-local-housing-refund",
  "vt-elderly-disabled",
  "vt-general-charitable-credit",
  "vt-earned-income",
  "vt-child-credit",
  "vt-veteran",
  "vt-owner-property-credit",
  "vt-renter-credit",
  "wv-family-tax-credit",
  "wv-senior-citizens-property-tax-credit",
  "wv-homestead-excess-property-tax-credit",
]);
const care = new Set([
  "ar-care",
  "ky-dependent-care",
  "la-dependent-care",
  "la-workforce-child-care",
  "md-dependent-care-nonrefundable",
  "md-dependent-care-refundable",
  "me-child-dependent-care-nonrefundable",
  "me-child-dependent-care-refundable",
  "me-adult-dependent-care-nonrefundable",
  "me-adult-dependent-care-refundable",
  "ms-dependent-care",
  "nj-child-dependent-care",
  "ny-dependent-care-2026",
  "nyc-dependent-care-inventory",
  "or-wfhdc",
  "vt-dependent-care",
  "wv-dependent-care",
]);

// These inventory entries have no live award on the launch returns.
const inventory = new Set([
  "ma-conservation-land-donation",
  "ma-community-investment",
  "ma-residential-improvement-credits",
  "ri-residential-lead-credit",
  "wv-nonfamily-adoption-credit",
  "wv-motor-vehicle-property-tax-credit",
  "wv-disabled-veteran-property-tax-credit",
  "nc-dependent-care-repealed",
  "nc-historic-home-rehabilitation-credit",
]);

export function worksheetAwards(input: Case["input"], credits: readonly { programId: string; amount: number }[]) {
  const { filingUnit, profile } = input;
  const aliases: Record<string, string> = {
    [`me-sales-fairness-${filingUnit.filingStatus}`]: "me-sales-fairness",
    [`ct-personal-credit-${filingUnit.filingStatus}`]: "ct-personal",
    "ct-senior-disabled-renter": "review-ct-grant",
    "ar-dependent-care:ordinary": "ar-care",
    "mi-homestead-credit": "review-mi-refund",
    "or-personal-exemption-credit": "or-exemption",
    "or-earned-income-credit": "or-eic",
    "or-kids-credit": "or-kids",
    "or-working-family-dependent-care": "or-wfhdc",
    "va-low-income-credit-election:nonrefundable": "va-low-income-credit",
    "va-low-income-credit-election:refundable": "va-refundable-eitc",
    "va-ordinary-housing-relief-default": "va-local-housing-refund",
  };
  const amounts = new Map<string, number>();
  for (const { programId, amount } of credits) {
    const field =
      aliases[programId] ??
      (input.state === "LA" || input.state === "MS" ? programId.split(":")[0] : programId.replaceAll(":", "-"));
    amounts.set(field, (amounts.get(field) ?? 0) + amount);
  }
  return (field: string) => {
    if (amounts.has(field)) return amounts.get(field);
    if (inventory.has(field)) return 0;
    if (care.has(field)) return filingUnit.dependentCare ? NaN : 0;
    if (field === "mn-marriage" || field === "sc-two-wage-earner") return filingUnit.adults.length === 2 ? NaN : 0;
    if (field === "ri-elderly-disabled-property") return profile.includes("-senior-") ? NaN : 0;
    return ordinary.has(field) ? NaN : undefined;
  };
}
