import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { paPensionTrials, paRetirementCompensation } from "../../../src/us/engine/state/local-income.ts";
import { near, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./review.json" with { type: "json" };
import { bar, filed, renter, rows } from "./review.ts";

const result = rows();

function both(label: string, expected: number) {
  for (const key of [label, `${label} filed`]) {
    const total = result[key];
    assert.equal(typeof total, "number", key);
    near(Number(total), expected, key);
  }
}

function missing(label: string, path = "paPension") {
  assert.equal(result[label], `gap ${path}`, label);
  assert.equal(result[`${label} filed`], `gap ${path}`, `${label} filed`);
}

for (const { wages, ordinary, taxable } of golden.pensionPetitions) {
  test(`PA filed ${wages} freezes federal lines and uses the actual premium for both pension classifications`, () => {
    missing(`${wages} omitted`);
    missing(`${wages} unclassified`);
    both(`${wages} ordinary`, ordinary);
    both(`${wages} state only`, taxable);
  });
}

test("PA filed worker at the LST floor must resolve the local dollar", () => {
  missing("11999 local blank", "paLocalTaxablePension");
  missing("11999 omitted");
  both("11999 state only", golden.worksite.excluded);
  both("11999 both", golden.worksite.included);
});

test("PA entered zero replaces the petition and worker fee on the filed comparison", () => {
  for (const w of [8700, 11999]) {
    const s = renter(w, w === 8700 ? 6000 : 0, w === 8700 ? 67 : 61, w === 8700 ? 100 : 1);
    assert.ok(s.homeOverrides);
    s.homeOverrides.cityEffectivePercentOfGross = 0;
    const a = s.filingUnit.adults[0];
    if (w === 8700) a.traditional401kAnnual = 100;
    else a.paPension = "taxable";
    const result = filed(s, w === 8700 ? 2700 : 12000, w === 8700 ? 0 : 575);
    assert.equal(result.state, w === 8700 ? 75 : 310);
    near(result.total, w === 8700 ? 287.64 : 661.3228, "entered zero");
  }
});

test("PA partial pension creates the only eligible interval between two ineligible endpoints", () => {
  missing("8500 unknown");
  both("8500 state 0", review.single.ordinary);
  both("8500 state 1", review.single.first);
  both("8500 state 200", review.single.partial);
  both("8500 state 250", review.single.last);
  both("8500 state 251", review.single.above);
  both("8500 both", review.single.both);
});

test("PA one eligible dollar between exempt and taxable versus no possible petition", () => {
  const s = renter(8749, 8749, 67, 2);
  const a = s.filingUnit.adults[0];
  assert.equal(bar(s).tax.netYearlyTax, null);
  assert.equal(filed(s, 2, 0).gap, "paPension");
  Object.assign(a, { paPension: "ordinary", paTaxablePension: 1, paLocalTaxablePension: 0 });
  near(bar(s).tax.netYearlyTax, review.single.onlyDollar, "only eligible amount");
  near(filed(s, 2, 0).total, review.single.onlyDollar, "filed");
  const above = renter(8750, 8750, 67, 2);
  near(bar(above).tax.netYearlyTax, golden.zeroCompensation, "no eligible amount");
  near(filed(above, 2, 0).total, golden.zeroCompensation, "filed");
});

test("PA either spouse alone can activate the petition, and the combined portions control the last band", () => {
  missing("15000 unknown");
  both("15000 state 0/0", review.joint.ordinary);
  both("15000 state 150/0", review.joint.one);
  both("15000 state 0/150", review.joint.one);
  both("15000 state 150/100", review.joint.last);
  both("15000 state 150/101", review.joint.above);
  both("15000 state 150/150", review.joint.both);
});

test("PA tests each spouse first on both sides of the rounded joint petition ceiling", () => {
  const s = renter(15000, 15000, 67, 150, true);
  const data = year.jurisdictions.find(j => j.jurisdiction === "US-PA");
  assert.ok(data);
  const {
    quantities,
    results: [r],
  } = calculateHousehold(s, { ...year, jurisdictions: [data] });
  assert.equal(quantities.workers.status, "complete");
  const trials = paPensionTrials({
    data,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: r.inputs,
  });
  const pairs = trials.map(facts => s.filingUnit.adults.map(a => paRetirementCompensation(a, facts)));
  for (const [first, second] of [
    [1, 0],
    [150, 0],
    [150, 100],
    [150, 101],
  ]) {
    assert.ok(pairs.some(([a, b]) => a === first && b === second));
    assert.ok(pairs.some(([a, b]) => a === second && b === first));
  }
});

for (const { wages, grandchild, other, refundGap } of review.descendant) {
  test(`PA ${wages} tests the city refund threshold independently of the state relationship gap`, () => {
    const s = renter(wages, wages, 67, 3300, false, 10);
    Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
    const { tax, incomeTax } = bar(s);
    assert.equal(incomeTax.status, "incomplete");
    assert.equal(incomeTax.gaps[0].path, "paDescendantRelationships");
    assert.equal(
      tax.lines.some(l => l.id === "pa-philadelphia-wage-refund" && l.status === "missing"),
      refundGap,
    );
    near(Number(result[`${wages} grandchild`]), grandchild, "grandchild");
    near(Number(result[`${wages} other-descendant`]), other, "other descendant");
  });
}
