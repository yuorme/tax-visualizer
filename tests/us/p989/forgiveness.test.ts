import assert from "node:assert/strict";
import test from "node:test";
import type { FilingUnit } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, inputFor } from "../p6a-ne/helpers.ts";
import { type Fixture, input } from "../p6c-sc/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

// Expected values are worked in docs/verification/2026/us/p989-pa.md.
type Adult = Partial<FilingUnit["adults"][number]>;
const dependent: Adult = { claimableAsDependent: true };
const ohioYes: Adult = { ohExemptionAllowableToAnother: true };
const ohioNo: Adult = { ohExemptionAllowableToAnother: false };
const joint = "married-filing-jointly" as const;

/** Schedule SP on a filed return. `spouse` selects one of two separate returns. */
function award(
  fixture: Partial<Fixture>,
  adults: Adult[],
  { spouse, retirement, city }: { spouse?: number; retirement?: number; city?: boolean } = {},
) {
  const x = input(
    {
      id: "p989",
      jurisdiction: "US-PA",
      programs: ["pa-tax-forgiveness-relationships"],
      income: 0,
      tax: 0,
      expected: {},
      net: 0,
      ...fixture,
    },
    year,
  );
  adults.forEach((facts, i) => {
    Object.assign(x.filingUnit.adults[i], facts);
  });
  const split = spouse !== undefined && {
    adultIds: [x.filingUnit.adults[spouse].id],
    filingStatus: "married-filing-separately" as const,
  };
  const { jurisdictionInputs } = x;
  if (city) {
    const s = household("US-PA", { wages: [1], entries: { monthlyQualifyingRent: 0 } });
    const [{ inputs }] = calculateHousehold(s, pennsylvania()).results;
    jurisdictionInputs.cityEffectivePercentOfGross = inputs.cityEffectivePercentOfGross;
  }
  const result = createStateCreditCalculator({ federalData: year.federal })({
    ...x,
    jurisdictionInputs,
    base: { ...x.base, ...split, returnLines: retirement ? { paTaxableRetirement: retirement } : {} },
  });
  if (result.status === "complete") {
    const { nonrefundableCredits, netIncomeTax } = result.value;
    assert.equal(netIncomeTax, x.schedule.taxBeforeCredits - nonrefundableCredits[0].amount);
    return nonrefundableCredits[0].amount;
  }
  return result.gaps[0].path === "claimableAsDependent" ? "gap" : result.gaps[0].path;
}

const pennsylvania = () => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-PA") });

function priced(wages: number[], adults: Adult[], options: Partial<Parameters<typeof household>[1]> = {}) {
  const s = household("US-PA", {
    wages,
    adultAge: 19,
    status: wages.length === 2 ? joint : "single",
    entries: { monthlyQualifyingRent: 0 },
    ...options,
  });
  adults.forEach((facts, i) => {
    Object.assign(s.filingUnit.adults[i], facts);
  });
  const { tax, incomeTax } = calculateHousehold(s, pennsylvania()).results[0];
  return {
    total: tax.netYearlyTax,
    gaps: tax.status === "incomplete" ? tax.gaps.map(g => `${g.path} ${g.reason}`).join("; ") : "",
    state: incomeTax.status === "complete" && incomeTax.value.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
    refund: tax.lines.find(l => l.id === "pa-philadelphia-wage-refund"),
  };
}
const noCity = { overrides: { cityEffectivePercentOfGross: 0 } };
function near(actual: number | null | undefined, expected: number) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

test("PA filed forgiveness is zero for a dependent and unknown behind an Ohio No", () => {
  for (const { wages, tax, independent, unknown, unknownInPhiladelphia } of golden.single) {
    const fixture = { income: wages, tax };
    assert.equal(award(fixture, [dependent]), 0);
    assert.equal(award(fixture, [ohioYes]), 0);
    assert.equal(award(fixture, [{}]), independent);
    assert.equal(award(fixture, [{ ...ohioNo, claimableAsDependent: false }]), independent);
    assert.equal(award(fixture, [ohioNo]), unknown);
    assert.equal(award(fixture, [ohioNo], { city: true }), unknownInPhiladelphia);
  }
});

test("PA filed forgiveness keeps the independent spouse's share in either order", () => {
  const { wages, joint: together, separate } = golden.couple;
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
    const common = { income: 14000, wages: order(wages), status: joint };
    const both = { ...common, tax: together.tax };
    assert.equal(award(both, order([{}, {}])), together.independent);
    assert.equal(award(both, order([{}, dependent])), together.secondDependent);
    assert.equal(award(both, order([dependent, {}])), together.firstDependent);
    assert.equal(award(both, [dependent, dependent]), 0);
    order(separate).forEach(({ tax, independent }, spouse) => {
      const own = { ...common, tax };
      const facts = (mine: Adult, other: Adult) => (spouse ? [other, mine] : [mine, other]);
      assert.equal(award(own, facts({}, dependent), { spouse }), independent);
      assert.equal(award(own, facts(dependent, {}), { spouse }), 0);
      assert.equal(award(own, facts({}, ohioNo), { spouse }), independent);
      assert.equal(award(own, facts(ohioNo, {}), { spouse }), "gap");
    });
  }
});

test("PA withholds even one small award when federal dependency is unknown", () => {
  for (const { wages, tax, unknown } of golden.smallCouples)
    for (const spouse of [0, 1]) {
      const fixture = { income: 2 * wages, wages: [wages, wages], status: joint, tax };
      assert.equal(award(fixture, [ohioNo, ohioNo], { spouse }), unknown);
      const facts = spouse ? [dependent, ohioNo] : [ohioNo, dependent];
      assert.equal(award(fixture, facts, { spouse }), unknown);
      assert.equal(award(fixture, facts, { spouse: 1 - spouse }), 0);
    }
});

test("PA unknown dependency is measured at the couple's table percentage", () => {
  for (const { wages, tax, facts, award: expected } of golden.partialCouples) {
    const adults = facts.map(answer => (answer === "unknown" ? ohioNo : {}));
    assert.equal(award({ income: wages[0] + wages[1], wages, status: joint, tax }, adults, { spouse: 0 }), expected);
  }
});

test("PA filed retirement without wages gives a dependent zero and the spouse their own award", () => {
  const { dependent: own, spouse, total } = golden.retirement;
  const common = { income: 13400, wages: [0, spouse.wages], status: joint };
  const lines = { retirement: own.pension };
  const awards = [own, spouse].map(({ tax }, i) => award({ ...common, tax }, [dependent, {}], { ...lines, spouse: i }));
  assert.deepEqual(awards, [own.award, spouse.award]);
  const payroll = spouse.wages * 0.0772;
  near(payroll + own.tax + spouse.tax - own.award - spouse.award, total);
  // Only a mixed couple needs the joint retirement line assigned.
  const shared = { income: 8000, wages: [1000, 6000], status: joint, tax: 246 };
  assert.equal(award(shared, [dependent, {}], { retirement: 1000 }), "paPension");
  assert.equal(award(shared, [dependent, dependent], { retirement: 1000 }), 0);
});

test("PA prices actual filed units after saved pension classifications disappear or change", () => {
  for (const { wages, pensions, facts, split, stale, premium, awards } of golden.filed) {
    const x = inputFor({ jurisdiction: "US-PA", wages, premiums: [premium ?? 0, 0], tenure: "renter" });
    x.data = pennsylvania().jurisdictions[0];
    const adults = x.filingUnit.adults;
    adults.forEach((a, i) => {
      a.age = 19;
      if (pensions[i])
        Object.assign(a, { annualQualifyingPension: pensions[i], paPension: "taxable", paLocalTaxablePension: 0 });
    });
    const filing = split ? "separate-on-one-return" : "federal-unit";
    const selectedUnits = complete(calculateStateBase(x, { filing, federalData: year.federal })).map(base => ({
      base,
      schedule: complete(calculateStateSchedule({ ...x, base })),
    }));
    adults.forEach((a, i) => {
      delete a.paPension;
      delete a.paLocalTaxablePension;
      Object.assign(a, facts[i] === "unknown" ? ohioNo : { claimableAsDependent: facts[i] === "dependent" });
    });
    if (stale) Object.assign(adults[0], { annualQualifyingPension: stale, paPension: "taxable" });
    const price = createStateCreditCalculator({ federalData: year.federal, selectedUnits });
    const actual = selectedUnits.map(unit => {
      const result = price({ ...x, ...unit });
      if (result.status === "complete") return result.value.returnLines["credit:pa-tax-forgiveness:applied"];
      const gap = result.gaps[0];
      if (gap.path !== "claimableAsDependent") return gap.path;
      assert.match(gap.reason, /federal dependency/);
      return "gap";
    });
    assert.deepEqual(actual, awards, JSON.stringify({ wages, pensions, facts }));
  }
});

test("PA withholds only when feasible allocations change the rounded joint award", () => {
  for (const { wages, filed, tax, minimum, maximum } of golden.allocations) {
    for (const reverse of [false, true]) {
      const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
      const fixture = { wages: order(wages), income: wages[0] + wages[1] + filed, tax, status: joint };
      const price = (a: Adult, b: Adult) => award(fixture, order([{ ...dependent, ...a }, b]), { retirement: filed });
      const receipt = { annualQualifyingPension: filed };
      assert.equal(price({}, {}), minimum === maximum ? minimum : "paPension");
      assert.equal(price(receipt, receipt), minimum === maximum ? minimum : "paPension");
      assert.equal(price(receipt, {}), minimum);
      assert.equal(price({}, receipt), maximum);
      assert.equal(price({ ...receipt, paPension: "taxable" }, receipt), minimum);
      assert.equal(price(receipt, { ...receipt, paPension: "taxable" }), maximum);
    }
  }
});

test("PA asks about a dependent's spouse only when the joint award can change", () => {
  for (const { wages, tax, unknown, independent } of golden.mixedJoint) {
    for (const i of [0, 1]) {
      const fixture = { income: wages[0] + wages[1], wages: i ? wages.toReversed() : wages, status: joint, tax };
      const price = (spouse: Adult) => award(fixture, i ? [spouse, dependent] : [dependent, spouse]);
      assert.equal(price(ohioNo), unknown);
      assert.equal(price({ claimableAsDependent: false }), independent);
    }
  }
});

test("Philadelphia tests the separate claimant's PA compensation and refunds only their wages", () => {
  const { earners, premium } = golden.petitions;
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
    const both = priced(order(earners.wages), order([dependent, {}]));
    assert.equal(Number(both.refund?.amount?.toFixed(2)), -earners.refund);
    assert.equal(Number(both.total?.toFixed(2)), earners.total);
    const worker = { annualHealthPremium: premium.premium };
    const zero = priced(order(premium.wages), order([dependent, worker]));
    assert.equal(zero.refund, undefined);
    assert.equal(Number(zero.total?.toFixed(2)), premium.total);
    const pension: Adult = { ...worker, annualQualifyingPension: 1, paPension: "taxable", paLocalTaxablePension: 0 };
    near(priced(order(premium.wages), order([dependent, pension])).refund?.amount, -golden.households.studentRefund);
    near(priced(order(premium.wages), order([{}, worker])).refund?.amount, -premium.jointRefund);
  }
});

test("Philadelphia needs classification when the first PA pension dollar opens a separate petition", () => {
  const { wages, premium, pension, gap, controls } = golden.petitions.firstDollar;
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
    const price = (facts: Adult) => {
      const worker = { claimableAsDependent: false, annualHealthPremium: premium, annualQualifyingPension: pension };
      return priced(order(wages), order([dependent, { ...worker, ...facts }]));
    };
    const unknown = price({ paPension: "unclassified" });
    assert.ok(unknown.gaps.includes(gap), unknown.gaps);
    assert.equal(unknown.total, null);
    for (const { taxable, total } of controls) {
      const result = price({ paPension: "ordinary", paTaxablePension: taxable, paLocalTaxablePension: 0 });
      assert.equal(Number(result.total?.toFixed(2)), total);
    }
  }
});

test("Philadelphia excludes a dependent nonworker's PA pension from claimant compensation", () => {
  const { wages, premium, pension, dependent: due, independent, refund } = golden.petitions.nonworker;
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
    const worker = { claimableAsDependent: false, annualHealthPremium: premium };
    const price = (claimableAsDependent: boolean) => {
      const spouse: Adult = {
        ...ohioNo,
        claimableAsDependent,
        annualQualifyingPension: pension,
        paPension: "taxable",
        paLocalTaxablePension: 0,
      };
      return priced(order(wages), order([worker, spouse]));
    };
    const separate = price(true);
    assert.equal(separate.refund, undefined);
    assert.equal(Number(separate.total?.toFixed(2)), due);
    const jointResult = price(false);
    near(jointResult.refund?.amount, -refund);
    assert.equal(Number(jointResult.total?.toFixed(2)), independent);
  }
});

test("Philadelphia withholds a small refund while federal dependency is open", () => {
  const { wages, pension, refund, independent, dependent: due } = golden.city;
  const price = (facts: Adult) =>
    priced([wages], [{ annualQualifyingPension: pension, paPension: "taxable", paLocalTaxablePension: 0, ...facts }]);
  const unknown = price(ohioNo);
  assert.equal(unknown.refund?.status, "missing");
  assert.match(unknown.gaps, /claimableAsDependent.*federal dependency.*Philadelphia/);
  const worker = price({ ...ohioNo, claimableAsDependent: false });
  near(worker.refund?.amount, -refund);
  assert.equal(Number(worker.total?.toFixed(2)), independent);
  assert.equal(Number(price(dependent).total?.toFixed(2)), due);
});

test("PA keeps senior and blind dependent returns with a verified federal deduction", () => {
  const { wages, pension, state, total } = golden.households.seniorOrBlind;
  for (const facts of [{ age: 65 }, { age: 64, januaryFirstBirthday: true }, { legallyBlind: true }]) {
    const result = priced(
      wages,
      [{ ...dependent, ...facts, annualQualifyingPension: pension, paPension: "taxable", paLocalTaxablePension: 0 }],
      noCity,
    );
    assert.equal(result.state, state, result.gaps);
    near(result.total, total);
  }
});

test("PA households price a dependent without a question about the parents", () => {
  const { student, twoDependents, studentRefund } = golden.households;
  const one = priced(student.wages, [dependent], noCity);
  assert.equal(one.state, student.state);
  near(one.total, student.total);
  const independent = priced(student.wages, [{}], noCity);
  assert.equal(independent.state, student.independentState);
  near(independent.total, student.independentTotal);
  const two = priced(twoDependents.wages, [dependent, dependent], noCity);
  assert.equal(two.state, twoDependents.state);
  near(two.total, twoDependents.total);

  near(priced(student.wages, [{}]).refund?.amount, -studentRefund);
  assert.equal(priced(student.wages, [dependent]).refund, undefined);
  const unknown = priced(student.wages, [ohioNo]);
  assert.equal(unknown.total, null);
  assert.equal(unknown.refund?.status, "missing");
});

test("PA independent worker keeps state and Philadelphia relief beside a dependent spouse", () => {
  const { worker } = golden.households;
  for (const reverse of [false, true]) {
    const order = <T>(values: T[]) => (reverse ? values.toReversed() : values);
    const zero = priced(order(worker.wages), order([{}, dependent]), noCity);
    assert.equal(zero.state, worker.state);
    near(zero.total, worker.total);
    for (const spouse of [dependent, ohioNo])
      near(priced(order(worker.wages), order([{}, spouse])).refund?.amount, -worker.refund);
    assert.equal(priced(order(worker.wages), order([dependent, {}])).refund, undefined);
    // An unknown spouse's own award can be material without any city wages of theirs at stake.
    const retired: Adult = {
      ...ohioNo,
      annualQualifyingPension: 1000,
      paPension: "taxable",
      paLocalTaxablePension: 0,
    };
    near(priced(order(worker.wages), order([{}, retired])).refund?.amount, -worker.refund);
  }
});

test("PA keeps the gap where a dependent's federal return is not verified", () => {
  const pension = (amount: number): Adult => ({
    ...dependent,
    annualQualifyingPension: amount,
    paPension: "taxable",
    paLocalTaxablePension: 0,
  });
  assert.equal(priced([3000], [pension(450)]).gaps, "");
  assert.match(priced([3000], [pension(451)]).gaps, /dependent-filer/);
  assert.match(priced([20000], [{ ...dependent, age: 30, roth401kAnnual: 1000 }]).gaps, /dependent-filer/);
  // Without an earned income credit, the claimed child alone keeps the gap.
  const parent = {
    status: "head-of-household" as const,
    dependents: [child(1, { eitcQualifyingChild: false })],
  };
  assert.match(priced([10000], [dependent], parent).gaps, /dependent-filer/);
});
