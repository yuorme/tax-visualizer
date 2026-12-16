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
import { rules } from "../../../src/us/engine/state/base/regions/ne/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

const regional = createStateBaseCalculator(rules);
const cases: GoldenCase[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
const filings: GoldenCase[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "filing-golden.json"), "utf8"));
const calculators = [regional, calculateStateBase];

test("eight jurisdictions and every pinned collector base program are inventoried", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-CT", "US-MA", "US-ME", "US-NH", "US-NJ", "US-PA", "US-RI", "US-VT"],
  );
  const inventory = Object.fromEntries(
    data.jurisdictions.map(j => {
      assert.equal(j.incomeTax.base.status, "available");
      if (j.incomeTax.base.status !== "available") throw new Error("fixture");
      return [j.jurisdiction, j.incomeTax.base.programs.map(p => p.program)];
    }),
  );
  assert.deepEqual(inventory, {
    "US-CT": Array(4).fill("ct-agi-exemption"),
    "US-MA": ["ma-wage-base"],
    "US-ME": Array(4).fill("me-agi-deduction-exemption"),
    "US-NH": ["verified-zero"],
    "US-NJ": ["nj-gross-income-wage-base"],
    "US-PA": ["pa-gross-compensation"],
    "US-RI": ["ri-federal-agi-base"],
    "US-VT": ["vt-federal-agi-base", "vt-medical-deduction"],
  });
  const collectorRules = [...new Set(Object.values(inventory).flat())].filter(id => id !== "verified-zero");
  assert.deepEqual(
    Object.keys(rules).sort(),
    [
      ...collectorRules,
      "ct-resident-base-v2",
      "nj-resident-base-v2",
      "ri-resident-base-v2",
      "pa-resident-base-v2",
      "ma-care-wage-base-v1",
      "ma-resident-base-v2",
      "me-resident-base-v2",
      "vt-resident-base-v2",
    ].sort(),
  );
  assert.equal(rules["vt-medical-deduction"], "component");
  assert.ok(!Object.hasOwn(rules, "verified-zero"), "the shared zero rule must never be replaced");
});

test("production-loaded fixture bytes match the source-path/commit manifest", () => {
  const root = path.join(import.meta.dirname, "inputs");
  const imports = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
  const sha = (file: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(root, file)))
      .digest("hex");
  assert.equal(imports.files.length, 9);
  for (const f of imports.files) {
    assert.match(f.commit, /^[a-f0-9]{40}$/);
    assert.match(f.sourcePath, /^data\/us\/2026\//);
    assert.match(f.sourceSha256, /^[a-f0-9]{64}$/);
    assert.equal(sha(f.fixturePath), f.fixtureSha256, f.fixturePath);
    if (f.fixturePath.endsWith("federal.yaml")) assert.equal(f.sourceSha256, f.fixtureSha256);
  }
  assert.equal(sha("2026/sources.yaml"), imports.sourceIndexSha256);
  const sources = parse(fs.readFileSync(path.join(root, "2026/sources.yaml"), "utf8"));
  assert.ok(sources["p4-ne-fix-nh-acfr"], "NH zero is official evidence, not a synthetic program rename");
});

for (const c of cases) {
  test(`independent Northeast base golden: ${c.id}`, () => {
    for (const preliminary of [false, true]) {
      const input = inputFor({ ...c, preliminary });
      const before = structuredClone(input);
      const options = { federalData: data.federal, ...c.options };
      for (const calculate of calculators) {
        assertExpected(complete(calculate(input, options)), c.expected);
        const iterable = complete(calculate.candidates(input, options));
        const candidates = [...iterable];
        assert.equal(candidates.length, c.jurisdiction === "US-PA" && c.wages.length === 2 ? 2 : 1);
        assert.equal(candidates[0].filing, "federal-unit");
        assertExpected(candidates[0].bases, c.expected);
        assert.deepEqual([...iterable], candidates, "candidate enumeration is reusable");
      }
      assert.deepEqual(input, before, "rules do not mutate caller data or quantities");
    }
  });
}

for (const c of filings) {
  test(`independent PA filing golden: ${c.id}`, () => {
    for (const preliminary of [false, true]) {
      const input = inputFor({ ...c, preliminary });
      for (const calculate of calculators) {
        const direct = complete(calculate(input, c.options));
        assertExpected(direct, c.expected);
        const candidates = [...complete(calculate.candidates(input))];
        assert.deepEqual(
          candidates.map(c => c.filing),
          ["federal-unit", "separate-on-one-return"],
        );
        assertExpected(candidates[1].bases, c.expected);
        assert.equal(new Set(direct.map(b => b.unitId)).size, 2);
        assert.deepEqual(
          direct.map(b => b.adultIds),
          [["adult-0"], ["adult-1"]],
        );
        assert.ok(direct.every(b => b.filingStatus === "married-filing-separately"));
        assert.equal(
          direct.reduce((sum, b) => sum + b.returnLines.creditOwner, 0),
          1,
        );
        assert.deepEqual(complete(calculate(input, { ...c.options, deductionAllocation: [0, 0] })), direct);
        for (const allocation of [[1, 0], [0], [0, 0, 0], [-1, 1], [0.5, -0.5]]) {
          assert.equal(calculate(input, { ...c.options, deductionAllocation: allocation }).status, "incomplete");
        }
      }
    }
  });
}

test("permitted state elections and Maine's asymmetric federal itemization requirement", () => {
  for (const jurisdiction of data.jurisdictions.map(j => j.jurisdiction)) {
    for (const federalElection of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
      for (const stateElection of ["standard", "itemized", "no-deduction"] as const) {
        const input = inputFor({ jurisdiction, wages: [100000], ownerTax: 45000, federalElection, stateElection });
        const permitted =
          jurisdiction === "US-ME"
            ? stateElection === "standard" || (stateElection === "itemized" && federalElection !== "standard")
            : ["US-RI", "US-VT"].includes(jurisdiction)
              ? stateElection === "standard"
              : stateElection === "no-deduction";
        for (const calculate of calculators) {
          const options = { federalData: data.federal };
          assert.equal(
            calculate(input, options).status,
            permitted ? "complete" : "incomplete",
            `${jurisdiction}/${federalElection}/${stateElection}`,
          );
          assert.equal(calculate.candidates(input, options).status, permitted ? "complete" : "incomplete");
        }
      }
    }
  }
});

test("Maine rejects Schedule 2 below standard and permits equality or greater in both passes", () => {
  for (const preliminary of [false, true]) {
    for (const federalElection of ["itemized-income-tax", "itemized-sales-tax"] as const) {
      for (const ownerTax of [15699, 15700, 15701]) {
        const input = inputFor({
          jurisdiction: "US-ME",
          wages: [100000],
          ownerTax,
          preliminary,
          federalElection,
          stateElection: "itemized",
        });
        for (const calculate of calculators) {
          if (ownerTax < 15700) {
            const direct = calculate(input);
            const candidates = calculate.candidates(input);
            assert.equal(direct.status, "incomplete");
            assert.equal(candidates.status, "incomplete", "reject before exposing a candidate iterable");
            if (direct.status === "incomplete") assert.equal(direct.gaps[0].path, "elections.state");
          } else {
            const expected = [{ deduction: ownerTax, exemptions: 5300, taxableIncome: 94700 - ownerTax }];
            assertExpected(complete(calculate(input)), expected);
            const candidates = [...complete(calculate.candidates(input))];
            assert.equal(candidates.length, 1);
            assertExpected(candidates[0].bases, expected);
          }
          input.elections.state = "standard";
          assertExpected(complete(calculate(input)), [{ deduction: 15700, exemptions: 5300, taxableIncome: 79000 }]);
          input.elections.state = "itemized";
        }
      }
    }
    const incomeTaxOnly = inputFor({
      jurisdiction: "US-ME",
      wages: [100000],
      preliminary,
      federalElection: "itemized-income-tax",
      stateElection: "itemized",
      options: { itemizedIncomeOrSalesTax: 20000 },
    });
    assert.equal(calculateStateBase(incomeTaxOnly).status, "incomplete");
    assert.equal(stateBaseCandidates(incomeTaxOnly).status, "incomplete");
    incomeTaxOnly.elections.state = "standard";
    assertExpected(complete(calculateStateBase(incomeTaxOnly)), [
      { deduction: 15700, exemptions: 5300, taxableIncome: 79000 },
    ]);
    const standardCandidates = [...complete(stateBaseCandidates(incomeTaxOnly))];
    assert.equal(standardCandidates.length, 1);
    assertExpected(standardCandidates[0].bases, [{ deduction: 15700, exemptions: 5300, taxableIncome: 79000 }]);
  }
});

test("Maine compares Schedule 2 with unreduced standard inside the deduction phase-out", () => {
  for (const preliminary of [false, true]) {
    for (const federalElection of ["itemized-income-tax", "itemized-sales-tax"] as const) {
      const input = inputFor({
        jurisdiction: "US-ME",
        wages: [139750],
        ownerTax: 15000,
        options: { itemizedIncomeOrSalesTax: 10000 },
        preliminary,
        federalElection,
        stateElection: "itemized",
      });
      for (const calculate of calculators) {
        const direct = calculate(input);
        const candidates = calculate.candidates(input);
        assert.equal(direct.status, "incomplete");
        assert.equal(candidates.status, "incomplete", "reject before exposing a candidate iterable");
        if (direct.status === "incomplete") assert.equal(direct.gaps[0].path, "elections.state");
        input.elections.state = "standard";
        const expected = [
          {
            adjustedGrossIncome: 139750,
            deduction: 7850,
            exemptions: 5300,
            taxableIncome: 126600,
            returnLines: { deductionBeforePhaseout: 15700, deductionPhaseoutRatio: 0.5 },
          },
        ];
        assertExpected(complete(calculate(input)), expected);
        const standardCandidates = [...complete(calculate.candidates(input))];
        assert.equal(standardCandidates.length, 1);
        assertExpected(standardCandidates[0].bases, expected);
        input.elections.state = "itemized";
      }
    }
  }
});

test("Massachusetts caps gifts by AGI after wage exclusions rather than gross wages", () => {
  for (const preliminary of [false, true]) {
    for (const federalElection of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
      const input = inputFor({
        jurisdiction: "US-MA",
        wages: [100000],
        premiums: [10000],
        traditional: [20000],
        gifts: 50000,
        preliminary,
        federalElection,
      });
      const expected = [
        {
          adjustedGrossIncome: 70000,
          deduction: 37000,
          exemptions: 4400,
          taxableIncome: 28600,
          returnLines: { ficaDeduction: 2000, charityDeduction: 35000 },
        },
      ];
      for (const calculate of calculators) {
        const options = { federalData: data.federal };
        assertExpected(complete(calculate(input, options)), expected);
        const candidates = [...complete(calculate.candidates(input, options))];
        assert.equal(candidates.length, 1);
        assertExpected(candidates[0].bases, expected);
      }
    }
  }
});

test("only PA supplies full-year split candidates, and a joint unit is required", () => {
  for (const jurisdiction of data.jurisdictions.map(j => j.jurisdiction)) {
    const input = inputFor({ jurisdiction, wages: [70000, 30000] });
    for (const calculate of calculators) {
      assert.equal(
        calculate(input, { federalData: data.federal, filing: "separate-on-one-return" }).status,
        jurisdiction === "US-PA" ? "complete" : "incomplete",
      );
    }
  }
  const single = inputFor({ jurisdiction: "US-PA", wages: [100000] });
  assert.equal(calculateStateBase(single, { filing: "separate-on-one-return" }).status, "incomplete");
  assert.equal([...complete(stateBaseCandidates(single))].length, 1);
});

test("missing MA payroll data and itemized medical lines produce eager coverage gaps", () => {
  const ma = inputFor({ jurisdiction: "US-MA", wages: [20000] });
  for (const calculate of calculators) {
    assert.equal(calculate(ma).status, "incomplete");
    assert.equal(calculate.candidates(ma).status, "incomplete");
    const federalData = structuredClone(data.federal);
    federalData.payroll = { status: "missing", reason: "Test missing payroll evidence" };
    assert.equal(calculate(ma, { federalData }).status, "incomplete");
  }
  for (const jurisdiction of ["US-MA", "US-VT", "US-ME"] as const) {
    const input = inputFor({
      jurisdiction,
      wages: [100000],
      ownerTax: 45000,
      federalElection: "itemized-income-tax",
      stateElection: jurisdiction === "US-ME" ? "itemized" : undefined,
    });
    if (input.pass !== "final") throw new Error("fixture");
    input.federal.lines.additionalLines = {};
    for (const calculate of calculators) {
      assert.equal(calculate(input, { federalData: data.federal }).status, "incomplete");
      assert.equal(calculate.candidates(input, { federalData: data.federal }).status, "incomplete");
    }
  }
});

test("missing components and unsupported programs cannot silently yield taxable bases", () => {
  const input = inputFor({ jurisdiction: "US-VT", wages: [100000] });
  if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
  input.data.incomeTax.base.programs = input.data.incomeTax.base.programs.filter(
    p => p.program !== "vt-medical-deduction",
  );
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(stateBaseCandidates(input).status, "incomplete");
  input.data.incomeTax.base.programs[0].program = "unsupported-ne-base";
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(stateBaseCandidates(input).status, "incomplete");
});

test("dependency flags attest exemption eligibility; student age alone does not add NJ college allowance", () => {
  for (const jurisdiction of ["US-MA", "US-RI", "US-VT", "US-NJ"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000], dependents: 1 });
    const baseline = complete(calculateStateBase(input, { federalData: data.federal }))[0];
    input.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
    const ineligible = complete(calculateStateBase(input, { federalData: data.federal }))[0];
    assert.ok(baseline.exemptions > ineligible.exemptions);
    input.filingUnit.dependents[0].otherDependentCreditEligible = true;
    input.filingUnit.dependents[0].age = 20;
    input.filingUnit.dependents[0].fullTimeStudent = true;
    assert.equal(complete(calculateStateBase(input, { federalData: data.federal }))[0].exemptions, baseline.exemptions);
  }
});

test("dispatch is by program and data amounts, independent of jurisdiction name", () => {
  const input = inputFor({ jurisdiction: "US-CT", wages: [30000] });
  input.data.jurisdiction = "US-VT";
  if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
  const p = input.data.incomeTax.base.programs.find(p => p.filingStatuses.includes("single"));
  assert.ok(p);
  const personal = p.params["personal-exemption"];
  assert.ok(personal && typeof personal === "object" && "status" in personal && personal.status === "available");
  personal.value = 12345;
  assertExpected(complete(calculateStateBase(input)), [{ exemptions: 12345, taxableIncome: 17655 }]);
  personal.unit = "percent";
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(stateBaseCandidates(input).status, "incomplete");
});
