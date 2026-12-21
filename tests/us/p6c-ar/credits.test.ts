import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { data as region } from "../../../scripts/us/test-fixtures/south-central-credits.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type CreditInput, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { bindSelectedUnits } from "../../../src/us/engine/state/credits/selected-units.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type Fixture, input as makeInput } from "../p6c-sc/helpers.ts";

const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, file), "utf8");
const column = parse(read("inputs/AR.yaml"));
const schedule = parse(read("../p6b/inputs/2026/south-central/AR.yaml")).incomeTax.schedule;
const data = validateYear({
  ...region,
  sources: {
    ...region.sources,
    ...parse(read("../p6b/inputs/2026/sources.yaml")),
    ...parse(read("inputs/sources.yaml")),
  },
  jurisdictions: [{ ...column, incomeTax: { ...column.incomeTax, schedule } }],
});
interface ReturnExample {
  id: string;
  status?: Fixture["status"];
  wages: number[];
  children: number;
  election?: "itemized";
  taxable: number[];
  line28: number[];
  tax: number[];
  personal: number[];
  additional: number[];
  net: number[];
}
const golden: {
  cases: (Fixture & { entitlements?: Record<string, number> })[];
  returns: ReturnExample[];
  releasedChildReturns: {
    id: string;
    sourceReturn: string;
    standardTax: number;
    standardNet: number;
    itemizedDeduction: number;
    itemizedNet: number;
  }[];
} = JSON.parse(read("golden.json"));
const calculate = createStateCreditCalculator();

function named<T extends { id: string }>(fixtures: T[], id: string): T {
  const fixture = fixtures.find(f => f.id === id);
  assert.ok(fixture, id);
  return fixture;
}

function input(f: Fixture) {
  const result = makeInput(f, data);
  result.schedule.returnLines = { ...result.schedule.returnLines, arLine28: f.taxable ?? f.income };
  if (f.stateAdultIds) result.base.unitId = result.schedule.unitId = f.stateAdultIds.join("+");
  return result;
}

test("Arkansas credit input is the reviewed projection at 18e7b3b", () => {
  assert.equal(
    createHash("sha256").update(read("inputs/AR.yaml")).digest("hex"),
    "1db5c3b268debc6365bef6e4679ad5b23d20dc73b7278cca3ef716bffa0f7a52",
  );
});

for (const f of golden.cases) {
  test(`AR1000F credit worksheet ${f.id}`, () => {
    const value = input(f);
    const selectedUnits = f.stateAdultIds
      ? golden.cases.filter(c => c.stateAdultIds).map(c => (c === f ? value : input(c)))
      : undefined;
    const result = complete(createStateCreditCalculator({ selectedUnits })(value));
    assert.deepEqual(Object.fromEntries(result.nonrefundableCredits.map(c => [c.programId, c.amount])), f.expected);
    assert.equal(result.netIncomeTax, f.net);
    for (const [id, amount] of Object.entries(f.entitlements ?? {}))
      assert.equal(result.returnLines[`credit:${id}:entitlement`], amount);
  });
}

function scheduleInputs(f: ReturnExample): CreditInput[] {
  const split = f.taxable.length > 1;
  const income = f.wages.reduce((sum, wages) => sum + wages, 0);
  return f.taxable.map((taxable, i) => {
    const value = input({
      id: f.id,
      jurisdiction: "US-AR",
      tax: 0,
      expected: {},
      net: 0,
      income,
      wages: f.wages,
      taxable,
      stateAgi: split ? f.wages[i] : income,
      childAges: Array(f.children).fill(8),
      status: f.status ?? "married-filing-jointly",
      ...(split ? { stateStatus: "married-filing-separately", stateAdultIds: [`adult-${i}`] } : {}),
    });
    value.base.deduction = value.base.adjustedGrossIncome - taxable;
    value.base.election = value.elections.state = f.election ?? "standard";
    value.schedule = complete(calculateStateSchedule(value));
    return value;
  });
}

for (const f of golden.returns) {
  test(`AR1000F schedule through credits: ${f.id}`, () => {
    const inputs = scheduleInputs(f);
    // Neither the array order nor the order the caller calculates the spouse columns is a filing election.
    const calc = createStateCreditCalculator({ selectedUnits: inputs.toReversed() });
    for (const [i, value] of inputs.entries()) {
      const result = complete(calc(value));
      assert.equal(result.returnLines.arLine28, f.line28[i]);
      assert.equal(result.taxBeforeCredits, f.tax[i]);
      assert.deepEqual(
        result.nonrefundableCredits.map(c => c.amount),
        [f.personal[i], f.additional[i]],
      );
      assert.equal(result.netIncomeTax, f.net[i]);
    }
  });
}

function gap(result: ReturnType<typeof calculate>, path: string) {
  assert.equal(result.status, "incomplete");
  if (result.status === "incomplete") assert.equal(result.gaps[0].path, path);
}

for (const f of golden.releasedChildReturns) {
  test(`Arkansas released child: ${f.id}`, () => {
    const [value] = scheduleInputs(named(golden.returns, f.sourceReturn));
    const child = value.filingUnit.dependents[0];
    value.filingUnit.dependents.push({ ...child, id: "released-child", childTaxCreditQualifyingChild: false });
    value.schedule = complete(calculateStateSchedule(value));
    const result = complete(calculate(value));
    assert.equal(result.taxBeforeCredits, f.standardTax);
    assert.equal(result.netIncomeTax, f.standardNet);
    value.base.election = value.elections.state = "itemized";
    value.base.deduction = f.itemizedDeduction;
    value.base.taxableIncome = value.base.adjustedGrossIncome - f.itemizedDeduction;
    value.schedule = complete(calculateStateSchedule(value));
    assert.equal(complete(calculate(value)).netIncomeTax, f.itemizedNet);
  });
}

test("the selected line is required even when the base looks above the cutoff", () => {
  const value = input(golden.cases[0]);
  value.base.taxableIncome = 40000;
  value.schedule.returnLines = {};
  gap(calculate(value), "schedule.returnLines.arLine28");
});

test("an ITIN dependent's line 7B eligibility is unresolved, including alongside an eligible sibling", () => {
  const value = input({
    ...golden.cases[0],
    childAges: [10, 8],
    childEligibleSsns: [true, false],
    childOtherDependents: [false, true],
  });
  value.filingUnit.dependents[1].childTaxCreditQualifyingChild = false;
  gap(calculate(value), "filingUnit.dependents");
  value.filingUnit.dependents[1].otherDependentCreditEligible = false;
  assert.equal(complete(calculate(value)).nonrefundableCredits[0].amount, 58);
});

test("partial-year foster newborns and unspecified relatives need household or relationship facts", () => {
  for (const relationship of ["foster-child", "other"] as const) {
    const value = input({
      ...golden.cases[0],
      childAges: [0],
      childMonths: [2],
      dependentRelationships: [relationship],
    });
    gap(calculate(value), "filingUnit.dependents");
  }
});

test("line 34 precedes line 36 even if the collector lists it last", () => {
  const value = input(named(golden.cases, "AR-order-cap"));
  const credits = value.data.incomeTax.credits;
  assert.ok(credits.status === "available");
  credits.programs.reverse();
  assert.deepEqual(
    complete(calculate(value)).nonrefundableCredits.map(c => c.amount),
    [29, 21],
  );
});

test("the combined return requires matching columns covering both adults", () => {
  const inputs = scheduleInputs(named(golden.returns, "separate-combined"));
  const [primary, spouse] = inputs;
  gap(calculate(primary), "selectedUnits");
  gap(calculate(spouse), "selectedUnits");
  for (const units of [[primary], [spouse, spouse], [primary, { ...spouse, schedule: primary.schedule }]])
    gap(createStateCreditCalculator({ selectedUnits: units })(primary), "selectedUnits");
  const unrelated = structuredClone(primary);
  gap(createStateCreditCalculator({ selectedUnits: inputs })(unrelated), "selectedUnits");
  spouse.base.adultIds = primary.base.adultIds;
  gap(createStateCreditCalculator({ selectedUnits: inputs })(primary), "selectedUnits");
});

test("two valid spouse pairs must have distinct unit IDs", () => {
  const [primary, spouse] = scheduleInputs(named(golden.returns, "separate-combined"));
  spouse.base.unitId = spouse.schedule.unitId = primary.base.unitId;
  assert.throws(() => bindSelectedUnits([primary, spouse])(primary), { path: "selectedUnits" });
});

test("a spouse's selected liability must be finite and nonnegative", () => {
  const [primary, spouse] = scheduleInputs(named(golden.returns, "separate-combined"));
  for (const liability of [-1, Number.NaN, Infinity]) {
    spouse.schedule.taxBeforeCredits = liability;
    assert.throws(() => bindSelectedUnits([primary, spouse])(primary), { path: "selectedUnits" });
  }
});

test("each selected pair must contain an adult and the pairs must partition the filing unit", () => {
  const [primary, spouse] = scheduleInputs(named(golden.returns, "separate-combined"));
  primary.base.adultIds = primary.filingUnit.adults.map(adult => adult.id);
  // Coverage of every adult alone would accept the spouse's ID twice.
  assert.throws(() => bindSelectedUnits([primary, spouse])(primary), { path: "selectedUnits" });
  spouse.base.adultIds = [];
  assert.throws(() => bindSelectedUnits([primary, spouse])(primary), { path: "selectedUnits" });
});

test("a selected group snapshots the candidate, evidence and caller-owned line maps", () => {
  const [primary, spouse] = scheduleInputs(named(golden.returns, "separate-combined"));
  const evidence = { sources: ["spouse-schedule"], vintage: "2026", basis: "published" as const, estimated: false };
  const units = [primary, { ...spouse, evidence: [evidence] }];
  const calc = createStateCreditCalculator({ selectedUnits: units });
  units.pop();
  spouse.schedule.taxBeforeCredits = 0;
  spouse.schedule.returnLines = {};
  evidence.sources = [];
  const result = complete(calc(spouse));
  assert.equal(result.netIncomeTax, 939);
  for (const c of result.nonrefundableCredits) assert.ok(c.evidence.sources.includes("spouse-schedule"));
});

test("both columns require the spouse's selected line and the preceding personal credit", () => {
  const units = scheduleInputs(named(golden.returns, "separate-combined"));
  const [primary, spouse] = units;
  const lines = spouse.schedule.returnLines;
  spouse.schedule.returnLines = {};
  const missingLine = createStateCreditCalculator({ selectedUnits: units });
  for (const unit of units) gap(missingLine(unit), "schedule.returnLines.arLine28");
  spouse.schedule.returnLines = lines;
  const credits = primary.data.incomeTax.credits;
  assert.ok(credits.status === "available");
  credits.programs = credits.programs.filter(p => p.program !== "ar-personal-tax-credit");
  gap(createStateCreditCalculator({ selectedUnits: units })(primary), "ar-personal-tax-credit");
});

test("a mixed filing status or deduction election cannot settle a combined return", () => {
  const units = scheduleInputs(named(golden.returns, "separate-combined"));
  const [primary, spouse] = units;
  spouse.base.filingStatus = "single";
  const mixedStatus = createStateCreditCalculator({ selectedUnits: units });
  gap(mixedStatus(primary), "selectedUnits");
  gap(mixedStatus(spouse), "selectedUnits");
  spouse.base.filingStatus = "married-filing-separately";
  spouse.base.election = "itemized";
  gap(createStateCreditCalculator({ selectedUnits: units })(primary), "selectedUnits");
});

test("a regional calculator sees immutable selected units and inherits their evidence only when read", () => {
  const units = scheduleInputs(named(golden.returns, "separate-combined"));
  const value = units[0];
  const marker = "upstream-pair";
  const calc = createStateCreditCalculator({
    selectedUnits: units.map(unit => ({
      ...unit,
      evidence: [{ sources: [marker], vintage: "2026", basis: "published", estimated: false }],
    })),
    registry: {
      "ar-personal-tax-credit": { order: 10, scope: "state-unit", calculate: () => ({ amount: 0 }) },
      "ar-additional-low-income-credit": {
        order: 20,
        scope: "state-unit",
        calculate: ({ selectedUnits, input }) => {
          assert.ok(Object.isFrozen(selectedUnits));
          assert.ok(selectedUnits);
          assert.equal(input.filingUnit.filingStatus, "married-filing-jointly");
          for (const pair of selectedUnits) {
            assert.equal(pair.base.filingStatus, "married-filing-separately");
            for (const part of [
              pair,
              pair.base,
              pair.schedule,
              pair.base.adultIds,
              pair.base.returnLines,
              pair.schedule.returnLines,
            ])
              assert.ok(Object.isFrozen(part));
          }
          return { amount: 0 };
        },
      },
    },
  });
  const [unread, read] = complete(calc(value)).nonrefundableCredits;
  assert.ok(!unread.evidence.sources.includes(marker));
  assert.ok(read.evidence.sources.includes(marker));
});

test("Arkansas inventory entries are excluded from the ordinary wage return", () => {
  const value = input(golden.cases[0]);
  const result = complete(calculate(value));
  for (const set of [value.data.incomeTax.credits, value.data.housingCredits]) {
    assert.ok(set.status === "available");
    for (const program of set.programs.filter(p => p.params["not-yet-modelled"] === true)) {
      assert.ok(![...result.nonrefundableCredits, ...result.refundableCredits].some(c => c.programId === program.id));
      program.params["not-yet-modelled"] = false;
      gap(calculate(value), program.program);
      program.params["not-yet-modelled"] = true;
    }
  }
});
