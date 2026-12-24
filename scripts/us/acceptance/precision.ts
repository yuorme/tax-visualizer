import { handStates, payrollCrossChecks, separatePayrollPrograms } from "./scope.ts";

export type Kind = "flag" | "count" | "exact" | "amount";
type Precision = Kind | "cent-bound" | "four-place-bound" | "city-bound";

// Direct line comparisons in acceptance, west, midwest (including IA city-income),
// #1002 and the state tests. These bounds apply to live charges only. Captured
// cells, including those used by tighter one-off probes, always replay exactly.
const centCharges = new Set([...handStates, "AL", "AR", "CT", "GA", "LA", "MA", "MS", "RI", "VA", "WV"]);
const fourPlaceCharges = new Set(["DE", "KY", "MD", "ME", "NY", "VT"]);
export const commonCharges = [
  "sales",
  "property",
  "federal_gasoline",
  "state_gasoline",
  "county-income",
  "city-income",
];
const centPayroll = new Set([
  ...Object.keys(separatePayrollPrograms),
  ...Object.values(payrollCrossChecks).flat(),
  "ma-pfml-family",
  "ma-pfml-medical",
  "ri-tdi-tci",
  "ri-ui-worker-zero",
]);

export const exactFields: Record<string, readonly string[]> = {
  AL: ["state-income", "state-refund", "al-taxable", "al-federal-subtraction", "al-credits"],
  AR: [
    "state-income",
    "state-refund",
    "ar-split",
    "ar-primary",
    "ar-spouse",
    "ar-gross",
    "ar-personal-credit",
    "ar-additional-credit",
    "ar-care",
  ],
  AZ: [
    "review-az-care",
    "az-federal-care-credit",
    "az-dependent-credit",
    "az-increased-excise-credit",
    "az-property-refund",
  ],
  CT: ["ct-paid-leave", "ct-personal", "ct-property-tax-credit", "ct-earned-income", "review-ct-grant"],
  GA: [
    "state-income",
    "state-refund",
    "ga-schedule-a-payment",
    "ga-eligible-itemizer",
    "ga-low-income-credit",
    "ga-dependent-care",
    "ga-qualifying-child-under-six",
  ],
  KS: ["ks-homestead-deferred"],
  LA: ["state-income", "la-dependent-care", "la-workforce-child-care", "la-eitc"],
  MA: [
    "ma-ui-worker-zero",
    "ma-low-income",
    "ma-earned-income",
    "ma-child-family",
    "ma-conservation-land-donation",
    "ma-community-investment",
    "ma-residential-improvement-credits",
    "ma-senior-circuit-breaker",
    "state-refund",
  ],
  ME: ["state_withheld_income_tax", "state-payment", "me-other-worker", "me-dependent-credit"],
  MI: ["mi-home-heating", "mi-farmland-preservation", "review-mi-refund"],
  MN: ["mn-marriage", "mn-renter-credit", "review-mn-net"],
  MS: ["state-income", "ms-common-case-credits", "ms-dependent-care"],
  NC: ["state-income", "state-refund", "nc-circuit-breaker-deferred", "nc-homestead-tax-excluded"],
  NE: ["ne-community-college-credit", "ne-childcare-parent"],
  NJ: ["nj-stay", "nj-freeze", "review-anchor", "review-relief"],
  OR: [
    "or-workers-benefit-fund",
    "or-net",
    "default-or-net",
    "or-federal-subtraction",
    "or-exemption",
    "default-or-exemption",
    "or-eic",
    "or-kids",
    "or-wfhdc",
    "default-local-refund",
  ],
  RI: ["ri-municipal-credit", "ri-elderly-disabled-property", "ri-residential-lead-credit"],
  SC: [
    "state-income",
    "state-refund",
    "sc-homestead-supplement",
    "sc-capped-eitc",
    "sc-dependent-care",
    "sc-two-wage-earner",
  ],
  VA: ["va-low-income-credit", "va-refundable-eitc", "va-local-housing-refund"],
  VT: [
    "default-local-payment",
    "default-local-refund",
    "vt-other-employee-payroll",
    "vt-education-savings",
    "vt-farm-income-averaging",
  ],
  WI: ["review-wi-net"],
  WV: ["state-income"],
};

// Equalities on the captured worksheets and oracle, including one-off probes.
// These stay distinct from comparisons to unrounded live charges.
const capturedEqualities: Record<string, readonly string[]> = {
  AL: ["al-withheld", "al-occupational", "review-al-occupational", "review-al-withholding"],
  AR: ["review-ar-index"],
  ME: [
    "local_income_tax_before_refundable_credits",
    "local_income_tax",
    "local_occupational_tax",
    "household_refundable_local_tax_credits",
    "state_property_tax_refunds",
  ],
  MI: ["mi-premiums", "mi-resources"],
  MN: [
    "mn-homeowner-refund",
    "mn-standard-limited",
    "mn-itemized-limited",
    "mn-charity-subtraction",
    "mn-basic",
    "mn-taxable",
  ],
  // The statewide NYC refund (#1180) is a weighted amount, so it compares at its four decimals.
  NY: ["ny-ui", "local-refund", "review-ny-it196"],
  OR: [
    "review-or-leave",
    "or_employee_paid_leave_contribution",
    "or_employee_statewide_transit_tax",
    "household_refundable_local_tax_credits",
    "additional_senior_deduction",
  ],
  WV: [
    "state_withheld_income_tax",
    "local_income_tax",
    "local_occupational_tax",
    "wv_sctc",
    "state_refundable_credits",
    "wv_homestead_excess_property_tax_credit",
  ],
};
const exactProbes: Record<string, readonly string[]> = {
  "NY/mfj-high-itemizing/renter": [
    "taxable_income",
    "default-limit-419700-fixed",
    "default-limit-419700-deduction",
    "default-state-income",
  ],
  "OR/hoh-eitc-two-children/renter": [
    "sales",
    "property",
    "county-income",
    "city-income",
    "default-county-income",
    "state-payment",
    "default-state-payment",
  ],
  "NC/single-senior-retired/owner": ["property"],
  "SC/single-senior-retired/owner": ["property"],
  "WV/single-senior-retired/owner": [
    "county-income",
    "city-income",
    "wv-employee-program-default",
    "wv-family-tax-credit",
    "wv-dependent-care",
    "wv-nonfamily-adoption-credit",
    "wv-motor-vehicle-property-tax-credit",
    "wv-disabled-veteran-property-tax-credit",
  ],
};

// Mirror the direct Ohio worksheet comparisons, including the two net local charges.
export const ohioFields = new Set([
  "signed",
  "state-payment",
  "oh-agi",
  "oh-exemption",
  "oh-taxable",
  "oh-tax",
  "federal-agi",
  "federal-taxable",
  "federal-eic",
  "county-income",
  "city-income",
  "default-local-refund",
]);

export function worksheetPrecision(id: string, field: string, populated: boolean): Precision {
  const [state, profile] = id.split("/");
  if (state === "OH" && ohioFields.has(field)) return "four-place-bound";
  if (state === "VT" && field === "vt-dependent-care" && !profile.endsWith("-child-care")) return "exact";
  if (
    exactFields[state]?.includes(field) ||
    capturedEqualities[state]?.includes(field) ||
    exactProbes[id]?.includes(field)
  )
    return "exact";
  if (state === "MI" && field === "city-income") return "city-bound";
  if (!populated) return "amount";
  if (state === "MD" || state === "ME") return "four-place-bound";
  if (fourPlaceCharges.has(state) && commonCharges.includes(field)) return "four-place-bound";
  if (centCharges.has(state) && (commonCharges.includes(field) || centPayroll.has(field))) return "cent-bound";
  return "amount";
}

// Comparing the endpoints as well as the difference excludes a full step
// even when subtracting nearby floats rounds the difference down.
export function strictlyWithin(value: number, expected: number, step: number) {
  return Math.abs(value - expected) < step && value > expected - step && value < expected + step;
}

export function cellComparison(rule: Precision, expected: number) {
  const whole = Number.isInteger(expected);
  const step =
    rule === "count" || rule === "flag"
      ? 1
      : rule === "city-bound"
        ? 1e-8
        : rule === "cent-bound" || (whole && rule !== "four-place-bound")
          ? 0.01
          : 0.0001;
  const matches = (value: number) => {
    if (!Number.isFinite(value)) return false;
    if (rule === "count") return Number.isInteger(value) && value === expected;
    if (rule === "flag") return (value === 0 || value === 1) && value === expected;
    if (rule === "exact") return value === expected;
    // At most two representable steps in the expected amount's binade.
    if (whole) {
      const spacing = Math.max(Number.MIN_VALUE, 2 ** (Math.floor(Math.log2(Math.abs(expected))) - 52));
      const noise = Math.min(2 * spacing, step / 2);
      return Math.abs(value - expected) <= noise;
    }
    if (rule === "city-bound" || rule === "cent-bound" || rule === "four-place-bound")
      return strictlyWithin(value, expected, step);
    return value.toFixed(4) === expected.toFixed(4);
  };
  return { matches, step };
}
