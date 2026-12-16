import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { jurisdictionSchema, taxYearSchema } from "../../../src/us/contracts/values.ts";
import {
  type PublicationProfilesFile,
  publicationCaseSchema,
  publicationProfilesFileSchema,
} from "../../../src/us/data/schema.ts";

// Exact non-PE components of otherwise comparable aggregates. Sources are cached publisher extracts in
// docs/verification/2026/sources/. Neither these entries nor the mismatch inventory waive a jurisdiction.
export const separatePayrollPrograms = {
  "ak-other-employee-programs-zero": [
    "The AK PE line covers UI. The remaining statutory employee programs have no premium.",
    "p4-w-dol-tdi.txt",
  ],
  "fl-employee-program-default": ["Florida reemployment contributions are employer payments.", "p4-sa-fl-ui.txt"],
  "nh-no-mandatory-worker-premium": [
    "NH paid leave participation is voluntary for these private employers.",
    "p4-ne-fix-nh-pfml-currentlaw.txt",
  ],
  "nv-employee-payroll-zero": ["Nevada employers pay the unemployment contribution.", "p4-w-nv-ui.txt"],
  "sd-other-worker-payroll": ["South Dakota UI is employer financed.", "p4-mw-ui-financing.txt"],
  "tn-employee-payroll-zero": ["Tennessee collects no employee UI premium.", "p4-mw-ui-financing.txt"],
  "tx-employee-payroll-zero": ["Texas unemployment contributions are employer funded.", "p4-sc-tx-ui.txt"],
  "wa-ui-employee-zero": [
    "The Washington employee contribution covers PFML and Cares. UI is employer funded.",
    "p4-mw-ui-financing.txt",
  ],
  "wy-employee-payroll-zero": ["Wyoming's unemployment tax is paid by employers.", "p4-w-wy-ui-rates.txt"],
  "az-employee-payroll-zero": ["Arizona bars employee UI contributions.", "p4-w-az-payroll.txt"],
  "ca-other-employee-payroll-zero": [
    "UI and ETT are employer funded. PFL is financed by SDI.",
    "p4-w-ca-payroll-overview.txt",
  ],
  "hi-prepaid-health-premium-limit": ["PE's HI payroll aggregate includes TDI alone.", "p4-w-hi-phc-plan-types.txt"],
  ...Object.fromEntries(
    "il in ia ks mi mo ne nd oh wi"
      .split(" ")
      .map(state => [
        `${state}-other-worker-payroll`,
        ["No mandatory employee-level program for the launch wage worker.", "p4-mw-ui-financing.txt"],
      ]),
  ),
  "mn-other-payroll": ["Paid Leave is checked separately. UI is employer financed.", "p4-mw-ui-financing.txt"],
  "id-employee-payroll-zero": ["Idaho employers pay all unemployment insurance contributions.", "p4-w-id-ui.txt"],
  "mt-employee-payroll-zero": ["Montana employers fund unemployment insurance.", "p4-w-mt-ui.txt"],
  "nm-workers-compensation-assessment": ["PE omits the quarterly worker administration fee.", "p4-w-nm-payroll.txt"],
  "or-workers-benefit-fund": ["PE aggregates Paid Leave and transit. WBF is assessed per hour.", "p4-w-or-wbf.txt"],
  "ut-employee-payroll-zero": ["Utah employers fund unemployment insurance.", "p4-w-ut-ui.txt"],
  "wa-workers-compensation-employee": [
    "PE aggregates PFML and WA Cares. L&I charges by class and hour.",
    "p4-w-wa-wc-rates.txt",
  ],
} as const;

export const separateCredits = {
  "in-lake-county": ["No Lake County parcel claim in these returns.", "p672-in-property.txt"],
  "mi-farmland-preservation": ["No land enrolled in a farmland agreement.", "p4-mw-mi-guide.txt"],
  "mn-homeowner-refund": ["No claim paid from a prior-period bill.", "p414-mn-m1pr-payable-2026.txt"],
  "nd-income-return-housing-credit": ["No prior-period housing refund reported.", "p414-nd-homestead.txt"],
  "ne-community-college-credit": ["PE omits Form PTC. Owners need the eligible amount paid.", "p4-mw-ne-ptc.txt"],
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

// These programs are published in the data inventory but do not price a return line.
export const deferredWorksheetCredits = {
  "ks-homestead-deferred": ["K-40H is a separate homeowner refund claim.", "p808-ks-k40h-2026.txt"],
  "ks-safesr-deferred": ["K-40PT is a separate senior homeowner refund claim.", "p808-ks-k40h-2026.txt"],
  "ks-svr-deferred": ["K-40SVR requires the base-year bill.", "p808-ks-k40h-2026.txt"],
  "mo-property-relief-deferred": ["The MO-PTC launch cases fail age or income.", "p808-mo-property-credit.txt"],
} as const;

export const creditCrossChecks: Record<string, readonly string[]> = {
  MI: ["mi-home-heating"],
};

// Signed app-minus-PE amounts explained by the publisher evidence. Apply only to these exact
// profile/tenure keys. The raw ledger still shows the full delta, and DC needs hand worksheets.
const jointCare = {
  finding: "dc-line21-rate",
  reason: "PE uses the expired 24.25% line 21 rate and a larger standard deduction. DC uses 32% and $30,000.",
  sources: ["p733-dc-ag-expiry.txt", "p4-sa-fix-dc-care.txt", "p4-sa-dc-notice.txt"],
  beforeRefund: 38.26 - 162.75,
  refund: 0,
};
export const oracleLimitations: Record<
  string,
  { finding: string; reason: string; sources: string[]; beforeRefund: number; refund: number }
> = {
  "DC/hoh-child-care/owner": {
    finding: "dc-elc-september",
    reason: "PE uses year-end age four. September qualification adds $1,225. The deduction and line 21 also differ.",
    sources: ["p4-sa-fix-dc-care-dates.txt", "p4-sa-fix-dc-care.txt", "p4-sa-dc-notice.txt"],
    beforeRefund: 30.26 - 93,
    refund: 1225,
  },
  "DC/mfj-child-care/owner": jointCare,
  "DC/mfj-child-care/renter": jointCare,
};

// State membership in PE 2.162.1's employee_state_payroll_tax, local_income_tax_before_refundable_credits
// and local_occupational_tax registries. Unrepresented localities cannot establish a statewide zero.
export const statePayroll = new Set("AK CA CO CT DE HI MA ME MN NJ NY OR PA RI VT WA".split(" "));
export const localIncome = new Set("CO DE IN KY MD MO NY OR PA".split(" "));
export const westHandStates = new Set("AZ CA CO HI ID MT NM OR UT".split(" "));
export const midwestHandStates = new Set("IL IN IA KS MI MN MO NE ND OH WI".split(" "));
export const regionalHandStates = new Set([...westHandStates, ...midwestHandStates]);
export const statewideHandStates = new Set(["CO", "IN", "MO", "OR"]);
export const handStates = new Set([..."AK FL NH NV SD TN TX WA WY".split(" "), ...regionalHandStates]);

// Check these PE payroll components against the hand worksheet too. Only the PE
// comparison contributes their dollars to the combined total.
export const payrollCrossChecks: Record<string, readonly string[]> = {
  CA: ["ca-state-disability"],
  CO: ["co-famli"],
  HI: ["hi-temporary-disability"],
  MN: ["mn-paid-leave"],
  OR: ["or-paid-family-medical-leave", "or-statewide-transit"],
};

// PE exposes family and medical leave together in MA. Elsewhere these payroll programs can be checked individually.
export const payrollPrograms: Record<string, Record<string, string>> = {
  NJ: {
    "nj-temporary-disability": "nj_employee_temporary_disability_insurance_contribution",
    "nj-family-leave": "nj_employee_family_leave_insurance_contribution",
    "nj-unemployment": "nj_employee_unemployment_insurance_contribution",
    "nj-workforce": "nj_employee_workforce_fund_contribution",
  },
  NY: {
    "ny-paid-family-leave": "ny_employee_paid_family_leave_contribution",
    "ny-disability": "ny_employee_disability_benefits_contribution",
  },
  OR: {
    "or-paid-family-medical-leave": "or_employee_paid_leave_contribution",
    "or-statewide-transit": "or_employee_statewide_transit_tax",
  },
  WA: {
    "wa-paid-family-medical-leave": "wa_employee_paid_leave_contribution",
    "wa-cares-long-term-care": "wa_employee_long_term_care_contribution",
  },
};

// Selected credit programs that PE exposes as individual variables in the capture.
export const creditPrograms: Record<string, Record<string, string>> = {
  MI: { "mi-home-heating": "mi_home_heating_credit" },
  MN: { "mn-renter-credit": "mn_renters_credit" },
  NJ: { "nj-anchor-prior-year-proxy": "nj_anchor" },
  OK: { "ok-sales-relief": "ok_stc" },
  VT: { "vt-renter-credit": "vt_renter_credit" },
  WA: { "wa-senior-property-exemption": "wa_senior_disabled_property_tax_exemption" },
  WI: { "wi-homestead": "wi_homestead_credit" },
  WV: { "wv-homestead-excess-property-tax-credit": "wv_homestead_excess_property_tax_credit" },
};

// The #736 integrator records a digest only after independent reproduction and
// sign-off in the linked review. State submissions and CLI flags cannot add pins.
export const reviewedCaptures: Readonly<Record<string, { digest: string; review: string }>> = {};
// The 870 original worksheet rows already have independent regional reproduction tests.
export const originalHandDigest = "9aaf8d47af3e79dae6a4c26ce12b340ddd284e542f2c01a06695e67132aca738";

export const statesDir = path.resolve(import.meta.dirname, "../../../tests/us/p736/states");
const text = z.string().trim().min(1);
const id = z.string().regex(/^[A-Z]{2}\/[a-z0-9-]+\/(owner|renter)$/);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const locator = z.strictObject({
  file: z.string().regex(/^[\w.-]+\.txt$/),
  line: text,
});
const estimate = z.strictObject({ estimated: z.literal(true), derivation: text, issue: z.int().positive() });
const findingSchema = z.strictObject({
  id,
  view: z.enum(["aligned", "statewide"]),
  finding: z.string().regex(/^[a-z0-9-]+$/),
  line: text,
  formula: z.string().regex(/^policyengine-us@2\.162\.1\/[^\s]+\.py#L\d+/),
  publisher: locator,
  calculation: text,
  // Absolute independently reconstructed line amounts. Never an app-minus-PE allowance.
  modeled: z.number(),
  replacement: z.string().regex(/^review-[a-z0-9-]+$/),
  review: z
    .string()
    .regex(
      /^https:\/\/github\.com\/yuorme\/tax-visualizer\/pull\/\d+#(?:issuecomment-|discussion_r|pullrequestreview-)\d+$/,
    ),
});
export type Finding = z.infer<typeof findingSchema>;
export const evidenceSchema = z.strictObject({
  year: taxYearSchema,
  state: z.string().regex(/^[A-Z]{2}$/),
  oracle: z.enum(["p736-policyengine", "supplement.csv"]),
  hand: z.enum(["p736-hand", "hand.csv"]),
  supplement: z.enum(["p736-west-policyengine", "p736-midwest-policyengine", "supplement.csv"]).optional(),
  model: z.literal("policyengine-us@2.162.1/core@3.39.0"),
  coverage: z.array(locator.extend({ fields: z.array(text).min(1), estimate: estimate.optional() })).min(1),
  facts: z
    .array(
      z.strictObject({ profile: text, claim: publicationCaseSchema, source: locator, estimate: estimate.optional() }),
    )
    .default([]),
  probes: z.array(z.strictObject({ id, calculation: text, signedUSD: z.number(), source: locator })).min(1),
  findings: z.array(findingSchema).default([]),
  digest: sha256,
});
export type Evidence = z.infer<typeof evidenceSchema>;

export function readEvidence(state: string, root = statesDir) {
  const code = jurisdictionSchema.parse(`US-${state}`);
  const directory = path.join(root, state);
  const evidence = evidenceSchema.parse(JSON.parse(fs.readFileSync(path.join(directory, "evidence.json"), "utf8")));
  assert.equal(evidence.state, state, "wrong state");
  for (const { claim } of evidence.facts) assert.equal(claim.jurisdiction, code, "wrong claim jurisdiction");
  const allowed = new Set(
    ["evidence.json", "worksheet.py", "state.test.ts", evidence.hand, evidence.oracle, evidence.supplement].filter(f =>
      f?.includes("."),
    ),
  );
  for (const name of fs.readdirSync(directory)) {
    if (name === "__pycache__") continue;
    assert.ok(allowed.has(name) && fs.lstatSync(path.join(directory, name)).isFile(), `orphan file ${name}`);
  }
  return evidence;
}

// Replace only the requested state's claims. Re-parse the whole launch fixture, including person IDs.
export function withFacts(launch: PublicationProfilesFile, evidence: Evidence) {
  const copy = structuredClone(launch);
  const code = jurisdictionSchema.parse(`US-${evidence.state}`);
  for (const p of copy.profiles) {
    const kept = p.caseFacts?.filter(f => f.jurisdiction !== code);
    if (kept?.length) p.caseFacts = kept;
    else delete p.caseFacts;
  }
  for (const { profile, claim } of evidence.facts) {
    const p = copy.profiles.find(p => p.id === profile);
    assert.ok(p && claim.jurisdiction === code, `unknown claim ${profile}`);
    p.caseFacts ??= [];
    p.caseFacts.push(claim);
  }
  for (const profile of copy.profiles) profile.caseFacts?.sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction));
  return publicationProfilesFileSchema.parse(copy);
}
