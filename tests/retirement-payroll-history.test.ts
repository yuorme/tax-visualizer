import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createYearFixture } from "../scripts/test-fixtures/year.ts";
import { federalSchema } from "../src/data/schema.ts";
import { compute } from "../src/engine/household.ts";
import { employeeRetirementPayrollOf, payrollOf } from "../src/engine/payroll.ts";
import { blank, type Household, type Person } from "../src/engine/types.ts";
import { type HistoricalPayrollYear, historicalPayrollWorksheet } from "./retirement-payroll-history-forms.ts";

const yearForCase = createYearFixture();

interface Case {
  id: string;
  year: HistoricalPayrollYear;
  province: string;
  person: Partial<Person> & { ord: number };
  household?: Partial<Omit<Household, "people">>;
  audit: { contributoryMonths: number[]; pensionableEarnings: number };
  expected: Record<string, unknown>;
}
const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/retirement-payroll-history.json", import.meta.url), "utf8"),
);
const years = new Set(fixture.cases.map(c => c.year));
const rounded = (n: number) => Math.round(n * 1e4) / 1e4;
function atPath(value: unknown, path: string): unknown {
  for (const key of path.split(".")) {
    assert.ok(value !== null && typeof value === "object" && key in value, `missing ${path}`);
    value = (value as Record<string, unknown>)[key];
  }
  return typeof value === "number" ? rounded(value) : value;
}

test("historical retirement goldens cover every year and plan with unique IDs", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  assert.deepEqual(
    new Set(fixture.cases.map(c => `${c.year}-${c.province}`)),
    new Set([2019, 2020, 2021, 2022, 2023, 2024].flatMap(year => [`${year}-ON`, `${year}-QC`])),
  );
});

test("supported historical age-only inputs also work at zero employment income in every province", () => {
  for (const year of years) {
    const y = yearForCase(year);
    for (const p of y.provinces) {
      const person = { ...blank(0), age: 73, birthMonth: 6 };
      const result = compute(y, p, { ...fixture.defaults, people: [person] });
      assert.equal(result.me.pay.base + result.me.pay.enh, 0);
      assert.equal(result.me.breakdown.seniorCredits.federalAge, 0);
      assert.equal(result.me.breakdown.seniorCredits.provincialAge, 0);
      assert.equal(result.me.breakdown.seniorCredits.federalApplied, 0);
      assert.equal(result.me.breakdown.seniorCredits.provincialApplied, 0);
    }
  }
});

test("historical payroll age preserves Quebec's existing living-alone credit without senior-credit data", () => {
  for (const year of years) {
    const y = yearForCase(year);
    // Keep the original no-data fallback contract, independent of newly installed #196 coverage.
    delete y.federal.seniorCredits;
    const qc = y.provinces.find(p => p.code === "QC");
    assert.ok(qc);
    delete qc.seniorCredits;
    const person = { ...blank(0), oth: 30000 };
    const household = { ...fixture.defaults, useBpa: true, people: [person] };
    const ordinary = compute(y, qc, household);
    for (const age of [64, 65, 70, 72, 73]) {
      const aged = compute(y, qc, { ...household, people: [{ ...person, age, birthMonth: 12 }] });
      assert.equal(aged.me.pSpFull, ordinary.me.pSpFull);
      assert.equal(aged.total, ordinary.total);
    }
  }
});

for (const c of fixture.cases) {
  test(`historical retirement independent golden: ${c.id}`, () => {
    const y = yearForCase(c.year);
    const p = y?.provinces.find(p => p.code === c.province);
    assert.ok(y && p);
    const person = { ...blank(0), ...c.person };
    const household = { ...fixture.defaults, ...c.household };
    const result = compute(y, p, { ...household, people: [person] });
    for (const [path, expected] of Object.entries(c.expected))
      assert.deepEqual(atPath(result, path), expected, `${c.id}: ${path}`);
    const weights = c.person.employeePayroll?.monthlyEarningsWeights ?? Array<number>(12).fill(1);
    const sum = weights.reduce((a, b) => a + b, 0);
    const form = historicalPayrollWorksheet(
      c.year,
      c.province === "QC",
      c.audit.contributoryMonths.map(month => (c.person.ord * weights[month - 1]) / sum),
    );
    assert.deepEqual(result.me.breakdown.retirementPayroll?.contributoryMonths, c.audit.contributoryMonths);
    assert.equal(rounded(form.pensionable), c.audit.pensionableEarnings);
    assert.equal(rounded(result.me.pay.base), rounded(form.base));
    assert.equal(rounded(result.me.pay.enh), rounded(form.enhanced));
    // Timing changes only pension contributions; ordinary employment still supplies EI/QPIP and credits.
    const ordinary = compute(y, p, { ...household, people: [blank(person.ord)] }).me;
    assert.equal(result.me.pay.ei, ordinary.pay.ei);
    assert.equal(result.me.pay.qpip, ordinary.pay.qpip);
    assert.ok(
      Math.abs(result.me.fEmpFull - ordinary.fEmpFull - (form.base - ordinary.pay.base) * y.federal.brackets[0][1]) <
        1e-9,
    );
    assert.ok(
      Math.abs(
        result.me.pEmpFull -
          ordinary.pEmpFull -
          (c.province === "QC" ? 0 : (form.base - ordinary.pay.base) * p.brackets[0][1]),
      ) < 1e-9,
    );
  });
}

test("QPP's January 2024 introduction and section 9 deemed age use the actual birthday month", () => {
  const y = yearForCase(2024);
  const qc = y.provinces.find(p => p.code === "QC");
  assert.ok(qc);
  const person: Person = {
    ...blank(60000),
    age: 65,
    birthMonth: 1,
    employeePayroll: {
      retirementPensionSince: { year: 2023, month: 1 },
      qppElection: { stop: { year: 2024, month: 1 } },
    },
  };
  const january = employeeRetirementPayrollOf(y.federal, qc, person);
  assert.equal(january?.retirement.election, "stopped");
  assert.deepEqual(january?.retirement.contributoryMonths, [1]);
  assert.equal(january?.base, 81); // (5000 - full annual 3500) * 5.4%
  person.birthMonth = 6;
  assert.equal(employeeRetirementPayrollOf(y.federal, qc, person)?.retirement.election, "ineligible-stop");
  assert.ok(person.employeePayroll?.qppElection);
  person.employeePayroll.qppElection.stop.month = 5;
  assert.equal(employeeRetirementPayrollOf(y.federal, qc, person)?.retirement.election, "ineligible-stop");
  person.employeePayroll.qppElection.stop.month = 6;
  assert.deepEqual(
    employeeRetirementPayrollOf(y.federal, qc, person)?.retirement.contributoryMonths,
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(payrollOf(y.federal, qc, person).base, 1431); // July effect: (30000 - 3500) * 5.4%
});

test("historical QPP dispatch is unlimited by age and driven by the program, not the selected year", () => {
  const y = yearForCase(2019);
  const qc = y.provinces.find(p => p.code === "QC");
  assert.ok(qc);
  y.federal.year = 2099;
  const person = { ...blank(100000), age: 120, birthMonth: 6 };
  const old = employeeRetirementPayrollOf(y.federal, qc, person);
  assert.equal(old?.retirement.contributoryMonths.length, 12);
  assert.equal(rounded((old?.base ?? 0) + (old?.enh ?? 0)), 2991.45);
  const modern = yearForCase(2024).federal.payroll.employeeRetirement;
  const rules = y.federal.payroll.employeeRetirement;
  assert.ok(rules && modern);
  rules.qpp = modern.qpp;
  assert.ok(federalSchema.safeParse(y.federal).success);
  assert.equal(employeeRetirementPayrollOf(y.federal, qc, person)?.retirement.contributoryMonths.length, 0);
});

test("plausible wrong readings fail: finite historical QPP age, early birthday effect and prorated QPP caps", () => {
  const get = (id: string) => {
    const c = fixture.cases.find(c => c.id === id);
    assert.ok(c);
    return c;
  };
  assert.notEqual(get("2023-qpp-age-90-default").expected["list.0.pay.base"], 0);
  const birthday = get("2024-qpp-65-birthday-stop");
  const early = historicalPayrollWorksheet(2024, true, Array<number>(5).fill(100000 / 12));
  assert.notEqual(rounded(early.base), birthday.expected["list.0.pay.base"]);
  const halfYear = get("2024-qpp-both-tiers-half-year");
  assert.notEqual(1755, halfYear.expected["list.0.pay.base"]);
  assert.equal(halfYear.expected["list.0.pay.base"], 3510);
  assert.equal(halfYear.expected["list.0.pay.enh"], 838);
});
