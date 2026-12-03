import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { data as creditData } from "../p6c-sa/helpers.ts";
import { assertExpected, complete, data, inputFor } from "./helpers.ts";
import cases from "./virginia-independent.json" with { type: "json" };

const options = { federalData: data.federal };
const separate = { ...options, filing: "independent-returns" as const };
for (const c of cases) {
  test(`Virginia direct and enumerated separate returns: ${c.id}`, () => {
    for (const preliminary of [true, false]) {
      const input = inputFor({
        jurisdiction: "US-VA",
        ...c,
        preliminary,
        ...(c.itemized ? { stateElection: "itemized", federalElection: "itemized-income-tax", afterTax: true } : {}),
      });
      input.workers = [...input.workers].reverse();
      const candidates = [...complete(stateBaseCandidates(input, options))];
      assert.deepEqual(
        candidates.map(c => c.filing),
        ["federal-unit", "independent-returns"],
      );
      assertExpected(candidates[0].bases, [{ taxableIncome: c.jointTaxable }]);
      for (const bases of [candidates[1].bases, complete(calculateStateBase(input, separate))]) {
        assertExpected(
          bases,
          input.filingUnit.adults.map(({ id }, i) => ({
            adultIds: [id],
            unitId: `state-unit:${id}`,
            filingStatus: "married-filing-separately",
            adjustedGrossIncome: c.agi[i],
            deduction: c.deductions[i],
            exemptions: 930,
            taxableIncome: c.taxable[i],
            returnLines: { independentReturn: 1, filingThreshold: 11950, belowFilingThreshold: c.below[i] },
          })),
        );
        for (const base of bases) assert.equal(base.returnLines.separateOnOneReturn, undefined);
        if (c.schedule) {
          const va = creditData.jurisdictions.find(j => j.jurisdiction === "US-VA");
          assert.ok(va);
          assert.deepEqual(
            bases.map(base => complete(calculateStateSchedule({ ...input, data: va, base })).taxBeforeCredits),
            c.schedule,
          );
        }
      }
    }
  });
}

test("Virginia reports missing dependent and expense allocation facts through both filing entry points", () => {
  for (const [facts, path] of [
    [{ dependents: 1 }, "virginia.dependentAllocation"],
    [
      { mortgage: 20000, stateElection: "itemized", federalElection: "itemized-income-tax" },
      "virginia.itemizedAllocation",
    ],
  ] as const) {
    const input = inputFor({ jurisdiction: "US-VA", wages: [70000, 30000], ...facts });
    for (const result of [calculateStateBase(input, separate), stateBaseCandidates(input, options)]) {
      assert.equal(result.status, "incomplete");
      assert.equal(result.gaps[0].path, path);
    }
    assertExpected(complete(calculateStateBase(input, options)), [
      {
        taxableIncome: "dependents" in facts ? 79710 : 78140,
      },
    ]);
  }
});

test("independent filing is restricted to an eligible base program and a joint federal household", () => {
  for (const input of [
    inputFor({ jurisdiction: "US-DE", wages: [70000, 30000] }),
    inputFor({ jurisdiction: "US-FL", wages: [70000, 30000] }),
    inputFor({ jurisdiction: "US-VA", wages: [70000] }),
  ])
    assert.equal(calculateStateBase(input, separate).status, "incomplete");
});

test("a claimed newborn or an ITIN other dependent still needs a separate-return claimant", () => {
  for (const eligibleSsn of [true, false]) {
    const input = inputFor({
      jurisdiction: "US-VA",
      wages: [70000, 30000],
      dependentAges: [0],
      dependentSsn: [eligibleSsn],
    });
    Object.assign(input.filingUnit.dependents[0], {
      monthsInHome: 1,
      childTaxCreditQualifyingChild: eligibleSsn,
      otherDependentCreditEligible: !eligibleSsn,
    });
    assertExpected(complete(calculateStateBase(input, options)), [{ exemptions: 2790 }]);
    const result = calculateStateBase(input, separate);
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "virginia.dependentAllocation");
  }
});
