import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { inputFor } from "../p6a-sa/helpers.ts";
import { complete as covered, input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";

const calculate = createStateCreditCalculator({ federalData: year.federal });
function filed(
  code: "DC" | "NE" | "CA" | "OH" | "LA" | "PA",
  wages: number[],
  federalTax: number,
  lines: Record<string, number>,
  preliminary: boolean,
  saved = 3000,
) {
  const id = code === "PA" ? "pa-child-dependent-care" : `${code.toLowerCase()}-dependent-care`;
  const stage = input(
    {
      id,
      jurisdiction: `US-${code}`,
      wages,
      income: wages.reduce((a, b) => a + b),
      status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
      tax: code === "DC" ? 121 : 2000,
      childAges: [8],
      net: 0,
      expected: {},
      programs: [code === "PA" ? "pa-schedule-dc" : `${id}-v1`],
    },
    year,
  );
  stage.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: saved }] };
  assert.equal(stage.federal.pass, "final");
  const federal = { ...stage.federal.lines, taxBeforeCredits: federalTax, additionalLines: lines };
  stage.federal = preliminary
    ? { pass: "preliminary", linesBeforeIncomeTaxSalt: federal }
    : { pass: "final", lines: federal };
  const run = () => calculate(stage);
  return { stage, run, amount: () => covered(run()).returnLines[`credit:${id}:applied`] };
}

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  for (const [code, wages, receipt, full, reduced] of [
    ["DC", [30000, 3000], 81, 121, 66],
    ["NE", [15000], 0, 1500, 250],
    ["CA", [33000], 0, 615, 103],
    ["OH", [19000], 0, 1440, 240],
    ["LA", [25000], 0, 675, 113],
  ] as const)
    test(`${code} ${pass} cannot borrow a missing exclusion from an otherwise matching claim`, () => {
      const lines: Record<string, number> = {
        careQualifyingPersons: 1,
        careNetExpenses: 3000,
        dependentCareCredit: receipt,
      };
      const f = filed(code, [...wages], receipt, lines, preliminary);
      const partial = f.run();
      assert.equal(partial.status, "incomplete");
      assert.ok(partial.gaps.some(g => g.path === "dependentCare"));
      lines.careEarnedIncomeLimit = Math.min(...wages);
      assert.equal(f.run().status, "incomplete");
      lines.careExcludedBenefits = 0;
      assert.equal(f.amount(), full);
      lines.careExcludedBenefits = 2500;
      assert.equal(f.amount(), reduced);
    });
  test(`PA ${pass} reconciles both recipient bands with uncapped line 11`, () => {
    const lines = {
      careNetExpenses: 6000,
      careEarnedIncomeLimit: 50000,
      careExcludedBenefits: 0,
      dependentCareCredit: 1050,
    };
    const pa = filed("PA", [50000], 3000, lines, preliminary, 6000);
    assert.equal(pa.amount(), 600);
    lines.dependentCareCredit = 2100;
    assert.equal(pa.amount(), 1200);
    lines.dependentCareCredit = 1050;
    assert.equal(filed("PA", [50000], 1050, lines, preliminary).run().status, "incomplete");
  });
  test(`LA ${pass} applies filed line 6 to the identified child despite a saved zero fee`, () => {
    const lines = { careExpenseBasis: 3000, dependentCareCredit: 0 };
    assert.equal(filed("LA", [25000], 86, lines, preliminary, 0).amount(), 675);
    assert.equal(filed("LA", [25000], 86, { ...lines, careQualifyingPersons: 1 }, preliminary, 0).amount(), 675);
    lines.careExpenseBasis = 0;
    assert.equal(filed("LA", [25000], 86, lines, preliminary, 3000).amount(), 0);
  });
  test(`LA ${pass} reduces the child-only ceiling even when both federal bases are $3,000`, () => {
    const lines: Record<string, number> = {
      careQualifyingPersons: 2,
      careNetExpenses: 3000,
      careEarnedIncomeLimit: 25000,
      careExpenseBasis: 3000,
      dependentCareCredit: 0,
    };
    const la = filed("LA", [25000], 86, lines, preliminary);
    la.stage.filingUnit.dependentCare?.persons.push({
      personId: "parent",
      ageAtCare: 70,
      incapableOfSelfCare: true,
      netExpenses: 0,
    });
    assert.equal(la.run().status, "incomplete");
    lines.careExcludedBenefits = 2500;
    assert.equal(la.amount(), 113);
    lines.careExcludedBenefits = 0;
    assert.equal(la.amount(), 675);
  });
  test(`LA ${pass} uses the same filed payment for the only certified child`, () => {
    const { stage, run } = filed("LA", [25000], 86, { careExpenseBasis: 3000, dependentCareCredit: 0 }, preliminary, 0);
    const column = year.jurisdictions.find(j => j.jurisdiction === "US-LA");
    assert.ok(column);
    stage.data = column;
    Object.assign(stage.filingUnit.dependents[0], { age: 5, laCertifiedCareStars: 5 });
    assert.ok(stage.filingUnit.dependentCare);
    stage.filingUnit.dependentCare.persons[0].ageAtCare = 5;
    assert.equal(covered(run()).returnLines["credit:la-workforce-child-care:applied"], 1350);
  });
  test(`MD ${pass} settles all 26 possible subtractions including the Montgomery supplement`, () => {
    const md = inputFor({ jurisdiction: "US-MD", wages: [32800, 0], dependents: 1, preliminary });
    const column = year.jurisdictions.find(j => j.jurisdiction === "US-MD");
    assert.ok(column);
    md.data = column;
    md.jurisdictionInputs.marylandLocality = "montgomery";
    const federal = md.federal.pass === "final" ? md.federal.lines : md.federal.linesBeforeIncomeTaxSalt;
    const lines: Record<string, number> = { ...federal.additionalLines };
    federal.additionalLines = lines;
    Object.assign(lines, { careQualifyingPersons: 1, careNetExpenses: 25, dependentCareCredit: 0 });
    const baseResult = () => calculateStateBase(md, { federalData: year.federal });
    const settle = () => {
      const [base] = covered(baseResult());
      const schedule = covered(calculateStateSchedule({ ...md, base }));
      const stage = { ...md, base, schedule };
      const state = marylandLocalTaxes(stage, year.federal, covered(calculate(stage)));
      return state.netIncomeTax + state.returnLines.countyIncomeTax - (state.localSupplement?.amount ?? 0);
    };
    const totals = Array.from({ length: 26 }, (_, i) => {
      lines.careExpenseBasis = i;
      return settle();
    });
    assert.deepEqual([Math.min(...totals), Math.max(...totals)], [-1792, -1789]);
    delete lines.careExpenseBasis;
    assert.equal(settle(), -1789);
    lines.careNetExpenses = 3000;
    assert.equal(baseResult().status, "incomplete");
    lines.careNetExpenses = 25;
    delete lines.dependentCareCredit;
    assert.equal(settle(), -1789);
  });
}

test("LA varies the child worksheet even when all twelve full federal bases are identical", () => {
  const s = household("US-LA", {
    status: "married-filing-jointly",
    wages: [22000, 0],
    dependents: [child(8)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  s.filingUnit.dependentCare = {
    persons: [
      { personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 0 },
      { personId: "child-8", ageAtCare: 8, netExpenses: 254 },
    ],
  };
  const saved = () => parseScenario(JSON.parse(JSON.stringify(s)));
  for (let n = 1; n <= 12; n++) {
    s.filingUnit.dependentCare.deemedEarningsMonths = Array.from({ length: n }, (_, i) => ({
      month: i + 1,
      workerId: "adult-1",
      reason: "incapable",
      actualEarnedIncome: 0,
    }));
    const r = complete(saved(), data);
    assert.equal(r.income.federal.additionalLines.careExpenseBasis, 254);
    assert.equal(r.bar.tax.netYearlyTax, n === 1 ? -4723 : -4724);
  }
  delete s.filingUnit.dependentCare.deemedEarningsMonths;
  assert.equal(complete(saved(), data).bar.tax.netYearlyTax, -4723);
  s.filingUnit.dependentCare.persons[1].netExpenses = 500;
  assert.ok(incomplete(saved(), data).some(g => g.path === "careTentativeCredit"));

  // Two months with $500 unallocated pay. Spreading it equally minimizes the
  // child-only limit, whereas putting it all in one month misses that endpoint.
  s.filingUnit.adults[0].grossAnnualWages = 21500;
  s.filingUnit.adults[1].grossAnnualWages = 500;
  s.filingUnit.dependentCare.deemedEarningsMonths = [1, 2].map(month => ({
    workerId: "adult-1",
    reason: "incapable",
    month,
  }));
  s.filingUnit.dependentCare.persons[1].netExpenses = 554;
  assert.equal(complete(saved(), data).bar.tax.netYearlyTax, -4780);
  s.filingUnit.dependentCare.persons[1].netExpenses = 600;
  assert.ok(incomplete(saved(), data).some(g => g.path === "careTentativeCredit"));
});
