// Publication check (#434): a jurisdiction is published only when every launch profile gives a complete,
// sign-consistent result whose amounts cite known sources, both as home and as a non-home column, every editor
// entry offered at home reaches the estimate with its exact value, and the launch acceptance comparisons exist.
// Pure apart from the optional clock: callers pass the year's data and the launch profiles.
import { ZodError } from "zod";
import { outsideWorkingAgeCoverage, parseScenario, type UsScenario } from "../contracts/household.ts";
import { type CoverageGap, type Jurisdiction, taxYearSchema } from "../contracts/values.ts";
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
type Calculation = ReturnType<typeof calculateHousehold>;
export interface Finding {
  check: PublicationCheck;
  /** Profile ID and tenure, such as single/owner. */
  profile: string;
  /** home, column:<home jurisdiction> or edit:<edit id>. */
  view: string;
  path: string;
  reason: string;
}
/** One calculation the check ran, with the home it used. */
export interface Run {
  profile: string;
  view: string;
  home: Jurisdiction;
}
export interface JurisdictionCheck {
  jurisdiction: Jurisdiction;
  findings: Finding[];
  runs: Run[];
  /** Home estimates timed with the optional clock, in milliseconds. A diagnostic: it never becomes a blocker. */
  barMilliseconds: number[];
  /** Editor entries the launch file says the editor does not offer for this home or profile. */
  skippedEdits: number;
}

// Taxes and payroll are owed amounts; only refundable credits reduce the total below them. A property line may be
// negative only when a refundable housing program pays more than the bill (North Dakota's renter refund).
const nonnegativeCategories = new Set(["employee-payroll", "local-income", "sales", "property", "gasoline"]);
// Floating-point sums of whole-dollar lines can leave a residue below a cent.
const tolerance = 1e-6;

/** Issue numbers cited as #N or …/issues/N, ascending and unique. */
export function citedIssues(text: string): number[] {
  const numbers = [...text.matchAll(/#(\d+)|\/issues\/(\d+)/g)].map(m => Number(m[1] ?? m[2]));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

export function profileScenario(
  profile: PublicationProfile,
  tenure: Tenure,
  home: Jurisdiction,
  column = home,
  towns?: UsYearData["nhDp8Towns"],
): UsScenario {
  const filingUnit = structuredClone(profile.filingUnit);
  // The DP-8 example is a named town assumption for publication only. Ordinary editor
  // scenarios without the year's town lookup start with an unanswered parcel.
  // Other parcel and local overrides stay at home.
  const claims =
    profile.caseFacts?.filter(
      f => !f.edit && f.tenure === tenure && (f.jurisdiction === home || f.jurisdiction === column),
    ) ?? [];
  for (const claim of claims) {
    Object.assign(filingUnit, claim.filingUnit);
    // Older Kansas fixtures record line 4 with the parcel. Only the receipt follows a comparison return.
    if (claim.jurisdiction === "US-KS" && home !== claim.jurisdiction) {
      const received = claim.homeOverrides?.ksHomestead?.federalEitcReceived;
      if (received !== undefined) filingUnit.ksFederalEitcReceived = received;
    }
    for (const group of ["adults", "dependents"] as const)
      for (const person of filingUnit[group]) Object.assign(person, claim[group]?.[person.id]);
  }
  const parcel = claims.find(f => f.jurisdiction === "US-NH")?.homeOverrides?.nhHomesteadRelief;
  const town = parcel && towns?.find(t => t.id === "manchester");
  if (
    parcel &&
    towns &&
    (!town ||
      town.equalizationRatio !== parcel.equalizationRatio ||
      town.stateEducationTaxPerThousand !== parcel.stateEducationTaxPerThousand)
  )
    throw new Error("DP-8 fixture does not match the Manchester editor rates");
  const overrides = claims.find(f => f.jurisdiction === home)?.homeOverrides;
  // parseScenario removes a duplicate home parcel when the cross-column answer is set.
  // Without a lookup, leave just the DP-8 answer blank.
  const homeEntries =
    overrides?.nhHomesteadRelief && !towns ? { ...overrides, nhHomesteadRelief: undefined } : overrides;
  // The launch profiles declare local DC care payments for DC estimates. Federal care totals apply to every home.
  if (home !== "US-DC" && column !== "US-DC") {
    for (const child of filingUnit.dependents) delete child.dcChildCare;
  }
  // Keep the profile's explicit pension classifications confined to the returns using them.
  for (const adult of filingUnit.adults) {
    if (home !== "US-KS" && column !== "US-KS") delete adult.ksPension;
    if (home !== "US-NE" && column !== "US-NE") delete adult.nePension;
  }
  // A launch comparison needs the ND-1 pension attestation only when it includes North Dakota.
  if (home !== "US-ND" && column !== "US-ND") {
    for (const adult of filingUnit.adults) delete adult.ndPensionExclusions;
  }
  if (home !== "US-MI" && column !== "US-MI") {
    for (const adult of filingUnit.adults) delete adult.miCityQualifiedPension;
  }
  const earners = filingUnit.adults.filter(a => a.grossAnnualWages > 0);
  return parseScenario({
    country: "US",
    year: taxYearSchema.value,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    // Every NM launch worksheet assumes four covered quarter-ends per full-year wage earner (#1017).
    ...((home === "US-NM" || column === "US-NM") &&
      earners.length > 0 && {
        nmCoveredQuarters: Object.fromEntries(earners.map(a => [a.id, 4])),
      }),
    // The Oregon hand worksheet prices a full year of untracked weekly flat reporting
    // for each wage earner (#906). This fixture assumption never applies to saved households.
    ...((home === "US-OR" || column === "US-OR") && {
      orWbfHours: Object.fromEntries(filingUnit.adults.map(a => [a.id, "untracked-flat"])),
    }),
    filingUnit,
    tenure,
    ...(profile.seniorResidence && { seniorResidence: profile.seniorResidence }),
    ...(parcel && town && { nhHomesteadRelief: { town: town.id, ...parcel } }),
    ...(homeEntries || (home === "US-KS" && tenure === "owner" && profile.ksPriorYearRefundAwarded !== undefined)
      ? {
          homeOverrides: {
            home,
            year: taxYearSchema.value,
            ...(home === "US-KS" &&
              tenure === "owner" && { ksPriorYearRefundAwarded: profile.ksPriorYearRefundAwarded }),
            ...homeEntries,
          },
        }
      : {}),
    household: { ...profile.household, ...(tenure === "owner" ? profile.ownerHousehold : {}) },
  });
}

/** Whether the launch file says the editor offers this entry for the profile, tenure and home. */
export function offered(edit: PublicationEdit, profileId: string, tenure: Tenure, home: Jurisdiction): boolean {
  if (edit.tenure && edit.tenure !== tenure) return false;
  if (edit.profiles && !edit.profiles.includes(profileId)) return false;
  if (edit.notOfferedIn?.includes(home)) return false;
  return !edit.onlyIn || edit.onlyIn.includes(home);
}

/** Apply one editor entry. Returns the scenario schema's message when it rejects the entry. */
export function editedScenario(base: UsScenario, edit: PublicationEdit): UsScenario | { invalid: string } {
  const raw = structuredClone(base);
  Object.assign(raw.household, edit.household);
  Object.assign(raw.filingUnit, edit.filingUnit);
  if (edit.housingSubsidyStatus) raw.housingSubsidyStatus = edit.housingSubsidyStatus;
  if (edit.homeOverrides)
    raw.homeOverrides = { ...raw.homeOverrides, home: raw.home, year: raw.year, ...edit.homeOverrides };
  for (const adult of raw.filingUnit.adults) Object.assign(adult, edit.adults);
  try {
    return parseScenario(raw);
  } catch (error) {
    if (error instanceof ZodError) return { invalid: error.issues.map(issue => issue.message).join("; ") };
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

export interface ResultContext {
  /** Actual claim inputs for this home, comparison or edit, including explicit zeros. */
  filingUnit?: UsScenario["filingUnit"];
  netRefundPossible: boolean;
  sources: UsYearData["sources"];
  /** Lines priced from an editor entry alone: they show the entered amount and cite no source. */
  userEnteredLines?: readonly string[];
  /** Sources of the home's refundable housing programs; a property line citing one may be negative. */
  refundSources?: ReadonlySet<string>;
}

export function resultFindings(
  result: HouseholdJurisdictionResult,
  { filingUnit, netRefundPossible, sources, userEnteredLines = [], refundSources = new Set() }: ResultContext,
): Omit<Finding, "profile" | "view">[] {
  const findings: Omit<Finding, "profile" | "view">[] = [];
  for (const gap of resultGaps(result)) {
    // Both 538-S and 538-H report one gap for two independently editable
    // payments. Only require them when the engine says they can change relief.
    if (gap.path === "okEitcReceived" && filingUnit) {
      const missing = (["federal", "oklahoma"] as const).filter(k => filingUnit.okEitcReceived?.[k] === undefined);
      for (const key of missing) findings.push({ check: "complete", path: `${gap.path}.${key}`, reason: gap.reason });
      if (missing.length) continue;
    }
    findings.push({ check: "complete", path: gap.path, reason: gap.reason });
  }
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
    const refunds =
      line.category === "property" && line.evidence.some(e => e.sources.some(id => refundSources.has(id)));
    if (!Number.isFinite(line.amount))
      findings.push({ check: "line-sign", path: line.id, reason: "Line amount is not a finite number" });
    else if (nonnegativeCategories.has(line.category) && line.amount < -tolerance && !refunds)
      findings.push({ check: "line-sign", path: line.id, reason: `Negative ${line.category} line` });
    else if (line.category === "refundable-credit" && line.amount > tolerance)
      findings.push({ check: "line-sign", path: line.id, reason: "Refundable credit increases the total" });
    if (!line.evidence.some(e => e.sources.length) && !userEnteredLines.includes(line.id))
      findings.push({ check: "source-ids", path: line.id, reason: "Line shows an amount without source IDs" });
  }
  const evidence = [
    ...tax.lines.flatMap(line => ("evidence" in line && line.evidence ? line.evidence : [])),
    ...Object.values(result.inputs).flatMap(input =>
      input && typeof input === "object" && "evidence" in input && input.evidence ? [input.evidence] : [],
    ),
  ];
  const unknown = new Set(evidence.flatMap(e => e.sources).filter(id => !Object.hasOwn(sources, id)));
  for (const id of [...unknown].sort())
    findings.push({ check: "source-ids", path: id, reason: `Cited source ${id} is not in the year's sources` });
  return findings;
}

/**
 * Values at a dotted path under the result's inputs, the shared quantities, or each worker. A resolved input
 * contributes its value and must be available and User-entered; a plain field contributes itself. The nearest
 * enclosing object that records an origin must record User-entered.
 */
export function resolvedValues(
  result: HouseholdJurisdictionResult,
  quantities: Calculation["quantities"],
  path: string,
): { value: unknown; entered: boolean }[] {
  const [scope, ...keys] = path.split(".");
  const shared = quantities as unknown as Record<string, unknown>;
  const roots: unknown[] =
    scope === "inputs"
      ? [result.inputs]
      : scope === "quantities"
        ? [shared]
        : (((shared.workers as { value?: unknown[] } | undefined)?.value ?? []) as unknown[]);
  return roots.map(root => {
    let node: unknown = root;
    let entered = true;
    for (const key of keys) {
      node = node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined;
      if (node && typeof node === "object" && "origin" in node) {
        const input = node as { status?: string; origin?: string };
        entered = input.origin === "User-entered" && (input.status === undefined || input.status === "available");
      }
    }
    const value = node && typeof node === "object" && "value" in node ? (node as { value: unknown }).value : node;
    return { value, entered };
  });
}

/** A column's lines, for comparing two calculations of the same column. */
function columnLines(result: HouseholdJurisdictionResult | undefined): string {
  return JSON.stringify(result?.tax.lines.map(line => [line.id, line.status, line.amount ?? null]) ?? null);
}

export interface CheckOptions {
  /**
   * Monotonic clock in milliseconds. When given, each home estimate is timed; one over the launch budget is
   * timed twice more and keeps its fastest time, so a pause in the test process is not reported as slow.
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
  const housing = column.housingCredits;
  const refundSources = new Set(
    housing.status === "available"
      ? housing.programs.filter(p => p.params.refundable === true).flatMap(p => p.evidence.sources)
      : [],
  );
  const findings: Finding[] = [];
  const runs: Run[] = [];
  const barMilliseconds: number[] = [];
  let skippedEdits = 0;

  function timed(scenario: UsScenario, columns: UsYearData["jurisdictions"]): Calculation {
    const once = () => {
      const start = clock?.() ?? 0;
      const calculation = calculateHousehold(scenario, { ...data, jurisdictions: columns });
      return { calculation, elapsed: (clock?.() ?? 0) - start };
    };
    const { calculation, elapsed } = once();
    if (!clock) return calculation;
    let fastest = elapsed;
    for (let retry = 0; retry < 2 && fastest > budget; retry++) fastest = Math.min(fastest, once().elapsed);
    barMilliseconds.push(fastest);
    return calculation;
  }

  function run(
    scenario: UsScenario,
    columns: UsYearData["jurisdictions"],
    label: Pick<Finding, "profile" | "view">,
    context: Omit<ResultContext, "sources" | "refundSources">,
  ) {
    runs.push({ ...label, home: scenario.home });
    // Form 994 sets an example net bill. Only the home editor accepts an actual Oklahoma bill.
    if (
      jurisdiction === "US-OK" &&
      scenario.home !== jurisdiction &&
      scenario.tenure === "owner" &&
      scenario.filingUnit.adults.some(outsideWorkingAgeCoverage)
    )
      findings.push({
        ...label,
        check: "editable-inputs",
        path: "annualPropertyBill",
        reason: "Senior owners cannot enter the final Oklahoma property bill in a comparison column (#696).",
      });
    // The launch preset weights county relief. Working-age owners cannot enter their actual county.
    if (
      jurisdiction === "US-NM" &&
      ["single-eitc/owner", "hoh-eitc-two-children/owner", "mfj-eitc-two-children/owner"].includes(label.profile)
    )
      findings.push({
        ...label,
        check: "editable-inputs",
        path: "filingUnit.nmRebateCounty",
        reason: "Working-age owners cannot answer the New Mexico rebate county question (#1084).",
      });
    try {
      const calculation =
        label.view === "home" && clock
          ? timed(scenario, columns)
          : calculateHousehold(scenario, { ...data, jurisdictions: columns });
      const result = calculation.results.find(r => r.jurisdiction === jurisdiction);
      if (!result) throw new Error("No result for the jurisdiction");
      for (const finding of resultFindings(result, {
        ...context,
        filingUnit: scenario.filingUnit,
        sources: data.sources,
        refundSources,
      }))
        findings.push({ ...finding, ...label });
      return { calculation, result };
    } catch (error) {
      findings.push({
        ...label,
        check: "calculation-error",
        path: "engine",
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const homeRuns = new Map<string, ReturnType<typeof run>>();
  for (const profile of launch.profiles)
    for (const tenure of profile.tenures) {
      const name = `${profile.id}/${tenure}`;
      const context = { netRefundPossible: profile.netRefundPossible };
      const home = profileScenario(profile, tenure, jurisdiction, jurisdiction, data.nhDp8Towns);
      // The editor accepts hours, but the launch checks still rely on the profile's flat reporting method.
      if (jurisdiction === "US-OR" && home.filingUnit.adults.some(a => a.grossAnnualWages > 0))
        findings.push({
          check: "editable-inputs",
          profile: name,
          view: "home",
          path: "orWbfHours",
          reason: "Oregon WBF publication requires per-worker hours edits and propagation checks (#906).",
        });
      homeRuns.set(name, run(home, [column], { profile: name, view: "home" }, context));
      if (neighbour !== column)
        run(
          profileScenario(profile, tenure, neighbour.jurisdiction, jurisdiction, data.nhDp8Towns),
          [neighbour, column],
          { profile: name, view: `column:${neighbour.jurisdiction}` },
          context,
        );
    }

  for (const id of launch.editableInputs.profiles) {
    const profile = launch.profiles.find(p => p.id === id);
    if (!profile) throw new Error(`Unknown editable-input profile ${id}`);
    for (const tenure of profile.tenures) {
      const base = profileScenario(profile, tenure, jurisdiction, jurisdiction, data.nhDp8Towns);
      // Home entries must leave the other columns alone; the neighbour column shows whether they do.
      const columns = neighbour === column ? [column] : [column, neighbour];
      let unedited: Calculation | undefined;
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, profile.id, tenure, jurisdiction)) {
          skippedEdits++;
          continue;
        }
        const label = { profile: `${profile.id}/${tenure}`, view: `edit:${edit.id}` };
        const claim = profile.caseFacts?.find(
          f => f.tenure === tenure && f.jurisdiction === jurisdiction && f.edit === edit.id,
        );
        const scenario = editedScenario(
          claim?.homeOverrides ? { ...base, homeOverrides: { ...base.homeOverrides, ...claim.homeOverrides } } : base,
          edit,
        );
        if ("invalid" in scenario) {
          findings.push({
            ...label,
            check: "editable-inputs",
            path: `fixture:${edit.id}`,
            reason: `The launch file's ${edit.label} entry is invalid here: ${scenario.invalid}`,
          });
          continue;
        }
        const outcome = run(scenario, edit.homeOverrides || claim ? columns : [column], label, {
          netRefundPossible: profile.netRefundPossible,
          userEnteredLines: edit.userEnteredLines,
        });
        if (!outcome) continue;
        const home = homeRuns.get(label.profile);
        // An entry whose every effect equals the default would pass without taking effect.
        const unchanged = edit.effects.every(effect => {
          const before = home && resolvedValues(home.result, home.calculation.quantities, effect.path);
          return before?.length && before.every(v => v.value === effect.value);
        });
        if (unchanged)
          findings.push({
            ...label,
            check: "editable-inputs",
            path: `fixture:${edit.id}`,
            reason: `The launch file's ${edit.label} entry equals the defaults, so it shows nothing`,
          });
        for (const effect of edit.effects) {
          const values = resolvedValues(outcome.result, outcome.calculation.quantities, effect.path);
          if (!values.length || values.some(v => !v.entered || v.value !== effect.value))
            findings.push({
              ...label,
              check: "editable-inputs",
              path: effect.path,
              reason: `${edit.label} does not reach the estimate as the User-entered value ${effect.value}`,
            });
        }
        if ((!edit.homeOverrides && !claim) || columns.length === 1) continue;
        unedited ??= calculateHousehold(base, { ...data, jurisdictions: columns });
        const other = (c: Calculation) => c.results.find(r => r.jurisdiction === neighbour.jurisdiction);
        if (columnLines(other(unedited)) !== columnLines(other(outcome.calculation)))
          findings.push({
            ...label,
            check: "editable-inputs",
            path: `column:${neighbour.jurisdiction}`,
            reason: `${edit.label} is a home entry but changes the ${neighbour.jurisdiction} column`,
          });
      }
    }
  }
  return { jurisdiction, findings, runs, barMilliseconds, skippedEdits };
}

/**
 * Group findings by check, path and linked issues, sorted by check, path and issues; each blocker lists the
 * profiles it holds. A finding whose reason cites no issue takes the issue the launch file links to
 * "<jurisdiction>:<path>" or else to its path. For a citation, a link keyed by "<jurisdiction>:<path>:<issue>"
 * takes precedence over a global replacement.
 */
export function blockers(
  findings: readonly Finding[],
  launch: Pick<PublicationProfilesFile, "issueLinks" | "replacedIssues"> = {},
  jurisdiction?: Jurisdiction,
): PublicationBlocker[] {
  const { issueLinks = {}, replacedIssues = {} } = launch;
  const groups = new Map<string, PublicationBlocker>();
  for (const finding of findings) {
    const keyPath = `${jurisdiction}:${finding.path}`;
    const mapped = citedIssues(finding.reason).map(n => issueLinks[`${keyPath}:${n}`] ?? replacedIssues[n] ?? n);
    const cited = [...new Set(mapped)].sort((a, b) => a - b);
    const linked = issueLinks[keyPath] ?? issueLinks[finding.path];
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
  return [...groups.values()].map(group => ({ ...group, profiles: group.profiles.sort() })).sort(compareBlockers);
}

/** Canonical blocker order: check, then path, then linked issues. */
export function compareBlockers(a: PublicationBlocker, b: PublicationBlocker): number {
  const [x, y] = [a, b].map(blocker => [blocker.check, blocker.path, blocker.issues.join(",")]);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
