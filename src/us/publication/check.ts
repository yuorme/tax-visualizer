// Publication check (#434): a jurisdiction is published only when every launch profile gives a complete,
// sourced and sign-consistent result, both as home and as a non-home column, and every editor entry offered
// at home keeps that result complete. Pure: callers pass the year's data and the launch profiles.
import { ZodError } from "zod";
import { parseScenario, type UsScenario } from "../contracts/household.ts";
import { type CoverageGap, type Jurisdiction, type ResolvedInput, taxYearSchema } from "../contracts/values.ts";
import type {
  PublicationBlocker,
  PublicationCheck,
  PublicationEdit,
  PublicationProfile,
  PublicationProfilesFile,
  UsYearData,
} from "../data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../engine/household.ts";

type Tenure = UsScenario["tenure"];
export interface Finding {
  check: PublicationCheck;
  /** Profile ID and tenure, such as single/owner. */
  profile: string;
  /** home, column:<home jurisdiction> or edit:<edit id>. */
  view: string;
  path: string;
  reason: string;
}
export interface JurisdictionCheck {
  jurisdiction: Jurisdiction;
  findings: Finding[];
  /** Home estimates timed with the optional clock, in milliseconds. */
  barMilliseconds: number[];
  skippedEdits: number;
}

// Taxes and payroll are owed amounts; only refundable credits reduce the total below them.
const nonnegativeCategories = new Set(["employee-payroll", "local-income", "sales", "property", "gasoline"]);
// Floating-point sums of whole-dollar lines can leave a residue below a cent.
const tolerance = 1e-6;

/** Issue numbers cited as #N or …/issues/N, ascending and unique. */
export function citedIssues(text: string): number[] {
  const numbers = [...text.matchAll(/#(\d+)|\/issues\/(\d+)/g)].map(m => Number(m[1] ?? m[2]));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

export function profileScenario(profile: PublicationProfile, tenure: Tenure, home: Jurisdiction): UsScenario {
  return parseScenario({
    country: "US",
    year: taxYearSchema.value,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit: structuredClone(profile.filingUnit),
    tenure,
    household: { ...profile.household, ...(tenure === "owner" ? profile.ownerHousehold : {}) },
  });
}

/** Apply one editor entry. Returns undefined where the scenario schema does not offer it for this home. */
export function editedScenario(base: UsScenario, edit: PublicationEdit): UsScenario | undefined {
  if (edit.tenure && edit.tenure !== base.tenure) return undefined;
  const raw = structuredClone(base);
  Object.assign(raw.household, edit.household);
  if (edit.housingSubsidyStatus) raw.housingSubsidyStatus = edit.housingSubsidyStatus;
  if (edit.homeOverrides)
    raw.homeOverrides = { ...raw.homeOverrides, home: raw.home, year: raw.year, ...edit.homeOverrides };
  for (const adult of raw.filingUnit.adults) Object.assign(adult, edit.adults);
  try {
    return parseScenario(raw);
  } catch (error) {
    if (error instanceof ZodError) return undefined;
    throw error;
  }
}

/**
 * Coverage gaps behind an incomplete total, with the income election's own gaps in place of its summary line.
 * A line still waiting for an incomplete income election (Iowa's surtax needs IA 1040 line 18) names the
 * election's issues, since it is priced once the election is.
 */
export function resultGaps(result: HouseholdJurisdictionResult): CoverageGap[] {
  if (result.tax.status === "complete") return [];
  const election = result.incomeTax.status === "incomplete" ? result.incomeTax.gaps : [];
  const gaps: CoverageGap[] = [...election];
  const electionIssues = citedIssues(election.map(gap => gap.reason).join(" "));
  for (const line of result.tax.lines) {
    if (line.status !== "missing" || line.id === "income-election") continue;
    const own = election.some(gap => gap.reason === line.reason) || citedIssues(line.reason).length > 0;
    const waits = !own && electionIssues.length > 0;
    gaps.push({
      path: line.id,
      reason: waits
        ? `${line.reason} (follows the income election: ${electionIssues.map(n => `#${n}`).join(", ")})`
        : line.reason,
    });
  }
  const seen = new Set<string>();
  return gaps.filter(gap => {
    const key = `${gap.path}\u0000${gap.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function resultFindings(
  result: HouseholdJurisdictionResult,
  netRefundPossible: boolean,
  sources: UsYearData["sources"],
  userEnteredLines: readonly string[] = [],
): Omit<Finding, "profile" | "view">[] {
  const findings: Omit<Finding, "profile" | "view">[] = resultGaps(result).map(gap => ({
    check: "complete",
    path: gap.path,
    reason: gap.reason,
  }));
  const { tax } = result;
  if (tax.status === "complete") {
    if (!Number.isFinite(tax.netYearlyTax))
      findings.push({ check: "line-sign", path: "netYearlyTax", reason: "Yearly total is not a finite number" });
    else if (tax.netYearlyTax < -tolerance && !netRefundPossible)
      findings.push({
        check: "negative-total",
        path: "netYearlyTax",
        reason: `Negative yearly total ${tax.netYearlyTax.toFixed(2)} for a profile without a plausible net refund`,
      });
  }
  for (const line of tax.lines) {
    if (line.status !== "calculated" && line.status !== "estimated") continue;
    if (!Number.isFinite(line.amount))
      findings.push({ check: "line-sign", path: line.id, reason: "Line amount is not a finite number" });
    else if (nonnegativeCategories.has(line.category) && line.amount < -tolerance)
      findings.push({ check: "line-sign", path: line.id, reason: `Negative ${line.category} line` });
    else if (line.category === "refundable-credit" && line.amount > tolerance)
      findings.push({ check: "line-sign", path: line.id, reason: "Refundable credit increases the total" });
    if (!line.evidence.length && !userEnteredLines.includes(line.id))
      findings.push({ check: "references", path: line.id, reason: "Line shows an amount without sources" });
  }
  const evidence = [
    ...tax.lines.flatMap(line => ("evidence" in line && line.evidence ? line.evidence : [])),
    ...Object.values(result.inputs).flatMap(input =>
      input && typeof input === "object" && "evidence" in input && input.evidence ? [input.evidence] : [],
    ),
  ];
  const unknown = new Set(evidence.flatMap(e => e.sources).filter(id => !Object.hasOwn(sources, id)));
  for (const id of unknown)
    findings.push({ check: "references", path: id, reason: `Cited source ${id} is not in the year's sources` });
  return findings;
}

function resolvedAt(result: HouseholdJurisdictionResult, quantities: unknown, path: string): ResolvedInput[] {
  const [scope, key] = path.split(".");
  if (scope === "inputs") return [(result.inputs as unknown as Record<string, ResolvedInput>)[key]];
  const shared = quantities as Record<string, unknown> & { workers: { status: string; value?: unknown[] } };
  if (scope === "quantities") return [shared[key] as ResolvedInput];
  return (shared.workers.value ?? []).map(worker => (worker as Record<string, ResolvedInput>)[key]);
}

export interface CheckOptions {
  /**
   * Monotonic clock in milliseconds. When given, each home estimate is timed against the launch budget; one over
   * budget is timed twice more and keeps its fastest time, so a pause in the test process is not reported.
   */
  clock?: () => number;
}

export function checkJurisdiction(
  data: UsYearData,
  launch: PublicationProfilesFile,
  jurisdiction: Jurisdiction,
  { clock }: CheckOptions = {},
): JurisdictionCheck {
  const index = data.jurisdictions.findIndex(j => j.jurisdiction === jurisdiction);
  if (index < 0) throw new Error(`${jurisdiction}: no ${data.year} data`);
  const column = data.jurisdictions[index];
  // As a non-home column, the jurisdiction uses the previous jurisdiction's resolved household quantities.
  const neighbour = data.jurisdictions[(index + data.jurisdictions.length - 1) % data.jurisdictions.length];
  const budget = launch.performance.maxBarMilliseconds;
  const findings: Finding[] = [];
  const barMilliseconds: number[] = [];
  let skippedEdits = 0;

  function timedCalculation(scenario: UsScenario, columns: UsYearData["jurisdictions"], label: Finding["profile"]) {
    const once = () => {
      const start = clock?.() ?? 0;
      const calculation = calculateHousehold(scenario, { ...data, jurisdictions: columns });
      return { calculation, elapsed: (clock?.() ?? 0) - start };
    };
    let { calculation, elapsed } = once();
    if (!clock) return calculation;
    for (let retry = 0; retry < 2 && elapsed > budget; retry++) elapsed = Math.min(elapsed, once().elapsed);
    barMilliseconds.push(elapsed);
    // The recorded blocker stays the same from run to run; the elapsed time goes in the view.
    if (elapsed > budget)
      findings.push({
        check: "performance",
        profile: "any",
        view: `home:${label}:${Math.round(elapsed)}ms`,
        path: "estimate",
        reason: `A home estimate exceeds the ${budget} ms offline budget`,
      });
    return calculation;
  }

  function run(
    scenario: UsScenario,
    columns: UsYearData["jurisdictions"],
    label: Pick<Finding, "profile" | "view">,
    netRefundPossible: boolean,
    userEnteredLines: readonly string[] = [],
  ) {
    try {
      const calculation =
        label.view === "home"
          ? timedCalculation(scenario, columns, label.profile)
          : calculateHousehold(scenario, { ...data, jurisdictions: columns });
      const result = calculation.results.find(r => r.jurisdiction === jurisdiction);
      if (!result) throw new Error("No result for the jurisdiction");
      for (const finding of resultFindings(result, netRefundPossible, data.sources, userEnteredLines))
        findings.push({ ...finding, ...label });
      return { result, quantities: calculation.quantities };
    } catch (error) {
      findings.push({
        ...label,
        check: "calculation-error",
        path: "engine",
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  for (const profile of launch.profiles)
    for (const tenure of profile.tenures) {
      const name = `${profile.id}/${tenure}`;
      run(
        profileScenario(profile, tenure, jurisdiction),
        [column],
        { profile: name, view: "home" },
        profile.netRefundPossible,
      );
      if (neighbour !== column)
        run(
          profileScenario(profile, tenure, neighbour.jurisdiction),
          [neighbour, column],
          { profile: name, view: `column:${neighbour.jurisdiction}` },
          profile.netRefundPossible,
        );
    }

  for (const id of launch.editableInputs.profiles) {
    const profile = launch.profiles.find(p => p.id === id);
    if (!profile) throw new Error(`Unknown editable-input profile ${id}`);
    for (const tenure of profile.tenures)
      for (const edit of launch.editableInputs.edits) {
        if (edit.tenure && edit.tenure !== tenure) continue;
        const scenario = editedScenario(profileScenario(profile, tenure, jurisdiction), edit);
        if (!scenario) {
          skippedEdits++;
          continue;
        }
        const label = { profile: `${profile.id}/${tenure}`, view: `edit:${edit.id}` };
        const outcome = run(scenario, [column], label, profile.netRefundPossible, edit.userEnteredLines);
        if (!outcome || !edit.takesEffect) continue;
        const resolved = resolvedAt(outcome.result, outcome.quantities, edit.takesEffect);
        if (
          !resolved.length ||
          resolved.some(input => input?.status !== "available" || input.origin !== "User-entered")
        )
          findings.push({
            ...label,
            check: "editable-inputs",
            path: edit.takesEffect,
            reason: `${edit.label} does not reach the estimate as a User-entered value`,
          });
      }
  }
  return { jurisdiction, findings, barMilliseconds, skippedEdits };
}

/**
 * Group findings by check, path and linked issues; each blocker lists the profiles it holds. A finding whose
 * reason cites no issue takes the issue the launch file links to "<jurisdiction>:<path>" or else to its path.
 */
export function blockers(
  findings: readonly Finding[],
  issueLinks: Readonly<Record<string, number>> = {},
  jurisdiction?: Jurisdiction,
): PublicationBlocker[] {
  const groups = new Map<string, PublicationBlocker>();
  for (const finding of findings) {
    const cited = citedIssues(finding.reason);
    const linked = issueLinks[`${jurisdiction}:${finding.path}`] ?? issueLinks[finding.path];
    const issues = cited.length || linked === undefined ? cited : [linked];
    const key = [finding.check, finding.path, issues.join(",")].join("\u0000");
    const group = groups.get(key);
    if (!group)
      groups.set(key, {
        check: finding.check,
        path: finding.path,
        issues,
        reason: finding.reason,
        profiles: [finding.profile],
      });
    else if (!group.profiles.includes(finding.profile)) group.profiles.push(finding.profile);
  }
  return [...groups.values()].map(group => ({ ...group, profiles: group.profiles.sort() }));
}
