import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { type Province, provinceSchema } from "../src/data/schema.ts";
import { household, PensionSearchCache } from "../src/engine/household.ts";
import { personTax } from "../src/engine/personal.ts";
import { seniorBases } from "../src/engine/senior-credits.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";

interface Case {
  id: string;
  year: number;
  province: string;
  household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
  expected: Record<string, number>;
}
const fixtures: { defaults: Omit<Household, "people">; cases: Case[] }[] = [2019, 2020, 2021, 2022, 2023, 2024].map(
  year =>
    JSON.parse(
      fs.readFileSync(new URL(`./golden/features/senior-credits-history/${year}.json`, import.meta.url), "utf8"),
    ),
);
const fixture = { defaults: fixtures[0].defaults, cases: fixtures.flatMap(f => f.cases) };
const years = new Map([2019, 2020, 2021, 2022, 2023, 2024].map(year => [year, loadYear(year)]));
const round = (n: number) => Math.round(n * 1e4) / 1e4;
function valueAt(value: unknown, path: string): number {
  for (const key of path.split(".")) {
    assert.ok(value && typeof value === "object" && key in value, path);
    value = (value as Record<string, unknown>)[key];
  }
  assert.equal(typeof value, "number");
  return value as number;
}
for (const c of fixture.cases) {
  test(`historical senior golden: ${c.id}`, () => {
    const y = years.get(c.year);
    const p = y?.provinces.find(p => p.code === c.province);
    assert.ok(y && p);
    const h = { ...fixture.defaults, ...c.household, people: c.household.people.map(p => ({ ...blank(0), ...p })) };
    const result = household(y, p, h);
    for (const [path, expected] of Object.entries(c.expected))
      assert.equal(round(valueAt(result, path)), expected, `${c.id}: ${path}`);
  });
}

test("historical senior goldens cover all six years and thirteen jurisdictions with unique cases", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const y of years.values()) {
    assert.equal(y.federal.seniorCredits?.provisionalRules, false);
    for (const p of y.provinces) {
      assert.equal(p.seniorCredits?.provisionalRules, false);
      const cases = fixture.cases.filter(c => c.year === y.year && c.province === p.code);
      for (const marker of p.code === "QC"
        ? [
            "age-64",
            "age-65",
            "retirement-cap--1",
            "retirement-cap-0",
            "retirement-cap-1",
            "pool-taper",
            "pool-zero",
            "couple-40",
            "couple-65",
          ]
        : [
            "age-under",
            "age-threshold--1",
            "age-threshold-0",
            "age-threshold-1",
            "age-zero--1",
            "age-zero-0",
            "age-zero-1",
            "pension-cap--1",
            "pension-cap-0",
            "pension-cap-1",
            "transfer-capacity",
            "transfer-exhausted",
          ])
        assert.ok(
          cases.some(c => c.id.includes(`${p.code}-${marker}`)),
          `${y.year} ${p.code}: ${marker}`,
        );
    }
  }
});

test("NS historical components use distinct income bases and separate zero floors in every year", () => {
  for (const y of years.values()) {
    const p = y.provinces.find(p => p.code === "NS");
    assert.ok(p);
    const x = { ...blank(0), age: 65, birthMonth: 12 };
    for (const [net, taxable, expected] of [
      [25000, 25000, 5606],
      [30828, 30828, 5435.2396],
      [40000, 40000, 3790.7],
      [40000, 25000, 4230.2],
      [60000, 60000, 439.5],
      [60000, 25000, 1465],
      [40000, 75000, 2765.2],
      [75000, 75000, 0],
    ])
      assert.equal(round(seniorBases(y.federal, p, x, net, taxable, true).provincialAge), expected);
    assert.equal(seniorBases(y.federal, p, { ...x, age: 64 }, 0, 0, true).provincialAge, 0);
    assert.equal(seniorBases(y.federal, p, x, 0, 0, false).provincialAge, 0);
    // An existing income context can separate line 23600 from line 26000 without enabling historical GIS.
    const result = personTax(
      y.federal,
      p,
      { ...x, oth: 25000 },
      { f: 0, p: 0 },
      { netFederalSupplements: 15000 },
      { useBpa: true, whRate: 0 },
    );
    assert.equal(result.tiP, 25000);
    assert.equal(round(result.breakdown.seniorCredits.provincialAge), 4230.2);
  }
});

test("NS historical program dispatches from data, validates its fields and participates in cache keys", () => {
  const y = structuredClone(years.get(2024));
  assert.ok(y);
  const p = y.provinces.find(p => p.code === "NS");
  assert.ok(p?.seniorCredits && !("program" in p.seniorCredits));
  const age = p.seniorCredits.age;
  assert.equal(age.program, "age-net-and-taxable-income");
  assert.ok(age.program === "age-net-and-taxable-income");
  y.federal.year = 2099;
  const x = { ...blank(0), age: 65, birthMonth: 12 };
  assert.equal(seniorBases(y.federal, p, x, 60000, 25000, true).provincialAge, 1465);
  for (const field of Object.keys(age.params) as (keyof typeof age.params)[]) {
    const changed: Province = structuredClone(p);
    assert.ok(changed.seniorCredits && !("program" in changed.seniorCredits));
    const rule = changed.seniorCredits.age;
    assert.ok(rule.program === "age-net-and-taxable-income");
    rule.params[field] += 1;
    const cache = new PensionSearchCache();
    const input = { ...fixture.defaults, monthlySpending: 0 as const, driving: undefined, people: [x] };
    const original = [{ federal: 0 }];
    const recalculated = [{ federal: 1 }];
    assert.equal(
      cache.choose(y.federal, p, input, () => original),
      original,
    );
    assert.equal(
      cache.choose(y.federal, changed, input, () => recalculated),
      recalculated,
      field,
    );
    assert.equal(
      provinceSchema.safeParse({
        ...p,
        seniorCredits: { ...p.seniorCredits, age: { ...age, params: { ...age.params, [field]: undefined } } },
      }).success,
      false,
      field,
    );
  }
  age.params.enhancedMaximum = 1600;
  age.params.enhancedThreshold = 26000;
  age.params.enhancedReductionRate = 0.03;
  assert.equal(seniorBases(y.federal, p, x, 60000, 27000, true).provincialAge, 1570);
});
