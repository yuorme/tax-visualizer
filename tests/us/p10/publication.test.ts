import assert from "node:assert/strict";
import test from "node:test";
import { editorBlockers, editorSource, withoutComments } from "../../../scripts/us/verify-publication/editor.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import {
  type PublicationEdit,
  type PublicationProfilesFile,
  publicationProfilesFileSchema,
  publicationStatusFileSchema,
  type UsYearData,
} from "../../../src/us/data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import {
  blockers,
  checkJurisdiction,
  citedIssues,
  editedScenario,
  type Finding,
  type JurisdictionCheck,
  offered,
  profileScenario,
  resultFindings,
  resultGaps,
} from "../../../src/us/publication/check.ts";
import { launchInputPaths } from "../../../src/us/publication/inputs.ts";
import { loadProfiles, loadStatus } from "../../../src/us/publication/load.ts";
import { jurisdictionStatus } from "../../../src/us/publication/status.ts";
import { applyCareDraft, careDraftFromScenario } from "../../../src/us/ui/topics/care.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { filed } from "../p841/support.ts";

const data = loadYear(2026);
const launch = loadProfiles(2026);
const status = loadStatus(2026);
const profile = (id: string) => {
  const found = launch.profiles.find(p => p.id === id);
  assert.ok(found, id);
  return found;
};
const edit = (id: string) => {
  const found = launch.editableInputs.edits.find(e => e.id === id);
  assert.ok(found, id);
  return found;
};
// A launch file with only the named profiles and the given editor entries keeps targeted checks fast.
const only = (ids: string[], edits: PublicationEdit[] = []): PublicationProfilesFile => ({
  ...launch,
  profiles: ids.map(profile),
  editableInputs: { profiles: edits.length ? [ids[0]] : [], edits },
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
const summary = (findings: readonly Finding[]) => [...new Set(findings.map(f => `${f.check} ${f.view} ${f.path}`))];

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
    ["single-senior-retired", "mfj-senior-retired", "single-senior-working-pension", "mfj-senior-working"],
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
  // Spot values from the worked note: 3,500 single; 11,100 joint retirees; 20,400 and 25,500 at the 85% ceiling.
  assert.deepEqual(
    [
      taxableBenefits(24000, 20000, false),
      taxableBenefits(40000, 30000, true),
      taxableBenefits(24000, 120000, false),
      taxableBenefits(30000, 55000, true),
    ],
    [3500, 11100, 20400, 25500],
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
      "filingUnit.adults.ndPensionExclusions",
      "filingUnit.adults.socialSecurityBenefits",
      "filingUnit.dependentCare",
    ].filter(path => !launchInputPaths(launch.profiles).includes(path)),
    [],
  );
});

test("the status file lists all 51 jurisdictions, links every blocker and records acceptance by jurisdiction", () => {
  assert.deepEqual(Object.keys(status.jurisdictions).sort(), [...jurisdictionSchema.options].sort());
  for (const blocker of [...status.launchBlockers, ...Object.values(status.jurisdictions).flatMap(j => j.blockers)])
    assert.ok(blocker.issues.length, `${blocker.check} ${blocker.path} links no issue`);
  assert.equal(launch.acceptance.issue, 736);
  const verified =
    "AK AL AR AZ CA CO CT DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY"
      .split(" ")
      .map(state => `US-${state}`);
  assert.deepEqual([...launch.acceptance.verifiedJurisdictions].sort(), verified);
  assert.deepEqual(
    jurisdictionSchema.options.filter(code => status.jurisdictions[code].status === "published").sort(),
    verified,
  );
  for (const code of jurisdictionSchema.options)
    assert.deepEqual(
      status.jurisdictions[code].blockers.filter(b => b.check === "acceptance").map(b => b.issues),
      launch.acceptance.verifiedJurisdictions.includes(code) ? [] : [[736]],
      code,
    );
});

test("missing Kansas receipts still block both views and missing advance history blocks the bill edit", () => {
  const missing = structuredClone(launch);
  for (const p of missing.profiles) p.caseFacts = p.caseFacts?.filter(c => c.jurisdiction !== "US-KS");
  const { findings } = checkJurisdiction(data, missing, "US-KS");
  const held = (path: string) =>
    findings
      .filter(f => f.path === path)
      .map(f => [f.profile, f.view])
      .sort();
  assert.deepEqual(
    held("ksHomestead.federalEitcReceived"),
    ["hoh-child-care", "hoh-eitc-two-children", "mfj-eitc-two-children"]
      .flatMap(id => ["home", "column:US-IN"].map(view => [`${id}/owner`, view]))
      .sort(),
  );
  assert.deepEqual(held("ksHomestead.refundAdvance"), [["mfj-two-children/owner", "edit:property-bill"]]);
});

test("a jurisdiction without findings stays withheld until acceptance and the editor's launch inputs land", () => {
  const clean: JurisdictionCheck = {
    jurisdiction: "US-TX",
    findings: [],
    runs: [],
    barMilliseconds: [],
    skippedEdits: 0,
  };
  const pending = { ...launch, acceptance: { issue: 736, verifiedJurisdictions: [] } };
  const entry = jurisdictionStatus(clean, pending, [], new Set());
  assert.deepEqual(
    entry.blockers.map(b => [b.check, b.issues]),
    [["acceptance", [736]]],
  );
  assert.equal(entry.status, "withheld");
  const accepted = { ...launch, acceptance: { issue: 736, verifiedJurisdictions: [clean.jurisdiction] } };
  assert.equal(
    jurisdictionStatus({ ...clean, jurisdiction: "US-FL" }, accepted, [], new Set(["US-TX"])).status,
    "withheld",
  );
  assert.deepEqual(jurisdictionStatus(clean, accepted, [], new Set(["US-TX"])), { status: "published", blockers: [] });
  const launchBlocker = {
    check: "editable-inputs" as const,
    path: "filingUnit.dependentCare",
    issues: [730],
    reason: "The US editor cannot enter filingUnit.dependentCare (#730)",
    profiles: ["hoh-child-care/owner"],
  };
  assert.equal(jurisdictionStatus(clean, accepted, [launchBlocker], new Set(["US-TX"])).status, "withheld");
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

test("North Dakota completes every launch profile at home and beside its neighbour", () => {
  const check = checkJurisdiction(data, launch, "US-ND");
  // The previous jurisdiction in data order is the home for the column view.
  const index = data.jurisdictions.findIndex(j => j.jurisdiction === "US-ND");
  const neighbour = data.jurisdictions[index - 1].jurisdiction;
  for (const p of launch.profiles)
    for (const tenure of p.tenures) {
      const name = `${p.id}/${tenure}`;
      assert.deepEqual(
        check.runs.filter(r => r.profile === name && !r.view.startsWith("edit:")),
        [
          { profile: name, view: "home", home: "US-ND" },
          { profile: name, view: `column:${neighbour}`, home: neighbour },
        ],
      );
    }
  // Four profile and tenure pairs with 20 entries, less 22 not offered: 8 owner-only and 4 renter-only entries on
  // the other tenure, the premium payer for the single profile twice, and the Pennsylvania portion and Nebraska Form PTC payment four times each.
  assert.equal(check.skippedEdits, 22);
  assert.equal(check.runs.filter(r => r.view.startsWith("edit:")).length, 4 * 20 - 22);
  assert.ok(check.runs.filter(r => r.view.startsWith("edit:")).every(r => r.home === "US-ND"));
  assert.deepEqual(check.findings, []);
  // The same two tenures still need classification in both views without the launch fixture's explicit answer.
  const unclassified = structuredClone(launch);
  const senior = unclassified.profiles.find(p => p.id === "single-senior-working-pension");
  assert.ok(senior);
  assert.deepEqual(senior.filingUnit.adults[0].ndPensionExclusions, {});
  delete senior.filingUnit.adults[0].ndPensionExclusions;
  const personal = checkJurisdiction(data, unclassified, "US-ND");
  assert.deepEqual(summary(personal.findings), [
    "complete home annualQualifyingPension",
    `complete column:${neighbour} annualQualifyingPension`,
  ]);
  assert.deepEqual(
    new Set(personal.findings.map(f => f.profile)),
    new Set(["single-senior-working-pension/owner", "single-senior-working-pension/renter"]),
  );
  assert.deepEqual(
    blockers(personal.findings, launch, "US-ND").map(b => b.issues),
    [[739]],
  );
});

// North Dakota's renter refund (N.D.C.C. 57-02-08.1(2)(c)): 20% of the year's rent counts as property tax, and the
// part above 4% of income is refunded up to $600. At $9,600 rent and $35,000 income: 1,920 - 1,400 = 520. The
// renter has no property bill, so the property line is -520 (tests/us/p414-midwest/golden-ia-nd-relief.json).
test("a property line may be negative only where a refundable housing program pays more than the bill", () => {
  const base = profileScenario(profile("single"), "renter", "US-ND");
  const claim = {
    tenure: "renter",
    applicantAge: 65,
    permanentlyTotallyDisabled: false,
    adjustedHouseholdIncome: 35000,
    annualEligibleRent: 9600,
  } as const;
  const scenario = editedScenario(base, {
    id: "nd-renter-refund",
    label: "ND renter refund",
    homeOverrides: { ndPropertyRelief: claim } as never,
    effects: [{ path: "inputs.annualOwnerTax", value: 0 }],
  });
  assert.ok(!("invalid" in scenario));
  const result = calculateHousehold(scenario, { ...data, jurisdictions: [column("US-ND")] }).results[0];
  const property = result.tax.lines.find(l => l.id === "property");
  assert.equal(property?.amount, -(0.2 * 9600 - 0.04 * 35000));
  const nd = column("US-ND").housingCredits;
  assert.ok(nd.status === "available");
  const refundSources = new Set(nd.programs.filter(p => p.params.refundable === true).flatMap(p => p.evidence.sources));
  const context = { netRefundPossible: false, sources: data.sources };
  assert.deepEqual(
    resultFindings(result, { ...context, refundSources }).filter(f => f.check === "line-sign"),
    [],
  );
  assert.deepEqual(
    resultFindings(result, context).map(f => [f.check, f.path]),
    [["line-sign", "property"]],
  );
  // checkJurisdiction derives refundSources from the home's refundable housing programs, not non-refundable ones.
  const refundEdit = {
    id: "nd-renter-refund",
    label: "ND renter refund",
    tenure: "renter",
    homeOverrides: { ndPropertyRelief: claim } as never,
    effects: [{ path: "inputs.annualOwnerTax", value: 0 }],
  } as PublicationEdit;
  const ndCheck = checkJurisdiction(data, only(["single"], [refundEdit]), "US-ND");
  assert.deepEqual(
    ndCheck.findings.filter(f => f.check === "line-sign"),
    [],
  );
  const nonRefundable = structuredClone(data);
  const tx = column("US-TX", nonRefundable);
  assert.equal(tx.housing.ownerEffectiveRate.status, "available");
  if (tx.housing.ownerEffectiveRate.status === "available") {
    tx.housing.ownerEffectiveRate.value = -0.01;
    tx.housingCredits = {
      status: "available",
      programs: [
        {
          ...nd.programs[0],
          evidence: structuredClone(tx.housing.ownerEffectiveRate.evidence),
          params: { refundable: false },
        },
      ],
    };
  }
  const nonRefundCheck = checkJurisdiction(nonRefundable, only(["single"]), "US-TX");
  assert.ok(nonRefundCheck.findings.some(f => f.check === "line-sign" && f.path === "property"));
});

test("Ohio prices both local returns at home and beside New York without a flat default rate", () => {
  assert.equal(column("US-OH").localIncome.status, "missing");
  const launched = home("US-OH", "single", "owner");
  assert.deepEqual(resultGaps(launched), []);
  assert.deepEqual(checkJurisdiction(data, only(["single"]), "US-OH").findings, []);
  // Without the launch example's no-prior-election fact, the same household still needs the answer (p664-oh.md).
  const personal = { ...profile("single"), seniorResidence: undefined };
  const result = calculateHousehold(profileScenario(personal, "owner", "US-OH"), {
    ...data,
    jurisdictions: [column("US-OH")],
  }).results[0];
  assert.deepEqual(
    resultGaps(result).map(g => [g.path, citedIssues(g.reason)]),
    [["ohPriorLumpSumRetirementCredit", [664]]],
  );
  assert.deepEqual(
    launched.tax.lines.filter(l => l.category === "local-income"),
    result.tax.lines.filter(l => l.category === "local-income"),
  );
  assert.deepEqual(
    result.tax.lines.filter(l => l.category === "local-income").map(l => [l.id, l.status, l.amount?.toFixed(2)]),
    [
      ["county-income", "estimated", "116.95"],
      ["city-income", "estimated", "752.64"],
    ],
  );
  const check = checkJurisdiction(data, { ...only(["single"]), profiles: [personal] }, "US-OH");
  assert.deepEqual(new Set(check.findings.map(f => f.view)), new Set(["home", "column:US-NY"]));
  assert.deepEqual(new Set(check.findings.map(f => f.path)), new Set(["ohPriorLumpSumRetirementCredit"]));
});

test("the income election's gaps are kept, and a line waiting for it names the election's issues", () => {
  // TX worksheet: $876.42 sales, $203.27 fuel, $900 capped school tax and $1,800 other levies.
  const texas = home("US-TX", "single-senior-retired", "owner");
  assert.deepEqual(resultGaps(texas), []);
  assert.equal(texas.tax.netYearlyTax?.toFixed(2), "3779.69");
  const iowa = home("US-IA", "single-senior-retired", "owner");
  assert.deepEqual(resultGaps(iowa), []);
  assert.equal(iowa.tax.netYearlyTax?.toFixed(2), "2854.78");
  // A personal renter without claim-year facts exercises the same local line dependency.
  const personal = profileScenario(profile("single-senior-retired"), "renter", "US-IA");
  delete personal.seniorResidence;
  const bar = calculateHousehold(personal, { ...data, jurisdictions: [column("US-IA")] }).results[0];
  const gaps = resultGaps(bar);
  const local = gaps.filter(g => g.path === "county-income" || g.path === "city-income");
  assert.equal(local.length, 2);
  for (const gap of local) assert.deepEqual(citedIssues(gap.reason), [794]);
});

test("ME care claims reproduce the reviewed home and column totals through the provider editor", () => {
  assert.deepEqual(status.jurisdictions["US-ME"], { status: "published", blockers: [] });
  assert.deepEqual(checkJurisdiction(data, launch, "US-ME").findings, []);
  const profiles = ["hoh-child-care/owner", "hoh-child-care/renter", "mfj-child-care/owner", "mfj-child-care/renter"];
  // Independent signed totals in p1052.md. Index owner before renter.
  for (const [id, regular, homes, columns] of [
    ["hoh-child-care", 6000, [-482.0462, -2961.9971], [163.8172, -3749.6654]],
    ["mfj-child-care", 12000, [16282.8432, 12954.8923], [16948.5383, 12942.0557]],
  ] as const) {
    const care = profile(id);
    for (const tenure of care.tenures) {
      for (const home of ["US-ME", "US-MD"] as const) {
        const scenario = profileScenario(care, tenure, home, "US-ME");
        const { filingUnit } = scenario;
        assert.ok(filingUnit.dependentCare?.persons.length);
        assert.deepEqual(filingUnit.meCareProviderExpenses, { regular, star5: 0 });
        assert.deepEqual(filingUnit.meAdultCareExpenses, []);
        const result = () => {
          const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-ME");
          const me = calculateHousehold(scenario, { ...data, jurisdictions }).results.find(
            r => r.jurisdiction === "US-ME",
          );
          assert.ok(me);
          return me.tax;
        };
        const expected = (home === "US-ME" ? homes : columns)[tenure === "owner" ? 0 : 1];
        const original = result();
        assert.equal(original.status, "complete");
        assert.ok(Math.abs(original.netYearlyTax - expected) < 0.0001);
        delete filingUnit.meCareProviderExpenses;
        delete filingUnit.meAdultCareExpenses;
        applyCareDraft(filingUnit, careDraftFromScenario(filingUnit));
        const edited = result();
        assert.equal(edited.status, "incomplete");
        assert.equal(edited.netYearlyTax, null);
        const destination = home === "US-ME" ? undefined : "US-ME";
        const estimate = topicEstimate({ scenario, destination }, data);
        applyTopicPending(
          "Dependent care",
          scenario,
          viewSchema.parse({ destination }),
          new Map([["meStar5", "0"]]),
          false,
          estimate.federalLimits,
          estimate.meCare,
        );
        assert.deepEqual(filingUnit.meCareProviderExpenses, { regular, star5: 0 });
        assert.equal(result().netYearlyTax, original.netYearlyTax);
      }
    }
  }
  const missing = structuredClone(only(["hoh-child-care", "mfj-child-care"]));
  for (const p of missing.profiles) p.caseFacts = p.caseFacts?.filter(f => f.jurisdiction !== "US-ME");
  const check = checkJurisdiction(data, missing, "US-ME");
  const care = check.findings.filter(f => f.path === "me-child-dependent-care");
  const pairs = profiles.flatMap(p => [`${p} home`, `${p} column:US-MD`]);
  assert.equal(check.findings.length, 12);
  assert.equal(care.length, 12);
  assert.deepEqual(care.map(f => `${f.profile} ${f.view}`).sort(), [...pairs, ...pairs.slice(0, 4)].sort());
  assert.ok(care.every(f => citedIssues(f.reason).includes(700)));
});

// Texas has no wage income tax, so at $24,000 with two children the federal refundable credits (EITC near its
// $7,316 maximum and up to $3,225 of ACTC at 15% of earnings over $2,500) exceed payroll, sales, property and
// gasoline taxes. A household whose total goes negative must be one marked netRefundPossible.
test("a negative yearly total fails unless the profile allows a net refund", () => {
  const refund = only(["hoh-eitc-two-children"]);
  const total = home("US-TX", "hoh-eitc-two-children", "renter").tax;
  assert.ok(total.status === "complete" && total.netYearlyTax < 0);
  assert.deepEqual(checkJurisdiction(data, refund, "US-TX").findings, []);
  const strict = { ...refund, profiles: [{ ...refund.profiles[0], netRefundPossible: false }] };
  const findings = checkJurisdiction(data, strict, "US-TX").findings;
  assert.ok(findings.length >= 2 && findings.every(f => f.check === "negative-total" && f.path === "netYearlyTax"));
});

test("signs, non-finite amounts and unknown source IDs are reported on any line or input", () => {
  const broken = structuredClone(data);
  const texas = column("US-TX", broken);
  assert.equal(texas.sales.combinedRate.status, "available");
  if (texas.sales.combinedRate.status === "available") texas.sales.combinedRate.value = -5;
  const signs = checkJurisdiction(broken, only(["single"]), "US-TX").findings;
  assert.ok(
    signs.some(f => f.check === "line-sign" && f.path === "sales"),
    JSON.stringify(signs),
  );

  const unsourced = structuredClone(data);
  const cited = home("US-TX", "single", "owner").tax.lines.find(l => l.id === "sales");
  const id = cited && "evidence" in cited ? cited.evidence?.[0]?.sources[0] : undefined;
  assert.ok(id);
  delete unsourced.sources[id];
  const ids = checkJurisdiction(unsourced, only(["single"]), "US-TX").findings;
  assert.ok(ids.some(f => f.check === "source-ids" && f.path === id));

  // Synthetic results: each change alone must be reported.
  const context = { netRefundPossible: true, sources: data.sources };
  const base = home("US-TX", "hoh-eitc-two-children", "renter");
  assert.deepEqual(resultFindings(base, context), []);
  const changed = (change: (r: HouseholdJurisdictionResult) => void) => {
    const result = structuredClone(base);
    change(result);
    return resultFindings(result, context).map(f => [f.check, f.path]);
  };
  // A refundable local supplement (as in Iowa) is a negative line; here one is added with a sourced evidence.
  const sales = base.tax.lines.find(l => l.id === "sales");
  assert.ok(sales?.status === "calculated" || sales?.status === "estimated");
  const creditId = "synthetic-credit";
  const set = (r: HouseholdJurisdictionResult, amount: number) => {
    (r.tax.lines as (typeof sales)[]).push({
      ...structuredClone(sales),
      category: "refundable-credit",
      id: creditId,
      amount,
    });
  };
  assert.deepEqual(
    changed(r => set(r, -250)),
    [],
  );
  assert.deepEqual(
    changed(r => set(r, 5)),
    [["line-sign", creditId]],
  );
  assert.deepEqual(
    changed(r => set(r, 1e-9)),
    [],
  );
  // Residue within floating-point tolerance is accepted on non-negative lines and strict totals too.
  assert.deepEqual(
    changed(r => {
      const line = r.tax.lines.find(l => l.id === "sales");
      assert.ok(line?.status === "calculated" || line?.status === "estimated");
      line.amount = -1e-9;
    }),
    [],
  );
  const strictZero = structuredClone(base);
  (strictZero.tax as { netYearlyTax: number }).netYearlyTax = -1e-9;
  assert.deepEqual(resultFindings(strictZero, { netRefundPossible: false, sources: data.sources }), []);
  // NaN fails every comparison, so only the finiteness rule catches it.
  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY])
    assert.deepEqual(
      changed(r => set(r, amount)),
      [["line-sign", creditId]],
    );
  for (const total of [Number.NaN, Number.NEGATIVE_INFINITY])
    assert.deepEqual(
      changed(r => {
        (r.tax as { netYearlyTax: number }).netYearlyTax = total;
      }),
      [["line-sign", "netYearlyTax"]],
    );
  assert.deepEqual(
    changed(r => {
      const rate = r.inputs.combinedSalesPercent;
      assert.ok(rate.status === "available" && rate.origin === "Default");
      rate.evidence = { ...rate.evidence, sources: ["not-a-source"] };
    }),
    [["source-ids", "not-a-source"]],
  );
});

test("an engine exception is a calculation error, not a pass", () => {
  const broken = structuredClone(data);
  delete (column("US-TX", broken) as Partial<UsYearData["jurisdictions"][number]>).sales;
  const findings = checkJurisdiction(broken, only(["single"]), "US-TX").findings;
  assert.ok(findings.length && findings.every(f => f.check === "calculation-error"));
});

test("the launch file says where each entry is offered, and an invalid fixture is reported apart", () => {
  const county = edit("county-rate");
  const portion = edit("city-income-portion");
  assert.equal(offered(county, "single", "owner", "US-DC"), false);
  assert.equal(offered(county, "single", "owner", "US-TX"), true);
  assert.equal(offered(portion, "single", "owner", "US-TX"), false);
  assert.equal(offered(portion, "single", "owner", "US-PA"), true);
  assert.equal(offered(edit("premium-payer"), "single", "owner", "US-TX"), false);
  assert.equal(offered(edit("rent"), "single", "owner", "US-TX"), false);
  // DC's scenario schema refuses a county rate: offering it there is a fixture error, not a missing control.
  const dc = checkJurisdiction(data, only(["single"], [{ ...county, notOfferedIn: undefined }]), "US-DC");
  assert.deepEqual(summary(dc.findings.filter(f => f.view.startsWith("edit:"))), [
    "editable-inputs edit:county-rate fixture:county-rate",
  ]);
  assert.equal(checkJurisdiction(data, only(["single"], [county]), "US-DC").skippedEdits, 2);
});

test("each entry must reach the estimate with its exact value and change only the home", () => {
  // Pennsylvania's city portion, the second earner as premium payer, rent months and the subsidy all take effect.
  const pa = checkJurisdiction(data, only(["mfj-two-children"], launch.editableInputs.edits), "US-PA");
  assert.deepEqual(pa.findings, []);
  assert.equal(pa.runs.filter(r => r.view.startsWith("edit:")).length, 2 * 19 - 6);

  const miles = edit("driving-distance");
  const wrong = (id: string, effects: PublicationEdit["effects"]) => ({ ...miles, id, effects });
  const tx = checkJurisdiction(
    data,
    only(
      ["single"],
      [
        wrong("other-value", [{ path: "quantities.annualMiles", value: 14999 }]),
        wrong("other-path", [{ path: "quantities.annualTaxableSpending", value: 15000 }]),
        // The fuel default equals 9 but is not User-entered, so the second effect fails on its origin.
        wrong("default-origin", [
          { path: "quantities.annualMiles", value: 15000 },
          { path: "quantities.litresPer100Km", value: 9 },
        ]),
        {
          ...edit("no-gasoline"),
          id: "default-only",
          household: { litresPer100Km: 9 },
          effects: [{ path: "quantities.litresPer100Km", value: 9 }],
        },
        {
          ...edit("sales-rate"),
          id: "not-home-only",
          household: { annualTaxableSpending: 30000 },
          // Entered spending at an entered rate prices the sales line from the entries alone.
          userEnteredLines: ["sales"],
        },
      ],
    ),
    "US-TX",
  );
  const neighbour = data.jurisdictions[data.jurisdictions.findIndex(j => j.jurisdiction === "US-TX") - 1].jurisdiction;
  assert.deepEqual(summary(tx.findings), [
    "editable-inputs edit:other-value quantities.annualMiles",
    "editable-inputs edit:other-path quantities.annualTaxableSpending",
    "editable-inputs edit:default-origin quantities.litresPer100Km",
    "editable-inputs edit:default-only fixture:default-only",
    `editable-inputs edit:not-home-only column:${neighbour}`,
  ]);
  // A wrong Pennsylvania portion is caught as well.
  const portion = edit("city-income-portion");
  const off = { ...portion, effects: [{ path: "inputs.paCityIncomeTaxPercentOfGross", value: 2 }] };
  assert.deepEqual(summary(checkJurisdiction(data, only(["single"], [off]), "US-PA").findings), [
    "editable-inputs edit:city-income-portion inputs.paCityIncomeTaxPercentOfGross",
  ]);

  // An entered county rate prices the line alone; without that declaration the line cites no source ID.
  const undeclared = { ...edit("county-rate"), userEnteredLines: undefined };
  assert.deepEqual(summary(checkJurisdiction(data, only(["single"], [undeclared]), "US-TX").findings), [
    "source-ids edit:county-rate county-income",
  ]);
});

test("home estimates are timed for diagnosis only; a slow one keeps its fastest retry", () => {
  let now = 0;
  const slow = checkJurisdiction(data, only(["single"]), "US-TX", { clock: () => (now += 600) });
  assert.deepEqual(slow.barMilliseconds, [600, 600]);
  assert.deepEqual(slow.findings, []);
  // First timing 600 ms, retries 300 and 400 ms: 300 stands. A first timing within budget is not retried.
  const steps = [0, 600, 1000, 1300, 2000, 2400, 3000, 3005];
  const paused = checkJurisdiction(data, only(["single"]), "US-TX", { clock: () => steps.shift() ?? 0 });
  assert.deepEqual(paused.barMilliseconds, [300, 5]);
  assert.deepEqual(checkJurisdiction(data, only(["single"]), "US-TX").barMilliseconds, []);
});

test("NH publication requires the four DP-8 claims and a matching town lookup", () => {
  const ids = ["single-eitc", "hoh-eitc-two-children", "hoh-child-care", "mfj-eitc-two-children"];
  const claims = structuredClone(only(ids));
  assert.deepEqual(checkJurisdiction(data, claims, "US-NH").findings, []);
  const town = data.nhDp8Towns?.find(t => t.id === "manchester");
  assert.ok(town);
  for (const change of [{ equalizationRatio: 0.648 }, { stateEducationTaxPerThousand: 1.51 }])
    assert.throws(
      () => checkJurisdiction({ ...data, nhDp8Towns: [{ ...town, ...change }] }, claims, "US-NH"),
      /Manchester editor rates/,
    );
  for (const p of claims.profiles) p.caseFacts = p.caseFacts?.filter(f => f.jurisdiction !== "US-NH");
  const { findings } = checkJurisdiction(data, claims, "US-NH");
  assert.deepEqual(
    findings.map(f => [f.profile, f.view, f.path]),
    ids.flatMap(id => ["home", "column:US-NE"].map(view => [`${id}/owner`, view, "nh-low-moderate-property-relief"])),
  );
  assert.deepEqual(blockers(findings, launch, "US-NH")[0].issues, [732]);
});

for (const code of ["US-NM", "US-OK", "US-OR"] as const) {
  test(`${code} clears the editor checks and publishes with all 30 comparisons verified`, () => {
    const check = checkJurisdiction(data, launch, code);
    assert.deepEqual(check.findings, []);
    const entry = jurisdictionStatus(check, launch, [], new Set([code]));
    assert.deepEqual(entry, { status: "published", blockers: [] });
    assert.deepEqual(entry, status.jurisdictions[code]);
    assert.equal(jurisdictionStatus(check, launch, [], new Set()).status, "withheld");
  });
}

test("NM PIT-CG nonclaims are explicit in both tenures at home and in the NJ comparison", () => {
  // PIT-1, PIT-RC and the two spending and mileage tables in the wave 4 worksheet.
  for (const [id, homes, columns] of [
    ["hoh-eitc-two-children", [-8107.1368, -9686.1321], [-6891.6411, -9891.2208]],
    ["mfj-eitc-two-children", [-8742.457, -10321.4523], [-7663.3922, -10662.9719]],
  ] as const) {
    for (const tenure of profile(id).tenures) {
      for (const home of ["US-NM", "US-NJ"] as const) {
        const scenario = profileScenario(profile(id), tenure, home, "US-NM");
        const destination = home === "US-NM" ? undefined : "US-NM";
        const expected = (destination ? columns : homes)[tenure === "owner" ? 0 : 1];
        const total = () => {
          const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-NM");
          const nm = calculateHousehold(scenario, { ...data, jurisdictions }).results.find(
            r => r.jurisdiction === "US-NM",
          );
          assert.ok(nm);
          return nm.tax.netYearlyTax;
        };
        assert.deepEqual(scenario.filingUnit.nmPitRc, { qualifyingCare: {} });
        const signed = total();
        assert.ok(signed !== null && Math.abs(signed - expected) < 0.0001);
        delete scenario.filingUnit.nmPitRc;
        assert.equal(total(), null);
        const view = viewSchema.parse({ destination });
        applyTopicPending("Dependent care", scenario, view, new Map([["nmCareClaim", "none"]]));
        assert.deepEqual(scenario.filingUnit.nmPitRc, { qualifyingCare: {} });
        assert.equal(total(), signed);
        applyTopicPending("Dependent care", scenario, view, new Map([["nmCareClaim", ""]]));
        assert.equal(total(), null);
      }
    }
  }
});

test("publication links missing Nebraska Form 7203 and New Mexico PIT-CG facts to separate issues", () => {
  const ne = structuredClone(only(["mfj-child-care"]));
  ne.profiles[0].household.annualMiles = 10000;
  const reference = profileScenario(ne.profiles[0], "renter", "US-NE");
  const renter = ne.profiles[0].caseFacts?.find(f => f.jurisdiction === "US-NE" && f.tenure === "renter");
  assert.ok(renter?.filingUnit?.neForm7203ReservedAmount);
  delete renter.filingUnit.neForm7203ReservedAmount;
  const missing = profileScenario(ne.profiles[0], "renter", "US-NE");
  const household = calculateHousehold(missing, { ...data, jurisdictions: [column("US-NE")] }).results[0];
  assert.equal(household.tax.netYearlyTax, null);
  for (const result of [household.incomeTax, filed(missing, reference)]) {
    assert.equal(result.status, "incomplete");
    const gap = result.gaps.find(g => g.path === "ne-childcare-parent");
    assert.ok(gap);
    assert.deepEqual(citedIssues(gap.reason), [982]);
  }
  const neCheck = checkJurisdiction(data, ne, "US-NE");
  const nm = structuredClone(only(["mfj-eitc-two-children"]));
  assert.deepEqual(checkJurisdiction(data, nm, "US-NM").findings, []);
  nm.profiles[0].caseFacts = nm.profiles[0].caseFacts?.filter(f => f.jurisdiction !== "US-NM");
  const nmCheck = checkJurisdiction(data, nm, "US-NM");
  for (const [check, path, issue] of [
    [neCheck, "ne-childcare-parent", 982],
    [nmCheck, "nm-child-day-care", 669],
  ] as const) {
    const gap = blockers(check.findings, launch, check.jurisdiction).find(b => b.path === path);
    assert.deepEqual(gap?.issues, [issue], path);
  }
  // Other care gaps also cite #693. Neither replacement applies to them.
  const other: Finding = { check: "complete", profile: "single/renter", view: "home", path: "other", reason: "#693" };
  assert.deepEqual(blockers([other], launch, "US-NM")[0].issues, [693]);
});

test("blockers group by check, path and issue, sort canonically and map replaced issues", () => {
  const finding = (profile: string, path: string, reason: string): Finding => ({
    check: "complete",
    profile,
    view: "home",
    path,
    reason,
  });
  const grouped = blockers(
    [
      { ...finding("a/renter", "zeta", "No issue"), check: "source-ids" },
      finding("b/owner", "gap", "Needs a fact (#9)"),
      finding("a/owner", "gap", "Needs a fact (#9) again"),
      finding("a/owner", "gap", "Needs a fact (#9)"),
      finding("a/renter", "plain", "No issue named"),
      finding("a/renter", "other", "No issue named"),
      finding("a/renter", "old", "Closed work (#703)"),
    ],
    { issueLinks: { "US-TX:plain": 5, plain: 6, gap: 7 }, replacedIssues: { "703": 739 } },
    "US-TX",
  );
  assert.deepEqual(
    grouped.map(b => [b.check, b.path, b.issues, b.profiles]),
    [
      ["complete", "gap", [9], ["a/owner", "b/owner"]],
      ["complete", "old", [739], ["a/renter"]],
      ["complete", "other", [], ["a/renter"]],
      ["complete", "plain", [5], ["a/renter"]],
      ["source-ids", "zeta", [], ["a/renter"]],
    ],
  );
  // The same findings in another order give the same blockers.
  const reversed = blockers(
    [finding("a/renter", "plain", "No issue named"), finding("b/owner", "gap", "Needs a fact (#9)")],
    {},
  );
  assert.deepEqual(
    reversed.map(b => b.path),
    ["gap", "plain"],
  );
});

test("the editor scan reads only the input modules, without comments, and covers every entry's fields", () => {
  // The launch profiles' Social Security, pension, dependent care and DC Schedule ELC facts have controls.
  assert.deepEqual(editorBlockers(launch, editorSource()), []);
  const one = { ...only(["hoh-child-care"]), issueLinks: { "filingUnit.dependentCare": 730 } };
  const without =
    "filingStatus adults dependents age eligibleSsn grossAnnualWages " +
    "monthsInHome relationship fullTimeStudent permanentlyDisabled eitcQualifyingChild " +
    "childTaxCreditQualifyingChild otherDependentCreditEligible personId ageAtCare netExpenses dcChildCare";
  const found = editorBlockers(one, without);
  assert.deepEqual(
    found.map(b => [b.path, b.issues, b.profiles]),
    [["filingUnit.dependentCare", [730], ["hoh-child-care/owner", "hoh-child-care/renter"]]],
  );
  assert.deepEqual(editorBlockers(one, `${without} dependentCare`), []);
  // A field named only in a comment is not a control.
  for (const comment of ["// dependentCare", "/* dependentCare */", "x; // dependentCare"])
    assert.equal(editorBlockers(one, `${without}\n${withoutComments(comment)}`).length, 1, comment);
  // An entry's field without a control is reported against that entry.
  const rent = { ...one, editableInputs: { profiles: [], edits: [edit("rent")] } };
  assert.deepEqual(
    editorBlockers(rent, `${without} dependentCare monthlyQualifyingRent`).map(b => [b.path, b.profiles]),
    [["household.qualifyingRentMonths", ["edit:rent"]]],
  );
});

test("claim facts follow a single return while bill entries stay with the home and editor", () => {
  const candidate = structuredClone(launch);
  const single = candidate.profiles.find(p => p.id === "single");
  assert.ok(single);
  single.caseFacts = [
    {
      jurisdiction: "US-NE",
      tenure: "owner",
      filingUnit: { neForm7203ReservedAmount: 0 },
      homeOverrides: { home: "US-NE", year: 2026, nePtcQualifiedPaid: 37 },
    },
    {
      jurisdiction: "US-NE",
      tenure: "owner",
      edit: "property-bill",
      homeOverrides: { home: "US-NE", year: 2026, nePtcQualifiedPaid: 100 },
    },
  ];
  const parsed = publicationProfilesFileSchema.parse(candidate).profiles.find(p => p.id === "single");
  assert.ok(parsed);
  const owner = profileScenario(parsed, "owner", "US-NE");
  assert.equal(owner.homeOverrides?.nePtcQualifiedPaid, 37);
  assert.equal(owner.filingUnit.neForm7203ReservedAmount, 0);
  const otherHome = profileScenario(parsed, "owner", "US-TX", "US-NE");
  assert.equal(otherHome.homeOverrides, undefined);
  assert.equal(otherHome.filingUnit.neForm7203ReservedAmount, 0);
  assert.equal(profileScenario(parsed, "renter", "US-NE").filingUnit.neForm7203ReservedAmount, undefined);
  assert.equal(profileScenario(parsed, "owner", "US-TX").filingUnit.neForm7203ReservedAmount, undefined);
  const entry = editedScenario(owner, edit("ne-ptc-qualified-paid"));
  assert.ok(!("invalid" in entry));
  assert.equal(entry.homeOverrides?.nePtcQualifiedPaid, 259);
  assert.equal(owner.homeOverrides?.nePtcQualifiedPaid, 37);
  const check = checkJurisdiction(
    data,
    { ...candidate, editableInputs: { profiles: ["single"], edits: [edit("property-bill")] } },
    "US-NE",
  );
  assert.ok(check.runs.some(r => r.view === "edit:property-bill"));
  assert.deepEqual(
    check.findings.filter(f => f.view === "edit:property-bill"),
    [],
  );
  single.caseFacts[0].filingUnit = { laOtherFamilyIncome: 0 };
  assert.throws(() => publicationProfilesFileSchema.parse(candidate), /jurisdiction-specific/);
  single.caseFacts[0].filingUnit = { neForm7203ReservedAmount: 0 };
  assert.ok(single.caseFacts[0].homeOverrides);
  single.caseFacts[0].homeOverrides.home = "US-TX";
  assert.throws(() => publicationProfilesFileSchema.parse(candidate), /wrong home/);
});
