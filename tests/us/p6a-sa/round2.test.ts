import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

const options = { federalData: data.federal };

const filingGoldens: (Omit<GoldenCase, "expected"> & {
  expectedGroups: { filing: "federal-unit" | "separate-on-one-return"; bases: GoldenCase["expected"] }[];
})[] = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "filing-golden.json"), "utf8"));
for (const c of filingGoldens) {
  test(`P6a-sa independent filing golden: ${c.id}`, () => {
    const input = inputFor(c);
    const candidates = [...complete(stateBaseCandidates(input, options))];
    assert.equal(candidates.length, c.expectedGroups.length);
    for (const [index, expected] of c.expectedGroups.entries()) {
      assert.equal(candidates[index].filing, expected.filing);
      assertExpected(candidates[index].bases, expected.bases);
      assertExpected(complete(calculateStateBase(input, { ...options, filing: expected.filing })), expected.bases);
    }
  });
}

test("review regression: GA caps property SALT and retains Georgia income tax", () => {
  for (const [ownerTax, mortgage, tax, deduction] of [
    [30000, 0, 0, 10000],
    [0, 20000, 5000, 25000],
  ]) {
    const input = inputFor({
      jurisdiction: "US-GA",
      wages: [100000],
      stateElection: "itemized",
      federalElection: "itemized-income-tax",
      ownerTax,
      mortgage,
    });
    const selected = { ...options, itemizedIncomeOrSalesTax: tax };
    assertExpected(complete(calculateStateBase(input, selected)), [{ deduction, taxableIncome: 100000 - deduction }]);
    assertExpected([...complete(stateBaseCandidates(input, selected))][0].bases, [{ deduction }]);
  }
});

test("review regression: NC applies section 164 before the housing cap", () => {
  const input = inputFor({ jurisdiction: "US-NC", wages: [600000], ownerTax: 20000, stateElection: "itemized" });
  assertExpected(complete(calculateStateBase(input, options)), [{ deduction: 11900, taxableIncome: 588100 }]);
});

test("review regression: an ITIN child is ODC-only and cannot give an NC child deduction", () => {
  const input = inputFor({ jurisdiction: "US-NC", wages: [40000], dependents: 1 });
  input.filingUnit.dependents[0].eligibleSsn = false;
  assertExpected(complete(calculateStateBase(input, options)), [{ exemptions: 0, taxableIncome: 27250 }]);
});

test("NC and MD include the last dollar of the band and WV applies its line 5 exclusion at the limit", () => {
  const cases = [
    ["US-NC", 20000, 3000, 4250],
    ["US-MD", 100000, 6400, 90200],
    ["US-WV", 10000, 4000, 0],
  ] as const;
  for (const [jurisdiction, wages, exemptions, taxableIncome] of cases) {
    const input = inputFor({ jurisdiction, wages: [wages], dependents: 1 });
    assertExpected(complete(calculateStateBase(input, options)), [
      { adjustedGrossIncome: wages, exemptions, taxableIncome },
    ]);
  }
});

test("review regression: Delaware includes its combined-separate standard candidate", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000] });
  const candidates = [...complete(stateBaseCandidates(input))];
  assert.equal(candidates.length, 2);
  assertExpected(candidates[1].bases, [{ taxableIncome: 66750 }, { taxableIncome: 26750 }]);
});

test("review regression: SC floors the exact HOH SCIAD reduction", () => {
  const input = inputFor({ jurisdiction: "US-SC", wages: [62970], status: "head-of-household" });
  assertExpected(complete(calculateStateBase(input)), [{ deduction: 21690, returnLines: { sciadReduction: 810 } }]);
});

test("SC's entire head-of-household phaseout agrees with exact rational arithmetic under both entry points", () => {
  const input = inputFor({ jurisdiction: "US-SC", wages: [60000], status: "head-of-household" });
  if (input.pass !== "final") throw new Error("Fixture");
  for (let agi = 60000; agi <= 142500; agi++) {
    input.federal.lines.adjustedGrossIncome = agi;
    input.federal.lines.modifiedAdjustedGrossIncome = agi;
    // The independently published worksheet amounts, evaluated as an exact rational rather than binary fractions.
    const reduction = Number((22500n * BigInt(agi - 60000)) / (82500n * 10n)) * 10;
    const expected = 22500 - reduction;
    assert.equal(complete(calculateStateBase(input))[0].deduction, expected, `direct AGI ${agi}`);
    assert.equal([...complete(stateBaseCandidates(input))][0].bases[0].deduction, expected, `candidate AGI ${agi}`);
  }
});

test("NC matches federal filer/child SSN and sourced age eligibility", () => {
  for (const [adultSsn, childSsn, age, expected] of [
    [true, true, 16, 2000],
    [true, true, 17, 0],
    [true, false, 10, 0],
    [false, true, 10, 0],
  ] as const) {
    const input = inputFor({ jurisdiction: "US-NC", wages: [40000], dependents: 1 });
    input.filingUnit.adults[0].eligibleSsn = adultSsn;
    input.filingUnit.dependents[0].eligibleSsn = childSsn;
    input.filingUnit.dependents[0].age = age;
    assertExpected(complete(calculateStateBase(input, options)), [{ exemptions: expected }]);
  }
});

test("Delaware split wages follow adult identity and apply fixed deductions", () => {
  const input = inputFor({
    jurisdiction: "US-DE",
    wages: [70001, 30000],
    premiums: [10000, 0],
    traditional: [0, 5000],
  });
  input.workers = [...input.workers].reverse();
  const selected = { filing: "separate-on-one-return" as const, deductionAllocation: [3250, 3250] };
  assertExpected(complete(calculateStateBase(input, selected)), [
    {
      adjustedGrossIncome: 60001,
      deduction: 3250,
      taxableIncome: 56751,
      adultIds: ["adult-0"],
      filingStatus: "married-filing-separately",
    },
    {
      adjustedGrossIncome: 25000,
      deduction: 3250,
      taxableIncome: 21750,
      adultIds: ["adult-1"],
      filingStatus: "married-filing-separately",
    },
  ]);
  for (const deductionAllocation of [[3250], [3250, 3249], [-1, 6501], [3000, 3500]]) {
    assert.equal(calculateStateBase(input, { ...selected, deductionAllocation }).status, "incomplete");
  }
  const family = inputFor({ jurisdiction: "US-DE", wages: [70000, 30000], dependents: 1 });
  assertExpected(complete(calculateStateBase(family, selected)), [{ taxableIncome: 66750 }, { taxableIncome: 26750 }]);
  for (const c of [{ wages: [70000] }, { wages: [70000, 30000], stateElection: "itemized" as const }]) {
    assert.equal(calculateStateBase(inputFor({ jurisdiction: "US-DE", ...c }), selected).status, "incomplete");
  }
});

test("SC dependent age cutoff is data-driven and missing cutoff data is an explicit gap", () => {
  const input = inputFor({ jurisdiction: "US-SC", wages: [30000], dependentAges: [6] });
  if (input.data.incomeTax.base.status !== "available") throw new Error("Fixture");
  const p = input.data.incomeTax.base.programs[0].params;
  const cutoff = p["additional-dependent-age-exclusive"];
  if (typeof cutoff !== "object" || !("value" in cutoff)) throw new Error("Fixture");
  cutoff.value = 7;
  assertExpected(complete(calculateStateBase(input)), [{ exemptions: 10080 }]);
  delete p["additional-dependent-age-exclusive"];
  assert.equal(calculateStateBase(input).status, "incomplete");
});

test("mutation regression: section 68 uses the smaller income excess, not the entire deduction", () => {
  const input = inputFor({ jurisdiction: "US-DE", wages: [641600], mortgage: 20000, stateElection: "itemized" });
  assertExpected(complete(calculateStateBase(input, options)), [
    { deduction: 19946, taxableIncome: 621654, returnLines: { federalItemizedReduction: 54 } },
  ]);
});

test("mutation regression: Florida rejects a nonzero final federal subtraction through both entry points", () => {
  const input = inputFor({ jurisdiction: "US-FL", wages: [50000], federalSubtraction: 1 });
  assert.equal(calculateStateBase(input).status, "incomplete");
  assert.equal(stateBaseCandidates(input).status, "incomplete");
});
