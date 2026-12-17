import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import * as pa from "../../../src/us/engine/state/local-income.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, input } from "../p6c-sc/helpers.ts";
import { child, household, near, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./review.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-PA") };
const credit = createStateCreditCalculator({ federalData: year.federal });

function renter(wages: number, premium: number, age: number, pension = 0, joint = false, dependent?: number) {
  const s = household("US-PA", {
    wages: joint ? [wages, 0] : [wages],
    status: joint ? "married-filing-jointly" : "single",
    adultAge: age,
    entries: { monthlyQualifyingRent: 0 },
    dependents: dependent
      ? [child(dependent, { id: "d", relationship: dependent === 10 ? "descendant" : "child" })]
      : [],
  });
  s.filingUnit.adults[0].annualHealthPremium = premium;
  if (pension) for (const adult of s.filingUnit.adults) adult.annualQualifyingPension = pension;
  return s;
}

function bar(s: UsScenario) {
  return calculateHousehold(s, data).results[0];
}

// Freeze the federal return and actual wage bases. Contradict the saved premium to detect a second wage calculation.
function filed(s: UsScenario, agi: number, eitc: number) {
  const {
    quantities,
    results: [result],
  } = calculateHousehold(s, data);
  const workers = complete(quantities.workers);
  const fixture = input(
    {
      id: "PA filed",
      jurisdiction: s.home,
      tenure: s.tenure,
      status: s.filingUnit.filingStatus,
      wages: workers.map(w => w.grossAnnualWages),
      income: agi,
      federalEitc: eitc,
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  assert.equal(fixture.federal.pass, "final");
  const filingUnit = structuredClone(s.filingUnit);
  filingUnit.adults[0].annualHealthPremium = 0;
  const x = {
    ...fixture,
    filingUnit,
    quantities,
    workers,
    jurisdictionInputs: result.inputs,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    federal: { ...fixture.federal, lines: { ...fixture.federal.lines, netIncomeTax: -eitc } },
    elections: { ...fixture.elections, state: "no-deduction" as const },
  };
  const bases = calculateStateBase(x);
  const candidates = stateBaseCandidates(x);
  assert.equal(candidates.status, bases.status);
  if (bases.status === "incomplete") {
    assert.equal(candidates.status, "incomplete");
    assert.equal(candidates.gaps[0].path, bases.gaps[0].path);
    return { gap: bases.gaps[0].path, total: null };
  }
  const [base] = bases.value;
  const schedule = complete(calculateStateSchedule({ ...x, base }));
  const state = complete(credit({ ...x, base, schedule })).netIncomeTax;
  const payroll = result.tax.lines
    .filter(l => l.category === "employee-payroll")
    .reduce((n, l) => n + (l.amount ?? 0), 0);
  const rate = x.jurisdictionInputs.cityEffectivePercentOfGross;
  assert.equal(rate.status, "available");
  const local =
    rate.origin === "Default"
      ? pa.paLocalWages(x)
      : { bill: result.tax.lines.find(l => l.id === "city-income")?.amount, refund: 0 };
  assert.ok(local.bill !== undefined);
  return { state, total: x.federal.lines.netIncomeTax + state + payroll + local.bill - local.refund };
}

function rows() {
  const totals: Record<string, number | string> = {};
  function show(label: string, s: UsScenario, agi?: number, eitc = 0) {
    const { tax, incomeTax } = bar(s);
    if (tax.status === "incomplete") {
      assert.equal(tax.eligibleForRanking, false);
      totals[label] = `gap ${incomeTax.status === "incomplete" ? incomeTax.gaps[0].path : tax.gaps[0].path}`;
    } else totals[label] = tax.netYearlyTax;
    if (agi !== undefined) {
      const f = filed(s, agi, eitc);
      totals[`${label} filed`] = f.total ?? `gap ${f.gap}`;
    }
  }
  for (const [w, pension, age, deferral, agi, eitc] of [
    [8700, 100, 67, 100, 2700, 0],
    [8750, 1, 61, 0, 2751, 212],
    [11999, 1, 61, 0, 12000, 575],
  ]) {
    const s = renter(w, w === 11999 ? 0 : 6000, age, pension);
    const a = s.filingUnit.adults[0];
    a.traditional401kAnnual = deferral;
    show(`${w} omitted`, s, agi, eitc);
    a.paPension = "unclassified";
    show(`${w} unclassified`, s, agi, eitc);
    a.paPension = "ordinary";
    show(`${w} ordinary`, s, agi, eitc);
    a.paPension = "taxable";
    show(`${w} local blank`, s, agi, eitc);
    a.paLocalTaxablePension = 0;
    show(`${w} state only`, s, agi, eitc);
    a.paLocalTaxablePension = pension;
    show(`${w} both`, s, agi, eitc);
  }
  for (const w of [18250, 5561, 5562]) {
    const s = renter(w, w === 18250 ? 18150 : w, w === 18250 ? 40 : 67, w === 18250 ? 0 : 3300, false, 10);
    if (w !== 18250) Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
    show(`${w} descendant`, s);
    for (const kind of ["grandchild", "other-descendant"] as const) {
      s.filingUnit.paDescendantRelationships = { d: kind };
      show(`${w} ${kind}`, s);
    }
  }
  show("zero PA wages", renter(8750, 8750, 40));
  show("ODC only", renter(18250, 18150, 40, 0, false, 17));
  const student = renter(8000, 0, 19);
  student.filingUnit.adults[0].claimableAsDependent = true;
  show("8000 claimable student", student);
  for (const w of [5561, 5562, 6000]) {
    const s = renter(w, w, 67, 500);
    show(`${w} blank class 500`, s);
    Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
    show(`${w} state only 500`, s);
  }
  const single = renter(8500, 8500, 67, 251);
  const a = single.filingUnit.adults[0];
  a.paPension = "unclassified";
  show("8500 unknown", single, 251);
  a.paPension = "ordinary";
  for (const amount of [0, 1, 200, 250, 251]) {
    a.paTaxablePension = amount;
    a.paLocalTaxablePension = 0;
    show(`8500 state ${amount}`, single, 251);
  }
  a.paPension = "taxable";
  delete a.paTaxablePension;
  a.paLocalTaxablePension = 251;
  show("8500 both", single, 251);
  const joint = renter(15000, 15000, 67, 150, true);
  for (const a of joint.filingUnit.adults) a.paPension = "unclassified";
  show("15000 unknown", joint, 300);
  for (const [first, second] of [
    [0, 0],
    [150, 0],
    [0, 150],
    [150, 100],
    [150, 101],
    [150, 150],
  ]) {
    joint.filingUnit.adults.forEach((a, i) => {
      const amount = i ? second : first;
      a.paPension = amount === a.annualQualifyingPension ? "taxable" : "ordinary";
      a.paTaxablePension = a.paPension === "ordinary" ? amount : undefined;
      a.paLocalTaxablePension = 0;
    });
    show(`15000 state ${first}/${second}`, joint, 300);
  }
  return totals;
}

// Run this revision's identical fixtures with each committed engine and its year data.
// The temporary exports leave the active checkout and Git worktrees untouched.
function replay(ref: string) {
  const dir = mkdtempSync(join(tmpdir(), "pa-961-"));
  try {
    const sha = execFileSync("git", ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], {
      encoding: "utf8",
    }).trim();
    const archive = join(dir, "source.tar");
    execFileSync("git", [
      "archive",
      "--output",
      archive,
      sha,
      "src",
      "scripts",
      "data/us",
      "package.json",
      "tests/us/p414-midwest/production.ts",
      "tests/us/p6c-sc",
      "tests/us/p8b/households.json",
    ]);
    execFileSync("tar", ["-xf", archive, "-C", dir]);
    symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
    mkdirSync(join(dir, "tests/us/p961"));
    for (const file of ["review.test.ts", "review.json", "golden.json"])
      copyFileSync(new URL(file, import.meta.url), join(dir, "tests/us/p961", file));
    const output = execFileSync(process.execPath, ["--import", "tsx", "tests/us/p961/review.test.ts", "--rows"], {
      cwd: dir,
      encoding: "utf8",
    });
    return { sha: sha.slice(0, 8), values: JSON.parse(output) as ReturnType<typeof rows> };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function compare(base: string, head: string) {
  const before = replay(base);
  const after = replay(head);
  const money = (x: number | string) => (typeof x === "number" ? (x >= 0 ? "+" : "") + x.toFixed(6) : x);
  console.log("Signed annual USD", before.sha, after.sha);
  for (const [name, value] of Object.entries(before.values)) {
    console.log([name, money(value), money(after.values[name])].join("\t"));
  }
}

// The old engine predates the new assertions. Export observations only in the
// temporary checkouts. Normal Node test runs always register the assertions.
if (process.argv[2] === "--rows") console.log(JSON.stringify(rows()));
else if (process.argv[2] === "--compare") compare(process.argv[3] ?? "174246f1", process.argv[4] ?? "HEAD");
else {
  const result = rows();

  function both(label: string, expected: number) {
    for (const key of [label, `${label} filed`]) {
      const total = result[key];
      assert.equal(typeof total, "number", key);
      near(Number(total), expected, key);
    }
  }

  function missing(label: string, path = "paPension") {
    assert.equal(result[label], `gap ${path}`, label);
    assert.equal(result[`${label} filed`], `gap ${path}`, `${label} filed`);
  }

  for (const { wages, ordinary, taxable } of golden.pensionPetitions) {
    test(`PA filed ${wages} freezes federal lines and uses the actual premium for both pension classifications`, () => {
      missing(`${wages} omitted`);
      missing(`${wages} unclassified`);
      both(`${wages} ordinary`, ordinary);
      both(`${wages} state only`, taxable);
    });
  }

  test("PA filed worker at the LST floor must resolve the local dollar", () => {
    missing("11999 local blank", "paLocalTaxablePension");
    missing("11999 omitted");
    both("11999 state only", golden.worksite.excluded);
    both("11999 both", golden.worksite.included);
  });

  test("PA entered zero replaces the petition and worker fee on the filed comparison", () => {
    for (const w of [8700, 11999]) {
      const s = renter(w, w === 8700 ? 6000 : 0, w === 8700 ? 67 : 61, w === 8700 ? 100 : 1);
      assert.ok(s.homeOverrides);
      s.homeOverrides.cityEffectivePercentOfGross = 0;
      const a = s.filingUnit.adults[0];
      if (w === 8700) a.traditional401kAnnual = 100;
      else a.paPension = "taxable";
      const result = filed(s, w === 8700 ? 2700 : 12000, w === 8700 ? 0 : 575);
      assert.equal(result.state, w === 8700 ? 75 : 310);
      near(result.total, w === 8700 ? 287.64 : 661.3228, "entered zero");
    }
  });

  test("PA partial pension creates the only eligible interval between two ineligible endpoints", () => {
    missing("8500 unknown");
    both("8500 state 0", review.single.ordinary);
    both("8500 state 1", review.single.first);
    both("8500 state 200", review.single.partial);
    both("8500 state 250", review.single.last);
    both("8500 state 251", review.single.above);
    both("8500 both", review.single.both);
  });

  test("PA one eligible dollar between exempt and taxable versus no possible petition", () => {
    const s = renter(8749, 8749, 67, 2);
    const a = s.filingUnit.adults[0];
    assert.equal(bar(s).tax.netYearlyTax, null);
    assert.equal(filed(s, 2, 0).gap, "paPension");
    Object.assign(a, { paPension: "ordinary", paTaxablePension: 1, paLocalTaxablePension: 0 });
    near(bar(s).tax.netYearlyTax, review.single.onlyDollar, "only eligible amount");
    near(filed(s, 2, 0).total, review.single.onlyDollar, "filed");
    const above = renter(8750, 8750, 67, 2);
    near(bar(above).tax.netYearlyTax, golden.zeroCompensation, "no eligible amount");
    near(filed(above, 2, 0).total, golden.zeroCompensation, "filed");
  });

  test("PA either spouse alone can activate the petition, and the combined portions control the last band", () => {
    missing("15000 unknown");
    both("15000 state 0/0", review.joint.ordinary);
    both("15000 state 150/0", review.joint.one);
    both("15000 state 0/150", review.joint.one);
    both("15000 state 150/100", review.joint.last);
    both("15000 state 150/101", review.joint.above);
    both("15000 state 150/150", review.joint.both);
  });

  test("PA tests each spouse first on both sides of the rounded joint petition ceiling", () => {
    const s = renter(15000, 15000, 67, 150, true);
    const data = year.jurisdictions.find(j => j.jurisdiction === "US-PA");
    assert.ok(data);
    const {
      quantities,
      results: [r],
    } = calculateHousehold(s, { ...year, jurisdictions: [data] });
    assert.equal(quantities.workers.status, "complete");
    const trials = pa.paPensionTrials({
      data,
      workers: quantities.workers.value,
      filingUnit: s.filingUnit,
      jurisdictionInputs: r.inputs,
    });
    const pairs = trials.map(facts => s.filingUnit.adults.map(a => pa.paRetirementCompensation(a, facts)));
    for (const [first, second] of [
      [1, 0],
      [150, 0],
      [150, 100],
      [150, 101],
    ]) {
      assert.ok(pairs.some(([a, b]) => a === first && b === second));
      assert.ok(pairs.some(([a, b]) => a === second && b === first));
    }
  });

  for (const { wages, grandchild, other, refundGap } of review.descendant) {
    test(`PA ${wages} tests the city refund threshold independently of the state relationship gap`, () => {
      const s = renter(wages, wages, 67, 3300, false, 10);
      Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
      const { tax, incomeTax } = bar(s);
      assert.equal(incomeTax.status, "incomplete");
      assert.equal(incomeTax.gaps[0].path, "paDescendantRelationships");
      assert.equal(
        tax.lines.some(l => l.id === "pa-philadelphia-wage-refund" && l.status === "missing"),
        refundGap,
      );
      near(Number(result[`${wages} grandchild`]), grandchild, "grandchild");
      near(Number(result[`${wages} other-descendant`]), other, "other descendant");
    });
  }
}
