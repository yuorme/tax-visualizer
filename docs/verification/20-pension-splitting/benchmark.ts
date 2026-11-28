// Runtime measurement only. Correctness expectations live in calculate.py and the hand-calculated goldens.
import { loadYear } from "../../../src/data/load.ts";
import { blank, computeAll, type Household, household } from "../../../src/engine/index.ts";

const y = loadYear(2026);
for (const name of ["small", "study", "recovery"]) {
  const hh: Household = {
    people: [
      { ...blank(0), age: 68, birthMonth: 1, oth: name === "small" ? 80000 : 20000,
        oas: name === "recovery", retirementIncome: [{type: "rppLifetime", amount: name === "small" ? 2000 : 80000}] },
      { ...blank(0), age: 68, birthMonth: 1, oth: name === "small" ? 0 : 20000,
        oas: name === "recovery", retirementIncome: [{type: "rppLifetime", amount: name === "small" ? 0 : 20000}] },
    ],
    adults: 2, spouse: true, useBpa: true, useCredits: true, kids: 0, under6: 0,
    whRate: .15, active: 0, rent: 0, homeValue: 500000, monthlySpending: 0,
  };
  const start = performance.now();
  computeAll(y, hh);
  const page = performance.now() - start;
  const next = performance.now();
  for (const p of y.provinces) household(y, p, hh);
  console.log(JSON.stringify({ name, computeAllMs: Math.round(page), householdOnlyMs: Math.round(performance.now() - next) }));
}
