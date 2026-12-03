import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import {
  calculateStateBase,
  createStateBaseCalculator,
  stateBaseCandidates,
} from "../../../src/us/engine/state/base/index.ts";
import { rules } from "../../../src/us/engine/state/base/regions/sc/index.ts";
import golden from "./golden.json" with { type: "json" };
import { assertExpected, complete, data, entry, type GoldenCase, inputFor } from "./helpers.ts";

const calculate = createStateBaseCalculator(rules);
const options = { federalData: data.federal };
const cases = golden as GoldenCase[];

// These locked cases predate the wording change. Keep asserting their original paths and the exact current text.
const relationshipReason =
  "Alabama needs the dependent's relationship to the taxpayer to determine the dependent exemption";
const revisedGapReasons: ReadonlyMap<string, string> = new Map([
  ["al-head-unspecified-relative-maintenance", relationshipReason],
  ["al-head-resident-unspecified-relative", relationshipReason],
  ["al-single-resident-unspecified-relative", relationshipReason],
  [
    "al-foster-and-nondependent-adult-child-eligibility-unknown",
    "Alabama needs the child's marital status and, if married, whether the other parent claims the child",
  ],
]);

test("South Central imports load through production and retain their hashes and inventory", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-AL", "US-AR", "US-KY", "US-LA", "US-MS", "US-OK", "US-TN"],
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  for (const file of manifest.files) {
    const bytes = fs.readFileSync(path.join(import.meta.dirname, "inputs", file.fixturePath));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), file.fixtureSha256, file.fixturePath);
    assert.match(file.commit, /^[a-f0-9]{40}$/);
    assert.match(file.sourceSha256, /^[a-f0-9]{64}$/);
    if (file.selectedBaseSha256) {
      const selected = JSON.stringify(parse(bytes.toString()).incomeTax.base);
      assert.equal(crypto.createHash("sha256").update(selected).digest("hex"), file.selectedBaseSha256);
    }
  }
  const sources = fs.readFileSync(path.join(import.meta.dirname, "inputs/2026/sources.yaml"));
  assert.equal(crypto.createHash("sha256").update(sources).digest("hex"), manifest.sourceIndexSha256);
  assert.deepEqual(
    data.jurisdictions
      .flatMap(j => (j.incomeTax.base.status === "available" ? j.incomeTax.base.programs.map(p => p.program) : []))
      .sort(),
    Object.keys(rules).sort(),
  );
});

for (const c of cases) {
  test(`independent golden: ${c.id}`, () => {
    for (const preliminary of [false, true]) {
      if (preliminary && c.federalSubtraction) continue;
      const input = inputFor({ ...c, preliminary });
      const selected = { ...options, ...c.options };
      const expected = preliminary ? (c.expectedPreliminary ?? c.expected) : c.expected;
      if (c.expectedGap) {
        const gap = { ...c.expectedGap, reason: revisedGapReasons.get(c.id) ?? c.expectedGap.reason };
        for (const result of [
          calculate(input, selected),
          calculateStateBase(input, selected),
          calculate.candidates(input, selected),
          stateBaseCandidates(input, selected),
        ]) {
          assert.deepEqual(result, { status: "incomplete", gaps: [gap] });
        }
        continue;
      }
      if (c.candidateOffset !== undefined) {
        const regional = [...complete(calculate.candidates(input, selected))][c.candidateOffset + 1];
        const production = [...complete(stateBaseCandidates(input, selected))][c.candidateOffset + 1];
        assertExpected(regional.bases, expected);
        assert.deepEqual(regional, production);
        continue;
      }
      const result = complete(calculate(input, selected));
      assertExpected(result, expected);
      assert.deepEqual(complete(calculateStateBase(input, selected)), result, "production registration");
      const candidates = complete(
        calculate.candidates(input, { ...options, itemizedIncomeOrSalesTax: c.options?.itemizedIncomeOrSalesTax }),
      );
      if (!c.options?.filing) assert.deepEqual([...candidates][0].bases, result);
      else if (c.jurisdiction === "US-AR" || c.jurisdiction === "US-KY") {
        for (const groups of [candidates, complete(stateBaseCandidates(input, options))]) {
          assert.deepEqual([...groups].find(group => group.filing === c.options?.filing)?.bases, result);
        }
      } else assert.ok([...candidates].some(candidate => candidate.filing === c.options?.filing));
    }
  });
}

test("AR/KY candidate sets contain both complete groups, with actual accepted wages owned by each spouse", () => {
  for (const jurisdiction of ["US-AR", "US-KY"] as const) {
    for (const stateElection of ["standard", "itemized"] as const) {
      const input = inputFor({
        jurisdiction,
        wages: [80000, 60000],
        premiums: [0, 10000],
        traditional: [0, 20000],
        stateElection,
        mortgage: 10000,
        ownerTax: 20000,
      });
      const groups = [...complete(stateBaseCandidates(input, options))];
      assert.deepEqual(
        groups.map(c => c.filing),
        ["federal-unit", "separate-on-one-return"],
      );
      const split = complete(calculate(input, { ...options, filing: "separate-on-one-return" }));
      assert.deepEqual(groups[1].bases, split);
      assert.deepEqual(
        split.map(b => b.adjustedGrossIncome),
        [80000, 30000],
      );
      assert.deepEqual(
        split.map(b => b.adultIds),
        [["adult-0"], ["adult-1"]],
      );
      assert.deepEqual(
        split.map(b => b.returnLines.creditOwner),
        [1, 0],
      );
      assert.equal(new Set(split.map(b => b.unitId)).size, 2);
    }
  }
});

test("MS candidates cover every combined offset, conserve amounts, and remain reusable", () => {
  for (const wages of [
    [90000, 30000],
    [100, 1000],
    [30000, 1000],
    [1000, 30000],
  ]) {
    const input = inputFor({ jurisdiction: "US-MS", wages, dependents: 1 });
    const candidates = complete(calculate.candidates(input, options));
    let index = 0;
    for (const candidate of candidates) {
      if (index++ === 0) continue;
      const [a, b] = candidate.bases;
      const first = index - 2;
      assert.equal(a.deduction + b.deduction, 4600);
      assert.equal(a.exemptions + b.exemptions, 13500);
      assert.equal(a.deduction + a.exemptions, first);
      const signed = [wages[0] - first, wages[1] - (18100 - first)];
      const expected = signed.some(value => value < 0) ? [Math.max(0, signed[0] + signed[1]), 0] : signed;
      assert.equal(a.taxableIncome, expected[0]);
      assert.equal(b.taxableIncome, expected[1]);
      assert.deepEqual(
        candidate.bases.map(base => base.returnLines.creditOwner),
        [1, 0],
      );
    }
    assert.equal(index, 18102);
    assert.equal([...candidates].length, 18102);
    const firstSplit = [...candidates][1].bases;
    assertExpected(firstSplit, [
      { deduction: 0, exemptions: 0 },
      { deduction: 4600, exemptions: 13500 },
    ]);
  }
});

test("Mississippi applies the high-income limit under every federal election and in split candidates", () => {
  for (const preliminary of [false, true]) {
    for (const federalElection of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
      const input = inputFor({
        jurisdiction: "US-MS",
        wages: [500000, 500000],
        gifts: 42000,
        stateElection: "itemized",
        federalElection,
        preliminary,
      });
      const groups = complete(calculate.candidates(input, options));
      const iterator = groups[Symbol.iterator]();
      const joint = iterator.next().value;
      const split = iterator.next().value;
      assert.ok(joint && split);
      assertExpected(joint.bases, [{ deduction: 35000, taxableIncome: 953000 }]);
      assertExpected(split.bases, [
        { deduction: 0, taxableIncome: 500000 },
        { deduction: 35000, taxableIncome: 453000 },
      ]);
      assertExpected(complete(calculate(input, { ...options, filing: "separate-on-one-return" })), [
        { deduction: 17500, taxableIncome: 476500 },
        { deduction: 17500, taxableIncome: 476500 },
      ]);
    }
  }
});

test("state filing status is forwarded without rewriting the federal filing unit", () => {
  for (const jurisdiction of ["US-AL", "US-MS"] as const) {
    const input = inputFor({
      jurisdiction,
      wages: [50000],
      status: "head-of-household",
      dependentFacts: [{ relationship: jurisdiction === "US-AL" ? "foster-child" : "other", monthsInHome: 0 }],
    });
    assert.equal(complete(calculate(input, options))[0].filingStatus, "single");
    assert.equal([...complete(stateBaseCandidates(input, options))][0].bases[0].filingStatus, "single");
    assert.equal(input.filingUnit.filingStatus, "head-of-household");
  }
});

test("MS/KY one-earner units have only joint filing and reject an explicit combined split", () => {
  for (const jurisdiction of ["US-MS", "US-KY"] as const) {
    const input = inputFor({ jurisdiction, wages: [100000, 0] });
    assert.equal([...complete(calculate.candidates(input))].length, 1);
    assert.equal(calculate(input, { filing: "separate-on-one-return" }).status, "incomplete");
  }
});

test("state deduction elections follow each program's legal pairing", () => {
  for (const jurisdiction of ["US-AL", "US-AR", "US-KY", "US-MS"] as const) {
    const independent = inputFor({ jurisdiction, wages: [100000], federalElection: "itemized-income-tax" });
    assert.equal(calculate(independent, options).status, "complete");
  }
  for (const [federalElection, stateElection] of [
    ["standard", "itemized"],
    ["itemized-income-tax", "standard"],
    ["itemized-sales-tax", "standard"],
  ] as const) {
    assert.equal(
      calculate(inputFor({ jurisdiction: "US-OK", wages: [100000], federalElection, stateElection }), options).status,
      "incomplete",
    );
  }
  for (const stateElection of ["itemized", "no-deduction"] as const)
    assert.equal(
      calculate(inputFor({ jurisdiction: "US-LA", wages: [100000], stateElection }), options).status,
      "incomplete",
    );
  for (const jurisdiction of ["US-AL", "US-AR", "US-KY", "US-MS", "US-OK"] as const)
    assert.equal(
      calculate(inputFor({ jurisdiction, wages: [100000], stateElection: "no-deduction" }), options).status,
      "incomplete",
    );
});

test("fixed spouse shares reject illegal allocations eagerly", () => {
  for (const jurisdiction of ["US-AR", "US-KY"] as const) {
    const input = inputFor({ jurisdiction, wages: [80000, 30000], stateElection: "itemized", mortgage: 30000 });
    for (const deductionAllocation of [[15000, 15000], [0], [-1, 30001], [1.5, 29998.5], [Number.NaN, 0]]) {
      assert.equal(
        calculate(input, { ...options, filing: "separate-on-one-return", deductionAllocation }).status,
        "incomplete",
      );
    }
  }
  for (const jurisdiction of ["US-AL", "US-LA", "US-OK", "US-TN", "US-AR", "US-KY", "US-MS"] as const) {
    assert.equal(
      calculate(inputFor({ jurisdiction, wages: [100000] }), { ...options, filing: "separate-on-one-return" }).status,
      "incomplete",
    );
  }
});

test("Mississippi requires a whole-dollar deduction in both spouse slots, including a zero share", () => {
  for (const preliminary of [false, true]) {
    const input = inputFor({ jurisdiction: "US-MS", wages: [80000, 40000], preliminary });
    for (const [slot, allocation] of [
      [0, [0, 4600]],
      [1, [4600, 0]],
    ] as const) {
      const filing = { ...options, filing: "separate-on-one-return" as const };
      const deductionAllocation = [...allocation];
      Reflect.deleteProperty(deductionAllocation, slot);
      for (const calculator of [calculate, calculateStateBase]) {
        const valid = complete(calculator(input, { ...filing, deductionAllocation: allocation }));
        assert.deepEqual(
          valid.map(base => base.taxableIncome),
          [74000 - allocation[0], 34000 - allocation[1]],
        );
        assert.deepEqual(calculator(input, { ...filing, deductionAllocation }), {
          status: "incomplete",
          gaps: [{ path: "deductionAllocation", reason: "Expected legal whole-dollar spouse deduction shares" }],
        });
      }
    }
  }
});

test("an undefined spouse ratio preserves the joint candidate and a zero deduction still permits both filings", () => {
  const arReason = "Arkansas AR3 cannot prorate deductions with zero combined column AGI";
  for (const [jurisdiction, wages, jointAgi, reason] of [
    ["US-KY", [0.1, 0.2], 0, "Kentucky needs actual payment ownership when both AGI columns round to zero"],
    ["US-AR", [0.1, 0.2], 0, arReason],
    ["US-AR", [0.3, 0.3], 1, arReason],
  ] as const) {
    for (const preliminary of [false, true]) {
      const c = { jurisdiction, wages: [...wages], stateElection: "itemized" as const, preliminary };
      const input = inputFor({ ...c, mortgage: 1 });
      const zero = inputFor(c);
      const zeroShares = [
        { deduction: 0, taxableIncome: 0 },
        { deduction: 0, taxableIncome: 0 },
      ];
      for (const calculator of [calculate, calculateStateBase]) {
        assert.deepEqual(calculator(input, { ...options, filing: "separate-on-one-return" }), {
          status: "incomplete",
          gaps: [{ path: "deductionAllocation", reason }],
        });
        assertExpected(complete(calculator(zero, { ...options, filing: "separate-on-one-return" })), zeroShares);
      }
      for (const candidates of [calculate.candidates, stateBaseCandidates]) {
        const groups = [...complete(candidates(input, options))];
        assert.deepEqual(
          groups.map(g => g.filing),
          ["federal-unit"],
        );
        assertExpected(groups[0].bases, [{ adjustedGrossIncome: jointAgi, deduction: 1, taxableIncome: 0 }]);
        const zeroGroups = [...complete(candidates(zero, options))];
        assert.deepEqual(
          zeroGroups.map(g => g.filing),
          ["federal-unit", "separate-on-one-return"],
        );
        assertExpected(zeroGroups[1].bases, zeroShares);
      }
    }
  }
});

test("Arkansas checks each kind of resident nondependent child even when the federal status is Single", () => {
  const c = cases.find(c => c.id === "ar-single-self-supporting-resident-child");
  assert.ok(c?.expectedGap && c.dependentFacts);
  for (const relationship of ["child", "stepchild", "descendant"] as const) {
    for (const stateElection of ["standard", "itemized"] as const) {
      const input = inputFor({ ...c, stateElection, dependentFacts: [{ ...c.dependentFacts[0], relationship }] });
      assert.deepEqual(calculateStateBase(input, options), { status: "incomplete", gaps: [c.expectedGap] });
    }
  }
});

test("a resident Arkansas minor settles Box 3 even when another dependent's relationship is unknown", () => {
  const minor = { relationship: "child" as const, age: 10, childTaxCreditQualifyingChild: false };
  const other = {
    relationship: "other" as const,
    age: 40,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: true,
  };
  for (const dependentFacts of [
    [minor, other],
    [other, minor],
  ]) {
    for (const preliminary of [false, true]) {
      const input = inputFor({
        jurisdiction: "US-AR",
        wages: [20000],
        status: "head-of-household",
        dependentFacts,
        stateElection: "itemized",
        mortgage: 1000,
        preliminary,
      });
      const expected = [{ filingStatus: "head-of-household" as const, deduction: 1000, taxableIncome: 19000 }];
      for (const calculator of [calculate, calculateStateBase])
        assertExpected(complete(calculator(input, options)), expected);
      for (const candidates of [calculate.candidates, stateBaseCandidates]) {
        const groups = [...complete(candidates(input, options))];
        assert.deepEqual(
          groups.map(g => g.filing),
          ["federal-unit"],
        );
        assertExpected(groups[0].bases, expected);
      }
    }
  }
});

test("zero completed months can include the whole federal birth or placement period in Mississippi", () => {
  for (const id of [
    "ms-parent-and-newborn-two-months",
    "ms-parent-and-recent-foster-placement",
    "ms-parent-and-autumn-adoption",
  ]) {
    const c = cases.find(c => c.id === id);
    assert.ok(c?.dependentFacts && c.expectedGap);
    const [parent, child] = c.dependentFacts;
    const input = inputFor({ ...c, dependentFacts: [parent, { ...child, monthsInHome: 0 }] });
    assert.deepEqual(calculateStateBase(input, options), { status: "incomplete", gaps: [c.expectedGap] });
  }
});

test("Mississippi distinguishes a foster placement from an adoption for a released claim", () => {
  const c = cases.find(c => c.id === "ms-parent-and-seven-month-stepchild-possible-released-claim");
  assert.ok(c?.dependentFacts);
  const [parent, child] = c.dependentFacts;
  const input = inputFor({ ...c, dependentFacts: [parent, { ...child, relationship: "foster-child" }] });
  assertExpected(complete(calculateStateBase(input, options)), c.expected);
});

test("Louisiana and Oklahoma carry the federal Schedule A medical line and federal head status", () => {
  for (const jurisdiction of ["US-LA", "US-OK"] as const) {
    for (const preliminary of [false, true]) {
      const input = inputFor({
        jurisdiction,
        wages: [100024],
        status: "head-of-household",
        dependentFacts: [{ relationship: "foster-child", monthsInHome: 7 }],
        medical: 40000.4,
        federalElection: "itemized-income-tax",
        stateElection: jurisdiction === "US-LA" ? "standard" : "itemized",
        preliminary,
      });
      // Federal Schedule A filed in cents: 40,000.40 − 7,501.80 = 32,498.60, transferred as 32,499.
      const expected: GoldenCase["expected"][number] =
        jurisdiction === "US-LA"
          ? { deduction: 34025, taxableIncome: 65999, returnLines: { excessMedicalDeduction: 8349 } }
          : { deduction: 32499, taxableIncome: 65525, returnLines: { medicalDeduction: 32499 } };
      assertExpected(complete(calculateStateBase(input, options)), [
        { filingStatus: "head-of-household", ...expected },
      ]);
    }
  }
});

test("required federal parameters and component lines fail explicitly", () => {
  for (const c of [
    { jurisdiction: "US-AL" as const, wages: [100000], stateElection: "itemized" as const },
    { jurisdiction: "US-MS" as const, wages: [100000], stateElection: "itemized" as const },
    { jurisdiction: "US-LA" as const, wages: [100000], federalElection: "itemized-income-tax" as const },
  ]) {
    const input = inputFor(c);
    assert.equal(calculate(input).status, "incomplete");
    assert.equal(calculate.candidates(input).status, "incomplete");
  }
  const input = inputFor({
    jurisdiction: "US-OK",
    wages: [100000],
    stateElection: "itemized",
    federalElection: "itemized-income-tax",
  });
  assert.equal(input.federal.pass, "final");
  if (input.federal.pass === "final") {
    input.federal.lines.additionalLines = {};
    assert.equal(calculate(input, options).status, "incomplete");
  }
});

test("after-tax premiums enter medical once; pretax premiums reduce AGI instead", () => {
  const after = inputFor({
    jurisdiction: "US-AR",
    wages: [100000],
    premiums: [10000],
    afterTax: true,
    medical: 10000,
    stateElection: "itemized",
  });
  const before = inputFor({
    jurisdiction: "US-AR",
    wages: [100000],
    premiums: [10000],
    medical: 10000,
    stateElection: "itemized",
  });
  assertExpected(complete(calculate(after, options)), [
    { adjustedGrossIncome: 100000, deduction: 10000, taxableIncome: 90000 },
  ]);
  assertExpected(complete(calculate(before, options)), [
    { adjustedGrossIncome: 90000, deduction: 1000, taxableIncome: 89000 },
  ]);
  before.quantities.annualUnreimbursedMedical = {
    status: "missing",
    unit: "USD/year",
    reason: "test missing quantity",
  };
  assert.equal(calculate(before, options).status, "incomplete");
});

test("Alabama preliminary subtraction stays zero and EITC flags do not invent an exemption", () => {
  const input = inputFor({
    jurisdiction: "US-AL",
    wages: [100000],
    dependentFacts: [{ relationship: "sibling" }],
    preliminary: true,
  });
  input.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
  assertExpected(complete(calculate(input, options)), [
    { exemptions: 1500, federalTaxSubtraction: 0, taxableIncome: 96000 },
  ]);
  input.jurisdictionInputs.annualOwnerTax = entry(0);
});

test("Alabama applicant assumptions preserve the federal unit and respect both deduction elections", () => {
  for (const stateElection of ["standard", "itemized"] as const) {
    for (const preliminary of [false, true]) {
      for (const relationship of ["child", "stepchild", "descendant"] as const) {
        const input = inputFor({
          jurisdiction: "US-AL",
          wages: [26000],
          status: "head-of-household",
          stateElection,
          mortgage: 3076,
          dependentFacts: [{ relationship, age: 10, monthsInHome: 12 }],
          preliminary,
        });
        const before = structuredClone(input);
        for (const calculator of [calculate, calculateStateBase]) {
          assertExpected(complete(calculator(input, options)), [
            { filingStatus: "head-of-household", deduction: 5065, exemptions: 4000, taxableIncome: 16935 },
          ]);
        }
        for (const candidates of [calculate.candidates, stateBaseCandidates]) {
          const groups = [...complete(candidates(input, options))];
          assert.equal(groups.length, 1);
          assertExpected(groups[0].bases, [
            { filingStatus: "head-of-household", deduction: 5065, exemptions: 4000, taxableIncome: 16935 },
          ]);
        }
        assert.deepEqual(input, before);
      }
    }
  }
});

test("Alabama's unmarried-minor assumption applies only to qualifying resident child relationships", () => {
  const c = cases.find(c => c.id === "al-foster-and-unclaimed-minor-before-majority");
  assert.ok(c?.dependentFacts);
  const [foster, child] = c.dependentFacts;
  const single: GoldenCase["expected"] = [
    { filingStatus: "single", deduction: 2975, exemptions: 1500, taxableIncome: 21525 },
  ];
  for (const relationship of ["child", "stepchild", "descendant", "sibling", "foster-child"] as const) {
    for (const monthsInHome of [6, 7]) {
      const input = inputFor({ ...c, dependentFacts: [foster, { ...child, relationship, monthsInHome, age: 10 }] });
      const qualifies = monthsInHome === 7 && ["child", "stepchild", "descendant"].includes(relationship);
      assertExpected(complete(calculateStateBase(input, options)), qualifies ? c.expected : single);
    }
  }
});

test("Alabama validates other dependent relationships before exemptions under every filing status", () => {
  const c = cases.find(c => c.id === "al-single-resident-unspecified-relative");
  assert.ok(c?.expectedGap);
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    for (const stateElection of ["standard", "itemized"] as const) {
      for (const preliminary of [false, true]) {
        const input = inputFor({
          ...c,
          status,
          wages: status === "married-filing-jointly" ? [13000, 13000] : [26000],
          stateElection,
          preliminary,
        });
        const before = structuredClone(input);
        for (const calculator of [calculate, calculateStateBase, calculate.candidates, stateBaseCandidates]) {
          assert.deepEqual(calculator(input, options), {
            status: "incomplete",
            gaps: [{ path: c.expectedGap.path, reason: relationshipReason }],
          });
        }
        assert.deepEqual(input, before);
      }
    }
  }
});

test("Tennessee's sourced inapplicable base has exactly one zero candidate", () => {
  const input = inputFor({ jurisdiction: "US-TN", wages: [100000] });
  const candidates = [...complete(calculate.candidates(input))];
  assert.equal(candidates.length, 1);
  assertExpected(candidates[0].bases, [{ taxableIncome: 0, adjustedGrossIncome: 0 }]);
  assert.equal(calculate({ ...input, elections: { ...input.elections, state: "standard" } }).status, "incomplete");
  assert.equal(
    calculate({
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
});
