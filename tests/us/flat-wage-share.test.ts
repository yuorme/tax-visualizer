// Guard against local income and state employee payroll taxes flattened into one constant percentage of gross wages
// across all incomes and filing statuses (#1193).
//
// Coverage limits — what this test CANNOT catch:
// 1. A local or state payroll tax that is missing altogether and not yet tracked in the statutory positive-line lists
//    below (always $0 at every wage and filing status). Before #1187 added Metro SHS and Multnomah County Preschool
//    for All, Oregon's county-income line was $0 across all 21 cases, indistinguishable from a state with no county
//    income tax without an independent statutory positive-line list.
// 2. A line whose share varies with wages (e.g. from default §125 health premiums or a wage cap) yet uses a wrong rate,
//    wrong cap, or wrong credit.
// 3. Non-wage income (pensions, Social Security), dependents, itemization, or age-based local rules outside these
//    working-age wage-only scenarios.
// 4. A bracket, cap, or minimum that triggers only below $15,000 or above $1,000,000; every entry in
//    data/us/2026/flat-wage-lines.json must therefore be verified directly against official publications and cached
//    statutes/rules.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { z } from "zod";
import flatWageLinesRaw from "../../data/us/2026/flat-wage-lines.json" with { type: "json" };
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../src/us/contracts/household.ts";
import type { TaxLine } from "../../src/us/contracts/stages.ts";
import type { UsYearData } from "../../src/us/data/schema.ts";
import { calculateHousehold } from "../../src/us/engine/household.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const WAGES = [15_000, 30_000, 75_000, 150_000, 300_000, 500_000, 1_000_000] as const;

// Calculation-precision tolerance for unrounded tax lines (handles IEEE-754 rounding on up to $1M wages while
// rejecting any real cap, exemption or bracket difference). Half-cent intervals are used only for taxes that
// themselves round amounts to cents.
const CALC_ABS_TOLERANCE = 1e-9;
const CALC_REL_TOLERANCE = 1e-12;
const EXACT_CENT_EPSILON = 1e-9;

type LineCategory = "local-income" | "employee-payroll";

interface Profile {
  name: string;
  status: "single" | "married-filing-jointly";
  split: (wages: number) => readonly number[];
}

const PROFILES: readonly Profile[] = [
  { name: "single", status: "single", split: w => [w] },
  { name: "joint-one", status: "married-filing-jointly", split: w => [w, 0] },
  { name: "joint-two", status: "married-filing-jointly", split: w => [w / 2, w / 2] },
];

const ALL_SCENARIO_KEYS: readonly string[] = PROFILES.flatMap(profile =>
  WAGES.map(wage => scenarioKey(profile.name, wage)),
);

const flatLineEntrySchema = z.object({
  jurisdiction: z.string().regex(/^US-[A-Z]{2}$/),
  category: z.enum(["local-income", "employee-payroll"]),
  lineId: z.string().min(1),
  roundsToCents: z.boolean().optional(),
  source: z.object({
    publisher: z.string().min(1),
    title: z.string().min(1),
    url: z.string().url(),
    supplementaryUrls: z.array(z.string().url()).min(1).optional(),
    cachedSources: z.array(z.string().min(1)).min(1),
  }),
  reason: z.string().min(1),
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const flatWageLinesSchema = z.object({
  year: z.literal(2026),
  description: z.string().min(1),
  lines: z.array(flatLineEntrySchema),
});

type FlatLineEntry = z.infer<typeof flatLineEntrySchema>;

interface OpenFinding {
  jurisdiction: string;
  category: LineCategory;
  lineId: string;
  issue: number;
  roundsToCents?: boolean;
  summary: string;
}

// Lines currently staying a flat share of gross wages that are NOT verified flat on official pages.
// Keeping them here (outside data/us/2026/flat-wage-lines.json) keeps CI green without calling them flat,
// and makes the test fail as soon as a fix lands so the entry is removed.
const OPEN_FINDINGS: readonly OpenFinding[] = [
  {
    jurisdiction: "US-AL",
    category: "local-income",
    lineId: "city-income",
    issue: 1006,
    summary:
      "Unverified §125/401(k) wage bases in Tuskegee and remaining survey cities (#1006: +$8.36 adverse bound on joint traditional edits, +$10.25 reopening Opelika, +$2.82 minimum Birmingham §125 overstatement; single adverse +$2.98, +$3.79 reopening Opelika) and #1024 statewide weighting uncertainty (proposed 31-city numerator 558,581.2 vs 557,661 adds +$0.18 on $100k edits, +$0.61 on launch profiles, +$1.06 at $600k golden, +$1.77 city / +$1.77 single or +$0.77 joint-two net at $1M; +$3.10 city at $1M without Goodwater's $150 cap).",
  },
  {
    jurisdiction: "US-AL",
    category: "local-income",
    lineId: "county-income",
    issue: 1024,
    summary:
      "Macon County 1% occupational tax (Ala. Code §§ 45-44-244.30(4), 45-44-244.31) includes pre-tax deductions; open under #1024 for weighting uncertainty (8,308 nonoverlapping residents vs 18,132 total, with unknown post-June 2019 annexation counts across Tuskegee, Shorter and Macon's part of Notasulga — 9,824 residents — and resident-vs-worker proxy; full stacking is an extreme upper bound of +$1.42 at $75k, +$1.89 at $100k, +$11.35 at $600k, and +$18.92 county / +$17.92 full annual at $1M).",
  },
  {
    jurisdiction: "US-CO",
    category: "local-income",
    lineId: "city-income",
    issue: 1202,
    summary:
      "Fixed monthly per-worker occupational privilege fees (Denver $5.75, Glendale $5, Greenwood Village $2, Sheridan $3) are converted to a $75,000 benchmark percentage (+$106.57 at $1M single, -$15.46 at $15k joint two earners).",
  },
  {
    jurisdiction: "US-DE",
    category: "local-income",
    lineId: "city-income",
    issue: 1183,
    summary:
      "Wilmington 1.25% wage tax excludes federally excluded §125 health premiums (+$6.48 at default family premium, +$20.81 at $24k premiums).",
  },
  {
    jurisdiction: "US-OR",
    category: "local-income",
    lineId: "city-income",
    issue: 1203,
    summary:
      "Portland Arts Tax ($50 single / $100 joint fixed dollar tax with $20k/$40k OR taxable income exemption) and Eugene Community Safety Payroll Tax (0.44% after pretax deductions, exempt at/below minimum wage) are collapsed into one $75,000 percentage (full annual differences shown minus corrected: +$14.69 at $300k single, +$83.19 at $1M single, +$77.22 at $1M joint).",
  },
];

// Statutory 2026 local-income and state employee-payroll coverage for working-age wage-only households.
// Derived from state/local law (not read back from engine output) so an added zero floor, a dropped tax,
// or an unexpected positive line fails immediately.
const POSITIVE_COUNTY_JURISDICTIONS = new Set(["US-AL", "US-IA", "US-IN", "US-KY", "US-MD", "US-OH", "US-OR"]);
const POSITIVE_CITY_JURISDICTIONS = new Set([
  "US-AL",
  "US-CO",
  "US-DE",
  "US-IA",
  "US-KY",
  "US-MD",
  "US-MI",
  "US-MO",
  "US-NY",
  "US-OH",
  "US-OR",
  "US-PA",
  "US-WV",
]);
const POSITIVE_PAYROLL_LINES = new Set([
  "US-AK|employee-payroll|ak-unemployment-employee",
  "US-CA|employee-payroll|ca-state-disability",
  "US-CO|employee-payroll|co-famli",
  "US-CT|employee-payroll|ct-paid-leave",
  "US-DE|employee-payroll|de-full-coverage-state-plan",
  "US-HI|employee-payroll|hi-temporary-disability",
  "US-MA|employee-payroll|ma-pfml-family",
  "US-MA|employee-payroll|ma-pfml-medical",
  "US-ME|employee-payroll|me-pfml",
  "US-MN|employee-payroll|mn-paid-leave",
  "US-NJ|employee-payroll|nj-family-leave",
  "US-NJ|employee-payroll|nj-temporary-disability",
  "US-NJ|employee-payroll|nj-unemployment",
  "US-NJ|employee-payroll|nj-workforce",
  "US-NM|employee-payroll|nm-workers-compensation-assessment",
  "US-NY|employee-payroll|ny-disability",
  "US-NY|employee-payroll|ny-paid-family-leave",
  "US-OR|employee-payroll|or-paid-family-medical-leave",
  "US-OR|employee-payroll|or-statewide-transit",
  "US-OR|employee-payroll|or-workers-benefit-fund",
  "US-PA|employee-payroll|pa-employee-unemployment",
  "US-RI|employee-payroll|ri-tdi-tci",
  "US-VT|employee-payroll|vt-child-care-contribution",
  "US-WA|employee-payroll|wa-cares-long-term-care",
  "US-WA|employee-payroll|wa-paid-family-medical-leave",
  "US-WA|employee-payroll|wa-workers-compensation-employee",
]);

const LOW_INCOME_STANDARD_DEDUCTION_ZEROS = [
  "single@15000",
  "joint-one@15000",
  "joint-one@30000",
  "joint-two@15000",
  "joint-two@30000",
] as const;

// Positive lines whose governing 2026 statutes produce $0 tax on specific low-income scenarios in this grid:
// - IA school/EMS surtaxes: surtax on IA 1040 line 18 ($0 at/below 2026 $16,100 single / $32,200 joint standard deduction).
// - MD county/city taxes: MD poverty-level credit (Worksheet 19C) + standard deduction & exemptions ($0 at $15k single, $15k-$30k joint).
// - NY city tax (NYC + Yonkers): NYC standard deduction is $8,000 single / $16,050 joint ($0 at $15k joint).
// - OR county tax (Metro SHS + Multnomah PFA): taxable income thresholds $125,000 single / $200,000 joint.
const EXPECTED_PARTIAL_ZEROS: ReadonlyMap<string, readonly string[]> = new Map<string, readonly string[]>([
  ["US-IA|local-income|city-income", LOW_INCOME_STANDARD_DEDUCTION_ZEROS],
  ["US-IA|local-income|county-income", LOW_INCOME_STANDARD_DEDUCTION_ZEROS],
  ["US-MD|local-income|city-income", LOW_INCOME_STANDARD_DEDUCTION_ZEROS],
  ["US-MD|local-income|county-income", LOW_INCOME_STANDARD_DEDUCTION_ZEROS],
  ["US-NY|local-income|city-income", ["joint-one@15000", "joint-two@15000"]],
  [
    "US-OR|local-income|county-income",
    [
      "single@15000",
      "single@30000",
      "single@75000",
      "joint-one@15000",
      "joint-one@30000",
      "joint-one@75000",
      "joint-one@150000",
      "joint-two@15000",
      "joint-two@30000",
      "joint-two@75000",
      "joint-two@150000",
    ],
  ],
]);

function scenarioKey(profileName: string, wage: number): string {
  return `${profileName}@${wage}`;
}

function lineKey(jurisdiction: string, category: LineCategory, lineId: string): string {
  return `${jurisdiction}|${category}|${lineId}`;
}

function formatShare(share: number): string {
  return `${(share * 100).toFixed(5)}%`;
}

function formatShareRange(minShare: number, maxShare: number): string {
  const lo = formatShare(minShare);
  const hi = formatShare(maxShare);
  if (lo !== hi) return `${lo} to ${hi}`;
  return `${(minShare * 100).toFixed(8)}% to ${(maxShare * 100).toFixed(8)}%`;
}

function defaultExpectedZeroCases(jurisdiction: string, category: LineCategory, lineId: string): readonly string[] {
  const key = lineKey(jurisdiction, category, lineId);
  const partial = EXPECTED_PARTIAL_ZEROS.get(key);
  if (partial) return partial;
  if (category === "local-income") {
    if (lineId === "county-income") return POSITIVE_COUNTY_JURISDICTIONS.has(jurisdiction) ? [] : ALL_SCENARIO_KEYS;
    if (lineId === "city-income") return POSITIVE_CITY_JURISDICTIONS.has(jurisdiction) ? [] : ALL_SCENARIO_KEYS;
  }
  if (category === "employee-payroll") {
    return POSITIVE_PAYROLL_LINES.has(key) ? [] : ALL_SCENARIO_KEYS;
  }
  return ALL_SCENARIO_KEYS;
}

function buildScenario(profile: Profile, wages: number): UsScenario {
  const scenario = defaultUsScenario();
  scenario.tenure = "renter";
  // Populate non-local launch defaults (no disability/survivor/prior-rent claims) so every jurisdiction emits its
  // local-income and employee-payroll lines while leaving all local income tax answers blank. Six DC joint renter
  // returns (joint-one and joint-two at $15,000, $30,000, and $75,000) still leave income-election incomplete for
  // Schedule H rent allocation (#928), while DC's target local and payroll lines remain present.
  scenario.seniorResidence = "launch-2026";
  scenario.housingSubsidyStatus = "unsubsidized";
  scenario.filingUnit.filingStatus = profile.status;
  scenario.filingUnit.okOtherReceipts = 0;
  scenario.filingUnit.okSalesClaim = "ordinary";
  scenario.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  scenario.filingUnit.adults = profile.split(wages).map((grossAnnualWages, index) => ({
    id: `adult-${index + 1}`,
    age: 35,
    eligibleSsn: true,
    grossAnnualWages,
  }));
  return scenario;
}

interface ExpectedLine {
  jurisdiction: string;
  category: LineCategory;
  lineId: string;
}

function expectedLinesForYear(data: UsYearData): ExpectedLine[] {
  const lines: ExpectedLine[] = [];
  for (const j of data.jurisdictions) {
    lines.push(
      { jurisdiction: j.jurisdiction, category: "local-income", lineId: "county-income" },
      { jurisdiction: j.jurisdiction, category: "local-income", lineId: "city-income" },
    );
    if (j.employeePayroll.status === "available") {
      const ids = new Set(j.employeePayroll.programs.map(p => p.id));
      for (const id of ids) {
        lines.push({ jurisdiction: j.jurisdiction, category: "employee-payroll", lineId: id });
      }
    } else {
      lines.push({ jurisdiction: j.jurisdiction, category: "employee-payroll", lineId: "employee-payroll" });
    }
  }
  return lines;
}

interface Observation {
  profile: string;
  wage: number;
  status: string;
  amount: number;
  reason?: string;
}

interface FitResult {
  fits: boolean;
  share: number;
}

function isExactCent(amount: number): boolean {
  return Math.abs(amount * 100 - Math.round(amount * 100)) <= EXACT_CENT_EPSILON;
}

/** Fit an unrounded constant share r at calculation precision: |amount_i - r * wage_i| <= tol_i. */
function constantRateFitUnrounded(observations: readonly Observation[]): FitResult {
  if (observations.length === 0) return { fits: false, share: 0 };
  let low = -Infinity;
  let high = Infinity;
  for (const obs of observations) {
    const tol = Math.max(CALC_ABS_TOLERANCE, Math.abs(obs.amount) * CALC_REL_TOLERANCE);
    const lo = (obs.amount - tol) / obs.wage;
    const hi = (obs.amount + tol) / obs.wage;
    if (lo > low) low = lo;
    if (hi < high) high = hi;
  }
  return { fits: low <= high, share: (low + high) / 2 };
}

/**
 * Fit a cent-rounded constant share r using exact rational half-cent intervals:
 * a single rounded rate r requires a_i - 0.005 <= r * w_i <= a_i + 0.005 with strict intersection
 * (low < high) so two different cent amounts at the same wage (e.g. $5,799.99 vs $5,800.00 at $1M)
 * or a $2 exemption ($86.99 at $15k vs $5,799.99 at $1M) cannot both fit one constant rate.
 */
function constantRateFitCentRounded(observations: readonly Observation[]): FitResult {
  if (observations.length === 0 || !observations.every(obs => isExactCent(obs.amount))) {
    return { fits: false, share: 0 };
  }
  let lowNum = -1n;
  let lowDen = 1n;
  let highNum = 1n;
  let highDen = 0n; // +Infinity sentinel (den === 0n)
  let hasLow = false;
  for (const obs of observations) {
    const cents = BigInt(Math.round(obs.amount * 100));
    const wageCents = BigInt(Math.round(obs.wage * 100));
    const den = 2n * wageCents;
    const loNum = 2n * cents - 1n;
    const hiNum = 2n * cents + 1n;
    if (!hasLow || loNum * lowDen > lowNum * den) {
      lowNum = loNum;
      lowDen = den;
      hasLow = true;
    }
    if (highDen === 0n || hiNum * highDen < highNum * den) {
      highNum = hiNum;
      highDen = den;
    }
  }
  const fits = hasLow && highDen > 0n && lowNum * highDen < highNum * lowDen;
  const share = hasLow && highDen > 0n ? (Number(lowNum) / Number(lowDen) + Number(highNum) / Number(highDen)) / 2 : 0;
  return { fits, share };
}

interface LineSummary {
  jurisdiction: string;
  category: LineCategory;
  lineId: string;
  observations: Observation[];
  missingSlots: string[];
  duplicateSlots: string[];
  zeroSlots: string[];
  allZero: boolean;
  missingCount: number;
  positiveCount: number;
  /** Flat across all 21 observations at calculation precision (unrounded). */
  flatEverywhereUnrounded: boolean;
  /** Flat across all 21 observations using strict half-cent intervals (cent-rounded taxes only). */
  flatEverywhereCentRounded: boolean;
  /** Flat across all positive observations (at least two distinct wages), unrounded or cent-rounded. */
  flatAcrossPositive: boolean;
  share: number;
  minShare: number;
  maxShare: number;
}

function summarizeLine(
  jurisdiction: string,
  category: LineCategory,
  lineId: string,
  observations: Observation[],
  missingSlots: string[],
  duplicateSlots: string[],
): LineSummary {
  const completeGrid =
    missingSlots.length === 0 && duplicateSlots.length === 0 && observations.length === ALL_SCENARIO_KEYS.length;
  const missingCount = observations.filter(obs => obs.status === "missing").length;
  const positive = observations.filter(obs => obs.amount > 0);
  const zeroSlots = observations
    .filter(obs => obs.status !== "missing" && obs.amount === 0)
    .map(obs => scenarioKey(obs.profile, obs.wage))
    .sort();
  const allZero = positive.length === 0;
  const shares = observations.map(obs => obs.amount / obs.wage);
  const minShare = shares.length ? Math.min(...shares) : 0;
  const maxShare = shares.length ? Math.max(...shares) : 0;
  const unroundedAll = constantRateFitUnrounded(observations);
  const centAll = constantRateFitCentRounded(observations);
  const unroundedPos = constantRateFitUnrounded(positive);
  const centPos = constantRateFitCentRounded(positive);
  const distinctPositiveWages = new Set(positive.map(obs => obs.wage)).size;
  const allPositive = completeGrid && missingCount === 0 && positive.length === ALL_SCENARIO_KEYS.length;
  const flatEverywhereUnrounded = allPositive && unroundedAll.fits;
  const flatEverywhereCentRounded = allPositive && centAll.fits;
  const flatAcrossPositive =
    completeGrid && missingCount === 0 && distinctPositiveWages >= 2 && (unroundedPos.fits || centPos.fits);
  const share = flatEverywhereUnrounded
    ? unroundedAll.share
    : flatEverywhereCentRounded
      ? centAll.share
      : unroundedPos.fits
        ? unroundedPos.share
        : centPos.fits
          ? centPos.share
          : shares.length
            ? shares.reduce((sum, s) => sum + s, 0) / shares.length
            : 0;
  return {
    jurisdiction,
    category,
    lineId,
    observations,
    missingSlots,
    duplicateSlots,
    zeroSlots,
    allZero,
    missingCount,
    positiveCount: positive.length,
    flatEverywhereUnrounded,
    flatEverywhereCentRounded,
    flatAcrossPositive,
    share,
    minShare,
    maxShare,
  };
}

export interface AuditOptions {
  calculate?: typeof calculateHousehold;
  expectedZeroCases?: (jurisdiction: string, category: LineCategory, lineId: string) => readonly string[];
}

export function auditFlatWageShares(
  data: UsYearData,
  flatList: readonly FlatLineEntry[],
  openFindings: readonly OpenFinding[],
  options: AuditOptions = {},
): { summaries: Map<string, LineSummary>; violations: string[] } {
  const calculate = options.calculate ?? calculateHousehold;
  const expectedZeroCases = options.expectedZeroCases ?? defaultExpectedZeroCases;
  const expectedJurisdictions = new Set(data.jurisdictions.map(j => j.jurisdiction));
  const expectedLines = expectedLinesForYear(data);
  const expectedLineMap = new Map<string, ExpectedLine>();
  const violations: string[] = [];

  for (const line of expectedLines) {
    const key = lineKey(line.jurisdiction, line.category, line.lineId);
    expectedLineMap.set(key, line);
  }

  const observed = new Map<
    string,
    {
      jurisdiction: string;
      category: LineCategory;
      lineId: string;
      obs: Observation[];
      slotCounts: Map<string, number>;
    }
  >();
  for (const [key, line] of expectedLineMap) {
    observed.set(key, { ...line, obs: [], slotCounts: new Map() });
  }

  const unexpectedLineKeys = new Set<string>();
  for (const profile of PROFILES) {
    for (const wage of WAGES) {
      const slot = scenarioKey(profile.name, wage);
      const result = calculate(buildScenario(profile, wage), data);
      const seenJurisdictions = new Map<string, number>();
      for (const column of result.results) {
        seenJurisdictions.set(column.jurisdiction, (seenJurisdictions.get(column.jurisdiction) ?? 0) + 1);
        if (!expectedJurisdictions.has(column.jurisdiction)) {
          violations.push(`Unexpected jurisdiction in ${slot}: ${column.jurisdiction}`);
        }
        for (const line of column.tax.lines) {
          if (line.category !== "local-income" && line.category !== "employee-payroll") continue;
          if (line.jurisdiction === "US") continue;
          const key = lineKey(column.jurisdiction, line.category, line.id);
          let entry = observed.get(key);
          if (!entry) {
            unexpectedLineKeys.add(key);
            entry = {
              jurisdiction: column.jurisdiction,
              category: line.category,
              lineId: line.id,
              obs: [],
              slotCounts: new Map(),
            };
            observed.set(key, entry);
          }
          entry.slotCounts.set(slot, (entry.slotCounts.get(slot) ?? 0) + 1);
          entry.obs.push({
            profile: profile.name,
            wage,
            status: line.status,
            amount: line.amount ?? 0,
            reason: "reason" in line ? line.reason : undefined,
          });
        }
      }
      for (const j of expectedJurisdictions) {
        const count = seenJurisdictions.get(j) ?? 0;
        if (count === 0) violations.push(`Missing jurisdiction result in ${slot}: ${j}`);
        else if (count > 1) violations.push(`Duplicate jurisdiction result in ${slot}: ${j} (${count} times)`);
      }
    }
  }

  for (const key of [...unexpectedLineKeys].sort()) {
    const entry = observed.get(key);
    assert.ok(entry);
    violations.push(
      `Unexpected tax line not derived from data: ${entry.jurisdiction} ${entry.category}/${entry.lineId}`,
    );
  }

  const summaries = new Map<string, LineSummary>();
  for (const [key, entry] of observed) {
    const missingSlots: string[] = [];
    const duplicateSlots: string[] = [];
    for (const slot of ALL_SCENARIO_KEYS) {
      const count = entry.slotCounts.get(slot) ?? 0;
      if (count === 0) missingSlots.push(slot);
      else if (count > 1) duplicateSlots.push(`${slot} (${count}x)`);
    }
    summaries.set(
      key,
      summarizeLine(entry.jurisdiction, entry.category, entry.lineId, entry.obs, missingSlots, duplicateSlots),
    );
  }

  const flatMap = new Map<string, FlatLineEntry>();
  for (const entry of flatList) {
    const key = lineKey(entry.jurisdiction, entry.category, entry.lineId);
    if (flatMap.has(key))
      violations.push(`Duplicate flat-line entry: ${entry.jurisdiction} ${entry.category}/${entry.lineId}`);
    flatMap.set(key, entry);
  }
  const openMap = new Map<string, OpenFinding>();
  for (const finding of openFindings) {
    const key = lineKey(finding.jurisdiction, finding.category, finding.lineId);
    if (openMap.has(key))
      violations.push(`Duplicate open-finding entry: ${finding.jurisdiction} ${finding.category}/${finding.lineId}`);
    if (flatMap.has(key)) {
      violations.push(
        `Entry listed as both truly flat and open finding (#${finding.issue}): ${finding.jurisdiction} ${finding.category}/${finding.lineId}`,
      );
    }
    openMap.set(key, finding);
  }

  for (const key of [...summaries.keys()].sort()) {
    const summary = summaries.get(key);
    assert.ok(summary);
    if (summary.missingSlots.length > 0) {
      violations.push(
        `Missing observation: ${summary.jurisdiction} ${summary.category}/${summary.lineId} omitted in ${summary.missingSlots.length}/${ALL_SCENARIO_KEYS.length} cases (${summary.missingSlots.join(", ")})`,
      );
    }
    if (summary.duplicateSlots.length > 0) {
      violations.push(
        `Duplicate observation: ${summary.jurisdiction} ${summary.category}/${summary.lineId} repeated in ${summary.duplicateSlots.join(", ")}`,
      );
    }
    if (summary.missingCount > 0) {
      const sample = summary.observations.find(o => o.status === "missing");
      violations.push(
        `Missing tax line: ${summary.jurisdiction} ${summary.category}/${summary.lineId} missing in ${summary.missingCount}/${summary.observations.length} cases (${sample?.reason ?? "unknown"})`,
      );
      continue;
    }
    if (summary.missingSlots.length > 0 || summary.duplicateSlots.length > 0) continue;

    // Check expected zero pattern for every expected line so an added zero floor or dropped tax fails.
    const expectedZeros = [...expectedZeroCases(summary.jurisdiction, summary.category, summary.lineId)].sort();
    if (summary.zeroSlots.join(",") !== expectedZeros.join(",")) {
      const unexpectedZeros = summary.zeroSlots.filter(s => !expectedZeros.includes(s));
      const missingZeros = expectedZeros.filter(s => !summary.zeroSlots.includes(s));
      const parts: string[] = [];
      if (unexpectedZeros.length) parts.push(`unexpected $0 in ${unexpectedZeros.join(", ")}`);
      if (missingZeros.length) parts.push(`expected $0 in ${missingZeros.join(", ")}`);
      violations.push(
        `Unexpected zero pattern: ${summary.jurisdiction} ${summary.category}/${summary.lineId} (${parts.join("; ")})`,
      );
    }

    if (summary.flatAcrossPositive && !flatMap.has(key) && !openMap.has(key)) {
      const scope =
        summary.positiveCount === ALL_SCENARIO_KEYS.length
          ? "across all incomes and filing statuses"
          : `across all ${summary.positiveCount}/${ALL_SCENARIO_KEYS.length} positive cases`;
      violations.push(
        `Unexpected flat wage share: ${summary.jurisdiction} ${summary.category}/${summary.lineId} stayed ${formatShare(summary.share)} of wages ${scope}`,
      );
    }
  }

  for (const [key, entry] of flatMap) {
    const summary = summaries.get(key);
    if (!summary || !expectedLineMap.has(key)) {
      violations.push(
        `Stale flat-line entry: ${entry.jurisdiction} ${entry.category}/${entry.lineId} no longer exists`,
      );
      continue;
    }
    const isFlat = entry.roundsToCents ? summary.flatEverywhereCentRounded : summary.flatEverywhereUnrounded;
    if (!isFlat) {
      const detail =
        summary.missingSlots.length > 0
          ? `was omitted in ${summary.missingSlots.length}/${ALL_SCENARIO_KEYS.length} cases`
          : summary.allZero
            ? "was $0 at every income"
            : `varied from ${formatShareRange(summary.minShare, summary.maxShare)} of wages`;
      violations.push(
        `Listed flat line is no longer flat: ${entry.jurisdiction} ${entry.category}/${entry.lineId} ${detail}`,
      );
    }
  }

  for (const [key, finding] of openMap) {
    const summary = summaries.get(key);
    if (!summary || !expectedLineMap.has(key)) {
      violations.push(
        `Open finding #${finding.issue} no longer exists: ${finding.jurisdiction} ${finding.category}/${finding.lineId}`,
      );
      continue;
    }
    const isFlat = finding.roundsToCents ? summary.flatEverywhereCentRounded : summary.flatEverywhereUnrounded;
    if (!isFlat) {
      const detail =
        summary.missingSlots.length > 0
          ? `was omitted in ${summary.missingSlots.length}/${ALL_SCENARIO_KEYS.length} cases`
          : summary.allZero
            ? "was $0 at every income"
            : summary.zeroSlots.length > 0
              ? `was $0 in ${summary.zeroSlots.length}/${ALL_SCENARIO_KEYS.length} cases (${summary.zeroSlots.join(", ")})`
              : `varied from ${formatShareRange(summary.minShare, summary.maxShare)} of wages`;
      violations.push(
        `Open finding #${finding.issue} is no longer flat: ${finding.jurisdiction} ${finding.category}/${finding.lineId} ${detail} — remove it from OPEN_FINDINGS`,
      );
    }
  }

  return { summaries, violations };
}

const flatWageLines = flatWageLinesSchema.parse(flatWageLinesRaw);
const yearData = productionYear(2026);

function withLineAmount(line: TaxLine, amount: number): TaxLine {
  return line.status === "calculated" || line.status === "estimated" ? { ...line, amount } : line;
}

function subsetYear(codes: readonly string[]): UsYearData {
  return {
    ...yearData,
    jurisdictions: yearData.jurisdictions.filter(j => codes.includes(j.jurisdiction)).map(j => structuredClone(j)),
  };
}

test("data/us/2026/flat-wage-lines.json has valid sources, cached extracts, reasons, dates, and no duplicates", () => {
  assert.ok(flatWageLines.lines.length > 0);
  const indexText = fs.readFileSync(path.join(ROOT, "docs/verification/2026/sources/INDEX.md"), "utf8");
  const usSourcesText =
    fs.readFileSync(path.join(ROOT, "data/us/2026/sources.yaml"), "utf8") +
    fs.readFileSync(path.join(ROOT, "data/us/2026/sources/northeast.yaml"), "utf8");
  const keys = flatWageLines.lines.map(entry => lineKey(entry.jurisdiction, entry.category, entry.lineId));
  assert.equal(new Set(keys).size, keys.length);
  for (const entry of flatWageLines.lines) {
    assert.match(entry.source.url, /^https:\/\//);
    for (const url of entry.source.supplementaryUrls ?? []) {
      assert.match(url, /^https:\/\//);
    }
    for (const relPath of entry.source.cachedSources) {
      const absPath = path.join(ROOT, relPath);
      assert.ok(fs.existsSync(absPath), `Missing cached source file: ${relPath}`);
      const extractText = fs.readFileSync(absPath, "utf8");
      assert.match(extractText, /^URL: https:\/\//m, `Cached source missing URL header: ${relPath}`);
      assert.match(
        extractText,
        /^SHA-256 of the original: [0-9a-f]{64}$/m,
        `Cached source missing SHA-256: ${relPath}`,
      );
      const baseName = path.basename(relPath);
      const sourceId = baseName.replace(/\.txt$/, "");
      assert.ok(
        indexText.includes(`(${baseName})`) || usSourcesText.includes(`${sourceId}:`),
        `Cached source not indexed in INDEX.md or US sources catalog: ${baseName}`,
      );
    }
    assert.ok(entry.reason.length >= 20, entry.lineId);
  }
});

test("every US local income and state payroll line varies with wages unless verified flat or tracked as an open finding", () => {
  assert.equal(yearData.jurisdictions.length, 51);
  const { summaries, violations } = auditFlatWageShares(yearData, flatWageLines.lines, OPEN_FINDINGS);
  assert.deepEqual(violations, [], `Flat wage-share violations:\n${violations.join("\n")}`);
  // Confirm every expected local and payroll line across all 51 jurisdictions received all 21 observations.
  const expected = expectedLinesForYear(yearData);
  assert.equal(summaries.size, expected.length);
  for (const summary of summaries.values()) {
    assert.equal(summary.observations.length, ALL_SCENARIO_KEYS.length);
  }
  const checkedJurisdictions = new Set([...summaries.values()].map(s => s.jurisdiction));
  assert.equal(checkedJurisdictions.size, 51);
});

test("mutation: a real non-flat local or payroll line made flat is caught with state, line and share", () => {
  // 1. Remove Michigan's per-city resident return schedule so MI falls back to its flat $75k benchmark percentage.
  const miData = subsetYear(["US-CA", "US-MI"]);
  const mi = miData.jurisdictions.find(j => j.jurisdiction === "US-MI");
  assert.ok(mi && mi.localIncome.status === "available" && mi.localIncome.residentCityReturns);
  assert.equal(mi.localIncome.cityEffectivePercentOfGross.status, "available");
  const expectedMiCity = formatShare(mi.localIncome.cityEffectivePercentOfGross.value / 100);
  delete mi.localIncome.residentCityReturns;
  const miAudit = auditFlatWageShares(miData, [], []);
  assert.ok(
    miAudit.violations.includes(
      `Unexpected flat wage share: US-MI local-income/city-income stayed ${expectedMiCity} of wages across all incomes and filing statuses`,
    ),
    miAudit.violations.join("\n"),
  );

  // 2. Raise CO FAMLI's wage cap above $1,000,000 so a capped state payroll tax stays flat across all test wages.
  const coData = subsetYear(["US-CA", "US-CO"]);
  const co = coData.jurisdictions.find(j => j.jurisdiction === "US-CO");
  assert.ok(co && co.employeePayroll.status === "available");
  const famli = co.employeePayroll.programs.find(p => p.id === "co-famli");
  assert.ok(famli);
  const cap = famli.params["wage-cap"];
  assert.ok(cap && typeof cap === "object" && "status" in cap && cap.status === "available");
  cap.value = 10_000_000;
  const coAudit = auditFlatWageShares(
    coData,
    [],
    OPEN_FINDINGS.filter(f => f.jurisdiction === "US-CO"),
  );
  assert.ok(
    coAudit.violations.some(v =>
      /Unexpected flat wage share: US-CO employee-payroll\/co-famli stayed 0\.44000%/.test(v),
    ),
    coAudit.violations.join("\n"),
  );

  // 3. Maryland-style low-income zero floor with a flat percentage above the floor (pre-#1186) is still caught.
  const mdData = subsetYear(["US-CA", "US-MD"]);
  const mdAudit = auditFlatWageShares(mdData, [], [], {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      const gross = scenario.filingUnit.adults.reduce((s, a) => s + a.grossAnnualWages, 0);
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-MD"
            ? col
            : {
                ...col,
                tax: {
                  ...col.tax,
                  lines: col.tax.lines.map(line =>
                    line.category === "local-income" && line.id === "city-income" && (line.amount ?? 0) > 0
                      ? withLineAmount(line, gross * 0.002655)
                      : line,
                  ),
                },
              },
        ),
      };
    },
  });
  assert.ok(
    mdAudit.violations.includes(
      "Unexpected flat wage share: US-MD local-income/city-income stayed 0.26550% of wages across all 16/21 positive cases",
    ),
    mdAudit.violations.join("\n"),
  );
});

test("mutation: listed flat line cap regressions ($100,000 cap, $999,998 cap, and $2 cent-rounded exemption) are caught", () => {
  const waFlat = flatWageLines.lines.filter(entry => entry.jurisdiction === "US-WA");

  // 1. $100,000 per-worker cap on WA Cares.
  const wa100k = subsetYear(["US-CA", "US-WA"]);
  const waEntry100k = wa100k.jurisdictions.find(j => j.jurisdiction === "US-WA");
  assert.ok(waEntry100k && waEntry100k.employeePayroll.status === "available");
  const cares100k = waEntry100k.employeePayroll.programs.find(p => p.id === "wa-cares-long-term-care");
  assert.ok(cares100k);
  const rate100k = cares100k.params.rate;
  assert.ok(rate100k && typeof rate100k === "object" && "status" in rate100k && rate100k.status === "available");
  cares100k.program = "capped-worker-wage-contribution";
  cares100k.params["wage-cap"] = { status: "available", value: 100_000, unit: "USD/year", evidence: rate100k.evidence };
  const audit100k = auditFlatWageShares(wa100k, waFlat, []);
  assert.ok(
    audit100k.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care/.test(v),
    ),
    audit100k.violations.join("\n"),
  );

  // 2. $999,998 per-worker cap on WA Cares ($5,799.9884 single/joint-one vs $5,800 joint-two at $1M).
  // Caught both unrounded at calculation precision and when cent-rounded ($5,799.99 vs $5,800.00) with half-cent intervals.
  const wa999k = subsetYear(["US-CA", "US-WA"]);
  const waEntry999k = wa999k.jurisdictions.find(j => j.jurisdiction === "US-WA");
  assert.ok(waEntry999k && waEntry999k.employeePayroll.status === "available");
  const cares999k = waEntry999k.employeePayroll.programs.find(p => p.id === "wa-cares-long-term-care");
  assert.ok(cares999k);
  const rate999k = cares999k.params.rate;
  assert.ok(rate999k && typeof rate999k === "object" && "status" in rate999k && rate999k.status === "available");
  cares999k.program = "capped-worker-wage-contribution";
  cares999k.params["wage-cap"] = { status: "available", value: 999_998, unit: "USD/year", evidence: rate999k.evidence };

  const audit999kUnrounded = auditFlatWageShares(wa999k, waFlat, []);
  assert.ok(
    audit999kUnrounded.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care/.test(v),
    ),
    audit999kUnrounded.violations.join("\n"),
  );

  const waFlatCentRounded: FlatLineEntry[] = waFlat.map(entry => ({ ...entry, roundsToCents: true }));
  const audit999kCentRounded = auditFlatWageShares(wa999k, waFlatCentRounded, [], {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-WA"
            ? col
            : {
                ...col,
                tax: {
                  ...col.tax,
                  lines: col.tax.lines.map(line =>
                    line.id === "wa-cares-long-term-care" && line.amount !== undefined
                      ? withLineAmount(line, Math.round(line.amount * 100) / 100)
                      : line,
                  ),
                },
              },
        ),
      };
    },
  });
  assert.ok(
    audit999kCentRounded.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care/.test(v),
    ),
    audit999kCentRounded.violations.join("\n"),
  );

  // 3. $2 exemption with cent-rounded payments ($86.99 at $15k vs $5,799.99 at $1M) is caught by half-cent intervals.
  const waBase = subsetYear(["US-CA", "US-WA"]);
  const auditExemptionCentRounded = auditFlatWageShares(waBase, waFlatCentRounded, [], {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      const gross = scenario.filingUnit.adults.reduce((s, a) => s + a.grossAnnualWages, 0);
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-WA"
            ? col
            : {
                ...col,
                tax: {
                  ...col.tax,
                  lines: col.tax.lines.map(line =>
                    line.id === "wa-cares-long-term-care"
                      ? withLineAmount(line, Math.round(Math.max(0, gross - 2) * 0.0058 * 100) / 100)
                      : line,
                  ),
                },
              },
        ),
      };
    },
  });
  assert.ok(
    auditExemptionCentRounded.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care/.test(v),
    ),
    auditExemptionCentRounded.violations.join("\n"),
  );

  // Positive control: a truly flat tax that rounds to cents passes with roundsToCents: true,
  // and fails as unexpected flat when unlisted.
  const centFlatCalc: typeof calculateHousehold = (scenario, data) => {
    const result = calculateHousehold(scenario, data);
    const gross = scenario.filingUnit.adults.reduce((s, a) => s + a.grossAnnualWages, 0);
    return {
      ...result,
      results: result.results.map(col =>
        col.jurisdiction !== "US-WA"
          ? col
          : {
              ...col,
              tax: {
                ...col.tax,
                lines: col.tax.lines.map(line =>
                  line.id === "wa-cares-long-term-care"
                    ? withLineAmount(line, Math.round(gross * 0.012345 * 100) / 100)
                    : line,
                ),
              },
            },
      ),
    };
  };
  const centFlatListed = auditFlatWageShares(waBase, waFlatCentRounded, [], { calculate: centFlatCalc });
  assert.deepEqual(centFlatListed.violations, [], centFlatListed.violations.join("\n"));
  const centFlatUnlisted = auditFlatWageShares(waBase, [], [], { calculate: centFlatCalc });
  assert.ok(
    centFlatUnlisted.violations.some(v =>
      /Unexpected flat wage share: US-WA employee-payroll\/wa-cares-long-term-care stayed 1\.23450%/.test(v),
    ),
    centFlatUnlisted.violations.join("\n"),
  );
});

test("mutation: omitted observations, removed lines, added zero floors, and stale entries are caught", () => {
  const waData = subsetYear(["US-CA", "US-WA"]);
  const waFlat = flatWageLines.lines.filter(entry => entry.jurisdiction === "US-WA");

  // 1. Deleting WA Cares from all three $1M results (18/21 observations left) must fail.
  const omitted1M = auditFlatWageShares(waData, waFlat, [], {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      const gross = scenario.filingUnit.adults.reduce((s, a) => s + a.grossAnnualWages, 0);
      if (gross !== 1_000_000) return result;
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-WA"
            ? col
            : { ...col, tax: { ...col.tax, lines: col.tax.lines.filter(l => l.id !== "wa-cares-long-term-care") } },
        ),
      };
    },
  });
  assert.ok(
    omitted1M.violations.some(v =>
      /Missing observation: US-WA employee-payroll\/wa-cares-long-term-care omitted in 3\/21 cases/.test(v),
    ),
    omitted1M.violations.join("\n"),
  );
  assert.ok(
    omitted1M.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care was omitted in 3\/21 cases/.test(
        v,
      ),
    ),
    omitted1M.violations.join("\n"),
  );

  // 2. Removing an unlisted expected payroll line (WA PFML) from all 21 results must fail.
  const removedPfml = auditFlatWageShares(waData, waFlat, [], {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-WA"
            ? col
            : {
                ...col,
                tax: { ...col.tax, lines: col.tax.lines.filter(l => l.id !== "wa-paid-family-medical-leave") },
              },
        ),
      };
    },
  });
  assert.ok(
    removedPfml.violations.some(v =>
      /Missing observation: US-WA employee-payroll\/wa-paid-family-medical-leave omitted in 21\/21 cases/.test(v),
    ),
    removedPfml.violations.join("\n"),
  );

  // 3. Adding a zero floor to CO city-income (open finding) or CO FAMLI (non-flat) must fail.
  const coData = subsetYear(["US-CA", "US-CO"]);
  const coOpen = OPEN_FINDINGS.filter(f => f.jurisdiction === "US-CO");
  const coZeroFloor = auditFlatWageShares(coData, [], coOpen, {
    calculate: (scenario, data) => {
      const result = calculateHousehold(scenario, data);
      const gross = scenario.filingUnit.adults.reduce((s, a) => s + a.grossAnnualWages, 0);
      if (gross !== 15_000) return result;
      return {
        ...result,
        results: result.results.map(col =>
          col.jurisdiction !== "US-CO"
            ? col
            : {
                ...col,
                tax: {
                  ...col.tax,
                  lines: col.tax.lines.map(l =>
                    l.category === "local-income" && l.id === "city-income" ? withLineAmount(l, 0) : l,
                  ),
                },
              },
        ),
      };
    },
  });
  assert.ok(
    coZeroFloor.violations.some(v => /Unexpected zero pattern: US-CO local-income\/city-income/.test(v)),
    coZeroFloor.violations.join("\n"),
  );
  assert.ok(
    coZeroFloor.violations.some(v =>
      /Open finding #1202 is no longer flat: US-CO local-income\/city-income was \$0 in 3\/21 cases/.test(v),
    ),
    coZeroFloor.violations.join("\n"),
  );

  // 4. Stale flat-list entry, stale/fixed open finding, and nonexistent open finding must fail.
  const staleFlat: FlatLineEntry = {
    ...waFlat[0],
    lineId: "wa-nonexistent-payroll-line",
  };
  const flatAudit = auditFlatWageShares(waData, [...waFlat, staleFlat], []);
  assert.ok(
    flatAudit.violations.some(v =>
      /Stale flat-line entry: US-WA employee-payroll\/wa-nonexistent-payroll-line no longer exists/.test(v),
    ),
    flatAudit.violations.join("\n"),
  );

  const fixedFinding: OpenFinding = {
    jurisdiction: "US-WA",
    category: "employee-payroll",
    lineId: "wa-paid-family-medical-leave",
    issue: 9999,
    summary: "synthetic fixed finding",
  };
  const missingFinding: OpenFinding = {
    jurisdiction: "US-WA",
    category: "employee-payroll",
    lineId: "wa-removed-line",
    issue: 9998,
    summary: "synthetic removed finding",
  };
  const openAudit = auditFlatWageShares(waData, waFlat, [fixedFinding, missingFinding]);
  assert.ok(
    openAudit.violations.some(v =>
      /Open finding #9999 is no longer flat: US-WA employee-payroll\/wa-paid-family-medical-leave/.test(v),
    ),
    openAudit.violations.join("\n"),
  );
  assert.ok(
    openAudit.violations.some(v =>
      /Open finding #9998 no longer exists: US-WA employee-payroll\/wa-removed-line/.test(v),
    ),
    openAudit.violations.join("\n"),
  );
});
