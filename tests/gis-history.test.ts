import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { federalSchema } from "../src/data/schema.ts";
import { gisIncomeOf, gisMonthly } from "../src/engine/gis-allowance.ts";
import { household } from "../src/engine/household.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";

interface Case {
  id: string;
  year: number;
  province: string;
  household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
  expected: Record<string, number>;
}
const years = [2019, 2020, 2021, 2022, 2023, 2024].map(loadYear);
const fixtures: { defaults: Omit<Household, "people">; cases: Case[] }[] = years.map(y =>
  JSON.parse(fs.readFileSync(new URL(`./golden/features/gis-history/${y.year}.json`, import.meta.url), "utf8")),
);
const defaults = fixtures[0].defaults;
const input = (people: Partial<Person>[], extra: Partial<Household> = {}): Household => ({
  ...defaults,
  adults: people.length,
  spouse: people.length === 2,
  ...extra,
  people: people.map(p => ({ ...blank(0), ...p })),
});
const senior = { age: 70, birthMonth: 6, oas: true, gis: true };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

for (const [i, y] of years.entries()) {
  test(`${y.year}: independent historical GIS goldens, all provinces and material income boundaries`, () => {
    const fixture = fixtures[i];
    assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
    assert.deepEqual(new Set(fixture.cases.map(c => c.province)), new Set(y.provinces.map(p => p.code)));
    for (const c of fixture.cases) {
      const p = y.provinces.find(p => p.code === c.province);
      assert.ok(p);
      const result = household(y, p, input(c.household.people, c.household as Partial<Household>));
      for (const [path, expected] of Object.entries(c.expected)) {
        let value: unknown = result;
        for (const key of path.split(".")) {
          assert.ok(value && typeof value === "object" && key in value, `${c.id}: ${path}`);
          value = (value as Record<string, unknown>)[key];
        }
        assert.equal(typeof value, "number");
        assert.equal(Math.round((value as number) * 1e4) / 1e4, expected, `${c.id}: ${path}`);
      }
    }
  });
  test(`${y.year}: GIS omissions and false preserve legacy results; both adult orders agree`, () => {
    for (const p of y.provinces) {
      const base = input([{ ...senior, gis: undefined, oth: 12000 }]);
      const off = input([{ ...base.people[0], gis: false, allowance: false }]);
      const aOff = household(y, p, base);
      const bOff = household(y, p, off);
      near(aOff.netTotal, bOff.netTotal);
      near(aOff.famNet, bOff.famNet);
      assert.deepEqual(aOff.breakdown, bOff.breakdown);
      const people = [senior, { age: 64, birthMonth: 12, allowance: true }];
      const a = household(y, p, input(people));
      const b = household(y, p, input(people.toReversed()));
      near(a.netTotal, b.netTotal);
      assert.deepEqual(a.breakdown.gisAllowance?.adults, b.breakdown.gisAllowance?.adults.toReversed());
    }
  });
  test(`${y.year}: OAS age increase and exceptional taxable grant do not enter GIS income or equivalent`, () => {
    const p = y.provinces[0];
    const a = household(y, p, input([senior]));
    const b = household(y, p, input([{ ...senior, age: 76 }]));
    assert.deepEqual(a.breakdown.gisAllowance, b.breakdown.gisAllowance);
    assert.equal(b.breakdown.gisAllowance?.adults[0].monthly[0].income, 0);
  });
}

test("historical program selection uses payment month and does not infer a rule from the data year", () => {
  const y = loadYear(2020);
  const p = y.provinces.find(p => p.code === "ON");
  assert.ok(p);
  const business = { ...blank(0), age: 62, birthMonth: 6, selfEmployment: 10000 };
  // Schedule 8: (10000 - 3500) * .105 = 682.50. The old rule exempts none of the business earnings.
  near(gisIncomeOf(y.federal, p, business, 0, 0, 6).income, 9317.5);
  near(gisIncomeOf(y.federal, p, business, 0, 0, 7).income, 2158.75);
  const renamed = { ...y.federal, year: 2040 };
  near(gisIncomeOf(renamed, p, business, 0, 0, 6).income, 9317.5);
  near(gisIncomeOf(renamed, p, business, 0, 0, 7).income, 2158.75);
  for (const month of [0, 13, 6.5]) assert.throws(() => gisIncomeOf(y.federal, p, business, 0, 0, month), RangeError);
});

test("old employment exemption precedes separate payroll deductions and preserves spouse offsets", () => {
  for (const year of [2019, 2020]) {
    const y = loadYear(year);
    const p = y.provinces.find(p => p.code === "ON");
    assert.ok(p);
    const wages = { ...blank(3500), age: 76, birthMonth: 6 };
    const ei = year === 2019 ? 56.7 : 55.3;
    const income = gisIncomeOf(y.federal, p, wages);
    near(income.earningsExemption, 3500);
    near(income.income, -ei);
    const result = household(y, p, input([{ ...wages, oas: true, gis: true }, { oth: 1000 }]));
    near(result.breakdown.gisAllowance?.adults[0].monthly[0].income ?? -1, 1000 - ei);
    const business = gisIncomeOf(y.federal, p, { ...wages, ord: 0, selfEmployment: 3500 });
    near(business.earningsExemption, 0);
    near(business.income, 3500);
  }
});

test("income rules must cover January with unique ordered payment months", () => {
  const fed = loadYear(2020).federal;
  const rule = fed.gisAllowance;
  assert.ok(rule?.program === "gis-allowance-historical-income-bands");
  const [old, modern] = rule.params.incomeRules;
  for (const incomeRules of [[], [modern], [modern, old], [old, old], [{ ...old, fromMonth: 0 }]])
    assert.equal(
      federalSchema.safeParse({ ...fed, gisAllowance: { ...rule, params: { ...rule.params, incomeRules } } }).success,
      false,
    );
});

test("2020 payment tests June receipts, including birthdays, opt-ins and June-to-July income reassessment", () => {
  const y = loadYear(2020);
  const p = y.provinces.find(p => p.code === "ON");
  assert.ok(p);
  const run = (people: Partial<Person>[], extra: Partial<Household> = {}) => household(y, p, input(people, extra));
  for (const birthMonth of [5, 6, 7, 12]) {
    const result = run([{ ...senior, age: 65, birthMonth }]);
    assert.equal(result.breakdown.gisAllowance?.adults[0].oneTimeTaxFree, birthMonth === 5 ? 200 : 0);
    assert.equal(result.breakdown.publicPensionTaxFreePayments, birthMonth === 5 ? 300 : 0);
    const couple = run([senior, { age: 60, birthMonth, allowance: true }]);
    assert.equal(couple.breakdown.gisAllowance?.adults[1].oneTimeTaxFree, birthMonth === 5 ? 500 : 0);
  }
  for (const people of [
    [{ ...senior, oas: false }],
    [{ ...senior, gis: false }],
    [{ ...senior, oth: 100000 }],
    [senior, { age: 62, birthMonth: 6, allowance: false }],
  ]) {
    const result = run(people);
    assert.equal(result.breakdown.gisAllowance?.adults.at(-1)?.oneTimeTaxFree ?? 0, 0);
  }
  assert.equal(
    run([senior, { age: 62, birthMonth: 6, allowance: true }], { spouse: false }).breakdown.gisAllowance?.adults[1]
      .oneTimeTaxFree,
    0,
  );
  const afterSwitch = run([{ ...senior, age: 76, selfEmployment: 20000 }]).breakdown.gisAllowance;
  assert.ok(afterSwitch);
  assert.equal(afterSwitch.adults[0].monthly[5].gis, 0);
  assert.ok(afterSwitch.adults[0].monthly[6].gis > 0);
  assert.equal(afterSwitch.adults[0].oneTimeTaxFree, 0);
  assert.deepEqual(
    afterSwitch.incomePeriods?.map(r => r.incomes[0].income),
    [20000, 10000],
  );
});

test("tax-free payment changes cash benefits once, without changing income, deductions or recovery", () => {
  const y = loadYear(2020);
  const without = structuredClone(y);
  delete without.federal.gisAllowanceOneTimePayment;
  for (const p of y.provinces) {
    for (const useCredits of [true, false]) {
      const h = input([senior, { age: 64, birthMonth: 6, allowance: true }], { useBpa: true, useCredits });
      const a = household(y, p, h);
      const b = household(without, p, h);
      near(a.benefits - b.benefits, 700);
      near(b.netTotal - a.netTotal, 700);
      near(a.famNet, b.famNet);
      near(a.cash, b.cash);
      assert.deepEqual(a.list, b.list);
      for (const adult of a.list) {
        assert.equal(adult.breakdown.supplementRecovery, 0);
        near(
          (adult.breakdown.netFederalSupplements ?? -1) + (adult.breakdown.netIncome.provincialAssistance ?? 0),
          adult.breakdown.otherPaymentsDeduction ?? -2,
        );
      }
    }
  }
  // Explicitly exhaust a reduced recovery threshold: a transfer must not enlarge the recoverable amount.
  const reduced = structuredClone(y);
  assert.ok(reduced.federal.publicPensions);
  reduced.federal.publicPensions.params.recoveryThreshold = 0;
  const noTransfer = structuredClone(reduced);
  delete noTransfer.federal.gisAllowanceOneTimePayment;
  const h = input([senior, { age: 62, birthMonth: 6, allowance: true }]);
  assert.deepEqual(
    household(reduced, reduced.provinces[0], h).list,
    household(noTransfer, noTransfer.provinces[0], h).list,
  );
});

test("2024 Q4 GIS and Allowance match 2025 Q1 at all four category boundaries", () => {
  const a = loadYear(2024).federal;
  const b = loadYear(2025).federal;
  for (const category of ["single", "spouse-oas", "spouse-neither", "spouse-allowance"] as const)
    for (const income of [0, 23.99, 24, 2000, 2048, 4000, 4096, 12000, 40751.99, 40752, 40800])
      assert.deepEqual(gisMonthly(a, 3, income, category), gisMonthly(b, 0, income, category));
});
