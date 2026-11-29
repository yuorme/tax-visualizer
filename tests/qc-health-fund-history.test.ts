import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { provinceSchema } from "../src/data/schema.ts";
import { ElectionBound as Bound } from "../src/engine/election-bounds.ts";
import { healthServicesFund } from "../src/engine/health-services-fund.ts";
import { householdAtPensionElection, PensionSearchCache } from "../src/engine/household.ts";
import { blank, compute, type Household, type Person } from "../src/engine/index.ts";
import { pensionElectionBounds } from "../src/engine/pension-splitting.ts";
import { quebecElectionCostBound } from "../src/engine/quebec-pension-search.ts";
import { scheduleF } from "./qc-health-fund-form.ts";

interface Case {
  id: string;
  year: number;
  household: { people: Partial<Person>[]; adults: number };
  deductions: number[];
  expected: Record<string, number>;
  marginal: Partial<Record<"ord" | "oth" | "cg" | "ed" | "nd" | "fd" | "selfEmployment", number>>;
  investmentContribution: number;
}
const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/qc-health-fund-history.json", import.meta.url), "utf8"),
);
const years = new Map(fixture.cases.map(c => [c.year, loadYear(c.year)]));
const near = (a: number, b: number, label: string) => assert.ok(Math.abs(a - b) < 1e-7, `${label}: ${a} != ${b}`);

test("historical HSF goldens cover every material boundary in all six years", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const year of [2019, 2020, 2021, 2022, 2023, 2024])
    for (const boundary of ["threshold", "first-cap", "upper-threshold", "overall-cap"])
      for (const side of ["below", "at", "above"])
        assert.ok(fixture.cases.some(c => c.id === `${year}-${boundary}-${side}`));
});

for (const c of fixture.cases) {
  test(`historical HSF independent golden: ${c.id}`, () => {
    const y = years.get(c.year);
    const p = y?.provinces.find(p => p.code === "QC");
    assert.ok(y && p);
    const hh: Household = {
      ...fixture.defaults,
      ...c.household,
      people: c.household.people.map(x => ({ ...blank(0), ...x })),
    };
    const r = compute(y, p, hh);
    const before = compute(y, { ...p, healthServicesFund: undefined }, hh);
    for (const [path, expected] of Object.entries(c.expected)) {
      let got: unknown = r;
      for (const part of path.split(".")) {
        assert.ok(got !== null && typeof got === "object" && part in got, path);
        got = (got as Record<string, unknown>)[part];
      }
      assert.equal(typeof got, "number", path);
      assert.equal(Math.round((got as number) * 1e4) / 1e4, expected, path);
    }
    const total = r.breakdown.healthServicesFund;
    for (const key of ["total", "netTotal", "gross", "payroll"] as const) near(r[key] - before[key], total, key);
    for (const key of ["incomeTax", "fed", "prov", "wh", "famNet", "benefits", "refund", "ccb", "provBen"] as const)
      assert.equal(r[key], before[key], key);
    assert.deepEqual(r.credits, before.credits);
    assert.deepEqual(r.breakdown.incomeBases, before.breakdown.incomeBases);
    assert.deepEqual(r.breakdown.payroll, before.breakdown.payroll);
    for (const [i, person] of r.list.entries()) {
      const form = scheduleF(c.year, person.x, { deductions: { 43: c.deductions[i] } });
      near(person.breakdown.healthServicesFund.contribution, form.contribution, "form");
      near(person.total - before.list[i].total, form.contribution, "per-person contribution once");
      for (const key of ["ti", "tiP", "fed", "prov", "fEmp", "pEmp", "fFtc", "pFtc"] as const)
        assert.equal(person[key], before.list[i][key], key);
    }
    for (const [key, expected] of Object.entries(c.marginal)) {
      const marginal = (result: typeof r) =>
        key === "oth"
          ? result.breakdown.margOther
          : key === "selfEmployment"
            ? (result.breakdown.margSelfEmployment ?? NaN)
            : result.margBy[key as keyof typeof r.margBy];
      near(marginal(r) - marginal(before), expected, `${c.id} marginal ${key}`);
    }
    near(r.invTax - before.invTax, c.investmentContribution, "investment attribution");
  });
}

test("2019 TP-1 line 248 includes employee enhancement and never double-deducts business enhancement", () => {
  const y = loadYear(2019);
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p?.healthServicesFund);
  const hh = { ...fixture.defaults, people: [{ ...blank(57400), oth: 20000 }] };
  const actual = compute(y, p, hh);
  near(actual.me.breakdown.healthServicesFund.income, 19919.15, "full line 248");
  near(actual.me.breakdown.healthServicesFund.contribution, 50.0415, "published work chart example");
  const wrong = { ...p, healthServicesFund: { ...p.healthServicesFund, program: "qc-health-services-fund" as const } };
  near(compute(y, wrong, hh).me.breakdown.healthServicesFund.contribution, 50.85, "wrong deduction selection");
  // Same inputs/rule in a different year: dispatch must use the program id, not the calendar year.
  near(
    compute({ ...y, year: 2099, federal: { ...y.federal, year: 2099 } }, p, hh).payroll,
    actual.payroll,
    "data dispatch",
  );
  const mixed = { ...hh, people: [{ ...blank(10000), selfEmployment: 20000 }] };
  const correct = compute(y, p, mixed).me.breakdown.healthServicesFund;
  near(correct.income, 18768.650156, "mixed line 248");
  near(correct.contribution, 38.53650156, "business enhancement once");
});

test("HSF remains in the registered pension-election tax bound for either deduction program", () => {
  const y = loadYear(2025);
  const qc = y.provinces.find(p => p.code === "QC");
  assert.ok(qc?.healthServicesFund);
  for (const program of ["qc-health-services-fund", "qc-health-services-fund-line-248"] as const) {
    const p = provinceSchema.parse({ ...qc, healthServicesFund: { ...qc.healthServicesFund, program } });
    const hh: Household = {
      ...fixture.defaults,
      adults: 2,
      people: [
        {
          ...blank(10000),
          age: 68,
          birthMonth: 1,
          selfEmployment: 20000,
          retirementIncome: [{ type: "rppLifetime", amount: 100 }],
        },
        { ...blank(0), age: 68, birthMonth: 1, oth: 25000 },
      ],
    };
    const base = householdAtPensionElection(y, p, hh, { federal: 0 });
    const bounds = pensionElectionBounds(y.federal, p, hh.people);
    const objective = quebecElectionCostBound(y, p, hh, hh.people, base, bounds.federal, 0);
    for (const amount of [0, 10, 50]) {
      const actual = householdAtPensionElection(y, p, hh, { federal: amount, provincial: amount }).netTotal;
      const point = objective(new Bound(amount), new Bound(amount));
      near(point.center, actual, `${program} bound`);
      assert.ok(point.low <= actual && point.high >= actual);
    }
  }
});

test("the pension cache invalidates on an HSF program or threshold edit", () => {
  const y = loadYear(2019);
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p?.healthServicesFund);
  const hh = { ...fixture.defaults, people: [blank(57400)], monthlySpending: 0 as const, driving: undefined };
  const cache = new PensionSearchCache();
  const first = [{ federal: 0 }];
  const next = [{ federal: 1 }];
  const rule = p.healthServicesFund;
  for (const changed of [
    { ...rule, program: "qc-health-services-fund" as const },
    { ...rule, params: { ...rule.params, threshold: rule.params.threshold + 1 } },
  ]) {
    assert.equal(
      cache.choose(y.federal, p, hh, () => first),
      first,
    );
    assert.equal(
      cache.choose(y.federal, { ...p, healthServicesFund: changed }, hh, () => next),
      next,
    );
  }
  assert.equal(healthServicesFund({ ...p, healthServicesFund: undefined }, 200000).contribution, 0);
});
