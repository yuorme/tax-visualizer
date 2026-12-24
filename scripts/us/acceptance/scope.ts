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
export const reviewedCaptures: Readonly<Record<string, { digest: string; review: string }>> = {
  AL: {
    digest: "6feb8e6e25569d15ae7ad1819624e15d61abb138831a37c5124c4f5e46c5d6f8",
    review: "https://github.com/yuorme/tax-visualizer/pull/1034#issuecomment-7883358963",
  },
  AR: {
    digest: "fe28b40732b9a667587e1a183222bff9a1e7857fffaaccbf3ff2ae0697e9def6",
    review: "https://github.com/yuorme/tax-visualizer/pull/969#issuecomment-7811417355",
  },
  AZ: {
    digest: "d744bb44b1f4f340af39c429539c18426a403f6ab2aeea21d314adeb48677d8d",
    review: "https://github.com/yuorme/tax-visualizer/pull/964#issuecomment-7796789113",
  },
  CT: {
    digest: "d89d0b915e23e3157fdd5e9d2c526489768dde8b17678a491c57b229829128a0",
    review: "https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937",
  },
  DE: {
    digest: "879fc4a9a141f25ef06280253b1feedeae44e231c5b7d916e71c27c61cbc2be9",
    review: "https://github.com/yuorme/tax-visualizer/pull/1001#issuecomment-7835776265",
  },
  GA: {
    digest: "bba0aa57b817ceed7a402a5b894816e4382ff1f611ceedeabd5243e0857d4c34",
    review: "https://github.com/yuorme/tax-visualizer/pull/964#issuecomment-7796789113",
  },
  KS: {
    digest: "b75c528bdfb75f00480cea2ba1a7fa5c5aee57386f0360d5d6c0e3001ab904c6",
    review: "https://github.com/yuorme/tax-visualizer/pull/1011#issuecomment-7847979862",
  },
  KY: {
    digest: "fb12fdb56c50ae3e98bfe957da73da85db9da5ba6e74a0d2bd5dfe60bbef216b",
    review: "https://github.com/yuorme/tax-visualizer/pull/1001#issuecomment-7835776265",
  },
  LA: {
    digest: "a07f4768b947ff2512a470676badf2a2850392bbe6cc8a5431282344dccd0bc3",
    review: "https://github.com/yuorme/tax-visualizer/pull/975#issuecomment-7813297125",
  },
  MA: {
    digest: "063c623a25fd1ce4480e1fbd6181054413bb1c7c36c69e9848721088fd496708",
    review: "https://github.com/yuorme/tax-visualizer/pull/950#issuecomment-7793638955",
  },
  MD: {
    digest: "4c9a9416386541ce5fc2480592f4e4229a48f684140e4f8e66533ed903bc5f08",
    review: "https://github.com/yuorme/tax-visualizer/pull/1005#issuecomment-7837213851",
  },
  ME: {
    digest: "5587d6d7e2869e27eff19591969e3010c9b39238884ded88dd4c1e3285f62708",
    review: "https://github.com/yuorme/tax-visualizer/pull/1033#issuecomment-7884174371",
  },
  MI: {
    digest: "bc7cefcb952a6cb6321494a6f45fa9633ed49b41eb289990e6bc6c21a067f826",
    review: "https://github.com/yuorme/tax-visualizer/pull/968#issuecomment-7811251157",
  },
  MN: {
    digest: "982a053e99795137fcc4cc6721d4e6e3540a416dd1f0e8edbe956d24549d34ab",
    review: "https://github.com/yuorme/tax-visualizer/pull/968#issuecomment-7811251157",
  },
  MS: {
    digest: "899321a5d00547256e947d6bd24cac587082cf7bfe9c3833219147369c7b2cce",
    review: "https://github.com/yuorme/tax-visualizer/pull/975#issuecomment-7813297125",
  },
  NC: {
    digest: "d297ab7453bb9b71bf83d4bb879c26815ae7347acfb6a1891cdc75a02b5c6998",
    review: "https://github.com/yuorme/tax-visualizer/pull/927#issuecomment-7787874773",
  },
  NE: {
    digest: "e3ed16e85579e355dc3450cfcbd7cbe7966fdc434082cc05f11f1561c4c42de1",
    review: "https://github.com/yuorme/tax-visualizer/pull/981#issuecomment-7815006185",
  },
  NH: {
    digest: "644e2ce6b87f62a53a77a1e75f2e46b14b892e71ad3583cb6ef49156148806e9",
    review: "https://github.com/yuorme/tax-visualizer/pull/1083#issuecomment-7924720291",
  },
  NJ: {
    digest: "193f32bbfdd1f1e77c1ad0c120adafeefa4368d787bb65b30c9061bf1446caea",
    review: "https://github.com/yuorme/tax-visualizer/pull/970#issuecomment-7812682067",
  },
  NM: {
    digest: "f2a347a50a0a4254ca5c7e413dd965d808cde22c45b9b4e5aa67cbe478e90bd3",
    review: "https://github.com/yuorme/tax-visualizer/issues/736#issuecomment-7937388139",
  },
  NY: {
    digest: "bb358febf3575d393dcf08a7f2585a259aecfe72edb5724f913672ff4458fef5",
    review: "https://github.com/yuorme/tax-visualizer/pull/1009#issuecomment-7839368286",
  },
  OH: {
    digest: "942fc87b0fe4ddeef3e99a529d5ebadcc5951753de91ca3b4a36fe4f3456ad3b",
    review: "https://github.com/yuorme/tax-visualizer/pull/1148#issuecomment-8013592433",
  },
  OK: {
    digest: "da85221efbe6dad49dd38e0fc2dee6144fd1e01f8f432beafce2d8b0dc1263e1",
    review: "https://github.com/yuorme/tax-visualizer/pull/1089#issuecomment-7933290333",
  },
  OR: {
    digest: "da79f624102695df19a5e48854fc84b7b772b57af48bf34914715c621461ba8d",
    review: "https://github.com/yuorme/tax-visualizer/pull/1125#issuecomment-8008955008",
  },
  PA: {
    digest: "609c7f696607193635d30e3c20a82a0a72523fc6fe032d59efdfdd2e739a7bb3",
    review: "https://github.com/yuorme/tax-visualizer/issues/909#issuecomment-7932056471",
  },
  RI: {
    digest: "a10196c3925f027485b73e2caf715a358c0f8e8310e9ec804f3c439737b2276d",
    review: "https://github.com/yuorme/tax-visualizer/pull/950#issuecomment-7793638955",
  },
  SC: {
    digest: "58d6f6ad26cf219520ddf6752e6c970ca8ff5a6fd41946ee3d90721af0ba14d8",
    review: "https://github.com/yuorme/tax-visualizer/pull/927#issuecomment-7787874773",
  },
  VA: {
    digest: "f02ea16b81ad7e3d4dfcb66a5c591168cb263a8be02c4b861f8310a4c9811497",
    review: "https://github.com/yuorme/tax-visualizer/pull/953#issuecomment-7793818840",
  },
  VT: {
    digest: "03b4f82a650dbb110392d2a982dc60ec60c9dd1f52b9e6a3155d2762ecd33f20",
    review: "https://github.com/yuorme/tax-visualizer/pull/1000#issuecomment-7835771053",
  },
  WI: {
    digest: "72cdf462e0c5474f1ab8e3b26ad0ba62271c3046b7df9743e35016113d558205",
    review: "https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937",
  },
  WV: {
    digest: "a20f4d504968c6417a8cebbba581cb47611d059379668b8a344c57e9b62a4792",
    review: "https://github.com/yuorme/tax-visualizer/pull/1004#issuecomment-7839420357",
  },
};
// The 870 original worksheet rows already have independent regional reproduction tests.
export const originalHandDigest = "7cdffdd0d2cee05f932b4baade97357b6ecf87ce8226a78ecdd2ff288e709171";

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
