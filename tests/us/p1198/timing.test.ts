import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import golden from "./golden.json" with { type: "json" };

const year = productionYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NY") };
const withheld = withheldJurisdictions(2026);
function joint(overlap: number) {
  const s = defaultUsScenario();
  s.home = "US-NY";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  const u = s.filingUnit;
  u.filingStatus = "married-filing-jointly";
  Object.assign(u.adults[0], { age: 58, grossAnnualWages: 12600, annualHealthPremium: 0 });
  u.adults.push({
    ...u.adults[0],
    id: "adult-2",
    age: 59,
    grossAnnualWages: 0,
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: overlap,
    disabilityLine1h: 0,
  });
  return s;
}
function page(s: UsScenario) {
  const scenario = wholeDollarScenario(restoreUsScenario(s));
  return topicEstimate({ scenario, chartMembers: [s.home] }, data, withheld).states[0];
}
function household(s: UsScenario) {
  return calculateHousehold(s, data, { requireExplicitAnswers: true });
}
// File the same federal return and elections with and without the NY timing entry.
function filed(s: UsScenario, timing: number) {
  const answered = structuredClone(s);
  answered.filingUnit.adults[1].nyAfterBirthday = timing;
  const {
    quantities,
    results: [result],
  } = household(answered);
  assert.equal(quantities.workers.status, "complete");
  assert.equal(result.incomeTax.status, "complete");
  const { federal, elections } = result.incomeTax.value;
  return {
    data: data.jurisdictions[0],
    filingUnit: s.filingUnit,
    workers: quantities.workers.value,
    quantities,
    jurisdictionInputs: result.inputs,
    elections,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    federal: { pass: "final" as const, lines: federal },
  };
}

for (const { overlap, first, last } of golden.windows)
  test(`NY ${overlap} overlap limits both timing endpoints`, () => {
    const s = joint(overlap);
    const x = filed(s, first);
    const b = s.filingUnit.adults[1];
    const row = page(s);
    assert.equal(row.status, "complete");
    assert.equal(Number(row.netTax.toFixed(2)), golden.joint.total);
    const result = household(s).results[0];
    assert.equal(Number(result.tax.netYearlyTax?.toFixed(2)), golden.joint.total);
    assert.equal(result.tax.lines.find(l => l.id === "state-income")?.amount, golden.joint.state);
    assert.equal(
      Number(result.tax.lines.find(l => l.id === "nyc-refundable-credits")?.amount?.toFixed(2)),
      -golden.joint.refund,
    );
    const base = calculateStateBase(x);
    assert.equal(base.status, "complete");
    assert.equal(base.value[0].subtractions, golden.joint.subtraction);
    assert.equal(stateBaseCandidates(x).status, "complete");
    for (let amount = first; amount <= last; amount++) {
      b.nyAfterBirthday = amount;
      assert.equal(Number(page(s).netTax?.toFixed(2)), golden.joint.total);
      const explicit = calculateStateBase(x);
      assert.equal(explicit.status, "complete");
      assert.equal(explicit.value[0].subtractions, 120 + amount - overlap);
    }
    for (const amount of [first - 1, last + 1]) {
      if (amount < 0 || amount > 240) continue;
      b.nyAfterBirthday = amount;
      assert.equal(page(s).status, "blank");
      assert.equal(calculateStateBase(x).status, "incomplete");
    }
  });

test("A material comparison asks only for timing after IT-221 phaseout", () => {
  const s = joint(100);
  s.filingUnit.adults[0].grossAnnualWages = 9000;
  const a = s.filingUnit.adults[1];
  Object.assign(a, { annualQualifyingPension: 11000, nyDisabilityPay: 5200, nyDisabilityLine5: 5200 });
  const x = filed(s, golden.material.first);
  const row = page(s);
  assert.equal(row.status, "blank");
  assert.deepEqual(
    row.questions.map(q => q.path),
    ["nyAfterBirthday"],
  );
  const base = calculateStateBase(x);
  assert.equal(base.status, "incomplete");
  assert.deepEqual(
    base.gaps.map(g => g.path),
    ["nyAfterBirthday"],
  );
  for (const [amount, taxable] of [
    [golden.material.first, golden.material.taxable],
    [golden.material.last, 0],
  ]) {
    a.nyAfterBirthday = amount;
    const explicit = calculateStateBase(x);
    assert.equal(explicit.status, "complete");
    assert.equal(explicit.value[0].taxableIncome, taxable);
  }
});

test("Mixed private pay caps timing and January 1 keeps the full-year rule", () => {
  const s = joint(60);
  const a = s.filingUnit.adults[1];
  Object.assign(a, { age: 60, nyExemptPension: 30, nyIneligiblePension: 90 });
  const x = filed(s, 60);
  const base = calculateStateBase(x);
  assert.equal(base.status, "complete");
  assert.equal(base.value[0].subtractions, 150);
  a.januaryFirstBirthday = true;
  const full = calculateStateBase(x);
  assert.equal(full.status, "complete");
  assert.equal(full.value[0].subtractions, 210);
  a.age = 58;
  assert.equal(calculateStateBase(x).status, "incomplete");
});
