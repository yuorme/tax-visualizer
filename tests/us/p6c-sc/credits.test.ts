import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { stateCreditCoverage, stateCreditRegistry } from "../../../src/us/engine/state/credits/index.ts";
import { credits, jurisdictions } from "../../../src/us/engine/state/credits/regions/sc/index.ts";
import { calculate, complete, type Fixture, input } from "./helpers.ts";

const golden: { cases: (Fixture & { entitlements?: Record<string, number> })[] } = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"),
);
function fixture(id: string): Fixture {
  const value = golden.cases.find(c => c.id === id);
  assert.ok(value, id);
  return value;
}

for (const example of golden.cases) {
  test(`independent 2026 South Central credit: ${example.id}`, () => {
    const result = complete(calculate(input(example)));
    const applied = Object.fromEntries(
      [...result.nonrefundableCredits, ...result.refundableCredits].map(c => [c.programId, c.amount]),
    );
    assert.deepEqual(applied, example.expected);
    assert.equal(result.netIncomeTax, example.net);
    for (const [id, amount] of Object.entries(example.entitlements ?? {})) {
      assert.equal(result.returnLines[`credit:${id}:entitlement`], amount, id);
    }
    assert.equal(result.returnLines.upstreamLine, 123);
    assert.equal(result.taxBeforeCredits, example.tax);
  });
}

test("South Central definitions and all seven jurisdictions are wired into the production registry", () => {
  for (const [id, definition] of Object.entries(credits)) assert.equal(stateCreditRegistry[id], definition);
  assert.deepEqual(jurisdictions, ["US-AL", "US-AR", "US-KY", "US-LA", "US-MS", "US-OK", "US-TN"]);
  for (const code of jurisdictions) assert.ok(stateCreditCoverage.jurisdictions.includes(code));
});

test("AR return order controls caps independently of collected order", () => {
  const value = input(fixture("AR-order-cap"));
  const before = calculate(value);
  assert.equal(value.data.incomeTax.credits.status, "available");
  if (value.data.incomeTax.credits.status === "available") value.data.incomeTax.credits.programs.reverse();
  assert.deepEqual(calculate(value), before);
});

test("AR separate-on-combined returns claim adults and children once and use each spouse's taxable income", () => {
  const whole = input({ ...fixture("AR-joint"), wages: [29000, 30000] });
  const first = structuredClone(whole);
  first.base.adultIds = ["adult-0"];
  first.base.filingStatus = "married-filing-separately";
  first.base.taxableIncome = 26500;
  const second = structuredClone(first);
  second.base.unitId = second.schedule.unitId = "spouse";
  second.base.adultIds = ["adult-1"];
  second.base.taxableIncome = 26600;
  const a = complete(calculate(first));
  const b = complete(calculate(second));
  assert.equal(a.returnLines["credit:ar-personal-credit:applied"], 87);
  assert.equal(b.returnLines["credit:ar-personal-credit:applied"], 29);
  assert.equal(a.returnLines["credit:ar-additional-credit:applied"], 60);
  assert.equal(b.returnLines["credit:ar-additional-credit:applied"], 55);
  assert.equal(a.netIncomeTax + b.netIncomeTax, 769);
});

test("KY separate units use the same combined household family size and income", () => {
  const whole = input({ ...fixture("KY-joint-two"), income: 22000, wages: [12000, 10000], tax: 200 });
  const first = structuredClone(whole);
  first.base.adultIds = ["adult-0"];
  first.base.filingStatus = "married-filing-separately";
  first.base.adjustedGrossIncome = 12000;
  const second = structuredClone(first);
  second.base.unitId = second.schedule.unitId = "spouse";
  second.base.adultIds = ["adult-1"];
  second.base.adjustedGrossIncome = 10000;
  second.schedule.scheduleTax = second.schedule.taxBeforeCredits = 100;
  const a = complete(calculate(first));
  const b = complete(calculate(second));
  // $22,000 is in the 90% band for two people, regardless of which spouse earned it.
  assert.equal(a.returnLines["credit:ky-family-size:applied"], 180);
  assert.equal(b.returnLines["credit:ky-family-size:applied"], 90);
  assert.equal(a.netIncomeTax + b.netIncomeTax, 30);
});

test("Oklahoma's frozen EITC retains the pre-2021 separate-filing prohibition", () => {
  const value = input(fixture("OK-frozen-maximum-1"));
  value.base.filingStatus = "married-filing-separately";
  assert.equal(complete(calculate(value)).returnLines["credit:ok-eitc:applied"], 0);
});

test("a joint childless couple qualifies if either spouse is within the frozen age range", () => {
  const value = input({ ...fixture("OK-age24"), status: "married-filing-jointly", adultAges: [24, 25] });
  assert.equal(complete(calculate(value)).returnLines["credit:ok-eitc:applied"], 27);
});

test("OK/LA filing-unit refunds are allocated once when a joint filing unit is split", () => {
  for (const id of ["OK-frozen-maximum-2", "LA-match-6500"]) {
    const value = input({ ...fixture(id), status: "married-filing-jointly" });
    const before = complete(calculate(value));
    const second = structuredClone(value);
    second.base.unitId = second.schedule.unitId = "spouse";
    second.base.adultIds = ["adult-1"];
    const after = complete(calculate(second));
    assert.ok(before.refundableCredits.some(c => c.amount > 0));
    assert.equal(
      after.refundableCredits.reduce((sum, c) => sum + c.amount, 0),
      0,
    );
  }
});

test("OK sales relief requires the applied state EITC and inherits its evidence", () => {
  const value = input(fixture("OK-frozen-maximum-1"));
  const set = value.data.incomeTax.credits;
  assert.equal(set.status, "available");
  if (set.status !== "available") return;
  const eitc = set.programs.find(p => p.program === "ok-frozen-federal-eitc");
  assert.ok(eitc);
  eitc.evidence.sources = [...eitc.evidence.sources, "dependency-test-marker"];
  const result = complete(calculate(value));
  const sales = result.refundableCredits.find(c => c.programId === "ok-sales-relief");
  assert.ok(sales?.evidence.sources.includes("dependency-test-marker"));
  set.programs = set.programs.filter(p => p !== eitc);
  const missing = calculate(value);
  assert.equal(missing.status, "incomplete");
  if (missing.status === "incomplete") assert.equal(missing.gaps[0].path, "ok-frozen-federal-eitc");
});

test("missing required numeric eligibility parameters produce a gap", () => {
  for (const [id, program, key] of [
    ["AR-joint", "ar-additional-low-income-credit", "joint-multiplier"],
    ["KY-seven-months", "ky-family-size-tax-credit", "qualifying-child-residence-over"],
    ["OK-child-residence", "ok-frozen-federal-eitc", "qualifying-child-age-under"],
  ]) {
    const value = input(fixture(id));
    const set = value.data.incomeTax.credits;
    assert.equal(set.status, "available");
    if (set.status !== "available") continue;
    const entry = set.programs.find(p => p.program === program);
    assert.ok(entry);
    delete entry.params[key];
    const missing = calculate(value);
    assert.equal(missing.status, "incomplete");
    if (missing.status === "incomplete") assert.equal(missing.gaps[0].path, key);
  }
});

test("disabled inventories are ignored; re-enabling an unknown program cannot silently award zero", () => {
  for (const code of jurisdictions) {
    const value = input({ ...fixture("AL-ordinary-zero"), jurisdiction: code });
    const active = complete(calculate(value));
    for (const set of [value.data.incomeTax.credits, value.data.housingCredits]) {
      if (set.status !== "available") continue;
      for (const p of set.programs.filter(p => p.params["not-yet-modelled"] === true)) {
        assert.ok(![...active.nonrefundableCredits, ...active.refundableCredits].some(c => c.programId === p.id));
        p.params["not-yet-modelled"] = false;
        assert.equal(calculate(value).status, "incomplete", p.id);
        p.params["not-yet-modelled"] = true;
      }
    }
  }
});

test("inventory property programs never deduct relief from the common housing bill a second time", () => {
  for (const code of jurisdictions) {
    const owner = input({ ...fixture("AL-ordinary-zero"), jurisdiction: code, ownerTax: 6000, homeValue: 400000 });
    const before = calculate(owner);
    owner.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
    assert.deepEqual(calculate(owner), before);
    owner.quantities.tenure = "renter";
    assert.deepEqual(calculate(owner), before);
  }
});
