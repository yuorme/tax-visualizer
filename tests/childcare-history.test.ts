import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { provinceSchema } from "../src/data/schema.ts";
import { PensionSearchCache } from "../src/engine/household.ts";
import { blank, compute, type Household } from "../src/engine/index.ts";
import { pensionBenefitBands } from "../src/engine/pension-splitting.ts";

const input: Household = {
  people: [{ ...blank(0), fd: 20_000 }],
  active: 0,
  adults: 1,
  spouse: false,
  kids: 1,
  under6: 1,
  useBpa: true,
  useCredits: true,
  whRate: 0,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  childcare: {
    mode: "manual",
    children: [{ age: 4, expenses: 1000 }],
    manualClaims: [1000],
  },
};

test("Ontario enhancement follows its program and multiplier, including after moving to another year", () => {
  const data = loadYear(2021);
  const on = data.provinces.find(p => p.code === "ON");
  assert.ok(on?.childcareCredit?.program === "ontario-care-enhanced");
  const enhanced = compute(data, on, input);
  assert.equal(enhanced.breakdown.childcareCredit?.rate, 0.75);
  assert.equal(enhanced.breakdown.childcareCredit?.calculated, 900); // 750 × 1.2, not 1000 × (75% + 20%).
  assert.ok(enhanced.breakdown.childcareCredit?.reasons.includes("care-enhancement"));
  const ordinary = provinceSchema.parse({
    ...on,
    childcareCredit: { ...on.childcareCredit, program: "ontario-care" },
  });
  const base = compute(data, ordinary, input);
  assert.equal(base.breakdown.childcareCredit?.applied, 750);
  assert.equal(enhanced.refund - base.refund, 150);
  assert.equal(base.netTotal - enhanced.netTotal, 150);
  assert.equal(base.total - enhanced.total, 150);
  assert.equal(base.cash, enhanced.cash);
  assert.equal(base.payroll, enhanced.payroll);
  // Reuse the rule on a modern data year: no date branch may provide or suppress the enhancement.
  const future = loadYear(2026);
  future.year = future.federal.year = 2099;
  assert.equal(compute(future, on, input).breakdown.childcareCredit?.calculated, 900);
  const changed = provinceSchema.parse({
    ...on,
    childcareCredit: { ...on.childcareCredit, params: { ...on.childcareCredit.params, multiplier: 1.4 } },
  });
  assert.ok(Math.abs((compute(data, changed, input).breakdown.childcareCredit?.calculated ?? 0) - 1050) < 1e-8);
  assert.deepEqual(pensionBenefitBands(data.federal, on).care, pensionBenefitBands(data.federal, ordinary).care);
  assert.ok(pensionBenefitBands(data.federal, on).care.includes(63_600));
  assert.ok(pensionBenefitBands(data.federal, on).care.includes(150_000));
});

test("enhanced CARE requires its sourced multiplier and invalidates pension-search cache after rule edits", () => {
  const data = loadYear(2021);
  const on = data.provinces.find(p => p.code === "ON");
  assert.ok(on?.childcareCredit?.program === "ontario-care-enhanced");
  for (const multiplier of [undefined, 0, -1, Infinity])
    assert.equal(
      provinceSchema.safeParse({
        ...on,
        childcareCredit: { ...on.childcareCredit, params: { ...on.childcareCredit.params, multiplier } },
      }).success,
      false,
    );
  const cache = new PensionSearchCache();
  const cacheInput = { ...input, monthlySpending: 0 as const, driving: undefined };
  const original = [{ federal: 0 }];
  const changed = [{ federal: 1 }];
  assert.equal(
    cache.choose(data.federal, on, cacheInput, () => original),
    original,
  );
  const edit = structuredClone(on);
  assert.ok(edit.childcareCredit?.program === "ontario-care-enhanced");
  edit.childcareCredit.params.multiplier = 1.4;
  assert.equal(
    cache.choose(data.federal, edit, cacheInput, () => changed),
    changed,
  );
});

test("2020–2021 relief uses verified federal earnings and Quebec expenses without inferring eligibility", () => {
  for (const year of [2019, 2020, 2021, 2022, 2023, 2024]) {
    const data = loadYear(year);
    const qc = data.provinces.find(p => p.code === "QC");
    assert.ok(qc);
    const household: Household = {
      ...input,
      childcare: { mode: "automatic", children: [{ age: 4, expenses: 1000 }] },
    };
    const missing = compute(data, qc, household);
    assert.equal(missing.childcare.status, "incomplete");
    assert.equal(missing.breakdown.childcareCredit?.status, "incomplete");
    const attested = compute(data, qc, {
      ...household,
      childcare: {
        mode: "automatic",
        children: [{ age: 4, expenses: 1000, qcEligibleExpenses: 1000 }],
        earnedIncome: [1500],
      },
    });
    assert.deepEqual(attested.childcare.claims, [1000]);
    assert.equal(attested.breakdown.childcareCredit?.applied, year < 2021 ? 750 : 780);
  }
});
