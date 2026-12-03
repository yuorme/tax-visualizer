import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import {
  calculateStateBase,
  createStateBaseCalculator,
  stateBaseCandidates,
} from "../../../src/us/engine/state/base/index.ts";
import { coverageLimits, rules } from "../../../src/us/engine/state/base/regions/sa/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

const golden: GoldenCase[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
test("registering the region replaces an unsupported base with Maryland's published worked result", () => {
  const c = golden.find(c => c.id === "md-alert-example1-10000");
  assert.ok(c);
  const input = inputFor(c);
  assert.equal(createStateBaseCalculator()(input).status, "incomplete");
  assertExpected(complete(calculateStateBase(input, { federalData: data.federal })), c.expected);
});
for (const c of golden) {
  test(`P6a-sa independent golden: ${c.id}`, () => {
    const options = { federalData: data.federal, ...c.options };
    const input = inputFor(c);
    assertExpected(complete(calculateStateBase(input, options)), c.expected);
    const candidates = [...complete(stateBaseCandidates(input, options))];
    assert.equal(
      candidates.length,
      c.jurisdiction === "US-DE" &&
        c.wages.length === 2 &&
        (c.stateElection ?? "standard") === "standard" &&
        !c.dependents &&
        !c.dependentAges?.length
        ? 2
        : 1,
    );
    assert.equal(candidates[0].filing, "federal-unit");
    assertExpected(candidates[0].bases, c.expected);
  });
}

test("production loader reads exact selections for all eight jurisdictions and every collected base ID is accounted for", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-DE", "US-FL", "US-GA", "US-MD", "US-NC", "US-SC", "US-VA", "US-WV"],
  );
  const root = path.join(import.meta.dirname, "inputs");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
  const hash = (file: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(root, file)))
      .digest("hex");
  for (const f of manifest.files) assert.equal(hash(f.fixturePath), f.fixtureSha256, f.fixturePath);
  assert.equal(hash("2026/sources.yaml"), manifest.sourceIndexSha256);
  const ids = new Set<string>();
  for (const jurisdiction of data.jurisdictions) {
    assert.equal(jurisdiction.incomeTax.base.status, "available");
    if (jurisdiction.incomeTax.base.status !== "available") throw new Error("Fixture");
    for (const p of jurisdiction.incomeTax.base.programs) {
      assert.ok(Object.hasOwn(rules, p.program), p.program);
      ids.add(p.program);
      if (Object.hasOwn(coverageLimits, p.program)) {
        assert.equal(p.params["modelled-at-launch"], false);
        assert.equal(rules[p.program], "component");
      }
    }
  }
  assert.equal(ids.size, 14);
  assert.equal(Object.keys(coverageLimits).length, 4);
  assert.equal(Object.hasOwn(rules, "verified-zero"), false);
  // All source records referenced by selected inputs are checked by loadYear; reject hidden source drift too.
  assert.deepEqual(parse(fs.readFileSync(path.join(root, "2026/sources.yaml"), "utf8")), data.sources);
});

test("permitted federal/state deduction pairs remain explicit, without automatically selecting a deduction", () => {
  for (const jurisdiction of ["US-DE", "US-NC"] as const) {
    for (const federalElection of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
      for (const stateElection of ["standard", "itemized"] as const) {
        assert.equal(
          calculateStateBase(inputFor({ jurisdiction, wages: [100000], federalElection, stateElection }), {
            federalData: data.federal,
          }).status,
          "complete",
        );
      }
    }
  }
  for (const jurisdiction of ["US-GA", "US-VA"] as const) {
    for (const [federalElection, stateElection] of [
      ["standard", "itemized"],
      ["itemized-income-tax", "standard"],
      ["itemized-sales-tax", "standard"],
    ] as const) {
      assert.equal(
        calculateStateBase(inputFor({ jurisdiction, wages: [100000], federalElection, stateElection }), {
          federalData: data.federal,
        }).status,
        "incomplete",
      );
    }
  }
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-MD", wages: [100000], stateElection: "itemized" }), {
      federalData: data.federal,
    }).status,
    "incomplete",
  );
  for (const jurisdiction of ["US-FL", "US-WV"] as const) {
    for (const stateElection of ["standard", "itemized"] as const) {
      assert.equal(calculateStateBase(inputFor({ jurisdiction, wages: [100000], stateElection })).status, "incomplete");
    }
  }
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-SC", wages: [100000], stateElection: "itemized" })).status,
    "incomplete",
  );
});

test("unsupported separate state returns retain coverage gaps; invalid allocations never masquerade as joint filing", () => {
  for (const jurisdiction of ["US-FL", "US-GA", "US-MD", "US-NC", "US-SC", "US-VA", "US-WV"] as const) {
    const input = inputFor({ jurisdiction, wages: [70000, 30000] });
    assert.equal(calculateStateBase(input, { filing: "separate-on-one-return" }).status, "incomplete");
    assert.equal(calculateStateBase(input, { deductionAllocation: [1, 2] }).status, "incomplete");
  }
});

test("accepted wage exclusions and spouse identity drive GA and MD allocations in either worker order", () => {
  for (const reverse of [false, true]) {
    const ga = inputFor({ jurisdiction: "US-GA", wages: [7000, 8000], premiums: [3000, 0], ages: [62, 61] });
    const md = inputFor({ jurisdiction: "US-MD", wages: [50000, 5000], traditional: [0, 4000] });
    if (reverse) {
      ga.workers = [...ga.workers].reverse();
      md.workers = [...md.workers].reverse();
    }
    assertExpected(complete(calculateStateBase(ga)), [{ adjustedGrossIncome: 8000, subtractions: 4000 }]);
    assertExpected(complete(calculateStateBase(md)), [
      { adjustedGrossIncome: 50000, subtractions: 1000, returnLines: { twoIncomeSubtraction: 1000 } },
    ]);
  }
});

test("NC counts only CTC children; other dependents still qualify for general state exemptions", () => {
  for (const jurisdiction of ["US-NC", "US-GA", "US-MD", "US-SC", "US-VA", "US-WV"] as const) {
    const input = inputFor({ jurisdiction, wages: [20000], dependents: 1 });
    input.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
    input.filingUnit.dependents[0].otherDependentCreditEligible = true;
    const [base] = complete(calculateStateBase(input));
    assert.equal(
      base.exemptions,
      { "US-NC": 0, "US-GA": 5000, "US-MD": 6400, "US-SC": 5040, "US-VA": 1860, "US-WV": 4000 }[jurisdiction],
    );
  }
});

test("preliminary bases read provisional federal lines in both passes, and after-tax premiums enter medical once", () => {
  for (const preliminary of [true, false]) {
    const c = {
      jurisdiction: "US-VA" as const,
      wages: [100000],
      federalElection: "itemized-income-tax" as const,
      stateElection: "itemized" as const,
      medical: 15000,
      premiums: [5000],
      afterTax: true,
      preliminary,
    };
    assertExpected(complete(calculateStateBase(inputFor(c), { federalData: data.federal })), [
      { deduction: 10000, taxableIncome: 89070 },
    ]);
  }
});

test("itemization needs sourced shared federal parameters, and standard deductions do not read missing expenses", () => {
  const input = inputFor({ jurisdiction: "US-NC", wages: [100000] });
  input.quantities.annualUnreimbursedMedical = { status: "missing", unit: "USD/year", reason: "Not supplied" };
  assert.equal(calculateStateBase(input).status, "complete");
  input.elections.state = "itemized";
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete");
});

test("program dispatch and financial amounts depend on collected parameters rather than the state name", () => {
  const input = inputFor({ jurisdiction: "US-GA", wages: [40000], ages: [62] });
  input.data.jurisdiction = "US-AK";
  if (input.data.incomeTax.base.status !== "available") throw new Error("Fixture");
  const p = input.data.incomeTax.base.programs.find(p => p.program === "ga-retirement-earned-income-exclusion-v1");
  assert.ok(p);
  const cap = p.params["earned-income-cap"];
  if (typeof cap !== "object" || !("value" in cap)) throw new Error("Fixture");
  cap.value = 4000;
  assertExpected(complete(calculateStateBase(input)), [{ subtractions: 4000, taxableIncome: 21000 }]);
});
