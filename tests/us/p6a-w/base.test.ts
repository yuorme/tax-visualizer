import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  calculateStateBase,
  createStateBaseCalculator,
  stateBaseCandidates,
} from "../../../src/us/engine/state/base/index.ts";
import { itemizedAfterTaxRemoval, roundedRatio } from "../../../src/us/engine/state/base/regions/w/common.ts";
import { rules, westBaseCoverage } from "../../../src/us/engine/state/base/regions/w/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

type WestCase = Omit<GoldenCase, "expected"> & { expected: GoldenCase["expected"] | "rejected-election" };
const cases: WestCase[] = ["golden.json", "itemized-golden.json", "local-income-golden.json"].flatMap(file =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8")),
);
const variants: (Pick<WestCase, "id" | "federalElection" | "stateElection" | "expected"> & { inputFrom: string })[] =
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "oregon-election-variants.json"), "utf8"));
for (const { inputFrom, ...variant } of variants) {
  const original = cases.find(c => c.id === inputFrom);
  assert.ok(original, inputFrom);
  cases.push({ ...original, ...variant });
}
const options = (c: WestCase) => ({ ...c.options, federalData: data.federal });
const regional = createStateBaseCalculator(rules);

test("West ratio scaling preserves exact halves when its product exceeds the safe integer range", () => {
  // Cancel the common factor 450359962720: 1803 / 20000 × 10000 = 901.5, rounded half up.
  assert.equal(roundedRatio(811999012784160, 9007199254400000, 10000), 902);
});

test("Idaho's four-place tax-removal ratio rounds down just below the midpoint", () => {
  const worksheet = { deduction: 378_940_013_531, itemizedBeforeLimitation: 400_000_014_283 };
  const remaining = itemizedAfterTaxRemoval(worksheet, 10_000, 4);
  assert.equal(worksheet.deduction - remaining, 9_473);
});

test("Colorado rounds the positive federal taxable line after the medical floor", () => {
  const input = inputFor({
    jurisdiction: "US-CO",
    wages: [100020],
    federalElection: "itemized-sales-tax",
    stateElection: "itemized",
    medical: 10000,
    mortgage: 15000,
  });
  // The $7,501.50 medical floor leaves $2,498.50. Positive taxable income is $82,521.50.
  const [base] = complete(calculateStateBase(input, { federalData: data.federal }));
  assert.equal(base.returnLines.signedFederalTaxableIncome, 82522);
  assert.equal(base.taxableIncome, 82522);
});

test("Colorado rounds the loss magnitude at fifty cents before adding back state tax", () => {
  const options = { itemizedIncomeOrSalesTax: 9_000, federalData: data.federal };
  // The 0.5% gift floors end in 51, 50 and 49 cents. The losses end in 49, 50 and 51 cents.
  for (const [wages, mortgage, line1, taxable] of [
    [32_702, 23_366, -500, 8_500],
    [32_700, 23_364, -501, 8_499],
    [32_698, 23_362, -501, 8_499],
  ]) {
    const input = inputFor({
      jurisdiction: "US-CO",
      wages: [wages],
      gifts: 1000,
      stateElection: "itemized",
      federalElection: "itemized-income-tax",
      mortgage,
      options,
    });
    const [base] = complete(calculateStateBase(input, options));
    assert.equal(base.returnLines.signedFederalTaxableIncome, line1);
    assert.equal(base.taxableIncome, taxable);
  }
});

for (const c of cases) {
  test(`West independent golden: ${c.id}`, () => {
    const input = inputFor(c);
    const before = structuredClone(input);
    if (c.expected === "rejected-election") {
      for (const calculate of [calculateStateBase, regional]) {
        for (const result of [calculate(input, options(c)), calculate.candidates(input, options(c))]) {
          assert.equal(result.status, "incomplete");
          assert.deepEqual(
            result.gaps.map(gap => gap.path),
            ["elections.state"],
          );
        }
      }
      assert.deepEqual(input, before);
      return;
    }
    const result = complete(calculateStateBase(input, options(c)));
    assertExpected(result, c.expected);
    assert.deepEqual(result, complete(regional(input, options(c))), "production registry includes the regional rule");
    const iterable = complete(stateBaseCandidates(input, options(c)));
    const candidates = [...iterable];
    assert.equal(candidates.length, 1, "West follows the federal filing unit without spouse allocation");
    assert.equal(candidates[0].filing, "federal-unit");
    assert.deepEqual(candidates[0].bases, result);
    assert.deepEqual([...iterable], candidates, "reusable candidates");
    assert.deepEqual(
      result[0].adultIds,
      input.filingUnit.adults.map(a => a.id),
    );
    assert.equal(result[0].filingStatus, input.filingUnit.filingStatus);
    assert.equal(result[0].election, input.elections.state);
    assert.deepEqual(input, before, "input is immutable");
  });
}

test("fixtures preserve the twelve-jurisdiction base inventory and pinned source provenance", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-AK", "US-AZ", "US-CO", "US-HI", "US-ID", "US-MT", "US-NM", "US-NV", "US-OR", "US-UT", "US-WA", "US-WY"],
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  const hash = (file: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(import.meta.dirname, "inputs", file)))
      .digest("hex");
  for (const file of manifest.files) {
    assert.match(file.commit, /^[a-f0-9]{40}$/);
    assert.equal(hash(file.fixturePath), file.fixtureSha256, file.fixturePath);
  }
  assert.equal(hash("2026/sources.yaml"), manifest.sourceIndexSha256);
  const found = new Set<string>();
  for (const j of data.jurisdictions) {
    assert.equal(j.incomeTax.base.status, "available");
    if (j.incomeTax.base.status !== "available") throw new Error("fixture");
    for (const p of j.incomeTax.base.programs) {
      found.add(p.program);
      assert.ok(p.program === "verified-zero" || rules[p.program], p.program);
      if (p.params["model-enabled"] === false) assert.ok(Object.hasOwn(westBaseCoverage.limits, p.program));
    }
  }
  // These production return programs postdate the twelve-state collector.
  assert.deepEqual(
    [
      ...found,
      "az-dependent-care-subtraction-v1",
      "az-resident-base-v2",
      "ca-resident-base-v2",
      "ca-resident-base-v3",
      "or-resident-base-v2",
      "co-federal-taxable-base-v2",
      "hi-resident-base-v2",
      "id-dependent-care-deduction-v1",
      "id-resident-base-v2",
      "mt-federal-taxable-base-v2",
      "nm-resident-base-v2",
      "ut-resident-agi-base-v2",
    ].sort(),
    [...Object.keys(rules), "verified-zero"].sort(),
  );
  assert.equal(Object.keys(westBaseCoverage.limits).length, 6);
});

test("required federal elections and prohibited spouse arrangements fail through both public APIs", () => {
  for (const jurisdiction of ["US-CO", "US-MT", "US-NM", "US-UT"] as const) {
    for (const [federalElection, stateElection] of [
      ["standard", "itemized"],
      ["itemized-income-tax", "standard"],
      ["itemized-sales-tax", "standard"],
    ] as const) {
      const input = inputFor({ jurisdiction, wages: [100000], federalElection, stateElection });
      assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete");
      assert.equal(stateBaseCandidates(input, { federalData: data.federal }).status, "incomplete");
    }
  }
  for (const jurisdiction of data.jurisdictions.map(j => j.jurisdiction)) {
    const input = inputFor({ jurisdiction, wages: [90000, 30000] });
    assert.equal(
      calculateStateBase(input, { federalData: data.federal, filing: "separate-on-one-return" }).status,
      "incomplete",
    );
    assert.equal(
      calculateStateBase(input, { federalData: data.federal, deductionAllocation: [0, 0] }).status,
      "incomplete",
    );
  }
});

test("zero bases require no-deduction and reject federal subtraction", () => {
  for (const jurisdiction of ["US-AK", "US-NV", "US-WA", "US-WY"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000] });
    assert.equal(
      calculateStateBase({ ...input, elections: { ...input.elections, state: "standard" } }).status,
      "incomplete",
    );
    assert.equal(
      calculateStateBase({ ...input, elections: { ...input.elections, state: "itemized" } }).status,
      "incomplete",
    );
    assert.equal(
      calculateStateBase({
        ...input,
        pass: "final",
        federal: {
          pass: "final",
          lines: input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt,
        },
        federalTaxSubtraction: 1,
      }).status,
      "incomplete",
    );
  }
});

test("independent itemization requires current federal parameters; disabled special facts cannot be activated", () => {
  for (const jurisdiction of ["US-AZ", "US-ID", "US-OR"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000], stateElection: "itemized", gifts: 1000 });
    assert.equal(calculateStateBase(input).status, "incomplete");
    assert.equal(stateBaseCandidates(input).status, "incomplete");
    assert.equal(
      calculateStateBase(input, { federalData: { ...data.federal, year: 2027 } as unknown as typeof data.federal })
        .status,
      "incomplete",
    );
  }
  for (const jurisdiction of ["US-AZ", "US-HI", "US-ID"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000] });
    if (input.data.incomeTax.base.status !== "available") throw Error("fixture");
    for (const p of input.data.incomeTax.base.programs.filter(p => p.params["model-enabled"] === false)) {
      p.params["model-enabled"] = true;
      assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete");
      assert.equal(stateBaseCandidates(input, { federalData: data.federal }).status, "incomplete");
      p.params["model-enabled"] = false;
    }
  }
});

test("Oregon checks the larger deduction through both public APIs", () => {
  const itemized = inputFor({
    jurisdiction: "US-OR",
    wages: [100000],
    stateElection: "itemized",
    gifts: 1000,
    mortgage: 2500,
  });
  for (const calculate of [calculateStateBase, regional]) {
    const options = { federalData: data.federal };
    const [base] = complete(calculate(itemized, options));
    assert.equal(base.taxableIncome, 97000);
    assert.deepEqual([...complete(calculate.candidates(itemized, options))][0].bases, [base]);
  }
  for (const facts of [
    { stateElection: "standard" as const, gifts: 1000, mortgage: 3411 },
    {
      stateElection: "standard" as const,
      gifts: 1000,
      mortgage: 2500,
      federalElection: "itemized-income-tax" as const,
    },
    { stateElection: "itemized" as const, mortgage: 2909 },
    { stateElection: "itemized" as const, gifts: 499 },
    { stateElection: "itemized" as const, gifts: 500 },
    { stateElection: "itemized" as const, gifts: 501 },
    { stateElection: "itemized" as const, medical: 7499 },
    { stateElection: "itemized" as const, medical: 7500 },
    { stateElection: "itemized" as const, medical: 7501 },
    { stateElection: "standard" as const, mortgage: 25000, federalElection: "itemized-income-tax" as const },
  ]) {
    const input = inputFor({ jurisdiction: "US-OR", wages: [100000], ...facts });
    for (const calculate of [calculateStateBase, regional]) {
      assert.equal(calculate(input, { federalData: data.federal }).status, "incomplete", JSON.stringify(facts));
      assert.equal(calculate.candidates(input, { federalData: data.federal }).status, "incomplete");
    }
  }
});

test("Oregon excludes state tax before rounding eligible lines for the deduction election", () => {
  for (const id of [
    "OR-tax-exclusion-fractional-election-federal-itemized",
    "OR-medical-whole-dollar-election-federal-itemized",
    "OR-category-lines-round-independently-federal-itemized",
    "OR-medical-lines-round-independently",
    "OR-section68-fractional-category-lines",
  ]) {
    const c = cases.find(c => c.id === id);
    assert.ok(c, id);
    const input = inputFor({ ...c, stateElection: "standard" });
    for (const calculate of [calculateStateBase, regional]) {
      assert.equal(calculate(input, options(c)).status, "incomplete", id);
      assert.equal(calculate.candidates(input, options(c)).status, "incomplete", id);
    }
  }
});

test("Hawaii rejects below-standard itemization through both public APIs", () => {
  for (const facts of [
    { mortgage: 7999 },
    { status: "head-of-household" as const, dependents: 1, mortgage: 11999 },
    { status: "married-filing-jointly" as const, wages: [60000, 40000], mortgage: 15999 },
    { gifts: 499 },
    { gifts: 500 },
    { gifts: 501 },
    { medical: 7499 },
    { medical: 7500 },
    { medical: 7501 },
    { wages: [100007], medical: 15500 },
    { wages: [100100], gifts: 8500 },
    { wages: [99999], ownerTax: 1000, options: { itemizedIncomeOrSalesTax: 5000 } },
    { ownerTax: 1000, options: { itemizedIncomeOrSalesTax: 5000 } },
    { wages: [100001], ownerTax: 1000, options: { itemizedIncomeOrSalesTax: 5000 } },
    // Before Pease this exceeds standard; after the subject cap it is only $2,000.
    { wages: [1000000], mortgage: 10000 },
  ]) {
    const c = { jurisdiction: "US-HI" as const, wages: [100000], ...facts, stateElection: "itemized" as const };
    const input = inputFor(c);
    const opts = { ...c.options, federalData: data.federal };
    for (const calculate of [calculateStateBase, regional]) {
      assert.equal(calculate(input, opts).status, "incomplete", JSON.stringify(facts));
      assert.equal(calculate.candidates(input, opts).status, "incomplete");
    }
  }
});

test("every unsupported program is guarded by program ID after its descriptive metadata is removed", () => {
  for (const j of data.jurisdictions) {
    if (j.incomeTax.base.status !== "available") throw Error("fixture");
    for (const p of j.incomeTax.base.programs.filter(p => Object.hasOwn(westBaseCoverage.limits, p.program))) {
      const input = inputFor({ jurisdiction: j.jurisdiction, wages: [100000] });
      if (input.data.incomeTax.base.status !== "available") throw Error("fixture");
      const unsupported = input.data.incomeTax.base.programs.find(program => program.program === p.program);
      assert.ok(unsupported);
      delete unsupported.params["model-status"];
      unsupported.params["model-enabled"] = true;
      assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete", p.program);
      assert.equal(stateBaseCandidates(input, { federalData: data.federal }).status, "incomplete", p.program);
      delete unsupported.params["model-enabled"];
      assert.equal(calculateStateBase(input, { federalData: data.federal }).status, "incomplete", p.program);
      assert.equal(stateBaseCandidates(input, { federalData: data.federal }).status, "incomplete", p.program);
    }
  }
});

test("unknown rules, missing health component, wrong units and invalid payment facts are explicit gaps", () => {
  const input = inputFor({ jurisdiction: "US-ID", wages: [100000] });
  if (input.data.incomeTax.base.status !== "available") throw Error("fixture");
  input.data.incomeTax.base.programs = input.data.incomeTax.base.programs.filter(
    p => p.program !== "id-aftertax-health-deduction",
  );
  assert.equal(calculateStateBase(input).status, "incomplete");
  const other = inputFor({ jurisdiction: "US-AZ", wages: [100000], stateElection: "itemized" });
  for (const payment of [-1, Number.NaN, Number.POSITIVE_INFINITY])
    assert.equal(
      calculateStateBase(other, { federalData: data.federal, itemizedIncomeOrSalesTax: payment }).status,
      "incomplete",
    );
  if (other.data.incomeTax.base.status !== "available") throw Error("fixture");
  other.data.incomeTax.base.programs[0].program = "unknown-west-program";
  assert.equal(calculateStateBase(other).status, "incomplete");
  const wrong = inputFor({ jurisdiction: "US-OR", wages: [100000] });
  if (wrong.data.incomeTax.base.status !== "available") throw Error("fixture");
  const deduction = wrong.data.incomeTax.base.programs[0].params["standard-deduction"];
  if (typeof deduction !== "object" || deduction === null || !("fields" in deduction)) throw Error("fixture");
  const single = deduction.fields.single;
  if (typeof single !== "object" || single === null || !("unit" in single)) throw Error("fixture");
  single.unit = "percent";
  assert.equal(calculateStateBase(wrong).status, "incomplete");
});
