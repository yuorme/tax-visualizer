import assert from "node:assert/strict";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, household, year } from "../p414-midwest/production.ts";

export const data = (s: UsScenario) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home),
});
export const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
export const local = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
export const actual = (s: UsScenario) => complete(s, data(s));
export function scenario(home: "US-CA" | "US-OR", wage: number, age = 70, joint = false) {
  const s = household(home, {
    wages: joint ? [wage, 0] : [wage],
    status: joint ? "married-filing-jointly" : "single",
    adultAge: age,
    overrides: local,
  });
  for (const a of s.filingUnit.adults) Object.assign(a, { orSevereDisability: false, caSeniorHead: false });
  if (home === "US-CA") Object.assign(s.filingUnit, { caRenterEligible: true });
  return s;
}

// Keep the reported federal lines fixed while removing only the state facts under test.
export function filed(s: UsScenario, ref: UsScenario = s, state?: "itemized" | "standard") {
  const { income } = actual(ref);
  const { quantities, results } = calculateHousehold(s, data(s));
  assert.ok(quantities.workers.status === "complete");
  const inputs = results[0].inputs;
  const input = {
    data: data(s).jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: {
      ...inputs,
      propertyReliefAlreadyIncluded:
        s.homeOverrides?.propertyReliefAlreadyIncluded ?? inputs.propertyReliefAlreadyIncluded,
    },
    elections: { ...income.elections, state: state ?? income.elections.state },
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    federalTaxSubtraction: income.stateReturn.bases[0].federalTaxSubtraction,
  };
  const bases = calculateStateBase(input, {
    federalData: year.federal,
    itemizedIncomeOrSalesTax: income.estimatedStateLocalIncomeTaxPaid.value,
  });
  if (bases.status === "incomplete") return bases;
  const base = bases.value[0];
  const schedule = calculateStateSchedule({ ...input, base });
  assert.ok(schedule.status === "complete");
  const unit = { base, schedule: schedule.value };
  return createStateCreditCalculator({ federalData: year.federal, selectedUnits: [unit] })({ ...input, ...unit });
}
export function known(s: UsScenario, total?: number) {
  const r = actual(s);
  if (total !== undefined) assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
  const restored = saved(s);
  assert.equal(actual(restored).bar.tax.netYearlyTax, r.bar.tax.netYearlyTax);
  const tax = filed(restored);
  if (tax.status !== "complete") assert.fail(JSON.stringify(tax.gaps));
  assert.equal(tax.value.netIncomeTax, r.income.stateTaxes[0].netIncomeTax);
  return r;
}
// Household estimates may assume a blank. A filed return still needs the actual answer.
export function assumed(s: UsScenario, ref: UsScenario, path: string) {
  const expected = actual(ref).bar.tax.netYearlyTax;
  for (const input of [s, saved(s)]) {
    const { bar } = actual(input);
    assert.equal(bar.tax.netYearlyTax, expected);
    assert.ok(bar.assumedAnswers?.some(a => a.control.startsWith(path)));
  }
  const tax = filed(saved(s), ref);
  assert.ok(tax.status === "incomplete" && tax.gaps.some(g => g.path === path), path);
}
export function missing(s: UsScenario, ref: UsScenario, path: string) {
  for (const input of [s, saved(s)]) {
    const result = calculateHousehold(input, data(input)).results[0];
    assert.equal(result.tax.eligibleForRanking, false, path);
    assert.ok(result.incomeTax.status === "incomplete" && result.incomeTax.gaps.some(g => g.path === path), path);
  }
  const tax = filed(saved(s), ref);
  assert.ok(tax.status === "incomplete" && tax.gaps.some(g => g.path === path), path);
}
