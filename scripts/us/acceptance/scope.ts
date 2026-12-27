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
  CO: {
    digest: "ba45b6ae511884799e0e6ee28b00260950a44f404a8e5ffaef70a8501932e8cf",
    review: "https://github.com/yuorme/tax-visualizer/pull/1209#issuecomment-8059811460",
  },
  CT: {
    digest: "2d65863fa983935a21f835b6768e02c7ed8a0d1ead80bf5bd0fe1d6179d25928",
    review: "https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937",
  },
  DE: {
    digest: "cea09d40f94c5edc6e6110fbceed010ab35847d98bf26f1c269cb70709cfdf79",
    review: "https://github.com/yuorme/tax-visualizer/pull/1001#issuecomment-7835776265",
  },
  GA: {
    digest: "bba0aa57b817ceed7a402a5b894816e4382ff1f611ceedeabd5243e0857d4c34",
    review: "https://github.com/yuorme/tax-visualizer/pull/964#issuecomment-7796789113",
  },
  KS: {
    digest: "d6f1f5433dad27f740c0a7692c99735199cde98f4b6af9eba83e20fe2a0b63ff",
    review: "https://github.com/yuorme/tax-visualizer/pull/1011#issuecomment-7847979862",
  },
  KY: {
    digest: "e148e40f60fdcd3a93f75d9349044573908ce45c5ee35059be4feb61ce90540a",
    review: "https://github.com/yuorme/tax-visualizer/pull/1188#issuecomment-8046561391",
  },
  LA: {
    digest: "ead256e7e561b720eee580d0885212f60ca91b136e2ae8ac2f1720c7254f93dc",
    review: "https://github.com/yuorme/tax-visualizer/pull/975#issuecomment-7813297125",
  },
  MA: {
    digest: "b85c636a76f8feb62b54ff12607ec5e318952de4d19740179d5b181c34511930",
    review: "https://github.com/yuorme/tax-visualizer/pull/950#issuecomment-7793638955",
  },
  MD: {
    digest: "1f750fc5bc5805337b6552d3e42f4a4417aeaf39db78b0f0fce9f79c61b2697d",
    // Earlier reviews https://github.com/yuorme/tax-visualizer/pull/1186#issuecomment-8043353449
    // https://github.com/yuorme/tax-visualizer/pull/1186#issuecomment-8043076941
    review: "https://github.com/yuorme/tax-visualizer/pull/1265#issuecomment-8124643328",
  },
  ME: {
    digest: "3acc3c741342e68736d53fb88ecb55e3eb22defd509043c89ee133fa9213b9e4",
    review: "https://github.com/yuorme/tax-visualizer/pull/1033#issuecomment-7884174371",
  },
  MI: {
    digest: "ce8e539d4b9362ac3ee9c4fa6f672af9756c5c4b83c1d1ea657ee9963502a9ac",
    review: "https://github.com/yuorme/tax-visualizer/pull/968#issuecomment-7811251157",
  },
  MN: {
    digest: "5ca338702f500892947a32f0a5211646ca6c0af30118fc2994fe1b3e6c480b81",
    review: "https://github.com/yuorme/tax-visualizer/pull/968#issuecomment-7811251157",
  },
  MS: {
    digest: "899321a5d00547256e947d6bd24cac587082cf7bfe9c3833219147369c7b2cce",
    review: "https://github.com/yuorme/tax-visualizer/pull/975#issuecomment-7813297125",
  },
  NC: {
    digest: "86fcf31538901be001454b8451a59a804ad684cde5a4b0122d7701a519809345",
    review: "https://github.com/yuorme/tax-visualizer/pull/1246#issuecomment-8095967370",
  },
  NE: {
    digest: "9472dc1db44b89da40d8aeb47490102f2e6bb3487f4e35366bd813579a9f9a1c",
    review: "https://github.com/yuorme/tax-visualizer/pull/981#issuecomment-7815006185",
  },
  NH: {
    digest: "644e2ce6b87f62a53a77a1e75f2e46b14b892e71ad3583cb6ef49156148806e9",
    review: "https://github.com/yuorme/tax-visualizer/pull/1083#issuecomment-7924720291",
  },
  NJ: {
    digest: "d97254a465edbce64645cf591948cf669a1b8acb16f676ab9a956d023d782852",
    review: "https://github.com/yuorme/tax-visualizer/pull/970#issuecomment-7812682067",
  },
  NM: {
    digest: "fb988ddb03dad53c283ed90d852692350c80216d4b6ea070083c0ec03a2d5c3e",
    review: "https://github.com/yuorme/tax-visualizer/issues/736#issuecomment-7937388139",
  },
  NY: {
    digest: "4df03fa26a6705b2fd49cd12ac648a65bc517a9e23c0efce0c2144f705572ef0",
    review: "https://github.com/yuorme/tax-visualizer/pull/1191#issuecomment-8047002652",
  },
  OH: {
    digest: "942fc87b0fe4ddeef3e99a529d5ebadcc5951753de91ca3b4a36fe4f3456ad3b",
    review: "https://github.com/yuorme/tax-visualizer/pull/1148#issuecomment-8013592433",
  },
  OK: {
    digest: "31299ecabc41d9abe244e607bf334abe86b1f67d64498b440b11cdf4813d7964",
    review: "https://github.com/yuorme/tax-visualizer/pull/1089#issuecomment-7933290333",
  },
  OR: {
    digest: "f5661e4babb63b77723e936730758975848cda0403683bbaadf89f2e8272f54a",
    review: "https://github.com/yuorme/tax-visualizer/pull/1215#issuecomment-8070904143",
  },
  PA: {
    digest: "037febfb553b58bf0ea8d26efb873cd8890d24ccc1268cc8712038287ad3e108",
    review: "https://github.com/yuorme/tax-visualizer/issues/909#issuecomment-7932056471",
  },
  RI: {
    digest: "442ce16d400bb99de74f718351076bbfa7d9892054bde15f1fa413c670c2acbc",
    review: "https://github.com/yuorme/tax-visualizer/pull/1246#issuecomment-8095967370",
  },
  SC: {
    digest: "8d52d231895f8695099a24adb1218d00d4ad262710e56ed23ebd6d4c8efd0039",
    review: "https://github.com/yuorme/tax-visualizer/pull/1246#issuecomment-8095967370",
  },
  VA: {
    digest: "cce6239ee9bbab16c8508f9948515d0549be787bfe63f2d07b4ad3644bd8aaef",
    review: "https://github.com/yuorme/tax-visualizer/pull/953#issuecomment-7793818840",
  },
  VT: {
    digest: "2e45dcbc2605df4869d31cd11b3f0208ccff960b2e7db0c714df398440577ad3",
    review: "https://github.com/yuorme/tax-visualizer/pull/1000#issuecomment-7835771053",
  },
  WI: {
    digest: "54d41b1626c6c6aa6ecac16b8eb2478d5eed441ea1b5d4a274c812312bb4944e",
    review: "https://github.com/yuorme/tax-visualizer/pull/997#issuecomment-7834477937",
  },
  WV: {
    digest: "379a56a398784d5c6f72111243340d9f570c9852578360387c47d019d73ab7a5",
    review: "https://github.com/yuorme/tax-visualizer/pull/1004#issuecomment-7839420357",
  },
};
// The 870 original worksheet rows already have independent regional reproduction tests.
export const originalHandDigest = "37fb0f8f9d94980ad1f37c8d89bf5832c4ec54d795198d36943ba32e03293054";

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
