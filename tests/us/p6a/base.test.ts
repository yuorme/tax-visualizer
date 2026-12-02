import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import {
  type BaseRuleContext,
  calculateStateBase,
  createStateBaseCalculator,
  stateBaseCandidates,
} from "../../../src/us/engine/state/base/index.ts";
import { conformWages, makeBase } from "../../../src/us/engine/state/base/shared.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

const golden: GoldenCase[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
for (const c of golden) {
  test(`P6a independent golden: ${c.id}`, () =>
    assertExpected(complete(calculateStateBase(inputFor(c), { federalData: data.federal, ...c.options })), c.expected));
}

const shapes: {
  id: string;
  startingPoint: Parameters<typeof conformWages>[2];
  exclusions: Parameters<typeof conformWages>[1];
  expected: GoldenCase["expected"];
}[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "shape-golden.json"), "utf8"));
for (const shape of shapes) {
  test(`P6a synthetic rule-shape golden: ${shape.id}`, () => {
    const input = inputFor({
      jurisdiction: "US-CA",
      wages: [100000],
      premiums: [10000],
      traditional: [20000],
      roth: [4000],
    });
    const base = makeBase(input, {
      ...conformWages(input, shape.exclusions, shape.startingPoint),
      deduction: 0,
      exemptions: 0,
    });
    assertExpected([base], shape.expected);
  });
}

test("fixtures use production loader, exact selected inputs and only the four pilot jurisdictions", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-CA", "US-DC", "US-NY", "US-TX"],
  );
  const root = path.join(import.meta.dirname, "inputs");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
  const hash = (file: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(root, file)))
      .digest("hex");
  for (const f of manifest.files) assert.equal(hash(f.fixturePath), f.fixtureSha256, f.fixturePath);
  assert.equal(hash("2026/sources.yaml"), manifest.sourceIndexSha256);
});

test("missing, unknown, duplicate and partial-year rules retain coverage gaps", () => {
  const input = inputFor({ jurisdiction: "US-CA", wages: [100000] });
  const check = (mutate: (i: typeof input) => void) => {
    const i = structuredClone(input);
    mutate(i);
    assert.equal(calculateStateBase(i).status, "incomplete");
  };
  check(i => {
    i.data.incomeTax.base = { status: "missing", reason: "Not collected" };
  });
  check(i => {
    if (i.data.incomeTax.base.status === "available") i.data.incomeTax.base.programs[0].program = "unimplemented-rule";
  });
  check(i => {
    if (i.data.incomeTax.base.status === "available") i.data.incomeTax.base.programs[0].program = "constructor";
  });
  check(i => {
    if (i.data.incomeTax.base.status === "available")
      i.data.incomeTax.base.programs.push(structuredClone(i.data.incomeTax.base.programs[0]));
  });
  check(i => {
    if (i.data.incomeTax.base.status === "available") i.data.incomeTax.base.programs[0].effective.from = "2026-07-01";
  });
  check(i => {
    if (i.data.incomeTax.base.status === "available")
      i.data.incomeTax.base.programs[0].params["standard-deduction"] = {
        status: "missing",
        unit: "USD/year",
        reason: "Not available",
      };
  });
  check(i => {
    i.workers = [];
  });
  check(i => {
    i.workers = [i.workers[0], i.workers[0]];
  });
});

test("illegal deduction and filing elections are rejected", () => {
  for (const [federalElection, stateElection] of [
    ["standard", "itemized"],
    ["itemized-income-tax", "standard"],
    ["itemized-sales-tax", "no-deduction"],
  ] as const) {
    assert.equal(
      calculateStateBase(inputFor({ jurisdiction: "US-DC", wages: [70000], federalElection, stateElection })).status,
      "incomplete",
    );
  }
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-TX", wages: [70000], stateElection: "standard" })).status,
    "incomplete",
  );
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-CA", wages: [70000], stateElection: "no-deduction" })).status,
    "incomplete",
  );
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-CA", wages: [70000, 70000] }), { filing: "separate-on-one-return" })
      .status,
    "incomplete",
  );
  assert.equal(
    calculateStateBase(inputFor({ jurisdiction: "US-DC", wages: [70000] }), { filing: "separate-on-one-return" })
      .status,
    "incomplete",
  );
  const dc = inputFor({ jurisdiction: "US-DC", wages: [70000, 70000] });
  for (const allocation of [[15000, 15001], [-1, 30001], [14999.5, 15000.5], [30000]]) {
    assert.equal(
      calculateStateBase(dc, { filing: "separate-on-one-return", deductionAllocation: allocation }).status,
      "incomplete",
    );
  }
});

test("Schedule S enumerates every whole-dollar allocation, without duplicating the combined deduction", () => {
  const candidates = complete(stateBaseCandidates(inputFor({ jurisdiction: "US-DC", wages: [70000, 70000] })));
  let count = 0;
  const firstShares = new Set<number>();
  for (const candidate of candidates) {
    count++;
    if (candidate.filing === "federal-unit") {
      assert.equal(candidate.bases.length, 1);
      continue;
    }
    assert.equal(candidate.bases.length, 2);
    for (const base of candidate.bases) assert.equal(base.taxableIncome, 70000 - base.deduction);
    assert.equal(
      candidate.bases.reduce((s, b) => s + b.deduction, 0),
      30000,
    );
    assert.equal(
      candidate.bases.reduce((s, b) => s + b.adjustedGrossIncome, 0),
      140000,
    );
    assert.equal(
      candidate.bases.reduce((s, b) => s + b.returnLines.creditOwner, 0),
      1,
    );
    firstShares.add(candidate.bases[0].deduction);
  }
  assert.equal(count, 30002);
  assert.equal(firstShares.size, 30001);
  assert.ok(firstShares.has(0) && firstShares.has(15001) && firstShares.has(30000));
  assert.equal(
    [...complete(stateBaseCandidates(inputFor({ jurisdiction: "US-NY", wages: [70000, 70000] })))].length,
    1,
  );
});

test("Calculation F floors the unprotected balance before restoring protected medical", () => {
  for (const medical of [0, 150000]) {
    const input = inputFor({
      jurisdiction: "US-DC",
      wages: [500000, 500000],
      federalElection: "itemized-income-tax",
      stateElection: "itemized",
      medical,
      options: { itemizedIncomeOrSalesTax: 10000 },
    });
    const deduction = medical === 0 ? 0 : 75000;
    assertExpected(complete(calculateStateBase(input)), [{ deduction, taxableIncome: 1000000 - deduction }]);
    const candidates = [...complete(stateBaseCandidates(input))];
    assert.equal(candidates.length, deduction + 2);
    assertExpected(candidates[1].bases, [
      { deduction: 0, taxableIncome: 500000 },
      { deduction, taxableIncome: 500000 - deduction },
    ]);
  }
});

test("NY's high-income allowance applies the current charitable floor under either federal election", () => {
  for (const federalElection of ["standard", "itemized-income-tax"] as const) {
    const input = inputFor({
      jurisdiction: "US-NY",
      wages: [10000000],
      stateElection: "itemized",
      federalElection,
      gifts: 20000,
    });
    const [base] = complete(calculateStateBase(input, { federalData: data.federal }));
    assert.equal(base.deduction, 0);
    assert.equal(base.taxableIncome, 10000000);
    assert.equal(Object.hasOwn(base.returnLines, "itemizedLine46"), false);
  }
});

test("NY applies the charitable allowance before either branch in both passes and federal elections", () => {
  for (const preliminary of [true, false]) {
    for (const federalElection of ["standard", "itemized-income-tax"] as const) {
      for (const [wages, gifts, ownerTax, medical, mortgage, deduction, taxableIncome] of [
        [100000, 5000, 45000, 20000, 10000, 69500, 30500],
        [1000000, 20000, 10000, 0, 0, 2610, 997390],
        [1000001, 20000, 10000, 0, 0, 7500, 992501],
      ]) {
        const input = inputFor({
          jurisdiction: "US-NY",
          wages: [wages],
          gifts,
          ownerTax,
          medical,
          mortgage,
          stateElection: "itemized",
          federalElection,
          preliminary,
        });
        assertExpected(complete(calculateStateBase(input, { federalData: data.federal })), [
          { deduction, taxableIncome },
        ]);
        assert.equal(calculateStateBase(input).status, "incomplete", "positive gifts require sourced federal data");
      }
    }
  }
});

test("NY leaves IT-196 line 46 blank through the universal threshold and reports it immediately above", () => {
  for (const wages of [99999, 100000, 100001]) {
    const input = inputFor({ jurisdiction: "US-NY", wages: [wages], stateElection: "itemized", ownerTax: 20000 });
    const [base] = complete(calculateStateBase(input));
    assert.equal(Object.hasOwn(base.returnLines, "itemizedLine46"), wages > 100000);
    assert.equal(base.deduction, 20000, "this reporting correction changes no taxable amount");
  }
});

test("every asymmetric Schedule S candidate recomputes each spouse's taxable income and zero floor", () => {
  for (const wages of [
    [90000, 10000],
    [100000, 0],
  ]) {
    let splitCount = 0;
    for (const candidate of complete(stateBaseCandidates(inputFor({ jurisdiction: "US-DC", wages })))) {
      if (candidate.filing === "federal-unit") continue;
      const [first, second] = candidate.bases;
      assert.equal(first.deduction, splitCount);
      assert.equal(first.taxableIncome, wages[0] - splitCount);
      assert.equal(second.taxableIncome, Math.max(0, wages[1] - 30000 + splitCount));
      splitCount++;
    }
    assert.equal(splitCount, 30001);
  }
});

test("NY charitable parameters drive the current allowance", () => {
  const input = inputFor({ jurisdiction: "US-NY", wages: [1000001], stateElection: "itemized", gifts: 20000 });
  assert.equal(calculateStateBase(input).status, "incomplete");
  assertExpected(complete(calculateStateBase(input, { federalData: data.federal })), [{ deduction: 7500 }]);
  const altered = structuredClone(data.federal);
  if (altered.incomeTax.status !== "available") throw new Error("fixture");
  const p = altered.incomeTax.programs.find(p => p.program === "us-federal-itemized-deductions-v1");
  if (!p) throw new Error("fixture");
  const charity = p.params.charity;
  if (typeof charity !== "object" || !("fields" in charity)) throw new Error("fixture");
  const floor = charity.fields["itemized-agi-floor-rate"];
  if (typeof floor !== "object" || !("value" in floor)) throw new Error("fixture");
  floor.value = 0.01;
  assertExpected(complete(calculateStateBase(input, { federalData: altered })), [{ deduction: 5000 }]);
});

test("new regional registries add rules without mutating shared registration; collisions fail", () => {
  const regional = (context: BaseRuleContext) => [
    makeBase(context.input, {
      ...conformWages(context.input, { section125: false, traditional401k: false, roth401k: false }),
      deduction: 0,
      exemptions: 0,
    }),
  ];
  const calculate = createStateBaseCalculator({ "regional-wage-base": regional });
  const input = inputFor({ jurisdiction: "US-CA", wages: [100000], premiums: [10000], traditional: [20000] });
  if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
  input.data.incomeTax.base.programs[0].program = "regional-wage-base";
  assertExpected(complete(calculate(input)), [
    { adjustedGrossIncome: 100000, additions: 30000, subtractions: 0, taxableIncome: 100000 },
  ]);
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.throws(() => createStateBaseCalculator({ rule: regional }, { rule: regional }), /Duplicate/);
});

test("conformity shapes use the named provisional/final federal base and accepted reductions", () => {
  const input = inputFor({
    jurisdiction: "US-CA",
    wages: [100000],
    premiums: [10000],
    traditional: [20000],
    roth: [4000],
  });
  assert.deepEqual(conformWages(input, { section125: false, traditional401k: true, roth401k: true }), {
    adjustedGrossIncome: 76000,
    additions: 10000,
    subtractions: 4000,
  });
  assert.equal(
    conformWages(input, { section125: true, traditional401k: true, roth401k: false }, "gross-wages")
      .adjustedGrossIncome,
    70000,
  );
  assert.equal(
    conformWages(input, { section125: true, traditional401k: true, roth401k: false }, "federal-taxable")
      .taxableStartingIncome,
    53900,
  );
});

test("exemption qualification excludes EITC-only children and includes other dependents", () => {
  const input = inputFor({ jurisdiction: "US-NY", wages: [100000], dependents: 1 });
  const dependent = input.filingUnit.dependents[0];
  dependent.childTaxCreditQualifyingChild = false;
  assertExpected(complete(calculateStateBase(input)), [{ exemptions: 0, taxableIncome: 92000 }]);
  dependent.otherDependentCreditEligible = true;
  assertExpected(complete(calculateStateBase(input)), [{ exemptions: 1000, taxableIncome: 91000 }]);
});

test("only the selected deduction consumes itemized expenses, and numeric parameters drive amounts", () => {
  const input = inputFor({ jurisdiction: "US-CA", wages: [100000] });
  input.quantities.annualCharitableGifts = { status: "missing", unit: "USD/year", reason: "Unknown gifts" };
  assertExpected(complete(calculateStateBase(input)), [{ deduction: 5900 }]);
  input.elections.state = "itemized";
  assert.equal(calculateStateBase(input).status, "incomplete");
  input.elections.state = "standard";
  if (input.data.incomeTax.base.status !== "available") throw new Error("fixture");
  const standard = input.data.incomeTax.base.programs[0].params["standard-deduction"];
  if (typeof standard !== "object" || !("fields" in standard)) throw new Error("fixture");
  const single = standard.fields.single;
  if (typeof single !== "object" || !("value" in single)) throw new Error("fixture");
  single.value = 6000;
  input.data.jurisdiction = "US-OR";
  assertExpected(complete(calculateStateBase(input)), [{ deduction: 6000, taxableIncome: 94000 }]);
});

test("pass mismatches and invalid federal-subtraction inputs produce gaps", () => {
  const preliminary = inputFor({ jurisdiction: "US-CA", wages: [100000], preliminary: true });
  assert.equal(calculateStateBase({ ...preliminary, federalTaxSubtraction: 1 } as StateBaseInput).status, "incomplete");
  const final = inputFor({ jurisdiction: "US-CA", wages: [100000] });
  assert.equal(calculateStateBase({ ...final, federalTaxSubtraction: -1 } as StateBaseInput).status, "incomplete");
  assert.equal(
    calculateStateBase({ ...final, federalTaxSubtraction: Number.NaN } as StateBaseInput).status,
    "incomplete",
  );
  assert.equal(calculateStateBase({ ...final, federal: preliminary.federal } as StateBaseInput).status, "incomplete");
});
