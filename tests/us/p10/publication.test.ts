import assert from "node:assert/strict";
import test from "node:test";
import { editorBlockers, editorSource } from "../../../scripts/us/verify-publication/editor.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import {
  type PublicationProfilesFile,
  publicationStatusFileSchema,
  type UsYearData,
} from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import {
  blockers,
  checkJurisdiction,
  citedIssues,
  editedScenario,
  type Finding,
  profileScenario,
  resultGaps,
} from "../../../src/us/publication/check.ts";
import { launchInputPaths } from "../../../src/us/publication/inputs.ts";
import { loadProfiles, loadStatus } from "../../../src/us/publication/load.ts";

const data = loadYear(2026);
const launch = loadProfiles(2026);
const status = loadStatus(2026);
const profile = (id: string) => {
  const found = launch.profiles.find(p => p.id === id);
  assert.ok(found, id);
  return found;
};
// A launch file with only the named profiles and no editor entries keeps targeted checks fast.
const only = (...ids: string[]): PublicationProfilesFile => ({
  ...launch,
  profiles: ids.map(profile),
  editableInputs: { profiles: [ids[0]], edits: launch.editableInputs.edits.slice(0, 0) as never },
});
function column(code: string, source = data) {
  const found = source.jurisdictions.find(j => j.jurisdiction === code);
  assert.ok(found, code);
  return found;
}
function home(code: string, id: string, tenure: "owner" | "renter", source: UsYearData = data) {
  return calculateHousehold(profileScenario(profile(id), tenure, code as never), {
    ...source,
    jurisdictions: [column(code, source)],
  }).results[0];
}

test("issue citations read #N and issue URLs, once each and in order", () => {
  assert.deepEqual(
    citedIssues("See #669 (https://github.com/yuorme/tax-visualizer/issues/669); (#696); see …/issues/693."),
    [669, 693, 696],
  );
  assert.deepEqual(citedIssues("DP-8 requires the net assessment, not issues 12 or #x"), []);
});

// IRC §86(c) base amounts are fixed in the statute and not indexed: $25,000 and $34,000 for a single return,
// $32,000 and $44,000 for a joint return. This is the IRS Social Security Benefits Worksheet, written out here
// independently of both the profile file and the engine.
function taxableBenefits(benefits: number, otherIncome: number, joint: boolean) {
  const [base, adjusted, cap] = joint ? [32000, 44000, 6000] : [25000, 34000, 4500];
  const provisional = otherIncome + benefits / 2;
  if (provisional <= base) return 0;
  if (provisional <= adjusted) return Math.min((provisional - base) / 2, benefits / 2);
  return Math.min(0.85 * (provisional - adjusted) + Math.min(cap, benefits / 2), 0.85 * benefits);
}

test("launch benefit statements carry the worksheet's taxable Social Security", () => {
  const withBenefits = launch.profiles.filter(p => p.filingUnit.adults.some(a => a.socialSecurityBenefits));
  assert.deepEqual(
    withBenefits.map(p => p.id),
    ["single-senior-retired", "mfj-senior-retired", "mfj-senior-working"],
  );
  // The worksheet's other income is AGI before benefits; no traditional 401(k) default reduces it.
  assert.equal(
    data.federal.defaults.traditional401kAnnual.status === "available" &&
      data.federal.defaults.traditional401kAnnual.value,
    0,
  );
  for (const p of withBenefits) {
    const adults = p.filingUnit.adults;
    for (const adult of adults) if (adult.grossAnnualWages) assert.equal(adult.annualHealthPremium, 0, p.id);
    const benefits = adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.gross ?? 0), 0);
    const other = adults.reduce((sum, a) => sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0), 0);
    const expected = taxableBenefits(benefits, other, adults.length === 2);
    const statements = adults.flatMap(a => (a.socialSecurityBenefits ? [a.socialSecurityBenefits] : []));
    assert.equal(
      statements.reduce((sum, s) => sum + s.taxable, 0),
      expected,
      p.id,
    );
    for (const s of statements) assert.equal(s.nontaxable, s.gross - s.taxable, p.id);
  }
  // Spot values from the worked note: 3,500 single; 11,100 joint retirees; 25,500 at the 85% ceiling.
  assert.deepEqual(
    [taxableBenefits(24000, 20000, false), taxableBenefits(40000, 30000, true), taxableBenefits(30000, 55000, true)],
    [3500, 11100, 25500],
  );
});

test("launch profiles cover every SCOPE.md household and no separate returns", () => {
  const units = launch.profiles.map(p => p.filingUnit);
  assert.deepEqual(
    new Set(units.map(u => u.filingStatus)),
    new Set(["single", "head-of-household", "married-filing-jointly"]),
  );
  assert.ok(units.some(u => u.dependents.length) && units.some(u => !u.dependents.length));
  assert.ok(units.some(u => u.dependentCare?.persons.length));
  assert.ok(units.some(u => u.adults.some(a => a.age >= 65 && a.socialSecurityBenefits && a.annualQualifyingPension)));
  assert.ok(launch.profiles.every(p => p.tenures.includes("owner") && p.tenures.includes("renter")));
  assert.ok(launch.profiles.some(p => p.id.includes("eitc") && p.netRefundPossible));
  assert.ok(launch.profiles.some(p => p.ownerHousehold?.annualMortgageInterest && p.household.annualCharitableGifts));
  assert.deepEqual(
    [
      "filingUnit.adults.annualQualifyingPension",
      "filingUnit.adults.socialSecurityBenefits",
      "filingUnit.dependentCare",
    ].filter(path => !launchInputPaths(launch.profiles).includes(path)),
    [],
  );
});

test("the status file lists all 51 jurisdictions and links every blocker to an issue", () => {
  assert.deepEqual(Object.keys(status.jurisdictions).sort(), [...jurisdictionSchema.options].sort());
  for (const blocker of [...status.launchBlockers, ...Object.values(status.jurisdictions).flatMap(j => j.blockers)])
    assert.ok(blocker.issues.length, `${blocker.check} ${blocker.path} links no issue`);
});

test("every published jurisdiction passes the full check today", () => {
  const published = jurisdictionSchema.options.filter(code => status.jurisdictions[code].status === "published");
  if (published.length) assert.deepEqual(editorBlockers(launch, editorSource()), []);
  for (const code of published) assert.deepEqual(checkJurisdiction(data, launch, code).findings, [], code);
});

test("the status schema publishes only a jurisdiction without blockers while no launch blocker remains", () => {
  const blocker = { check: "complete", path: "x", issues: [1], reason: "r (#1)", profiles: ["single/owner"] } as const;
  const file = (launchBlockers: unknown[], entry: unknown) => ({
    year: 2026,
    launchBlockers,
    jurisdictions: Object.fromEntries(jurisdictionSchema.options.map(code => [code, entry])),
  });
  assert.ok(publicationStatusFileSchema.safeParse(file([], { status: "published", blockers: [] })).success);
  assert.ok(!publicationStatusFileSchema.safeParse(file([], { status: "published", blockers: [blocker] })).success);
  assert.ok(!publicationStatusFileSchema.safeParse(file([blocker], { status: "published", blockers: [] })).success);
  assert.ok(!publicationStatusFileSchema.safeParse(file([], { status: "withheld", blockers: [] })).success);
  const partial = file([], { status: "published", blockers: [] });
  delete (partial.jurisdictions as Record<string, unknown>)["US-WY"];
  assert.ok(!publicationStatusFileSchema.safeParse(partial).success);
});

test("North Dakota completes every launch profile, as home and as a column, and every editor entry", () => {
  const check = checkJurisdiction(data, launch, "US-ND");
  assert.deepEqual(check.findings, []);
  // DC is the only home whose county and city entries the scenario schema refuses; ND refuses only the PA portion.
  assert.equal(check.skippedEdits, 4);
});

test("an Ohio wage household is incomplete while the Ohio local data (#420) is not merged", () => {
  assert.equal(column("US-OH").localIncome.status, "missing");
  const gaps = resultGaps(home("US-OH", "single", "owner"));
  assert.deepEqual(
    gaps.map(g => [g.path, citedIssues(g.reason)]),
    [
      ["county-income", [420]],
      ["city-income", [420]],
    ],
  );
  // The same gap holds Ohio as a column beside the previous jurisdiction's home (New York in code order).
  const views = new Set(checkJurisdiction(data, only("single"), "US-OH").findings.map(f => f.view));
  assert.deepEqual(views, new Set(["home", "column:US-NY"]));
});

test("a line waiting for an incomplete income election names the election's issues", () => {
  // Iowa's school and EMS surtax is priced from IA 1040 line 18, which the senior return (#696) cannot reach.
  const gaps = resultGaps(home("US-IA", "single-senior-retired", "owner"));
  const local = gaps.filter(g => g.path === "county-income" || g.path === "city-income");
  assert.equal(local.length, 2);
  for (const gap of local) assert.deepEqual(citedIssues(gap.reason), [696]);
});

// Texas has no wage income tax, so at $24,000 with two children the federal refundable credits (EITC near its
// $7,316 maximum and up to $3,225 of ACTC at 15% of earnings over $2,500) exceed payroll, sales, property and
// gasoline taxes. A household whose total goes negative must be one marked netRefundPossible.
test("a negative yearly total fails unless the profile allows a net refund", () => {
  const refund = only("hoh-eitc-two-children");
  const total = home("US-TX", "hoh-eitc-two-children", "renter").tax;
  assert.ok(total.status === "complete" && total.netYearlyTax < 0);
  assert.deepEqual(checkJurisdiction(data, refund, "US-TX").findings, []);
  const strict = { ...refund, profiles: [{ ...refund.profiles[0], netRefundPossible: false }] };
  const findings = checkJurisdiction(data, strict, "US-TX").findings;
  assert.ok(findings.length >= 2 && findings.every(f => f.check === "negative-total" && f.path === "netYearlyTax"));
});

test("a negative tax line or an unknown source is reported", () => {
  const broken = structuredClone(data);
  const texas = column("US-TX", broken);
  assert.equal(texas.sales.combinedRate.status, "available");
  if (texas.sales.combinedRate.status === "available") texas.sales.combinedRate.value = -5;
  const signs = checkJurisdiction(broken, only("single"), "US-TX").findings;
  assert.ok(
    signs.some(f => f.check === "line-sign" && f.path === "sales"),
    JSON.stringify(signs),
  );

  const unsourced = structuredClone(data);
  const cited = home("US-TX", "single", "owner").tax.lines.find(l => l.id === "sales");
  const id = cited && "evidence" in cited ? cited.evidence?.[0]?.sources[0] : undefined;
  assert.ok(id);
  delete unsourced.sources[id];
  const references = checkJurisdiction(unsourced, only("single"), "US-TX").findings;
  assert.ok(references.some(f => f.check === "references" && f.path === id));
});

test("an engine exception is a calculation error, not a pass", () => {
  const broken = structuredClone(data);
  delete (column("US-TX", broken) as Partial<UsYearData["jurisdictions"][number]>).sales;
  const findings = checkJurisdiction(broken, only("single"), "US-TX").findings;
  assert.ok(findings.length && findings.every(f => f.check === "calculation-error"));
});

test("editor entries must reach the estimate, and entries a home does not offer are skipped", () => {
  const edits = launch.editableInputs.edits;
  const miles = edits.find(e => e.id === "driving-distance");
  const county = edits.find(e => e.id === "county-rate");
  assert.ok(miles && county);
  const base = profileScenario(profile("single"), "owner", "US-DC");
  assert.equal(editedScenario(base, county), undefined);
  assert.equal(editedScenario(base, { ...county, tenure: "renter" }), undefined);
  assert.equal(
    editedScenario(profileScenario(profile("single"), "owner", "US-TX"), county)?.homeOverrides
      ?.countyEffectivePercentOfGross,
    1,
  );

  const wrong = { ...miles, id: "miles-to-spending", takesEffect: "quantities.annualTaxableSpending" };
  const file = { ...only("single"), editableInputs: { profiles: ["single"], edits: [miles, wrong, county] } };
  const tx = checkJurisdiction(data, file, "US-TX");
  assert.deepEqual(
    tx.findings.map(f => [f.check, f.view, f.path]),
    [
      ["editable-inputs", "edit:miles-to-spending", "quantities.annualTaxableSpending"],
      ["editable-inputs", "edit:miles-to-spending", "quantities.annualTaxableSpending"],
    ],
  );
  const dc = checkJurisdiction(data, file, "US-DC");
  assert.equal(dc.skippedEdits, 2);

  // An entered county rate prices the line alone; without that declaration the unsourced line is reported.
  const undeclared = { ...county, userEnteredLines: undefined };
  const sourced = checkJurisdiction(
    data,
    { ...file, editableInputs: { profiles: ["single"], edits: [undeclared] } },
    "US-TX",
  );
  assert.deepEqual([...new Set(sourced.findings.map(f => `${f.check} ${f.path}`))], ["references county-income"]);
});

test("an estimate over the offline budget is timed again and reported once per run", () => {
  let now = 0;
  const slow = () => (now += 600); // each estimate appears to take 600 ms
  const check = checkJurisdiction(data, only("single"), "US-TX", { clock: slow });
  assert.deepEqual(check.barMilliseconds, [600, 600]);
  const performance = check.findings.filter(f => f.check === "performance");
  assert.equal(performance.length, 2);
  assert.deepEqual(blockers(performance), [
    {
      check: "performance",
      path: "estimate",
      issues: [],
      reason: "A home estimate exceeds the 100 ms offline budget",
      profiles: ["any"],
    },
  ]);
  let fast = 0;
  assert.deepEqual(checkJurisdiction(data, only("single"), "US-TX", { clock: () => (fast += 1) }).findings, []);
  // A pause during the first timing alone is not reported: the retry's 5 ms stands.
  const steps = [0, 600, 1000, 1005, 2000, 2600, 3000, 3005];
  const paused = checkJurisdiction(data, only("single"), "US-TX", { clock: () => steps.shift() ?? 0 });
  assert.deepEqual(paused.barMilliseconds, [5, 5]);
  assert.deepEqual(paused.findings, []);
});

test("blockers group by check, path and issue and take linked issues only where the reason cites none", () => {
  const finding = (profile: string, path: string, reason: string): Finding => ({
    check: "complete",
    profile,
    view: "home",
    path,
    reason,
  });
  const grouped = blockers(
    [
      finding("b/owner", "gap", "Needs a fact (#9)"),
      finding("a/owner", "gap", "Needs a fact (#9) again"),
      finding("a/owner", "gap", "Needs a fact (#9)"),
      finding("a/renter", "plain", "No issue named"),
      finding("a/renter", "other", "No issue named"),
    ],
    { "US-TX:plain": 5, plain: 6, gap: 7 },
    "US-TX",
  );
  assert.deepEqual(
    grouped.map(b => [b.path, b.issues, b.profiles]),
    [
      ["gap", [9], ["a/owner", "b/owner"]],
      ["plain", [5], ["a/renter"]],
      ["other", [], ["a/renter"]],
    ],
  );
});

test("the editor scan reports a launch input no editor file names, once with its fields", () => {
  const one = only("hoh-child-care");
  const without =
    "filingStatus eligibleForFilingStatus adults dependents id age eligibleSsn grossAnnualWages " +
    "monthsInHome relationship fullTimeStudent permanentlyDisabled eitcQualifyingChild " +
    "childTaxCreditQualifyingChild otherDependentCreditEligible personId ageAtCare netExpenses";
  const found = editorBlockers({ ...one, issueLinks: { "filingUnit.dependentCare": 730 } }, without);
  assert.deepEqual(
    found.map(b => [b.path, b.issues, b.profiles]),
    [["filingUnit.dependentCare", [730], ["hoh-child-care/owner", "hoh-child-care/renter"]]],
  );
  assert.deepEqual(editorBlockers(one, `${without} dependentCare`), []);
});
