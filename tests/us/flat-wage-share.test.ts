// Guard against local income and state employee payroll taxes flattened into one constant percentage of gross wages
// across all incomes and filing statuses (#1193).
//
// Coverage limits — what this test CANNOT catch:
// 1. A local or state payroll tax that is missing altogether (always $0 at every wage and filing status). Before #1187
//    added Metro SHS and Multnomah County Preschool for All, Oregon's county-income line was $0 across all 21 cases,
//    indistinguishable from a state with no county income tax.
// 2. A line whose share varies with wages (e.g. from default §125 health premiums or a wage cap) yet uses a wrong rate,
//    wrong cap, or wrong credit.
// 3. Non-wage income (pensions, Social Security), dependents, itemization, or age-based local rules outside these
//    working-age wage-only scenarios.
// 4. A bracket, cap, or minimum that triggers only below $15,000 or above $1,000,000; every entry in
//    data/us/2026/flat-wage-lines.json must therefore be verified directly against official publications.

import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import flatWageLinesRaw from "../../data/us/2026/flat-wage-lines.json" with { type: "json" };
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../src/us/contracts/household.ts";
import type { UsYearData } from "../../src/us/data/schema.ts";
import { calculateHousehold } from "../../src/us/engine/household.ts";

const WAGES = [15_000, 30_000, 75_000, 150_000, 300_000, 500_000, 1_000_000] as const;
const CENT_TOLERANCE = 0.01;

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

const flatLineEntrySchema = z.object({
  jurisdiction: z.string().regex(/^US-[A-Z]{2}$/),
  category: z.enum(["local-income", "employee-payroll"]),
  lineId: z.string().min(1),
  source: z.object({
    publisher: z.string().min(1),
    title: z.string().min(1),
    url: z.string().url(),
    supplementaryUrl: z.string().url().optional(),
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
      "Unverified §125/401(k) wage bases in Opelika and Tuskegee (#1006, up to +$16.13) and uncertified statewide survey weighting (#1024).",
  },
  {
    jurisdiction: "US-AL",
    category: "local-income",
    lineId: "county-income",
    issue: 1024,
    summary:
      "Macon County 1% occupational tax statute (Ala. Code § 45-44-244.31) does not define §125/401(k) wage exclusions; statewide weighting and Macon overlap remain open under #1024.",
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
      "Portland Arts Tax ($50 single / $100 joint fixed dollar tax with $20k/$40k OR taxable income exemption) and Eugene Community Safety Payroll Tax (0.44% after pretax deductions, exempt at/below minimum wage) are collapsed into one $75,000 percentage (+$91.95 local / +$82.85 net at $1M single).",
  },
];

function lineKey(jurisdiction: string, category: LineCategory, lineId: string): string {
  return `${jurisdiction}|${category}|${lineId}`;
}

function formatShare(share: number): string {
  return `${(share * 100).toFixed(5)}%`;
}

function buildScenario(profile: Profile, wages: number): UsScenario {
  const scenario = defaultUsScenario();
  scenario.tenure = "renter";
  // Populate non-local launch defaults (no disability/survivor/prior-rent claims) so every jurisdiction completes
  // its return while leaving all local income tax answers blank.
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

interface Observation {
  profile: string;
  wage: number;
  status: string;
  amount: number;
  reason?: string;
}

interface LineSummary {
  jurisdiction: string;
  category: LineCategory;
  lineId: string;
  observations: Observation[];
  allZero: boolean;
  missingCount: number;
  positiveCount: number;
  /** Flat across every scenario ($15k–$1M, all three filing profiles) with no zero exemption. */
  flatEverywhere: boolean;
  /** Flat across all positive observations (at least two distinct wages), even if zeroed at low income. */
  flatAcrossPositive: boolean;
  share: number;
  minShare: number;
  maxShare: number;
}

function constantRateFit(observations: readonly Observation[]): { fits: boolean; share: number } {
  let low = -Infinity;
  let high = Infinity;
  for (const obs of observations) {
    const lo = (obs.amount - CENT_TOLERANCE) / obs.wage;
    const hi = (obs.amount + CENT_TOLERANCE) / obs.wage;
    if (lo > low) low = lo;
    if (hi < high) high = hi;
  }
  return { fits: low <= high, share: (low + high) / 2 };
}

// A line stays a constant share r of wages within cent rounding iff some single r satisfies
// |amount_i - r * wage_i| <= $0.01 for every checked observation (the per-observation intervals intersect).
// Check both all observations and all positive observations so a low-income poverty/filing threshold
// (such as Maryland's Worksheet 19C before #1186) cannot mask a flat benchmark percentage above the floor.
function summarizeLine(
  jurisdiction: string,
  category: LineCategory,
  lineId: string,
  observations: Observation[],
): LineSummary {
  const missingCount = observations.filter(obs => obs.status === "missing").length;
  const positive = observations.filter(obs => obs.amount > 0);
  const allZero = positive.length === 0;
  const shares = observations.map(obs => obs.amount / obs.wage);
  const minShare = Math.min(...shares);
  const maxShare = Math.max(...shares);
  const allFit = constantRateFit(observations);
  const posFit = positive.length ? constantRateFit(positive) : { fits: false, share: 0 };
  const distinctPositiveWages = new Set(positive.map(obs => obs.wage)).size;
  const flatEverywhere = missingCount === 0 && positive.length === observations.length && allFit.fits;
  const flatAcrossPositive = missingCount === 0 && distinctPositiveWages >= 2 && posFit.fits;
  const share = flatEverywhere
    ? allFit.share
    : flatAcrossPositive
      ? posFit.share
      : shares.reduce((sum, s) => sum + s, 0) / shares.length;
  return {
    jurisdiction,
    category,
    lineId,
    observations,
    allZero,
    missingCount,
    positiveCount: positive.length,
    flatEverywhere,
    flatAcrossPositive,
    share,
    minShare,
    maxShare,
  };
}

export function auditFlatWageShares(
  data: UsYearData,
  flatList: readonly FlatLineEntry[],
  openFindings: readonly OpenFinding[],
): { summaries: Map<string, LineSummary>; violations: string[] } {
  const observed = new Map<
    string,
    { jurisdiction: string; category: LineCategory; lineId: string; obs: Observation[] }
  >();
  for (const profile of PROFILES) {
    for (const wage of WAGES) {
      const result = calculateHousehold(buildScenario(profile, wage), data);
      for (const column of result.results) {
        for (const line of column.tax.lines) {
          if (line.category !== "local-income" && line.category !== "employee-payroll") continue;
          if (line.jurisdiction === "US") continue;
          const key = lineKey(column.jurisdiction, line.category, line.id);
          let entry = observed.get(key);
          if (!entry) {
            entry = { jurisdiction: column.jurisdiction, category: line.category, lineId: line.id, obs: [] };
            observed.set(key, entry);
          }
          entry.obs.push({
            profile: profile.name,
            wage,
            status: line.status,
            amount: line.amount ?? 0,
            reason: "reason" in line ? line.reason : undefined,
          });
        }
      }
    }
  }

  const summaries = new Map<string, LineSummary>();
  for (const [key, entry] of observed) {
    summaries.set(key, summarizeLine(entry.jurisdiction, entry.category, entry.lineId, entry.obs));
  }

  const violations: string[] = [];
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
    if (summary.missingCount > 0) {
      const sample = summary.observations.find(o => o.status === "missing");
      violations.push(
        `Missing tax line: ${summary.jurisdiction} ${summary.category}/${summary.lineId} missing in ${summary.missingCount}/${summary.observations.length} cases (${sample?.reason ?? "unknown"})`,
      );
      continue;
    }
    if (summary.flatAcrossPositive && !flatMap.has(key) && !openMap.has(key)) {
      const scope = summary.flatEverywhere
        ? "across all incomes and filing statuses"
        : `across all ${summary.positiveCount}/${summary.observations.length} positive cases`;
      violations.push(
        `Unexpected flat wage share: ${summary.jurisdiction} ${summary.category}/${summary.lineId} stayed ${formatShare(summary.share)} of wages ${scope}`,
      );
    }
  }

  for (const [key, entry] of flatMap) {
    const summary = summaries.get(key);
    if (!summary) {
      violations.push(
        `Stale flat-line entry: ${entry.jurisdiction} ${entry.category}/${entry.lineId} no longer exists`,
      );
    } else if (!summary.flatEverywhere) {
      const detail = summary.allZero
        ? "was $0 at every income"
        : `varied from ${formatShare(summary.minShare)} to ${formatShare(summary.maxShare)} of wages`;
      violations.push(
        `Listed flat line is no longer flat: ${entry.jurisdiction} ${entry.category}/${entry.lineId} ${detail}`,
      );
    }
  }

  for (const [key, finding] of openMap) {
    const summary = summaries.get(key);
    if (!summary) {
      violations.push(
        `Open finding #${finding.issue} no longer exists: ${finding.jurisdiction} ${finding.category}/${finding.lineId}`,
      );
    } else if (!summary.flatAcrossPositive) {
      const detail = summary.allZero
        ? "was $0 at every income"
        : `varied from ${formatShare(summary.minShare)} to ${formatShare(summary.maxShare)} of wages`;
      violations.push(
        `Open finding #${finding.issue} is no longer flat: ${finding.jurisdiction} ${finding.category}/${finding.lineId} ${detail} — remove it from OPEN_FINDINGS`,
      );
    }
  }

  return { summaries, violations };
}

const flatWageLines = flatWageLinesSchema.parse(flatWageLinesRaw);
const yearData = productionYear(2026);

function subsetYear(codes: readonly string[]): UsYearData {
  const copy = productionYear(2026);
  return {
    ...copy,
    jurisdictions: copy.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
  };
}

test("data/us/2026/flat-wage-lines.json has valid sources, reasons, dates, and no duplicates", () => {
  assert.ok(flatWageLines.lines.length > 0);
  const keys = flatWageLines.lines.map(entry => lineKey(entry.jurisdiction, entry.category, entry.lineId));
  assert.equal(new Set(keys).size, keys.length);
  for (const entry of flatWageLines.lines) {
    assert.match(entry.source.url, /^https:\/\//);
    assert.ok(entry.reason.length >= 20, entry.lineId);
  }
});

test("every US local income and state payroll line varies with wages unless verified flat or tracked as an open finding", () => {
  assert.equal(yearData.jurisdictions.length, 51);
  const { summaries, violations } = auditFlatWageShares(yearData, flatWageLines.lines, OPEN_FINDINGS);
  assert.deepEqual(violations, [], `Flat wage-share violations:\n${violations.join("\n")}`);
  // Confirm every jurisdiction's local-income lines were evaluated (all 51 states + DC).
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
});

test("mutation: a listed flat line made progressive or capped is caught", () => {
  const waData = subsetYear(["US-CA", "US-WA"]);
  const wa = waData.jurisdictions.find(j => j.jurisdiction === "US-WA");
  assert.ok(wa && wa.employeePayroll.status === "available");
  const cares = wa.employeePayroll.programs.find(p => p.id === "wa-cares-long-term-care");
  assert.ok(cares);
  const rate = cares.params.rate;
  assert.ok(rate && typeof rate === "object" && "status" in rate && rate.status === "available");
  cares.program = "capped-worker-wage-contribution";
  cares.params["wage-cap"] = {
    status: "available",
    value: 100_000,
    unit: "USD/year",
    evidence: rate.evidence,
  };
  const waFlat = flatWageLines.lines.filter(entry => entry.jurisdiction === "US-WA");
  const audit = auditFlatWageShares(waData, waFlat, []);
  assert.ok(
    audit.violations.some(v =>
      /Listed flat line is no longer flat: US-WA employee-payroll\/wa-cares-long-term-care/.test(v),
    ),
    audit.violations.join("\n"),
  );
});

test("mutation: a stale flat-list entry or stale open finding is caught", () => {
  const waData = subsetYear(["US-CA", "US-WA"]);
  const waFlat = flatWageLines.lines.filter(entry => entry.jurisdiction === "US-WA");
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

  // An open finding that gets fixed (stops being flat) or disappears also fails.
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
