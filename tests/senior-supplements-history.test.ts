import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { provinceSchema } from "../src/data/schema.ts";
import type { GisCategory } from "../src/engine/gis-allowance.ts";
import { gisAllowanceOf } from "../src/engine/gis-allowance.ts";
import { PensionSearchCache } from "../src/engine/household.ts";
import { blank, type Household, household, type Person } from "../src/engine/index.ts";
import { pensionBenefitBands } from "../src/engine/pension-splitting.ts";
import { seniorCashSupplementsOf, seniorRefundableCreditsOf } from "../src/engine/senior-supplements.ts";
import { seniorBenefitGate, seniorSupplementCoverageNotice, seniorSupplementYears } from "../src/ui/senior-benefits.ts";

interface Fixture {
  year: number;
  monthly: [string, number, GisCategory, number, number, number, number, number, number][];
  annual: { id: string; code: string; people: Partial<Person>[]; expected: number[] }[];
  credits: {
    id: string;
    code: string;
    ages: number[];
    income: number;
    couple: boolean;
    kids?: number;
    liabilities: number[];
    expected: number;
  }[];
}
type NlChildCase = Fixture["credits"][number] & {
  year: number;
  kids: number;
  expectedOrdinary: number;
  expectedTotal: number;
};
const nlChildren: { cases: NlChildCase[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/senior-supplements-history/nl-children.json", import.meta.url), "utf8"),
);
const years = [2019, 2020, 2021, 2022, 2023, 2024].map(loadYear);
const near = (a: number, b: number, id: string) => assert.ok(Math.abs(a - b) < 1e-8, `${id}: ${a} != ${b}`);
const input = (people: Partial<Person>[], extra: Partial<Household> = {}): Household => ({
  active: 0,
  spouse: people.length === 2,
  adults: people.length,
  kids: 0,
  under6: 0,
  useBpa: false,
  useCredits: false,
  whRate: 0,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  ...extra,
  people: people.map(p => ({ ...blank(0), ...p })),
});

for (const y of years) {
  const fixture: Fixture = JSON.parse(
    fs.readFileSync(new URL(`./golden/features/senior-supplements-history/${y.year}.json`, import.meta.url), "utf8"),
  );
  const monthly = fixture.monthly.map(([code, month, category, income, age, gis, allowance, recipient, partner]) => ({
    id: `${y.year}-${code}-${month}-${category}-${income}-${age}`,
    code,
    month,
    category,
    income,
    age,
    federal: { gis, allowance },
    expected: [recipient, partner],
  }));
  for (const code of ["BC", "SK", "MB", "ON", "NT", ...(y.year === 2021 ? [] : ["NU"])])
    test(`${y.year} ${code}: independent monthly income cutoffs, periods and all four federal categories`, () => {
      const p = y.provinces.find(p => p.code === code);
      assert.ok(p);
      const hh = input([
        { age: 70, birthMonth: 6, oas: true, gis: true },
        { age: 62, birthMonth: 6, allowance: true },
      ]);
      const gis = gisAllowanceOf(y.federal, p, hh.people, true, [0, 0]);
      assert.ok(gis);
      for (const adult of gis.adults) {
        adult.gis = 0;
        adult.allowance = 0;
        adult.monthly.forEach(row => {
          row.category = null;
          row.gis = 0;
          row.allowance = 0;
        });
      }
      for (const c of monthly.filter(c => c.code === code)) {
        const people = hh.people.map(p => ({ ...p }));
        people[0].age = c.age;
        // Isolate one assessed month using independently computed federal receipts. Other months are zero.
        gis.adults[0].monthly[c.month - 1] = {
          category: c.category,
          income: c.income,
          gis: c.federal.gis,
          allowance: 0,
          protection: 0,
        };
        gis.adults[1].monthly[c.month - 1] = {
          category: null,
          income: c.income,
          gis: 0,
          allowance: c.federal.allowance,
          protection: 0,
        };
        const r = seniorCashSupplementsOf(y.federal, p, people, c.category !== "single", [0, 0], gis);
        for (const [i, expected] of c.expected.entries()) near(r.payments[0].recipients[i], expected, c.id);
        gis.adults[0].monthly[c.month - 1] = { category: null, income: 0, gis: 0, allowance: 0, protection: 0 };
        gis.adults[1].monthly[c.month - 1] = { category: null, income: 0, gis: 0, allowance: 0, protection: 0 };
      }
    });
  test(`${y.year}: independent annual supplement goldens preserve recipients, income and complete household cash`, () => {
    for (const c of fixture.annual) {
      const p = y.provinces.find(p => p.code === c.code);
      assert.ok(p);
      const hh = input(c.people),
        r = household(y, p, hh);
      const cash = r.breakdown.provincialSupplements;
      for (const [i, expected] of c.expected.entries())
        near(cash?.payments.reduce((s, p) => s + p.recipients[i], 0) ?? 0, expected, c.id);
      const total = c.expected.reduce((a, b) => a + b, 0);
      near(cash?.total ?? 0, total, c.id);
      const baseline = household(y, { ...p, seniorSupplements: undefined }, hh);
      near(r.benefits - baseline.benefits, total, c.id);
      near(r.cash, baseline.cash, c.id);
      const reported = c.code === "NB" ? 0 : c.expected.reduce((s, n) => s + (c.code === "BC" && n <= 500 ? 0 : n), 0);
      near(cash?.reported.reduce((a, b) => a + b, 0) ?? 0, reported, c.id);
      near(r.famNet - baseline.famNet, reported, c.id);
      assert.deepEqual(r.breakdown.gisAllowance, baseline.breakdown.gisAllowance, c.id);
      for (const adult of r.list) near(adult.tiP, adult.ti, c.id);
      near(r.netTotal, r.fed + r.prov + r.payroll + r.wh - r.benefits, c.id);
    }
  });
  test(`${y.year}: independent refundable-credit age, family, income and small-instalment boundaries`, () => {
    const hh = input([
      { age: 70, birthMonth: 6, oas: true, gis: true },
      { age: 70, birthMonth: 6, oas: true, gis: true },
    ]);
    const gis = gisAllowanceOf(y.federal, y.provinces[0], hh.people, true, [0, 0]);
    assert.ok(gis);
    for (const c of [...fixture.credits, ...nlChildren.cases.filter(c => c.year === y.year)]) {
      const p = y.provinces.find(p => p.code === c.code);
      assert.ok(p);
      const credits = seniorRefundableCreditsOf(
        p,
        { kids: c.kids ?? 0 },
        c.ages.map(age => ({ ...blank(0), age })),
        c.couple,
        c.ages.map((_, i) => (i === 0 ? c.income : 0)),
        c.income,
        c.liabilities,
        gis,
        false,
      );
      near(
        credits.reduce((s, c) => s + c[1], 0),
        c.expected,
        c.id,
      );
    }
  });
}

test("historical coverage omits Yukon, PEI and only Nunavut's unresolved transition", () => {
  assert.deepEqual(seniorSupplementYears(years), [2019, 2020, 2021, 2022, 2023, 2024]);
  for (const y of years)
    for (const p of y.provinces)
      assert.equal(
        !!p.seniorSupplements,
        !(p.code === "YT" || p.code === "PE" || (p.code === "NU" && y.year === 2021)),
        `${y.year} ${p.code}`,
      );
  assert.match(seniorSupplementCoverageNotice(years), /Yukon \(2019–2024\).*Nunavut \(2021\)/);
  assert.match(seniorSupplementCoverageNotice(years), /Prince Edward Island \(2019–2024\)/);
  assert.match(seniorSupplementCoverageNotice(years), /PEI's assessed Seniors Independence Initiative.*outside.*scope/);
  assert.match(seniorSupplementCoverageNotice(years), /2024 results exclude provincial temporary and one-time top-ups/);
});

test("dated supplement periods require January and reject duplicate or reversed dates", () => {
  for (const code of ["BC", "SK"]) {
    const y = loadYear(2021);
    const p = y.provinces.find(p => p.code === code);
    const rule = p?.seniorSupplements?.[0];
    assert.ok(p && rule && "periods" in rule.params);
    const [first, second] = rule.params.periods;
    for (const periods of [[], [second], [second, first], [first, first], [{ ...first, from: 0 }]])
      assert.equal(
        provinceSchema.safeParse({ ...p, seniorSupplements: [{ ...rule, params: { ...rule.params, periods } }] })
          .success,
        false,
      );
  }
});

test("historical coverage notices require active benefit inputs and leave current-year notices unchanged", () => {
  const person = { ...blank(0), age: 70, birthMonth: 6 };
  for (const year of [2021, 2024, 2025, 2026]) {
    const y = loadYear(year);
    assert.equal(seniorBenefitGate([{ ...person, gis: false, allowance: false }], y, []), "");
    const notice = seniorBenefitGate([{ ...person, oas: true, gis: true }], y, []);
    if (year <= 2024) assert.match(notice, /Yukon/);
    else assert.equal(notice, "");
  }
  assert.equal(seniorSupplementCoverageNotice([loadYear(2025), loadYear(2026)]), "");
});

test("historical programs dispatch from data and every parameter participates in the pension-search cache", () => {
  for (const y of years)
    for (const p of y.provinces)
      for (const [i, rule] of (p.seniorSupplements ?? []).entries()) {
        const paths: string[][] = [];
        const visit = (value: unknown, at: string[] = []) => {
          if (typeof value === "number") paths.push(at);
          else if (value && typeof value === "object")
            for (const [key, v] of Object.entries(value)) visit(v, [...at, key]);
        };
        visit(rule.params);
        for (const at of paths) {
          const changed = structuredClone(p);
          let value: Record<string, unknown> = changed.seniorSupplements?.[i].params as unknown as Record<
            string,
            unknown
          >;
          for (const key of at.slice(0, -1)) value = value[key] as Record<string, unknown>;
          const key = at.at(-1);
          assert.ok(key);
          value[key] = Number(value[key]) + 1;
          const cache = new PensionSearchCache(),
            hh = { ...input([{ age: 70, birthMonth: 6 }]), monthlySpending: 0 as const, driving: undefined };
          const first = [{ federal: 0 }],
            second = [{ federal: 1 }];
          assert.equal(
            cache.choose(y.federal, p, hh, () => first),
            first,
          );
          assert.equal(
            cache.choose(y.federal, changed, hh, () => second),
            second,
            `${rule.program} ${at.join(".")}`,
          );
          value[key] = undefined;
          assert.equal(provinceSchema.safeParse(changed).success, false, `${rule.program} requires ${at.join(".")}`);
        }
      }
  const y = loadYear(2024),
    p = y.provinces.find(p => p.code === "ON");
  assert.ok(p);
  for (const offset of [8592, 9456, 8640, 9504, 8736, 9648])
    assert.ok(pensionBenefitBands(y.federal, p).gis.includes(offset + 48));
  const renamed = structuredClone(y);
  renamed.federal.year = 2099;
  const hh = input([{ age: 70, birthMonth: 6, oas: true, gis: true }]);
  near(household(renamed, p, hh).breakdown.provincialSupplements?.total ?? 0, 1020, "dated data, not year dispatch");
});

test("Newfoundland calendar reconciliation fixes both ordinary halves only for eligible senior households", () => {
  for (const [year, expected] of [
    [2022, 1198.27],
    [2023, 1334.77],
  ]) {
    const y = loadYear(year),
      p = y.provinces.find(p => p.code === "NL");
    assert.ok(p);
    for (const ages of [[66], [66, 66]]) {
      const hh = input(
        ages.map((age, i) => ({ age, birthMonth: 6, oth: i === 0 ? 35000 : 0 })),
        { useCredits: true },
      );
      const r = household(y, p, hh);
      const sum = r.credits
        .filter(([name]) => name === "NL income supplement" || name === "Newfoundland and Labrador Seniors' Benefit")
        .reduce((s, c) => s + c[1], 0);
      // A couple adds half of each period's ordinary spouse amount.
      near(sum, expected + (ages.length === 2 ? (year === 2022 ? 63 : 67.5) : 0), String(year));
    }
    const hh = input([{ age: 64, birthMonth: 6, oth: 35000 }], { useCredits: true });
    assert.deepEqual(household(y, p, hh).credits, household(y, { ...p, seniorSupplements: undefined }, hh).credits);
  }
});

test("NL calendar children: independent ordinary and combined payments include small-payment boundaries", () => {
  assert.equal(new Set(nlChildren.cases.map(c => c.id)).size, nlChildren.cases.length);
  assert.deepEqual(new Set(nlChildren.cases.map(c => c.year)), new Set([2022, 2023]));
  for (const c of nlChildren.cases) {
    const y = years.find(y => y.year === c.year);
    const p = y?.provinces.find(p => p.code === "NL");
    assert.ok(y && p);
    const hh = input(
      c.ages.map((age, i) => ({ age, birthMonth: 6, oth: i === 0 ? c.income : 0 })),
      {
        kids: c.kids,
        useCredits: true,
      },
    );
    const result = household(y, p, hh);
    const ordinary = result.credits.find(([name]) => name === "NL income supplement")?.[1] ?? 0;
    const senior = result.credits.find(([name]) => name === "Newfoundland and Labrador Seniors' Benefit")?.[1] ?? 0;
    near(ordinary + senior, c.expectedTotal, `${c.id}: combined`);
    near(ordinary, c.expectedOrdinary, `${c.id}: ordinary`);
    near(senior, c.expected, `${c.id}: calendar correction`);
  }
});

test("Manitoba 55 PLUS eligibility ends before the last printed junior rows", () => {
  for (const y of [...years, loadYear(2025), loadYear(2026)]) {
    const mb = y.provinces.find(p => p.code === "MB");
    assert.ok(mb);
    for (const [adults, ceiling, perAdult] of [
      [1, 9722.4, 73.2],
      [2, 16207.2, 69.2],
    ]) {
      for (const cents of [-1, 0, 0.1, 1]) {
        const people = Array.from({ length: adults }, (_, i) => ({
          age: 60,
          birthMonth: 1,
          oth: i === 0 ? ceiling + cents / 100 : 0,
        }));
        const result = household(y, mb, input(people));
        near(
          result.breakdown.provincialSupplements?.total ?? 0,
          cents > 0 ? 0 : adults * perAdult,
          `${y.year} MB ${adults} adults, ceiling + ${cents} cents`,
        );
      }
    }
  }
});

for (const [adults, ord, oth] of [
  [1, 294, 9492],
  [2, 110, 16121],
]) {
  test(`Manitoba 55 PLUS excludes fractional cents above the 2026 ceiling for ${adults} adult(s)`, () => {
    const y = loadYear(2026);
    const mb = y.provinces.find(p => p.code === "MB");
    assert.ok(mb);
    // No CPP. After 20% expenses and 1.63% EI, net income is $9,722.4078 or $16,207.207.
    const adult = { age: 60, birthMonth: 1 };
    const people = [{ ...adult, ord, oth }, ...(adults === 2 ? [adult] : [])];
    const result = household(y, mb, input(people, { useBpa: true, useCredits: true }));
    assert.equal(result.breakdown.provincialSupplements?.total ?? 0, 0);
  });
}
