import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { paLocalWages } from "../../../src/us/engine/state/local-income.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { inputFor, data as wageData } from "../p6a-ne/helpers.ts";
import { child, forState, household, incomplete } from "../p414-northeast/production.ts";
import golden from "./golden.json" with { type: "json" };

// Expected values are worked in docs/verification/2026/us/p989.md.
const forgiveness = "pa-tax-forgiveness";
const production = forState("US-PA");
const state = () => production.jurisdictions[0];

/** Price the filed state return. The dependency answer is added after the base, which holds it as a gap. */
function filed(wages: number[], dependents: boolean[], filing: "federal-unit" | "separate-on-one-return") {
  const input = inputFor({ jurisdiction: "US-PA", wages });
  const bases = calculateStateBase(input, { filing, federalData: wageData.federal });
  assert.equal(bases.status, "complete");
  dependents.forEach((claimable, i) => {
    input.filingUnit.adults[i].claimableAsDependent = claimable;
  });
  return bases.value.map(base => {
    const schedule = calculateStateSchedule({ ...input, base, data: state() });
    assert.equal(schedule.status, "complete");
    const result = calculateStateCredits({ ...input, base, schedule: schedule.value, data: state() });
    return { tax: schedule.value.taxBeforeCredits, result };
  });
}

function award({ result }: ReturnType<typeof filed>[number]) {
  if (result.status === "incomplete") {
    assert.deepEqual(
      result.gaps.map(g => g.path),
      ["claimableAsDependent"],
    );
    return null;
  }
  const credit = result.value.nonrefundableCredits.find(c => c.programId === forgiveness);
  assert.ok(credit);
  return credit.amount;
}

test("PA filed forgiveness on a dependent's return waits for the claimant's eligibility", () => {
  for (const { wages, tax, independent, dependent } of golden.single) {
    for (const claimable of [false, true]) {
      const [unit] = filed([wages], [claimable], "federal-unit");
      assert.equal(unit.tax, tax, String(wages));
      assert.equal(award(unit), claimable ? dependent : independent, `${wages} ${claimable}`);
    }
  }
});

test("PA filed forgiveness keeps the independent spouse's award on separate and joint returns", () => {
  for (const { wages, dependents, forgiveness: expected } of golden.separate)
    assert.deepEqual(
      filed(wages, dependents, "separate-on-one-return").map(award),
      expected,
      JSON.stringify({ wages, dependents }),
    );
  for (const { wages, dependents, forgiveness: expected } of golden.joint)
    assert.deepEqual(
      filed(wages, dependents, "federal-unit").map(award),
      [expected],
      JSON.stringify({ wages, dependents }),
    );
});

function renter(wages: number[], dependents: boolean[]) {
  const s = household("US-PA", { status: wages.length === 2 ? "married-filing-jointly" : "single", wages });
  dependents.forEach((claimable, i) => {
    s.filingUnit.adults[i].claimableAsDependent = claimable;
  });
  return s;
}

test("PA Philadelphia refund follows the claimant for a dependent's share of wages", () => {
  for (const { wages, dependents, refund: expected } of golden.petition) {
    const s = renter(wages, []);
    const [bar] = calculateHousehold(s, production).results;
    const inputs = bar.inputs;
    dependents.forEach((claimable, i) => {
      s.filingUnit.adults[i].claimableAsDependent = claimable;
    });
    const workers = s.filingUnit.adults.map(a => ({
      workerId: a.id,
      grossAnnualWages: a.grossAnnualWages,
      section125Reduction: 0,
    }));
    const local = paLocalWages({
      data: state(),
      workers: workers as Parameters<typeof paLocalWages>[0]["workers"],
      filingUnit: s.filingUnit,
      jurisdictionInputs: inputs,
    });
    const label = JSON.stringify({ wages, dependents });
    assert.equal(local.refundGap?.path, expected === null ? "claimableAsDependent" : undefined, label);
    assert.ok(Math.abs(local.refund - (expected ?? 0)) < 1e-6, `${label}: ${local.refund}`);
  }
});

test("PA household keeps a dependent student's state return and city refund unresolved", () => {
  const s = renter([8000], [true]);
  s.filingUnit.adults[0].age = 19;
  assert.deepEqual(
    incomplete(s, production).map(g => g.path),
    ["claimableAsDependent"],
  );
  const [{ tax }] = calculateHousehold(s, production).results;
  assert.equal(tax.lines.find(l => l.id === "pa-philadelphia-wage-refund")?.status, "missing");
  // A claimed child does not put the parent's own return in doubt.
  const parent = household("US-PA", {
    status: "head-of-household",
    wages: [8000],
    dependents: [child(10)],
    overrides: { pa1000: { permanentlyDisabledUnableToWork: false } },
  });
  const [result] = calculateHousehold(parent, production).results;
  assert.equal(result.tax.status, "complete", JSON.stringify(result.tax));
});
