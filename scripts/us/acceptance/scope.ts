// Exact non-PE components of otherwise comparable aggregates. Sources are cached publisher extracts in
// docs/verification/2026/sources/. Neither these entries nor the mismatch inventory waive a jurisdiction.
export const separateComponents = {
  "hi-prepaid-health-premium-limit": ["PE's HI payroll aggregate includes TDI alone.", "p4-w-hi-phc-plan-types.txt"],
  "nm-workers-compensation-assessment": ["PE omits the quarterly worker administration fee.", "p4-w-nm-payroll.txt"],
  "or-workers-benefit-fund": ["PE aggregates Paid Leave and transit. WBF is assessed per hour.", "p4-w-or-wbf.txt"],
  "wa-workers-compensation-employee": [
    "PE aggregates PFML and WA Cares. L&I charges by class and hour.",
    "p4-w-wa-wc-rates.txt",
  ],
  "md-homeowners-credit": [
    "Maryland HTC is a separate property relief application outside PE's return.",
    "p4-sa-md-owner-credit.txt",
  ],
  "md-renters-credit": [
    "Maryland RTC is a separate renter application outside PE's return.",
    "p4-sa-md-renter-credit.txt",
  ],
  "mt-property-tax-assistance": [
    "PTAP reduces assessed tax. PE's property rebate is a different program.",
    "p4-w-mt-ptap-2026.txt",
  ],
  "nm-county-low-income-property-rebate": [
    "PIT-RC county rebate differs from PE's statewide aged rebate.",
    "p4-w-nm-rc-form.txt",
  ],
  "wy-property-tax-refund": [
    "PE omits the county-weighted property tax refund. The hand worksheet prices it.",
    "p4-w-wy-refund-form.txt",
  ],
  "nh-low-moderate-property-relief": [
    "PE omits DP-8. The worksheet tests the income/tenure screen and flags missing parcel facts.",
    "p4-ne-nh-property-law.txt",
  ],
} as const;

// State membership in PE 2.162.1's employee_state_payroll_tax, local_income_tax_before_refundable_credits
// and local_occupational_tax registries. Unrepresented localities cannot establish a statewide zero.
export const statePayroll = new Set("AK CA CO CT DE HI MA ME MN NJ NY OR PA RI VT WA".split(" "));
export const localIncome = new Set("CO DE IN KY MD MO NY OR PA".split(" "));
export const handStates = new Set("AK FL NH NV SD TN TX WA WY".split(" "));
