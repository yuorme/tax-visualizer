import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { federalSchema } from "../src/data/schema.ts";
import { compute, household, PensionSearchCache } from "../src/engine/household.ts";
import { publicPensionReceipts } from "../src/engine/public-pensions.ts";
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
  JSON.parse(fs.readFileSync(new URL(`./golden/features/oas-history/${y.year}.json`, import.meta.url), "utf8")),
);
const cases = fixtures.flatMap(f => f.cases);
const defaults = fixtures[0].defaults;
// ESDC quarterly tables and resident T1 worksheets, transcribed in 199-history/FED.md.
const published = [
  {
    monthly: [
      [601.45, 601.45],
      [601.45, 601.45],
      [607.46, 607.46],
      [613.53, 613.53],
    ],
    threshold: 77580,
  },
  {
    monthly: [
      [613.53, 613.53],
      [613.53, 613.53],
      [613.53, 613.53],
      [614.14, 614.14],
    ],
    threshold: 79054,
  },
  {
    monthly: [
      [615.37, 615.37],
      [618.45, 618.45],
      [626.49, 626.49],
      [635.26, 635.26],
    ],
    threshold: 79845,
  },
  {
    monthly: [
      [642.25, 642.25],
      [648.67, 648.67],
      [666.83, 733.51],
      [685.5, 754.05],
    ],
    threshold: 81761,
  },
  {
    monthly: [
      [687.56, 756.32],
      [691, 760.1],
      [698.6, 768.46],
      [707.68, 778.45],
    ],
    threshold: 86912,
  },
  {
    monthly: [
      [713.34, 784.67],
      [713.34, 784.67],
      [718.33, 790.16],
      [727.67, 800.44],
    ],
    threshold: 90997,
  },
];
test("all 24 historical monthly pairs and six tax-year thresholds match the publications", () => {
  for (const [i, y] of years.entries()) {
    assert.deepEqual(y.federal.publicPensions?.params.quarterlyMonthly, published[i].monthly);
    assert.equal(y.federal.publicPensions?.params.recoveryThreshold, published[i].threshold);
    assert.equal(y.federal.publicPensions?.params.recoveryRate, 0.15);
  }
});
function valueAt(value: unknown, path: string): number {
  for (const key of path.split(".")) {
    assert.ok(value && typeof value === "object" && key in value, path);
    value = (value as Record<string, unknown>)[key];
  }
  assert.equal(typeof value, "number", path);
  return value as number;
}
for (const c of cases)
  test(`historical OAS golden: ${c.id}`, () => {
    const y = years.find(y => y.year === c.year);
    const p = y?.provinces.find(p => p.code === c.province);
    assert.ok(y && p);
    const result = household(y, p, {
      ...defaults,
      ...c.household,
      people: c.household.people.map(x => ({ ...blank(0), ...x })),
    });
    for (const [path, expected] of Object.entries(c.expected))
      assert.ok(
        Math.abs(valueAt(result, path) - expected) < 0.0001,
        `${c.id}: ${path}: ${valueAt(result, path)} != ${expected}`,
      );
  });

test("historical OAS goldens cover every year, jurisdiction and material boundary", () => {
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  for (const y of years) {
    for (const p of y.provinces)
      for (const marker of ["ordinary", "older", "recovery"])
        assert.ok(cases.some(c => c.id === `${y.year}-${p.code}-${marker}`));
    for (const code of ["ON", "QC"])
      for (const marker of [
        "birthday-65-5",
        "birthday-65-6",
        "birthday-75-6",
        "birthday-75-7",
        "birthday-75-12",
        "threshold--1",
        "threshold-0",
        "threshold-1",
        "cap--1",
        "cap-0",
        "cap-1",
        "cpp-only",
        "opt-out",
        "couple",
      ])
        assert.ok(cases.some(c => c.id === `${y.year}-${code}-${marker}`));
  }
});

test("2022 lookup starts the age premium in July and after the birthday, preserving monthly cents", () => {
  const fed = loadYear(2022).federal;
  const june = publicPensionReceipts(fed, { ...blank(0), age: 75, birthMonth: 6, oas: true });
  assert.deepEqual(
    june.monthly,
    [642.25, 642.25, 642.25, 648.67, 648.67, 648.67, 733.51, 733.51, 733.51, 754.05, 754.05, 754.05],
  );
  assert.equal(june.oas, 8335.44);
  assert.equal(publicPensionReceipts(fed, { ...blank(0), age: 75, birthMonth: 7, oas: true }).oas, 8268.76);
  assert.equal(publicPensionReceipts(fed, { ...blank(0), age: 75, birthMonth: 12, oas: true }).oas, 7929.75);
});

test("one-time programs dispatch from data and retain their own eligibility and tax treatment", () => {
  for (const year of [2020, 2021]) {
    const y = structuredClone(loadYear(year));
    const p = y.provinces.find(p => p.code === "QC");
    assert.ok(p && y.federal.publicPensionOneTimePayments);
    const person = { ...blank(0), age: 74, birthMonth: 6, oas: true, oth: 100000 };
    const h = { ...defaults, useBpa: true, useCredits: true, people: [person] };
    const regular = compute(y, p, h);
    y.federal.year = 2099;
    assert.deepEqual(compute(y, p, h), regular, "programs must not depend on tax-year branches");
    delete y.federal.publicPensionOneTimePayments;
    const control = compute(y, p, { ...h, people: [{ ...person, oth: person.oth + (year === 2021 ? 500 : 0) }] });
    assert.equal(regular.me.ti, control.me.ti);
    assert.equal(regular.me.fed, control.me.fed);
    assert.equal(regular.me.prov, control.me.prov);
    assert.equal(
      regular.me.breakdown.healthServicesFund.contribution,
      control.me.breakdown.healthServicesFund.contribution,
    );
    assert.equal(regular.total, control.total - (year === 2020 ? 300 : 0));
    assert.equal(regular.breakdown.left, control.breakdown.left + (year === 2020 ? 300 : 0));
  }
});

test("pension search cache includes every one-time rule and the birthday/opt-in inputs", () => {
  for (const y of years.filter(y => y.federal.publicPensionOneTimePayments)) {
    const p = y.provinces.find(p => p.code === "QC");
    assert.ok(p);
    const person = { ...blank(0), age: 74, birthMonth: 6, oas: true, cppQpp: 12000 };
    const input = { ...defaults, monthlySpending: 0 as const, driving: undefined, people: [person] };
    const edits = [
      { ...person, age: 73 },
      { ...person, birthMonth: 7 },
      { ...person, oas: false },
      { ...person, cppQpp: 0 },
    ];
    const rule = y.federal.publicPensionOneTimePayments?.[0];
    assert.ok(rule);
    for (const field of Object.keys(rule.params)) {
      const fed = structuredClone(y.federal);
      const params = fed.publicPensionOneTimePayments?.[0].params as Record<string, number>;
      params[field] += 1;
      const cache = new PensionSearchCache();
      const first = [{ federal: 0 }];
      const second = [{ federal: 1 }];
      assert.equal(
        cache.choose(y.federal, p, input, () => first),
        first,
      );
      assert.equal(
        cache.choose(fed, p, input, () => second),
        second,
        field,
      );
      delete params[field];
      assert.equal(federalSchema.safeParse(fed).success, false, field);
    }
    for (const person of edits) {
      const cache = new PensionSearchCache();
      const first = [{ federal: 0 }];
      const second = [{ federal: 1 }];
      cache.choose(y.federal, p, input, () => first);
      assert.equal(
        cache.choose(y.federal, p, { ...input, people: [person] }, () => second),
        second,
      );
    }
  }
});
