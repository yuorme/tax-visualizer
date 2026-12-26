// DC evidence for #916, kept outside states/ until the editor asks the rental question (#928).
// docs/verification/2026/us/p736-dc.md lists what changes when it moves.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { preview, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { launchCases } from "../../../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  captures,
  outcome,
  parseTable,
  type Row,
  readTable,
  scoreCase,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { type Evidence, evidenceSchema, withFacts } from "../../../../../scripts/us/acceptance/scope.ts";
import { productionYear } from "../../../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import type { PublicationProfilesFile } from "../../../../../src/us/data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";
import manifest from "./evidence.json" with { type: "json" };

type Prices = Record<string, number | null>;
type Rental = NonNullable<UsScenario["filingUnit"]["dcRental"]>;
const folder = import.meta.dirname;
const read = (name: string) => fs.readFileSync(path.join(folder, name), "utf8");

// A supplement equal to the largest award removes it. A larger one can only change the sales estimate.
const answers: Record<string, Rental> = {
  unsubsidized: { housing: "taxable-unassisted" },
  "full-supplement": { housing: "taxable-assisted", annualRentalSupplement: 1475 },
  exempt: { housing: "public-or-exempt" },
};
const chosen = "unsubsidized";
const renters = [
  "single",
  "single-eitc",
  "hoh-one-child",
  "hoh-eitc-two-children",
  "hoh-child-care",
  "mfj-eitc-two-children",
];
const homeRent = 2075; // ACS B25064. An assisted tenant has to enter the rent, so this answer needs it.

// Reviews and the digest belong to step 20. The placeholders let the real schema read everything else.
const evidence: Evidence = evidenceSchema.parse({
  ...manifest,
  findings: manifest.findings.map(f => ({
    ...f,
    review: "https://github.com/yuorme/tax-visualizer/pull/0#issuecomment-0",
  })),
  digest: "0".repeat(64),
});
const ctx = {
  data: productionYear(2026),
  launch: loadProfiles(2026),
  base: captures(),
  previous: readTable("triage", "live"),
};
const { data } = ctx;
const columns = data.jurisdictions.filter(j => j.jurisdiction === "US-CT" || j.jurisdiction === "US-DC");
const states = new Set(["DC"]);

function answered(answer: string): PublicationProfilesFile {
  const facts = evidence.facts.map(f => {
    if (f.claim.edit) return f;
    const payer = f.profile.startsWith("mfj-") && answer !== "exempt" && { eligibleClaimantIds: ["adult-1"] };
    return { ...f, claim: { ...f.claim, filingUnit: { dcRental: { ...answers[answer], ...payer } } } };
  });
  const launch = withFacts(ctx.launch, { ...evidence, facts });
  if (answer === "full-supplement")
    for (const p of launch.profiles) if (renters.includes(p.id)) p.household.monthlyQualifyingRent = homeRent;
  return launch;
}

const isRenter = (profile: string, tenure: string) => tenure === "renter" && renters.includes(profile);
const id = ({ state, profile, tenure }: { state: string; profile: string; tenure: string }) =>
  [state, profile, tenure].join("/");

// Launch exports for the 24 returns without a rental question, then six per answer.
function exported(launch: PublicationProfilesFile, rental: boolean) {
  const profiles = launch.profiles.map(p => ({ ...p, tenures: p.tenures.filter(t => isRenter(p.id, t) === rental) }));
  return [...launchCases(states, { ...launch, profiles }, data, true)];
}
const samples = new Map([
  ["", exported(ctx.launch, false)],
  ...Object.keys(answers).map((answer): [string, ReturnType<typeof exported>] => [
    answer,
    exported(answered(answer), true),
  ]),
]);

function scenarios(launch: PublicationProfilesFile, answer: string) {
  const found: { id: string; view: string; answer: string; scenario: UsScenario }[] = [];
  for (const p of launch.profiles)
    for (const tenure of p.tenures) {
      if (isRenter(p.id, tenure) !== !!answer) continue;
      const add = (view: string, scenario: UsScenario) =>
        found.push({ id: `DC/${p.id}/${tenure}`, view, answer, scenario });
      const home = profileScenario(p, tenure, "US-DC");
      add("home", home);
      add("column", profileScenario(p, tenure, "US-CT", "US-DC"));
      if (!launch.editableInputs.profiles.includes(p.id)) continue;
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, p.id, tenure, "US-DC")) continue;
        const claim = p.caseFacts?.find(
          f => f.jurisdiction === "US-DC" && f.tenure === tenure && f.edit === edit.id,
        )?.homeOverrides;
        const overrides = claim && { homeOverrides: { ...home.homeOverrides, ...claim } };
        const changed = editedScenario({ ...home, ...overrides }, edit);
        assert.ok(!("invalid" in changed), edit.id);
        add(edit.id, changed);
      }
    }
  return found;
}

const priced = [
  ...scenarios(ctx.launch, ""),
  ...Object.keys(answers).flatMap(answer => scenarios(answered(answer), answer)),
];
const run = "import runpy, sys; runpy.run_path(sys.argv[1])['main']()";
const output = execFileSync("python3", ["-Bc", run, path.join(folder, "worksheet.py")], {
  input: JSON.stringify({
    inputs: [...samples].flatMap(([answer, cases]) => cases.map(c => [answer, c.input])),
    cases: priced,
  }),
  encoding: "utf8",
  env: { ...process.env, PYTHONPATH: "scripts/us/acceptance" },
});
const split = output.trimEnd().lastIndexOf("\n") + 1;
const expected: Prices[] = JSON.parse(output.slice(split));

/** One table in the shape states/DC uses: the 24 settled returns plus six rows for one answer. */
function choose(csv: string, answer: string) {
  const [header, ...lines] = csv.trimEnd().split("\n");
  const at = header.split(",").indexOf("rental");
  assert.equal(at, 3);
  const cut = (line: string) => line.split(",").toSpliced(at, 1).join(",");
  const kept = lines.filter(line => ["", answer].includes(line.split(",")[at]));
  return `${[header, ...kept].map(cut).join("\n")}\n`;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dc916-"));
after(() => fs.rmSync(root, { recursive: true }));
function tables(answer: string) {
  const supplement = parseTable(choose(read("supplement.csv"), answer));
  const oracle = new Map([...ctx.base.oracle].filter(([key]) => key.startsWith("DC/")));
  for (const [key, row] of supplement) oracle.set(key, row);
  return { hand: parseTable(choose(read("hand.csv"), answer)), oracle, supplement: new Map<string, Row>() };
}

const near = (actual: number | undefined, value: number | null, label: string, limit = 0.000051) =>
  assert.ok(
    actual !== undefined && value !== null && Math.abs(actual - value) < limit,
    `${label}: ${actual}, expected ${value}`,
  );

const charges = [
  "sales",
  "property",
  "federal_gasoline",
  "state_gasoline",
  "county-income",
  "city-income",
  "dc-employer-only-paid-leave",
  "federal-social-security",
  "federal-medicare",
  "federal-additional-medicare",
];
const refundable = [
  "dc-child-tax-credit-conservative-default",
  "dc-eitc-with-children",
  "dc-eitc-without-children",
  "dc-keeping-child-care-affordable-credit",
  "dc-noncustodial-parent-eitc",
  "dc-schedule-h",
];
const lineId = (field: string) => field.replace("_gasoline", "-gasoline");

function checkCharges(label: string, { tax }: HouseholdJurisdictionResult, sheet: Prices) {
  for (const field of charges) {
    const lines = tax.lines.filter(l => l.id === lineId(field));
    assert.equal(lines.length, 1, `${label} ${field}`);
    near(lines[0].status === "inapplicable" ? 0 : lines[0].amount, sheet[field], `${label} ${field}`);
  }
}

function checkReturn(label: string, result: HouseholdJurisdictionResult, sheet: Prices) {
  const { tax, incomeTax } = result;
  assert.equal(tax.status, "complete", label);
  assert.equal(incomeTax.status, "complete", label);
  checkCharges(label, result, sheet);
  assert.equal(tax.lines.length, charges.length + 2, label);
  for (const field of ["state-income", "federal-income"])
    near(tax.lines.find(l => l.id === field)?.amount, sheet[field], `${label} ${field}`);
  near(tax.netYearlyTax, sheet.signed, `${label} signed`);
  const { federal: f, stateTaxes, stateReturn, estimatedStateLocalIncomeTaxPaid: paid } = incomeTax.value;
  const add = <T>(items: readonly T[], amount: (item: T) => number) => items.reduce((n, item) => n + amount(item), 0);
  const refunds = stateTaxes.flatMap(t => t.refundableCredits);
  const offsets = stateTaxes.flatMap(t => t.nonrefundableCredits);
  assert.ok(
    offsets.every(c => c.programId === "dc-dependent-care"),
    label,
  );
  for (const [field, amount] of Object.entries({
    agi: f.adjustedGrossIncome,
    benefits: add(stateReturn.bases, b => b.returnLines.socialSecuritySubtraction),
    "part-v": f.additionalLines.enhancedSeniorDeduction ?? 0,
    "form-2441": f.additionalLines.careTentativeCredit ?? 0,
    "fed-taxable": f.taxableIncome,
    regular: f.regularIncomeTax,
    amt: f.alternativeMinimumTax,
    used: f.additionalLines.dependentCareCredit ?? 0,
    saver: f.additionalLines.saversCredit,
    ctc: f.childTaxCredit,
    actc: f.additionalChildTaxCredit,
    eitc: f.earnedIncomeCredit,
    payment: paid.value,
    "dc-deduction": add(stateReturn.bases, b => b.deduction),
    "dc-taxable": add(stateReturn.bases, b => b.taxableIncome),
    "dc-before": add(stateTaxes, t => t.taxBeforeCredits),
    "dc-f-limit": stateReturn.bases[0].returnLines.itemizedReduction ?? 0,
    "state-refund": add(refunds, c => c.amount),
  }))
    near(amount, sheet[field], `${label} ${field}`);
  near(
    add(offsets, c => c.amount),
    sheet["dc-dependent-care"] ?? 0,
    `${label} line 21`,
  );
  for (const t of stateTaxes) assert.deepEqual(t.refundableCredits.map(c => c.programId).sort(), refundable, label);
  for (const program of refundable)
    near(
      add(
        refunds.filter(c => c.programId === program),
        c => c.amount,
      ),
      sheet[program],
      `${label} ${program}`,
    );
}

const price = (scenario: UsScenario, view: string) => {
  const jurisdictions = view === "column" ? columns : columns.filter(j => j.jurisdiction === "US-DC");
  const result = calculateHousehold(scenario, { ...data, jurisdictions }).results.at(-1);
  assert.ok(result);
  return result;
};

test("the committed DC rows are the worksheet's output for 24 returns and three answers for six renters", () => {
  assert.equal(output.slice(0, split), read("hand.csv"));
  const count = (answer: string) => samples.get(answer)?.length;
  assert.deepEqual(["", ...Object.keys(answers)].map(count), [24, 6, 6, 6]);
});

test("every DC home, Connecticut column and editor return matches the worksheet line by line", () => {
  const seen: Record<string, number> = { home: 0, column: 0, edit: 0 };
  priced.forEach(({ id, view, answer, scenario }, i) => {
    checkReturn([id, answer, view].join(" "), price(scenario, view), expected[i]);
    seen[view in seen ? view : "edit"]++;
  });
  assert.deepEqual(seen, { home: 42, column: 42, edit: 72 });

  // A transfer between two refundable credits leaves every total unchanged.
  const at = priced.findIndex(c => c.id === "DC/hoh-child-care/owner" && c.view === "home");
  const wrong = structuredClone(price(priced[at].scenario, "home"));
  assert.equal(wrong.incomeTax.status, "complete");
  const [credits] = wrong.incomeTax.value.stateTaxes.map(t => t.refundableCredits);
  for (const [program, change] of [
    ["dc-schedule-h", -14],
    ["dc-keeping-child-care-affordable-credit", 14],
  ] as const) {
    const credit = credits.find(c => c.programId === program);
    assert.ok(credit);
    credit.amount += change;
  }
  assert.throws(() => checkReturn("transfer", wrong, expected[at]), /transfer dc-/);
});

test("an unanswered DC rental withholds the total and the answer is worth more than $15", () => {
  let held = 0;
  const find = (id: string, view: string, answer: string) =>
    expected[priced.findIndex(c => c.id === id && c.view === view && c.answer === answer)];
  for (const p of ctx.launch.profiles.filter(p => renters.includes(p.id)))
    for (const [view, home] of [
      ["home", "US-DC"],
      ["column", "US-CT"],
    ] as const) {
      const id = `DC/${p.id}/renter`;
      const result = price(profileScenario(p, "renter", home, "US-DC"), view);
      assert.equal(result.tax.netYearlyTax, null, id);
      assert.equal(result.incomeTax.status, "incomplete", id);
      assert.deepEqual(
        result.incomeTax.gaps.map(g => g.path),
        ["quantities.housingSubsidyStatus"],
      );
      const full = find(id, view, "unsubsidized");
      const none = find(id, view, "exempt");
      checkCharges(id, result, full);
      const award = full["dc-schedule-h"];
      assert.ok(award !== null && award > 15 && full.signed !== null, id);
      near(full.signed + award, none.signed, `${id} ${view} spread`);
      held++;
    }
  assert.equal(held, 12);
});

test("PolicyEngine's two DC lines are rebuilt from its formulas before any replacement", () => {
  for (const [answer, cases] of samples) {
    const { hand, oracle } = tables(answer || chosen);
    for (const { input, digest } of cases) {
      const key = id(input);
      const sheet = hand.get(key);
      const pe = oracle.get(key);
      assert.ok(sheet && pe, key);
      assert.equal(pe.digest, digest, key);
      const check = (field: string, value: string, limit: number) =>
        near(Number(pe[field]), Number(sheet[value]), `${key} ${answer} ${field}`, limit);
      check("state_income_tax", "pe-net", 0.01);
      check("state_refundable_credits", "pe-refund", 0.01);
      check("adjusted_gross_income", "agi", 0.01);
      check("taxable_income", "fed-taxable", 0.02);
      check("income_tax", "federal-income", 3.01);
      check("eitc", "eitc", 1.61);
    }
  }
});

test("the 17 raw mismatches need exactly the proposed lines, and each answer then passes all six renters", () => {
  const compare = (answer: string, findings = evidence.findings) => {
    const table = tables(answer);
    const manifest = { ...evidence, findings };
    return [...(samples.get("") ?? []), ...(samples.get(answer) ?? [])].map(sample => ({
      sample,
      table,
      run: scoreCase(sample, table, manifest),
    }));
  };
  const lines = (key: string) => evidence.findings.filter(f => f.id === key);
  const mismatches = (runs: ReturnType<typeof compare>) =>
    runs.filter(r => outcome(r.run) === "mismatch").map(r => r.run.id);
  const base = compare(chosen);
  const pending = mismatches(base).filter(key => isRenter(key.split("/")[1], key.split("/")[2]));
  assert.equal(mismatches(base).length - pending.length, 17);
  assert.deepEqual(pending, ["DC/single/renter", "DC/hoh-one-child/renter", "DC/hoh-child-care/renter"]);
  assert.deepEqual(new Set(evidence.findings.map(f => f.id)), new Set(mismatches(base)));
  for (const { run, sample, table } of base) {
    assert.equal(acceptsRun(run), true, run.id);
    // Dropping any one line fails its case, so none is slack.
    for (const line of lines(run.id)) {
      const without = { ...evidence, findings: evidence.findings.filter(f => f !== line) };
      assert.equal(acceptsRun(scoreCase(sample, table, without)), false, `${run.id} ${line.line}`);
    }
  }
  // PolicyEngine always pays Schedule H. The other two answers need that refund replaced for all six.
  const [template] = evidence.findings;
  for (const answer of ["full-supplement", "exempt"]) {
    const { hand, oracle } = tables(answer);
    const refunds = renters.map(profile => {
      const key = `DC/${profile}/renter`;
      const modeled = Number(oracle.get(key)?.state_refundable_credits);
      assert.ok(hand.get(key)?.["review-refund"], key);
      return { ...template, id: key, line: "state_refundable_credits", modeled, replacement: "review-refund" };
    });
    const other = evidence.findings.filter(f => !refunds.some(r => r.id === f.id && r.line === f.line));
    const runs = compare(answer, [...other, ...refunds]);
    assert.equal(mismatches(runs).length, 23, answer);
    for (const { run } of runs) assert.equal(acceptsRun(run), true, `${answer} ${run.id}`);
  }
});

test("with the rental facts staged, the real preview passes 30 of 30", () => {
  const target = path.join(root, "DC");
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, "evidence.json"), JSON.stringify(evidence));
  fs.copyFileSync(path.join(folder, "worksheet.py"), path.join(target, "worksheet.py"));
  for (const name of ["hand.csv", "supplement.csv"])
    fs.writeFileSync(path.join(target, name), choose(read(name), chosen));
  const result = preview("DC", ctx, root, false);
  const { cases, pass, incomplete, rawMismatch, worst, publication } = summary(result);
  assert.deepEqual([cases, pass, incomplete, rawMismatch, publication], [30, 30, 0, 20, "withheld"]);
  assert.equal(worst?.id, "DC/mfj-senior-working/owner");
  near(worst.delta, 3, "worst", 0.0001);
  assert.deepEqual(result.checks.findings, []);
  // The editor scan reads each profile's filing unit but not its case facts, so it can't notice a missing question.
  assert.deepEqual(result.blockers, []);
});
