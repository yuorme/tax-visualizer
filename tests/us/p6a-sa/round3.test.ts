import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { assertExpected, complete, data, inputFor } from "./helpers.ts";

const options = { federalData: data.federal };

test("round-3 DE itemization prorates unknown ownership and accepts explicit shares", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000], stateElection: "itemized", mortgage: 20000 });
  const candidates = [...complete(stateBaseCandidates(input, options))];
  assert.equal(candidates.length, 2);
  assertExpected(candidates[0].bases, [{ deduction: 20000, taxableIncome: 80000 }]);
  const expected = [
    { deduction: 14000, taxableIncome: 56000 },
    { deduction: 6000, taxableIncome: 24000 },
  ];
  assertExpected(candidates[1].bases, expected);
  assertExpected(complete(calculateStateBase(input, { ...options, filing: "separate-on-one-return" })), expected);
  assertExpected(
    complete(
      calculateStateBase(input, { ...options, filing: "separate-on-one-return", deductionAllocation: [14000, 6000] }),
    ),
    expected,
  );
});

for (const adultSsn of [
  [true, false],
  [false, true],
]) {
  test(`round-3 NC mixed-SSN joint filers ${adultSsn.join("/")}`, () => {
    const input = inputFor({ jurisdiction: "US-NC", wages: [20000, 20000], dependents: 1, adultSsn });
    const expected = [{ exemptions: 3000, taxableIncome: 11500, returnLines: { childDeduction: 3000 } }];
    assertExpected(complete(calculateStateBase(input, options)), expected);
    assertExpected([...complete(stateBaseCandidates(input, options))][0].bases, expected);
  });
}

test("round-3 DE spouse unit IDs are distinct and adult-linked in direct and enumerated results", () => {
  for (const stateElection of ["standard", "itemized"] as const) {
    const input = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000], stateElection, mortgage: 20000 });
    input.workers = [...input.workers].reverse();
    const direct = complete(calculateStateBase(input, { ...options, filing: "separate-on-one-return" }));
    const enumerated = [...complete(stateBaseCandidates(input, options))][1].bases;
    for (const bases of [direct, enumerated]) {
      assert.equal(new Set(bases.map(b => b.unitId)).size, 2);
      input.filingUnit.adults.forEach((adult, index) => {
        assert.equal(bases[index].unitId, `state-unit:${adult.id}`);
        assert.deepEqual(bases[index].adultIds, [adult.id]);
      });
    }
  }
});

test("round-3 DE itemized allocation conserves the deduction and rejects invalid shares", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000], stateElection: "itemized", mortgage: 20000 });
  const selected = { ...options, filing: "separate-on-one-return" as const };
  for (const deductionAllocation of [
    [14000],
    [-1, 20001],
    [14000.5, 5999.5],
    [14000, 6001],
    [Infinity, 0],
    [NaN, 20000],
  ]) {
    assert.equal(calculateStateBase(input, { ...selected, deductionAllocation }).status, "incomplete");
  }
  // Explicit shares attest to separately owned eligible expenses; they need not match the unknown-ownership ratio.
  assertExpected(complete(calculateStateBase(input, { ...selected, deductionAllocation: [6000, 14000] })), [
    { deduction: 6000, taxableIncome: 64000 },
    { deduction: 14000, taxableIncome: 16000 },
  ]);
});

test("round-4 DE direct filing rejects a missing indexed share but accepts explicit zero", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000], stateElection: "itemized", mortgage: 20000 });
  const selected = { ...options, filing: "separate-on-one-return" as const };
  const deductionAllocation = new Array<number>(2);
  deductionAllocation[1] = 20000;
  assert.equal(calculateStateBase(input, { ...selected, deductionAllocation }).status, "incomplete");

  deductionAllocation[0] = 0;
  assertExpected(complete(calculateStateBase(input, { ...selected, deductionAllocation })), [
    { deduction: 0, taxableIncome: 70000 },
    { deduction: 20000, taxableIncome: 10000 },
  ]);
});
