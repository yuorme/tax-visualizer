import assert from "node:assert/strict";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { paLocalWages } from "../../../src/us/engine/state/local-income.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, input } from "../p6c-sc/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-PA") };
const credit = createStateCreditCalculator({ federalData: year.federal });

export function renter(wages: number, premium: number, age: number, pension = 0, joint = false, dependent?: number) {
  const s = household("US-PA", {
    wages: joint ? [wages, 0] : [wages],
    status: joint ? "married-filing-jointly" : "single",
    adultAge: age,
    entries: { monthlyQualifyingRent: 0 },
    dependents: dependent
      ? [child(dependent, { id: "d", relationship: dependent === 10 ? "descendant" : "child" })]
      : [],
  });
  s.filingUnit.adults[0].annualHealthPremium = premium;
  if (pension) for (const adult of s.filingUnit.adults) adult.annualQualifyingPension = pension;
  return s;
}

export function bar(s: UsScenario) {
  return calculateHousehold(s, data).results[0];
}

// Freeze the federal return and actual wage bases. Contradict the saved premium to detect a second wage calculation.
export function filed(s: UsScenario, agi: number, eitc: number) {
  const {
    quantities,
    results: [result],
  } = calculateHousehold(s, data);
  const workers = complete(quantities.workers);
  const fixture = input(
    {
      id: "PA filed",
      jurisdiction: s.home,
      tenure: s.tenure,
      status: s.filingUnit.filingStatus,
      wages: workers.map(w => w.grossAnnualWages),
      income: agi,
      federalEitc: eitc,
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  assert.equal(fixture.federal.pass, "final");
  const filingUnit = structuredClone(s.filingUnit);
  filingUnit.adults[0].annualHealthPremium = 0;
  const x = {
    ...fixture,
    filingUnit,
    quantities,
    workers,
    jurisdictionInputs: result.inputs,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    federal: { ...fixture.federal, lines: { ...fixture.federal.lines, netIncomeTax: -eitc } },
    elections: { ...fixture.elections, state: "no-deduction" as const },
  };
  const bases = calculateStateBase(x);
  const candidates = stateBaseCandidates(x);
  assert.equal(candidates.status, bases.status);
  if (bases.status === "incomplete") {
    assert.equal(candidates.status, "incomplete");
    assert.equal(candidates.gaps[0].path, bases.gaps[0].path);
    return { gap: bases.gaps[0].path, total: null };
  }
  const [base] = bases.value;
  const schedule = complete(calculateStateSchedule({ ...x, base }));
  const state = complete(credit({ ...x, base, schedule })).netIncomeTax;
  const payroll = result.tax.lines
    .filter(l => l.category === "employee-payroll")
    .reduce((n, l) => n + (l.amount ?? 0), 0);
  const rate = x.jurisdictionInputs.cityEffectivePercentOfGross;
  assert.equal(rate.status, "available");
  const local =
    rate.origin === "Default"
      ? paLocalWages(x)
      : { bill: result.tax.lines.find(l => l.id === "city-income")?.amount, refund: 0 };
  assert.ok(local.bill !== undefined);
  return { state, total: x.federal.lines.netIncomeTax + state + payroll + local.bill - local.refund };
}

export function rows() {
  const totals: Record<string, number | string> = {};
  function show(label: string, s: UsScenario, agi?: number, eitc = 0) {
    const { tax, incomeTax } = bar(s);
    if (tax.status === "incomplete") {
      assert.equal(tax.eligibleForRanking, false);
      totals[label] = `gap ${incomeTax.status === "incomplete" ? incomeTax.gaps[0].path : tax.gaps[0].path}`;
    } else totals[label] = tax.netYearlyTax;
    if (agi !== undefined) {
      const f = filed(s, agi, eitc);
      totals[`${label} filed`] = f.total ?? `gap ${f.gap}`;
    }
  }
  for (const [w, pension, age, deferral, agi, eitc] of [
    [8700, 100, 67, 100, 2700, 0],
    [8750, 1, 61, 0, 2751, 212],
    [11999, 1, 61, 0, 12000, 575],
  ]) {
    const s = renter(w, w === 11999 ? 0 : 6000, age, pension);
    const a = s.filingUnit.adults[0];
    a.traditional401kAnnual = deferral;
    show(`${w} omitted`, s, agi, eitc);
    a.paPension = "unclassified";
    show(`${w} unclassified`, s, agi, eitc);
    a.paPension = "ordinary";
    show(`${w} ordinary`, s, agi, eitc);
    a.paPension = "taxable";
    show(`${w} local blank`, s, agi, eitc);
    a.paLocalTaxablePension = 0;
    show(`${w} state only`, s, agi, eitc);
    a.paLocalTaxablePension = pension;
    show(`${w} both`, s, agi, eitc);
  }
  for (const w of [18250, 5561, 5562]) {
    const s = renter(w, w === 18250 ? 18150 : w, w === 18250 ? 40 : 67, w === 18250 ? 0 : 3300, false, 10);
    if (w !== 18250) Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
    show(`${w} descendant`, s);
    for (const kind of ["grandchild", "other-descendant"] as const) {
      s.filingUnit.paDescendantRelationships = { d: kind };
      show(`${w} ${kind}`, s);
    }
  }
  show("zero PA wages", renter(8750, 8750, 40));
  show("ODC only", renter(18250, 18150, 40, 0, false, 17));
  const student = renter(8000, 0, 19);
  student.filingUnit.adults[0].claimableAsDependent = true;
  show("8000 claimable student", student);
  for (const w of [5561, 5562, 6000]) {
    const s = renter(w, w, 67, 500);
    show(`${w} blank class 500`, s);
    Object.assign(s.filingUnit.adults[0], { paPension: "taxable", paLocalTaxablePension: 0 });
    show(`${w} state only 500`, s);
  }
  const single = renter(8500, 8500, 67, 251);
  const a = single.filingUnit.adults[0];
  a.paPension = "unclassified";
  show("8500 unknown", single, 251);
  a.paPension = "ordinary";
  for (const amount of [0, 1, 200, 250, 251]) {
    a.paTaxablePension = amount;
    a.paLocalTaxablePension = 0;
    show(`8500 state ${amount}`, single, 251);
  }
  a.paPension = "taxable";
  delete a.paTaxablePension;
  a.paLocalTaxablePension = 251;
  show("8500 both", single, 251);
  const joint = renter(15000, 15000, 67, 150, true);
  for (const a of joint.filingUnit.adults) a.paPension = "unclassified";
  show("15000 unknown", joint, 300);
  for (const [first, second] of [
    [0, 0],
    [150, 0],
    [0, 150],
    [150, 100],
    [150, 101],
    [150, 150],
  ]) {
    joint.filingUnit.adults.forEach((a, i) => {
      const amount = i ? second : first;
      a.paPension = amount === a.annualQualifyingPension ? "taxable" : "ordinary";
      a.paTaxablePension = a.paPension === "ordinary" ? amount : undefined;
      a.paLocalTaxablePension = 0;
    });
    show(`15000 state ${first}/${second}`, joint, 300);
  }
  return totals;
}
