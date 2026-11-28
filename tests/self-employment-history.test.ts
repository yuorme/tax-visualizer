import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { federalSchema } from "../src/data/schema.ts";
import { blank, compute, type Household, type Person } from "../src/engine/index.ts";
import { payrollDetailsOf, UnsupportedRetirementPayrollError } from "../src/engine/payroll.ts";

interface Case {
  id: string;
  year: number;
  province: string;
  person: Partial<Person>;
  expected: Record<string, number | number[]>;
  personal: Record<string, number>;
}
const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/self-employment-history.json", import.meta.url), "utf8"),
);
const years = new Map([2019, 2020, 2021, 2022, 2023, 2024].map(year => [year, loadYear(year)]));
function atPath(value: unknown, path: string): unknown {
  for (const key of path.split(".")) {
    assert.ok(value !== null && typeof value === "object" && key in value, `missing ${path}`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
function check(actual: unknown, expected: Record<string, number | number[]>, id: string) {
  for (const [path, value] of Object.entries(expected)) {
    const got = atPath(actual, path);
    if (typeof value === "number")
      assert.ok(typeof got === "number" && Math.abs(got - value) <= 0.000050001, `${id}: ${path}: ${got} vs ${value}`);
    else assert.deepEqual(got, value, `${id}: ${path}`);
  }
}
test("historical feature goldens cover all six years with unique IDs", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  assert.deepEqual(new Set(fixture.cases.map(c => c.year)), new Set(years.keys()));
});
test("explicit-zero retirement goldens cover historical CPP, unlimited QPP and modern QPP", () => {
  const zeroCases = fixture.cases.filter(c => c.person.selfEmployment === 0);
  assert.equal(zeroCases.length, 12);
  for (const year of years.keys()) {
    const cases = zeroCases.filter(c => c.year === year);
    assert.deepEqual(new Set(cases.map(c => c.province)), new Set(["ON", "QC"]));
    for (const c of cases) {
      assert.equal(c.person.ord, 30000);
      assert.equal(c.person.birthMonth, 6);
      assert.equal(c.person.age, c.province === "ON" ? 70 : 90);
    }
  }
});
for (const c of fixture.cases) {
  test(`historical self-employment independent golden: ${c.id}`, () => {
    const y = years.get(c.year);
    assert.ok(y);
    const p = y.provinces.find(p => p.code === c.province);
    assert.ok(p);
    const person = { ...blank(0), ...c.person };
    check(payrollDetailsOf(y.federal, p, person), c.expected, c.id);
    if (person.selfEmployment === 0) {
      const { selfEmployment: _profit, ...employee } = person;
      assert.throws(() => payrollDetailsOf(y.federal, p, employee), UnsupportedRetirementPayrollError);
    }
    if (Object.keys(c.personal).length)
      check(compute(y, p, { ...fixture.defaults, people: [person] }).list[0], c.personal, c.id);
  });
}
test("the historical QPP program is reusable, rejects stop elections, and follows data rather than year", () => {
  const y = loadYear(2019);
  const qc = y.provinces.find(p => p.system === "quebec");
  assert.ok(qc);
  y.federal.year = 2099;
  const person = {
    ...blank(30000),
    selfEmployment: 45000,
    age: 90,
    birthMonth: 6,
    employeePayroll: {
      retirementPensionSince: { year: 2098, month: 1 },
      qppElection: { stop: { year: 2099, month: 6 } },
    },
  };
  const result = payrollDetailsOf(y.federal, qc, person);
  assert.equal(result.selfEmployment?.contributoryMonths.length, 12);
  assert.equal(result.pay.base + result.pay.enh, 4512.15);
  assert.ok(federalSchema.safeParse(y.federal).success);
  // The business-only timing configuration must not enable employee-only historical inputs (#239).
  const { selfEmployment: _profit, ...employee } = person;
  assert.throws(() => payrollDetailsOf(y.federal, qc, employee), UnsupportedRetirementPayrollError);
});

test("QPP age cessation is a configured policy, and unlimited age cannot silently lose its program", () => {
  const y = loadYear(2019);
  const qc = y.provinces.find(p => p.system === "quebec");
  assert.ok(qc);
  const rule = y.federal.payroll.selfEmployment;
  const modern = loadYear(2024).federal.payroll.selfEmployment;
  assert.ok(rule?.params.retirement && modern?.params.retirement);
  const person = { ...blank(0), selfEmployment: 75000, age: 73, birthMonth: 6 };
  assert.equal(payrollDetailsOf(y.federal, qc, person).selfEmployment?.base, 5821.2);
  rule.params.retirement.qpp = modern.params.retirement.qpp;
  assert.equal(federalSchema.safeParse(y.federal).success, false);
  rule.params.qppStopAge = 72;
  assert.equal(federalSchema.safeParse(y.federal).success, true);
  const stopped = payrollDetailsOf(y.federal, qc, person).selfEmployment;
  assert.ok(stopped);
  assert.equal(stopped.base + stopped.enhanced, 0);
  assert.equal(stopped.qpip, 700.5); // QPIP has no pension stop-age rule.
});

test("historical entry ages and self-employed-only CPP elections retain explicit errors", () => {
  for (const y of years.values()) {
    assert.throws(
      () => payrollDetailsOf(y.federal, null, { ...blank(0), selfEmployment: 10000, age: 18, birthMonth: 6 }),
      /contributions first start/,
    );
    assert.throws(
      () =>
        payrollDetailsOf(y.federal, null, {
          ...blank(0),
          selfEmployment: 10000,
          age: 66,
          birthMonth: 1,
          employeePayroll: {
            retirementPensionSince: { year: y.year - 1, month: 1 },
            cppElection: { stop: { year: y.year, month: 6 } },
          },
        }),
      /effective months/,
    );
  }
});
