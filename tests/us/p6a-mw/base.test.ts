import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  calculateStateBase,
  createStateBaseCalculator,
  stateBaseCandidates,
} from "../../../src/us/engine/state/base/index.ts";
import { rules } from "../../../src/us/engine/state/base/regions/mw/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

const cases = JSON.parse(fs.readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as GoldenCase[];
const regional = createStateBaseCalculator(rules);

for (const c of cases) {
  test(`P6a-mw independently calculated golden: ${c.id}`, () => {
    const input = inputFor(c);
    const options = { ...c.options, federalData: data.federal };
    assertExpected(complete(calculateStateBase(input, options)), c.expected);
    assertExpected(complete(regional(input, options)), c.expected);
    const candidates = [...complete(stateBaseCandidates(input, options))];
    assert.equal(candidates.length, 1);
    assertExpected(candidates[0].bases, c.expected);
    assertExpected([...complete(regional.candidates(input, options))][0].bases, c.expected);
  });
}

test("P6a-mw fixture hashes, production loader and every collector base program", () => {
  const root = path.join(import.meta.dirname, "inputs");
  const imports = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
  const sha = (p: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(root, p)))
      .digest("hex");
  for (const file of imports.files) {
    assert.equal(sha(file.fixturePath), file.fixtureSha256, file.fixturePath);
    assert.match(file.commit, /^[a-f0-9]{40}$/);
  }
  assert.equal(sha("2026/sources.yaml"), imports.sourceIndexSha256);
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-IA", "US-IL", "US-IN", "US-KS", "US-MI", "US-MN", "US-MO", "US-ND", "US-NE", "US-OH", "US-SD", "US-WI"],
  );
  const programs = data.jurisdictions.flatMap(j =>
    j.incomeTax.base.status === "available" ? j.incomeTax.base.programs.map(p => p.program) : [],
  );
  assert.equal(programs.length, 12);
  assert.deepEqual(programs.filter(p => p !== "verified-zero").sort(), Object.keys(rules).sort());
});

test("P6a-mw both passes preserve independently checked base results", () => {
  for (const c of cases.filter(c => !c.federalSubtraction && c.federalElection !== "itemized-income-tax")) {
    const input = inputFor({ ...c, preliminary: true });
    assertExpected(complete(calculateStateBase(input, { ...c.options, federalData: data.federal })), c.expected);
  }
});

test("P6a-mw rejects mismatched federal election for IA/ND and unsupported deductions", () => {
  for (const jurisdiction of ["US-IA", "US-ND"] as const) {
    for (const pair of [
      { federalElection: "standard", stateElection: "itemized" },
      { federalElection: "itemized-sales-tax", stateElection: "standard" },
    ] as const) {
      const input = inputFor({ jurisdiction, wages: [100000], ...pair });
      assert.equal(calculateStateBase(input).status, "incomplete");
      assert.equal(stateBaseCandidates(input).status, "incomplete");
    }
  }
  for (const jurisdiction of ["US-IL", "US-IN", "US-MI", "US-OH", "US-SD", "US-WI"] as const) {
    const input = inputFor({ jurisdiction, wages: [75000], stateElection: "itemized" });
    assert.equal(calculateStateBase(input).status, "incomplete");
    assert.equal(stateBaseCandidates(input).status, "incomplete");
  }
});

test("P6a-mw smaller itemization and federal-standard restrictions fail eagerly", () => {
  for (const jurisdiction of ["US-KS", "US-MN", "US-NE", "US-MO"] as const) {
    const input = inputFor({
      jurisdiction,
      wages: [100000],
      stateElection: "itemized",
      federalElection: "itemized-income-tax",
    });
    const options = { federalData: data.federal };
    assert.equal(calculateStateBase(input, options).status, "incomplete");
    assert.equal(stateBaseCandidates(input, options).status, "incomplete");
  }
  for (const jurisdiction of ["US-NE", "US-MO"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000], stateElection: "itemized", mortgage: 40000 });
    assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete");
  }
});

test("P6a-mw Missouri combined filing cannot select a joint schedule or arbitrary allocations", () => {
  const c = cases.find(c => c.id === "mo-73-percent");
  assert.ok(c);
  const input = inputFor(c);
  assertExpected(
    complete(calculateStateBase(input, { filing: "separate-on-one-return", deductionAllocation: [23506, 8694] })),
    c.expected,
  );
  for (const allocation of [[16100, 16100], [23506], [23506, 8694, 0], [23506, Number.NaN]]) {
    assert.equal(
      calculateStateBase(input, { filing: "separate-on-one-return", deductionAllocation: allocation }).status,
      "incomplete",
    );
  }
  for (const jurisdiction of [
    "US-IA",
    "US-IL",
    "US-IN",
    "US-KS",
    "US-MI",
    "US-MN",
    "US-ND",
    "US-NE",
    "US-OH",
    "US-SD",
    "US-WI",
  ] as const) {
    assert.equal(
      calculateStateBase(inputFor({ jurisdiction, wages: [40000, 35000] }), { filing: "separate-on-one-return" })
        .status,
      "incomplete",
    );
  }
});

test("P6a-mw Missouri itemization requires payroll data and honors missing inputs", () => {
  const c = cases.find(c => c.id === "mo-itemized-fica");
  assert.ok(c);
  const input = inputFor(c);
  assert.equal(calculateStateBase(input, c.options).status, "incomplete");
  const missing = structuredClone(data.federal);
  missing.payroll = { status: "missing", reason: "test missing payroll" };
  assert.equal(stateBaseCandidates(input, { ...c.options, federalData: missing }).status, "incomplete");
  assert.equal(
    calculateStateBase(input, { ...c.options, federalData: data.federal, itemizedIncomeOrSalesTax: -1 }).status,
    "incomplete",
  );
});

test("P6a-mw EITC-only dependents do not create personal exemptions", () => {
  for (const jurisdiction of ["US-IL", "US-IN", "US-KS", "US-MI", "US-MN", "US-OH", "US-WI"] as const) {
    const plain = inputFor({ jurisdiction, wages: [75000] });
    const child = inputFor({
      jurisdiction,
      wages: [75000],
      dependentFacts: [{ childTaxCreditQualifyingChild: false, otherDependentCreditEligible: false }],
    });
    assert.equal(complete(calculateStateBase(child))[0].exemptions, complete(calculateStateBase(plain))[0].exemptions);
  }
});

test("P6a-mw cash-gift rules require sourced federal data with either federal election in both passes", () => {
  for (const jurisdiction of ["US-KS", "US-MN"] as const) {
    for (const federalElection of ["standard", "itemized-income-tax"] as const) {
      for (const preliminary of [false, true]) {
        const input = inputFor({
          jurisdiction,
          wages: [100000],
          mortgage: 20000,
          gifts: 5000,
          stateElection: "itemized",
          federalElection,
          preliminary,
        });
        assert.equal(calculateStateBase(input).status, "incomplete");
        assert.equal(stateBaseCandidates(input).status, "incomplete");
        assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "complete");
      }
    }
  }
});
