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

const cases = [
  "golden.json",
  "round2-golden.json",
  "round3-golden.json",
  "round4-golden.json",
  "round5-golden.json",
  "round6-golden.json",
  "round7-golden.json",
  "mo-worksheet-rounding-golden.json",
].flatMap(file => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8")) as GoldenCase[]);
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
  // The frozen collector predates the production IA pension and surtax rule.
  const expected = [...programs.filter(p => p !== "verified-zero"), "ia-resident-income-v2", "ia-resident-income-v3"];
  expected.push("ia-resident-income-v4", "il-resident-income-v2", "mo-combined-return-v2"); // #813 senior returns.

  expected.push("il-resident-income-v3"); // Schedule M line 15, both federal repayment methods.
  expected.push("in-resident-income-v2"); // Production CT-40 and Schedule 5 postdate the pinned collector.
  expected.push("in-resident-income-v4"); // Schedule 2 retirement deductions and CT-40.
  expected.push("in-resident-income-v3"); // IT-40 Schedule 2 line 5 Social Security and Tier 1 railroad deduction.
  expected.push("nd-resident-income-v2"); // ND-1 senior deductions and pension classifications.
  expected.push("nd-resident-income-v3"); // ND-1 Social Security and Railroad Tier 1 benefit exclusions.
  expected.push("mi-resident-income-v2", "oh-resident-income-v3"); // #870 senior returns.
  expected.push("oh-resident-income-v4"); // #1050 disability benefits.
  expected.push("oh-resident-income-v2"); // Filed Ohio medical lines and dependent filers postdate the collector.
  expected.push("ks-resident-income-v2", "ne-resident-income-v2"); // #852 senior returns.
  expected.push("mn-resident-income-v2", "wi-resident-income-v3"); // #834 senior returns.
  expected.push("wi-resident-income-v2"); // The filed care-benefit wage addition postdates the collector.
  assert.deepEqual(expected.sort(), Object.keys(rules).sort());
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

test("P6a-mw Nebraska retains its greater-deduction rule and federal-standard restrictions", () => {
  for (const jurisdiction of ["US-NE"] as const) {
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
    assert.equal(stateBaseCandidates(input, { federalData: data.federal }).status, "incomplete");
  }
});

test("P6a-mw KS/MN standard does not read irrelevant missing itemized expenses", () => {
  for (const jurisdiction of ["US-KS", "US-MN"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000], mortgage: 40000 });
    input.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No itemized tax fact" };
    const expected =
      jurisdiction === "US-KS"
        ? { deduction: 3605, exemptions: 9160, taxableIncome: 87235 }
        : { deduction: 15300, exemptions: 0, taxableIncome: 84700 };
    assertExpected(complete(calculateStateBase(input)), [expected]);
    const candidates = [...complete(stateBaseCandidates(input))];
    assert.equal(candidates.length, 1);
    assertExpected(candidates[0].bases, [expected]);
  }
});

test("P6a-mw Nebraska rejects a smaller standard under both entry points", () => {
  const input = inputFor({
    jurisdiction: "US-NE",
    wages: [100000],
    mortgage: 40000,
    federalElection: "itemized-income-tax",
  });
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(stateBaseCandidates(input).status, "incomplete");
});

test("P6a-mw Missouri rounds the capped-SALT net-income-tax share before multiplying", () => {
  const c = cases.find(c => c.id === "mo-city-tax-before-salt-proration");
  assert.ok(c);
  const input = inputFor(c);
  const options = { ...c.options, federalData: data.federal };
  const expected = [{ deduction: 132073, taxableIncome: 472927 }];
  assertExpected(complete(calculateStateBase(input, options)), expected);
  for (const candidate of complete(stateBaseCandidates(input, options))) {
    assertExpected(candidate.bases, expected);
  }
  // MO-A worksheet line 5 enters 21%, 22%, 22%; line 7 multiplies the $10,400 allowed SALT.
  for (const [paid, removed] of [
    [21490, 2184],
    [21500, 2288],
    [21510, 2288],
  ]) {
    const boundaryInput = inputFor({
      jurisdiction: "US-MO",
      wages: [605000],
      stateElection: "itemized",
      federalElection: "itemized-income-tax",
      ownerTax: 100000 - paid,
      mortgage: 100000,
      options: { itemizedIncomeOrSalesTax: paid },
    });
    const boundaryOptions = { federalData: data.federal, itemizedIncomeOrSalesTax: paid };
    const direct = complete(calculateStateBase(boundaryInput, boundaryOptions));
    const candidates = [...complete(stateBaseCandidates(boundaryInput, boundaryOptions))];
    assert.equal(candidates.length, 1);
    for (const bases of [direct, candidates[0].bases]) {
      assert.equal(134257 - bases[0].deduction, removed);
    }
  }
});

test("P6a-mw Missouri spouse IDs remain unique through direct and candidate APIs", () => {
  for (const c of cases.filter(c => c.jurisdiction === "US-MO" && c.wages.length === 2)) {
    const input = inputFor(c);
    const options = { ...c.options, federalData: data.federal };
    for (const bases of [
      complete(calculateStateBase(input, options)),
      ...[...complete(stateBaseCandidates(input, options))].map(c => c.bases),
    ]) {
      assert.equal(new Set(bases.map(b => b.unitId)).size, input.filingUnit.adults.length);
    }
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
