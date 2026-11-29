import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { compute, PensionSearchCache } from "../src/engine/household.ts";
import { employeeRetirementPayrollOf, payrollDetailsOf } from "../src/engine/payroll.ts";
import { withPensionInputMemo } from "../src/engine/pension-input-memo.ts";
import { pensionElectionPeople } from "../src/engine/pension-splitting.ts";
import { publicPensionReceipts } from "../src/engine/public-pensions.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";

const year = loadYear(2026);
const federal = year.federal;
const quebec = year.provinces.find(p => p.code === "QC");
const ontario = year.provinces.find(p => p.code === "ON");
assert.ok(quebec && ontario);

const earner = {
  ...blank(0),
  age: 68,
  birthMonth: 1,
  oth: 80000,
  retirementIncome: [{ type: "rppLifetime" as const, amount: 2000 }],
};
const partner = { ...blank(0), age: 68, birthMonth: 1 };
const baseline = {
  people: [earner, partner],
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
  monthlySpending: 0 as const,
} satisfies Household;

test("driving and spending edits reuse elections and recalculate consumption taxes", t => {
  const cache = new PensionSearchCache();
  const choose = cache.choose.bind(cache);
  let searches = 0;
  t.mock.method(cache, "choose", (...[fed, p, input, optimize]: Parameters<typeof choose>) =>
    choose(fed, p, input, () => {
      searches++;
      return optimize();
    }),
  );
  const first = compute(year, quebec, baseline, cache);
  assert.equal(searches, 1);
  const edited = { ...baseline, monthlySpending: 1000, driving: { km: 2000, lPer100km: 9 } };
  // Worker messages clone even unchanged tax data and party inputs.
  const next = compute(structuredClone(year), structuredClone(quebec), structuredClone(edited), cache);
  assert.equal(searches, 1);
  assert.deepEqual(next, compute(year, quebec, edited));
  assert.notEqual(next.sales, first.sales);
  assert.notEqual(next.fuel?.total, first.fuel?.total);
  assert.deepEqual(next.breakdown.pensionSplit, first.breakdown.pensionSplit);
});

const firstForeignDividend = [{ ...earner, fd: 1000 }, partner];
type CacheInput = Parameters<PensionSearchCache["choose"]>[2];
const householdEdits = {
  people: firstForeignDividend,
  active: 1,
  spouse: false,
  adults: 3,
  kids: 1,
  under6: 1,
  childAges: [4],
  useBpa: false,
  whRate: 0.3,
  useCredits: false,
  homeValue: 250000,
  rent: 750,
  propertyRates: { QC: 0.01 },
  propertyTaxBills: { QC: 4500 },
  propertyBillBasis: { QC: "net" },
  propertyReliefApplied: { QC: {} },
  propertyReliefFacts: { QC: { qcOwnershipYears: 20, qcPotentialGrant: 500, qcPrecedingRollGrant: 0 } },
  childcare: { mode: "automatic", children: [{ age: 4, expenses: 1000 }] },
} satisfies Required<Omit<Household, "driving" | "monthlySpending">>;

// Check the key at the cache boundary. Some edits change eligibility before compute reaches the cache.
for (const taxYear of [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
  const data = loadYear(taxYear);
  const province = data.provinces.find(p => p.code === "QC");
  assert.ok(province);
  for (const [field, value] of Object.entries(householdEdits)) {
    test(`${taxYear}: pension search invalidates after an isolated edit to ${field}`, () => {
      const cache = new PensionSearchCache();
      const original = [{ federal: 0 }];
      const recomputed = [{ federal: 100 }];
      assert.equal(
        cache.choose(data.federal, province, baseline, () => original),
        original,
      );
      assert.equal(
        cache.choose(data.federal, province, { ...baseline, [field]: value }, () => recomputed),
        recomputed,
      );
    });
  }

  test(`${taxYear}: historical receipt, deduction and rule edits invalidate cached elections`, () => {
    const personEdits = {
      ord: 25000,
      selfEmployment: 10000,
      oth: 50000,
      cg: -5000,
      ed: 3000,
      nd: 2000,
      fd: 1000,
      age: 64,
      birthMonth: 12,
      oas: true,
      cppQpp: 12000,
      rrsp: 4000,
      fhsa: 3000,
      ded: 1000,
      retirementIncome: [{ type: "rrif", amount: 2000, survivorEligible: true }],
      employeePayroll: { retirementPensionSince: { year: taxYear - 1, month: 6 } },
      // These fields are unavailable in older ledgers, but explicit false still belongs to a cache key.
      gis: false,
      allowance: false,
    } satisfies Required<Omit<Person, "pensionElection">>;
    const edits = Object.entries(personEdits).map(([field, value]) => ({ ...earner, [field]: value }));
    const keyInputs: [typeof data.federal, typeof province, CacheInput][] = [
      ...edits.map(
        person =>
          [data.federal, province, { ...baseline, people: [person, partner] }] as [
            typeof data.federal,
            typeof province,
            CacheInput,
          ],
      ),
      [{ ...data.federal, publicPensionOneTimePayments: [] }, province, baseline],
      [
        { ...data.federal, pensionSplitting: { program: "t1032-pension-election", params: { maximumShare: 0.1 } } },
        province,
        baseline,
      ],
      [data.federal, { ...province, basicPersonalAmount: 0 }, baseline],
    ];
    for (const [fed, p, h] of keyInputs) {
      if (JSON.stringify(fed) === JSON.stringify(data.federal) && p === province && h === baseline) continue;
      const cache = new PensionSearchCache();
      const original = [{ federal: 0 }];
      const recomputed = [{ federal: 100 }];
      assert.equal(
        cache.choose(data.federal, province, baseline, () => original),
        original,
      );
      assert.equal(
        cache.choose(fed, p, h, () => recomputed),
        recomputed,
      );
    }
  });
}

test("a provincial rule change invalidates the search for the same province code", () => {
  const cache = new PensionSearchCache();
  const original = [{ federal: 0 }];
  const recomputed = [{ federal: 100 }];
  assert.equal(
    cache.choose(federal, quebec, baseline, () => original),
    original,
  );
  const changedProvince = { ...quebec, basicPersonalAmount: 0 };
  assert.equal(
    cache.choose(federal, changedProvince, baseline, () => recomputed),
    recomputed,
  );
});

test("a federal transfer cap change invalidates the search with the province fixed", () => {
  const cache = new PensionSearchCache();
  const original = compute(year, quebec, baseline, cache);
  const changedFederal = structuredClone(federal);
  assert.ok(changedFederal.pensionSplitting);
  changedFederal.pensionSplitting.params.maximumShare = 0.01;
  const changedYear = { ...year, federal: changedFederal };
  const expected = compute(changedYear, quebec, baseline);
  assert.notEqual(expected.breakdown.pensionSplit?.federal.amount, original.breakdown.pensionSplit?.federal.amount);
  assert.deepEqual(compute(changedYear, quebec, baseline, cache), expected);
});

test("a first foreign dividend recomputes elections for the new investment counterfactual", () => {
  const cache = new PensionSearchCache();
  const original = compute(year, quebec, baseline, cache);
  const changed = { ...baseline, people: firstForeignDividend };
  const expected = compute(year, quebec, changed);
  assert.equal(original.hasInv, false);
  assert.equal(expected.hasInv, true);
  assert.deepEqual(compute(year, quebec, changed, cache), expected);
});

const employee = { ...earner, ord: 25000, oas: true };
const secondEmployee = { ...partner, ord: 10000, age: 67, birthMonth: 6, cppQpp: 5000 };

test("election copies reuse each person's payroll and pension inputs within the search", () => {
  const partnerPayroll = payrollDetailsOf(federal, quebec, secondEmployee);
  const partnerReceipts = publicPensionReceipts(federal, secondEmployee);
  withPensionInputMemo(federal, quebec, () => {
    const payroll = payrollDetailsOf(federal, quebec, employee);
    const retirement = employeeRetirementPayrollOf(federal, quebec, employee);
    const receipts = publicPensionReceipts(federal, employee);
    const [donor, recipient] = pensionElectionPeople(federal, quebec, [employee, secondEmployee], { federal: 500 });
    assert.notEqual(donor, employee);
    assert.notEqual(recipient, secondEmployee);
    assert.equal(payrollDetailsOf(federal, quebec, donor), payroll);
    assert.equal(employeeRetirementPayrollOf(federal, quebec, donor), retirement);
    assert.equal(publicPensionReceipts(federal, donor), receipts);
    assert.deepEqual(payrollDetailsOf(federal, quebec, recipient), partnerPayroll);
    assert.deepEqual(publicPensionReceipts(federal, recipient), partnerReceipts);
  });
});

test("the pension input memo keeps federal payroll and receipt rules tied to their identity", () => {
  const changedFederal = structuredClone(federal);
  assert.ok(changedFederal.publicPensions);
  changedFederal.publicPensions.params.quarterlyMonthly[0][0] += 100;
  changedFederal.payroll.qpp.base /= 2;
  const expectedPayroll = payrollDetailsOf(changedFederal, quebec, employee);
  const expectedReceipts = publicPensionReceipts(changedFederal, employee);
  withPensionInputMemo(federal, quebec, () => {
    assert.notDeepEqual(payrollDetailsOf(federal, quebec, employee), expectedPayroll);
    assert.notDeepEqual(publicPensionReceipts(federal, employee), expectedReceipts);
    assert.deepEqual(payrollDetailsOf(changedFederal, quebec, employee), expectedPayroll);
    assert.deepEqual(publicPensionReceipts(changedFederal, employee), expectedReceipts);
  });
});

test("the pension input memo keeps Quebec payroll separate from Ontario payroll", () => {
  const expectedPayroll = payrollDetailsOf(federal, ontario, employee);
  const expectedRetirement = employeeRetirementPayrollOf(federal, ontario, employee);
  withPensionInputMemo(federal, quebec, () => {
    assert.notDeepEqual(payrollDetailsOf(federal, quebec, employee), expectedPayroll);
    assert.deepEqual(payrollDetailsOf(federal, ontario, employee), expectedPayroll);
    assert.deepEqual(employeeRetirementPayrollOf(federal, ontario, employee), expectedRetirement);
  });
});
