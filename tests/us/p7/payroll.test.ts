import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { EmployeePayrollCalculator, TaxLine, WorkerWageBases } from "../../../src/us/contracts/stages.ts";
import type { Datum, Evidence, FilingStatus, Jurisdiction, ResolvedInput } from "../../../src/us/contracts/values.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData, Parameter } from "../../../src/us/data/schema.ts";
import { calculateEmployeePayroll } from "../../../src/us/engine/payroll/index.ts";

type Variation =
  | "missing-rate"
  | "unknown-program"
  | "inapplicable-set"
  | "missing-set"
  | "estimated-rate"
  | "estimated-premium"
  | "excluded-filing-status"
  | "partial-year"
  | "early-end"
  | "missing-weeks";
interface Fixture {
  id: string;
  jurisdiction: Jurisdiction;
  filingStatus?: FilingStatus;
  variation?: Variation;
  workers: {
    grossAnnualWages: number;
    section125Reduction?: number;
    traditional401kReduction?: number;
    roth401kPayment?: number;
    afterTaxPremium?: number;
    estimatedPremium?: boolean;
  }[];
  expected: { id: string; status: TaxLine["status"]; amount?: number }[];
}

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8"));
const originalGolden: { year: 2026; cases: Fixture[] } = read("golden.json");
const regionalGolden: { year: 2026; cases: Fixture[] } = read("regional-golden.json");
const wageBaseGolden: { year: 2026; cases: Fixture[] } = read("wage-base-golden.json");
const golden = {
  year: originalGolden.year,
  cases: [...originalGolden.cases, ...regionalGolden.cases, ...wageBaseGolden.cases],
};
const inputs = path.join(import.meta.dirname, "inputs");
const data = loadYear(2026, inputs);
const calculator: EmployeePayrollCalculator = calculateEmployeePayroll;
const entry = (value: number): ResolvedInput<"USD/year"> => ({
  status: "available",
  value,
  unit: "USD/year",
  origin: "User-entered",
  estimated: false,
});
function fixture(id: string): Fixture {
  const found = golden.cases.find(f => f.id === id);
  assert.ok(found, id);
  return found;
}
function programs(jurisdiction: JurisdictionData) {
  assert.equal(jurisdiction.employeePayroll.status, "available");
  if (jurisdiction.employeePayroll.status !== "available") throw new Error("Fixture must have payroll programs");
  return jurisdiction.employeePayroll.programs;
}
function available(param: Parameter | undefined): Extract<Datum, { status: "available" }> {
  assert.ok(param && typeof param === "object" && !Array.isArray(param) && "status" in param);
  assert.equal(param.status, "available");
  if (param.status !== "available") throw new Error("Fixture parameter must be available");
  return param;
}
function applyVariation(jurisdiction: JurisdictionData, variation: Variation | undefined): void {
  const list = programs(jurisdiction);
  const first = list[0];
  switch (variation) {
    case undefined:
    case "estimated-premium":
      return;
    case "missing-rate":
      first.params.rate = { status: "missing", unit: "fraction", reason: "Synthetic missing rate" };
      return;
    case "unknown-program":
      list.push({
        ...structuredClone(first),
        id: "unimplemented-worker-program",
        program: "unimplemented-worker-rule",
      });
      return;
    case "inapplicable-set":
      jurisdiction.employeePayroll = {
        status: "inapplicable",
        reason: "Synthetic program-set exemption",
        evidence: first.evidence,
      };
      return;
    case "missing-set":
      jurisdiction.employeePayroll = { status: "missing", reason: "Synthetic missing payroll inventory" };
      return;
    case "estimated-rate":
      available(first.params.rate).evidence = {
        ...first.evidence,
        estimated: true,
        basis: "derived",
        derivation: "Synthetic coverage test: unchanged numeric rate treated as estimated",
      };
      return;
    case "excluded-filing-status":
      first.filingStatuses = ["head-of-household"];
      return;
    case "partial-year":
      first.effective.from = "2026-07-01";
      return;
    case "early-end":
      first.effective.through = "2026-06-30";
      return;
    case "missing-weeks":
      list[1].params.weeks = { status: "missing", unit: "weeks/year", reason: "Synthetic missing week assumption" };
      return;
  }
}
function inputFor(f: Fixture): Parameters<EmployeePayrollCalculator>[0] {
  const filingUnit = parseScenario({
    country: "US",
    year: golden.year,
    home: f.jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: f.filingStatus ?? (f.workers.length === 2 ? "married-filing-jointly" : "single"),
      eligibleForFilingStatus: true,
      adults: f.workers.map((worker, index) => ({
        id: `worker-${index}`,
        age: (worker.traditional401kReduction ?? 0) + (worker.roth401kPayment ?? 0) > 24500 ? 50 : 40,
        eligibleSsn: true,
        grossAnnualWages: worker.grossAnnualWages,
      })),
      dependents: [],
    },
  }).filingUnit;
  const workers = f.workers.map((w, index): WorkerWageBases => {
    const section125 = w.section125Reduction ?? 0;
    const traditional = w.traditional401kReduction ?? 0;
    return {
      workerId: filingUnit.adults[index].id,
      grossAnnualWages: w.grossAnnualWages,
      federalIncomeWages: w.grossAnnualWages - section125 - traditional,
      socialSecurityWages: w.grossAnnualWages - section125,
      medicareWages: w.grossAnnualWages - section125,
      section125Reduction: section125,
      traditional401kReduction: traditional,
      roth401kPayment: w.roth401kPayment ?? 0,
      healthPremium: entry(w.afterTaxPremium ?? section125),
      healthPremiumTreatment: w.afterTaxPremium === undefined ? "section125" : "after-tax",
      treatmentOrigin: "User-entered",
      traditional401k: entry(traditional),
      roth401k: entry(w.roth401kPayment ?? 0),
    };
  });
  const original = data.jurisdictions.find(j => j.jurisdiction === f.jurisdiction);
  assert.ok(original);
  const jurisdiction = structuredClone(original);
  applyVariation(jurisdiction, f.variation);
  for (const [index, w] of f.workers.entries()) {
    if (w.estimatedPremium) {
      workers[index].healthPremium = {
        status: "available",
        value: w.afterTaxPremium ?? w.section125Reduction ?? 0,
        unit: "USD/year",
        origin: "Default",
        evidence: {
          ...programs(jurisdiction)[0].evidence,
          basis: "derived",
          estimated: true,
          derivation: "Synthetic estimated premium for coverage sensitivity tests",
        },
      };
    }
  }
  if (f.variation === "estimated-premium") {
    workers[0].healthPremium = {
      status: "available",
      value: 10000,
      unit: "USD/year",
      origin: "Default",
      evidence: {
        ...programs(jurisdiction)[0].evidence,
        basis: "derived",
        estimated: true,
        derivation: "Synthetic default premium estimate for provenance propagation",
      },
    };
  }
  const checked = validateYear({ ...data, jurisdictions: [jurisdiction] });
  return {
    filingUnit,
    workers,
    federal: checked.federal,
    jurisdiction: checked.jurisdictions[0],
    // The P7 worksheet assumes both workers held covered jobs on all four dates.
    ...(f.id === "nm-regional-two-workers" && { nmCoveredQuarters: { "worker-0": 4, "worker-1": 4 } }),
  };
}
function numeric(line: TaxLine): number {
  assert.ok(line.status === "calculated" || line.status === "estimated");
  return line.amount;
}
function assertAmount(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
}
function assertKnownPreserved(actual: readonly TaxLine[], expected: readonly TaxLine[]): void {
  assert.deepEqual(actual.slice(1), expected.slice(1));
  assert.equal(actual[0].status, "missing");
  assert.equal("amount" in actual[0], false);
}

test("P7 uses the production loader on unchanged selections from the pinned pilot and all regional collectors", () => {
  const manifest = read("inputs/imports.json");
  assert.equal(manifest.commit, "d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97");
  assert.equal(data.jurisdictions.length, 51);
  assert.equal(manifest.projections.length, 51);
  for (const projection of manifest.projections) {
    const raw = parse(fs.readFileSync(path.join(inputs, projection.target), "utf8"));
    const hash = createHash("sha256").update(JSON.stringify(raw[projection.selection])).digest("hex");
    assert.equal(hash, projection.selectionSha256, projection.sourcePath);
    const loaded = data.jurisdictions.find(j => j.jurisdiction === raw.jurisdiction);
    assert.deepEqual(loaded?.employeePayroll, raw.employeePayroll);
  }
  // P7 must neither depend on nor fabricate federal tax coverage.
  assert.equal(data.federal.payroll.status, "missing");
  const inventory = read("inputs/regional-inventory.json");
  const recorded = new Set<string>();
  for (const draft of inventory)
    for (const record of draft.records) {
      const column = data.jurisdictions.find(j => j.jurisdiction === record.jurisdiction);
      assert.ok(column);
      assert.deepEqual(
        programs(column).map(({ id, program }) => ({ id, program })),
        record.programs,
      );
      for (const program of record.programs) recorded.add(program.program);
      const lines = calculator(inputFor(fixture(`regional-${record.jurisdiction.slice(3).toLowerCase()}-ordinary`)));
      assert.ok(
        lines.every(line => line.status !== "missing"),
        record.jurisdiction,
      );
    }
  assert.equal(recorded.size, 36);
  for (const number of [450, 451])
    assert.equal(inventory.find((d: { pr: number }) => d.pr === number).records.length, 0);
});

test("P7 golden cases have unique IDs and independently authored expectations", () => {
  assert.equal(new Set(golden.cases.map(f => f.id)).size, golden.cases.length);
  assert.equal(golden.year, data.year);
  assert.equal(originalGolden.year, regionalGolden.year);
  assert.equal(originalGolden.year, wageBaseGolden.year);
});
for (const f of golden.cases) {
  test(`P7 golden: ${f.id}`, () => {
    const input = inputFor(f);
    const before = structuredClone(input);
    const lines = calculator(input);
    assert.deepEqual(input, before, "Payroll calculation must not mutate household or data inputs");
    assert.equal(lines.length, f.expected.length);
    assert.equal(new Set(lines.map(l => l.id)).size, lines.length);
    for (const [index, expected] of f.expected.entries()) {
      const line = lines[index];
      assert.equal(line.kind, "tax");
      assert.equal(line.category, "employee-payroll");
      assert.equal(line.jurisdiction, f.jurisdiction);
      assert.equal(line.id, expected.id);
      assert.equal(line.status, expected.status);
      if (expected.amount !== undefined) {
        const amount = numeric(line);
        assert.ok(Number.isFinite(amount));
        assertAmount(amount, expected.amount);
      } else {
        assert.equal("amount" in line, false, "Unknown/exempt amounts must not become zero");
      }
      if (line.status === "missing") {
        assert.ok(line.reason);
      } else {
        assert.ok(line.evidence.length);
        for (const e of line.evidence) for (const source of e.sources) assert.ok(data.sources[source], source);
        if (line.status === "inapplicable") assert.ok(line.reason);
        else
          assert.equal(
            line.status === "estimated",
            line.evidence.some(e => e.estimated),
          );
      }
    }
  });
}

test("CA excludes cafeteria premiums, retains retirement deferrals, and does not reuse federal wage bases", () => {
  const input = inputFor(fixture("ca-section125"));
  // Deliberately divergent bases catch accidental reuse of FICA or federal income-tax wages.
  const worker = { ...input.workers[0], federalIncomeWages: 1, socialSecurityWages: 2, medicareWages: 3 };
  const result = calculator({ ...input, workers: [worker] });
  assert.equal(numeric(result[0]), 1170);
  assert.equal(result.length, 2, "PFL must not be charged separately from CA SDI");
  assert.equal(numeric(result[1]), 0, "Employer UI/ETT must not be charged to employees");
  assert.equal(numeric(calculator(inputFor(fixture("ca-after-tax-premium")))[0]), 1300);
});

test("NY uses gross wages, caps each worker independently, and is invariant to worker order", () => {
  const withDeductions = calculator(inputFor(fixture("ny-gross-before-deductions")));
  assertAmount(numeric(withDeductions[0]), 224.64);
  assertAmount(numeric(withDeductions[1]), 31.2);
  const joint = inputFor(fixture("ny-joint-two-below"));
  const lines = calculator(joint);
  assertAmount(numeric(lines[0]), 449.28); // A household cap would incorrectly produce 411.91.
  assertAmount(numeric(lines[1]), 62.4); // Each worker has a separate weekly disability cap.
  assert.deepEqual(calculator({ ...joint, workers: [...joint.workers].reverse() }), lines);
});

test("explicit zero rates and shares are usable; missing/inapplicable/malformed parameters are gaps", () => {
  const baseline = inputFor(fixture("ca-after-tax-premium"));
  const expected = calculator(baseline);
  for (const key of ["rate", "employee-share"]) {
    const zero = structuredClone(baseline);
    available(programs(zero.jurisdiction)[0].params[key]).value = 0;
    assert.equal(numeric(calculator(zero)[0]), 0);
    for (const replacement of [
      undefined,
      { status: "missing", unit: "fraction", reason: "Not supplied" },
      {
        status: "inapplicable",
        unit: "fraction",
        reason: "Not a numeric value",
        evidence: programs(baseline.jurisdiction)[0].evidence,
      },
      { ...available(programs(baseline.jurisdiction)[0].params[key]), unit: "percent" },
    ] as const) {
      const input = structuredClone(baseline);
      const params = programs(input.jurisdiction)[0].params;
      if (replacement === undefined) delete params[key];
      else params[key] = structuredClone(replacement);
      const checked = validateYear({ ...data, jurisdictions: [input.jurisdiction] });
      assertKnownPreserved(calculator({ ...input, jurisdiction: checked.jurisdictions[0] }), expected);
    }
  }
});

test("CA requires explicit unlimited caps rather than guessing from a missing or numeric cap", () => {
  const baseline = inputFor(fixture("ca-uncapped"));
  for (const key of ["wage-ceiling", "annual-contribution-cap"]) {
    for (const replacement of [
      undefined,
      { status: "missing", unit: "USD/year", reason: "Unknown cap" },
      { status: "available", unit: "USD/year", value: 100, evidence: programs(baseline.jurisdiction)[0].evidence },
    ] as const) {
      const input = structuredClone(baseline);
      const params = programs(input.jurisdiction)[0].params;
      if (replacement === undefined) delete params[key];
      else params[key] = structuredClone(replacement);
      assertKnownPreserved(calculator(input), calculator(baseline));
    }
  }
});

test("NY's missing annual cap does not discard its independently known disability contribution", () => {
  const baseline = inputFor(fixture("ny-published-1000-weekly"));
  for (const replacement of [
    undefined,
    { status: "missing", unit: "USD/year", reason: "Cap not supplied" },
    {
      status: "inapplicable",
      unit: "USD/year",
      reason: "Not unlimited",
      evidence: programs(baseline.jurisdiction)[0].evidence,
    },
  ] as const) {
    const input = structuredClone(baseline);
    const params = programs(input.jurisdiction)[0].params;
    if (replacement === undefined) delete params["annual-cap"];
    else params["annual-cap"] = structuredClone(replacement);
    assertKnownPreserved(calculator(input), calculator(baseline));
  }
});

test("NY disability consumes the data's weekly cap and week count, including their estimate evidence", () => {
  const input = inputFor(fixture("ny-disability-below-cap"));
  const program = programs(input.jurisdiction)[1];
  // Synthetic 26-week assumption: 6239 / 26 > 120/week, hence 26 * 0.60 = 15.60.
  available(program.params.weeks).value = 26;
  program.evidence = { ...program.evidence, basis: "published", estimated: false };
  const lines = calculator(input);
  assert.equal(numeric(lines[1]), 15.6);
  assert.equal(lines[1].status, "estimated", "The consumed weeks datum carries independent estimate evidence");
  const weeks = available(program.params.weeks);
  assert.ok(lines[1].status === "estimated" && lines[1].evidence.includes(weeks.evidence));
  weeks.value = 0;
  const unknown = calculator(input);
  assert.equal(unknown[1].status, "missing");
  assert.equal("amount" in unknown[1], false);
  assert.deepEqual(unknown[0], lines[0]);
});

test("estimated parameter provenance stays on the affected payroll line", () => {
  const lines = calculator(inputFor(fixture("ca-estimated-rate")));
  assert.equal(lines[0].status, "estimated");
  assert.equal(lines[1].status, "calculated");
  assert.ok(lines[0].status === "estimated" && lines[0].evidence.some(e => e.basis === "derived"));
});

test("verified-zero requires sourced numeric zero and preserves the pilot TX estimate flag", () => {
  const tx = inputFor(fixture("tx-verified-zero"));
  const line = calculator(tx)[0];
  assert.equal(line.status, "estimated");
  assert.equal(numeric(line), 0);
  const input = inputFor(fixture("dc-employer-only"));
  assert.equal(calculator(input)[0].status, "calculated");
  const program = programs(input.jurisdiction)[0];
  for (const value of [1, undefined]) {
    if (value === undefined) delete program.params["annual-amount"];
    else available(program.params["annual-amount"]).value = value;
    const bad = calculator(input)[0];
    assert.equal(bad.status, "missing");
    assert.equal("amount" in bad, false);
  }
});

test("multiple dated versions produce one missing line per program without guessed proration", () => {
  const input = inputFor(fixture("ca-after-tax-premium"));
  const list = programs(input.jurisdiction);
  const original = calculator(input);
  const second = structuredClone(list[0]);
  list[0].effective.through = "2026-06-30";
  second.effective.from = "2026-07-01";
  list.push(second);
  const checked = validateYear({ ...data, jurisdictions: [input.jurisdiction] });
  const lines = calculator({ ...input, jurisdiction: checked.jurisdictions[0] });
  assertKnownPreserved(lines, original);
  assert.equal(lines.length, original.length);
});

test("all supported filing statuses and default/user-entered labels leave the payroll formula unchanged", () => {
  const base = inputFor(fixture("ca-section125"));
  const expected = calculator(base);
  const evidence: Evidence = programs(base.jurisdiction)[0].evidence;
  const worker = base.workers[0];
  const withDefaults: WorkerWageBases = {
    ...worker,
    healthPremium: { status: "available", value: 10000, unit: "USD/year", origin: "Default", evidence },
    traditional401k: { status: "available", value: 20000, unit: "USD/year", origin: "Default", evidence },
    roth401k: { status: "available", value: 5000, unit: "USD/year", origin: "Default", evidence },
    treatmentOrigin: "Default",
  };
  const defaultLines = calculator({ ...base, workers: [withDefaults] });
  assert.equal(defaultLines[0].status, expected[0].status);
  assertAmount(numeric(defaultLines[0]), numeric(expected[0]));
  assert.deepEqual(defaultLines[1], expected[1]);
  const head = { ...base, filingUnit: { ...base.filingUnit, filingStatus: "head-of-household" as const } };
  assert.deepEqual(calculator(head), expected);
});

test("DC uses the South Atlantic collector's annual-amount rule through the production loader", () => {
  const manifest = read("inputs/imports.json");
  const projection = manifest.projections.find((p: { target: string }) => p.target === "2026/south-atlantic/DC.yaml");
  assert.equal(projection.commit, "e5c15f62c23d13b2a32b29edd7386f59c5392011");
  const input = inputFor(fixture("dc-employer-only"));
  assert.equal(programs(input.jurisdiction)[0].program, "dc-employer-only-paid-leave-v1");
  const line = calculator(input)[0];
  assert.equal(line.status, "calculated");
  assert.equal(numeric(line), 0);
  assert.equal(line.id, "dc-employer-only-paid-leave");
});

test("WA consumes published total/share/cap data and retains known lines when one parameter is missing", () => {
  const baseline = inputFor(fixture("regional-wa-ordinary"));
  const known = calculator(baseline);
  assertAmount(numeric(known[0]), 807.159);
  assertAmount(numeric(known[1]), 580);
  assertAmount(numeric(known[2]), 209.456);
  assert.equal(known[0].status, "calculated");
  for (const key of ["total-rate", "employee-share", "wage-base-cap"]) {
    const input = structuredClone(baseline);
    delete programs(input.jurisdiction)[0].params[key];
    const result = calculator(input);
    assertKnownPreserved(result, known);
  }
  const unused = structuredClone(baseline);
  available(programs(unused.jurisdiction)[0].params["employee-rate"]).value = 0;
  available(programs(unused.jurisdiction)[0].params["annual-maximum"]).value = 0;
  assert.deepEqual(calculator(unused), known, "Unused derived summaries must not replace published factors");
  const unknown = calculator(inputFor(fixture("wa-regional-unknown-program")));
  assert.deepEqual(unknown.slice(0, known.length), known);
  assert.equal(unknown.at(-1)?.status, "missing");
});

test("irrelevant Default premium evidence stays out of SDI while a contributing premium is retained", () => {
  for (const id of ["ca-estimated-nonworker-premium", "ca-estimated-after-tax-premium"]) {
    const input = inputFor(fixture(id));
    const defaultPremium = input.workers.find(
      w => w.healthPremium.status === "available" && w.healthPremium.origin === "Default",
    )?.healthPremium;
    assert.ok(defaultPremium?.status === "available" && defaultPremium.origin === "Default");
    const line = calculator(input)[0];
    assert.ok(line.status === "calculated");
    assert.equal(line.evidence.includes(defaultPremium.evidence), false);
  }
  const input = inputFor(fixture("ca-default-estimated-premium"));
  const line = calculator(input)[0];
  const premium = input.workers[0].healthPremium;
  assert.ok(premium.status === "available" && premium.origin === "Default");
  assert.ok(line.status === "estimated" && line.evidence.includes(premium.evidence));
});

test("AK and RI exclude resolved employer-plan premiums even when paid after tax", () => {
  for (const [state, amount] of [
    ["ak", 200],
    ["ri", 440],
  ] as const) {
    const input = inputFor(fixture(`${state}-after-tax-plan-premium-estimated`));
    const worker = input.workers[0];
    assert.equal(worker.section125Reduction, 0);
    assert.equal(worker.healthPremiumTreatment, "after-tax");
    const premium = worker.healthPremium;
    assert.ok(premium.status === "available" && premium.origin === "Default");
    const line = calculator(input)[0];
    assert.equal(line.status, "estimated");
    assertAmount(numeric(line), amount);
    assert.ok(line.status === "estimated" && line.evidence.includes(premium.evidence));

    const known = calculator(input);
    worker.healthPremium = { status: "missing", unit: "USD/year", reason: "Unresolved employer-plan premium" };
    assertKnownPreserved(calculator(input), known);
  }
});

test("RI premium evidence depends on whether the resolved reduction changes capped wages", () => {
  for (const [id, amount, contributes] of [
    ["ri-estimated-premium-binding-cap", 1100, false],
    ["ri-estimated-premium-below-cap", 1045, true],
  ] as const) {
    const input = inputFor(fixture(id));
    const premium = input.workers[0].healthPremium;
    assert.ok(premium.status === "available" && premium.origin === "Default");
    const [line, zero] = calculator(input);
    assertAmount(numeric(line), amount);
    assert.equal(line.status, contributes ? "estimated" : "calculated");
    assert.ok(line.status === "calculated" || line.status === "estimated");
    assert.equal(line.evidence.includes(premium.evidence), contributes);
    assert.ok(zero.status === "calculated" && !zero.evidence.includes(premium.evidence));
  }
  const input = inputFor(fixture("ak-estimated-plan-premium-above-cap"));
  const premium = input.workers[0].healthPremium;
  assert.ok(premium.status === "available" && premium.origin === "Default");
  const line = calculator(input)[0];
  assert.ok(line.status === "estimated");
  assertAmount(line.amount, 271);
  assert.equal(line.evidence.includes(premium.evidence), false);
});

test("other regional exclusions retain after-tax premiums and Roth without consuming premium evidence", () => {
  for (const state of ["ca", "ct", "de", "me", "or", "vt"]) {
    const input = inputFor(fixture(`${state}-after-tax-retirement-audit`));
    const premium = input.workers[0].healthPremium;
    assert.ok(premium.status === "available" && premium.origin === "Default");
    for (const line of calculator(input)) {
      assert.ok(line.status === "calculated" || line.status === "estimated");
      assert.equal(line.evidence.includes(premium.evidence), false, line.id);
    }
  }
});

test("only retirement deduction fixtures above the ordinary limit use a catch-up-eligible adult", () => {
  for (const f of golden.cases) {
    const input = inputFor(f);
    for (const [index, worker] of input.workers.entries()) {
      if (worker.traditional401kReduction + worker.roth401kPayment > 24500) {
        assert.equal(input.filingUnit.adults[index].age, 50, f.id);
      } else {
        assert.equal(input.filingUnit.adults[index].age, 40, f.id);
      }
    }
  }
});

test("the HI prepaid-health rule never becomes an extra payroll tax", () => {
  const lines = calculator(inputFor(fixture("regional-hi-ordinary")));
  assert.equal(lines[1].id, "hi-prepaid-health-premium-limit");
  assert.equal(lines[1].status, "inapplicable");
  assert.equal("amount" in lines[1], false);
});

test("rate-form verified zero requires an explicit available zero percentage", () => {
  for (const code of ["nh", "ri"]) {
    const input = inputFor(fixture(`regional-${code}-ordinary`));
    const list = programs(input.jurisdiction);
    const index = list.findIndex(p => p.program === "verified-zero");
    const original = calculator(input);
    for (const value of [1, undefined]) {
      if (value === undefined) delete list[index].params.rate;
      else available(list[index].params.rate).value = value;
      const lines = calculator(input);
      assert.equal(lines[index].status, "missing");
      assert.equal("amount" in lines[index], false);
      assert.deepEqual(
        lines.filter((_, i) => i !== index),
        original.filter((_, i) => i !== index),
      );
    }
  }
});
