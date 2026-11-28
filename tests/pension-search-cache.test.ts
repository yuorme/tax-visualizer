import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { compute, PensionSearchCache } from "../src/engine/household.ts";
import { blank, type Household } from "../src/engine/types.ts";

test("pension search reuses only elections and invalidates on household or rule changes", t => {
  const year = loadYear(2026);
  const province = year.provinces.find(p => p.code === "QC");
  assert.ok(province);
  const household: Household = {
    people: [
      { ...blank(0), age: 68, birthMonth: 1, oth: 80000, retirementIncome: [{ type: "rppLifetime", amount: 2000 }] },
      { ...blank(0), age: 68, birthMonth: 1 },
    ],
    active: 0,
    spouse: true,
    adults: 2,
    kids: 0,
    under6: 0,
    useBpa: true,
    whRate: 0.15,
    useCredits: true,
    homeValue: 300000,
    rent: 0,
    monthlySpending: 0,
  };
  const cache = new PensionSearchCache();
  const choose = cache.choose.bind(cache);
  let searches = 0;
  t.mock.method(cache, "choose", (...[fed, p, input, optimize]: Parameters<typeof choose>) =>
    choose(fed, p, input, () => {
      searches++;
      return optimize();
    }),
  );
  const first = compute(year, province, household, cache);
  assert.equal(searches, 1);
  const edited = { ...household, monthlySpending: 1000, driving: { km: 2000, lPer100km: 9 } };
  // Worker messages clone even unchanged tax data and party inputs.
  const next = compute(structuredClone(year), structuredClone(province), structuredClone(edited), cache);
  assert.equal(searches, 1);
  assert.deepEqual(next, compute(year, province, edited));
  assert.notEqual(next.sales, first.sales);
  assert.notEqual(next.fuel?.total, first.fuel?.total);
  assert.deepEqual(next.breakdown.pensionSplit, first.breakdown.pensionSplit);

  const edits: Partial<Household>[] = [
    { active: 1 },
    { people: [{ ...household.people[0], ord: 5000 }, household.people[1]] },
    { useBpa: false },
    { homeValue: 0, rent: 750 },
    { propertyRates: { QC: 0.01 }, propertyTaxBills: { QC: 4500 } },
    { propertyBillBasis: { QC: "net" }, propertyReliefApplied: { QC: {} } },
    { propertyReliefFacts: { QC: { qcOwnershipYears: 20, qcPotentialGrant: 500, qcPrecedingRollGrant: 0 } } },
    { kids: 1, childAges: [4], childcare: { mode: "automatic", children: [{ age: 4, expenses: 1000 }] } },
  ];
  for (const [i, edit] of edits.entries()) {
    const input = { ...edited, ...edit };
    assert.deepEqual(compute(year, province, input, cache), compute(year, province, input));
    assert.equal(searches, i + 2, JSON.stringify(edit));
  }

  const priorYear = loadYear(2025);
  const priorProvince = priorYear.provinces.find(p => p.code === province.code);
  assert.ok(priorProvince);
  assert.deepEqual(compute(priorYear, priorProvince, edited, cache), compute(priorYear, priorProvince, edited));
  assert.equal(searches, edits.length + 2);
  assert.deepEqual(compute(year, province, edited, cache), compute(year, province, edited));
  assert.equal(searches, edits.length + 3);
  const updatedProvince = { ...province, basicPersonalAmount: 0 };
  assert.deepEqual(compute(year, updatedProvince, edited, cache), compute(year, updatedProvince, edited));
  assert.equal(searches, edits.length + 4);
});
