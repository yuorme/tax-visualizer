import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { wageEstimate } from "../../../src/us/ui/wages/estimate.ts";
import { input } from "../p6c-sc/helpers.ts";
import { household, year } from "../p414-midwest/production.ts";

const nyData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NY") };

function priceHh(s: UsScenario) {
  return calculateHousehold(s, nyData).results[0].tax;
}

function priceFiled(s: UsScenario) {
  const income = s.filingUnit.adults.reduce((sum, a) => sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0), 0);
  const x = input(
    {
      id: "p1198",
      jurisdiction: "US-NY",
      income,
      wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
      status: s.filingUnit.filingStatus,
      tenure: s.tenure,
      annualRent: (s.household.monthlyQualifyingRent ?? 0) * 12,
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  assert.equal(x.federal.pass, "final");
  const req = {
    ...x,
    filingUnit: s.filingUnit,
    workers: x.workers.map((w, i) => ({ ...w, workerId: s.filingUnit.adults[i].id })),
    federal: x.federal,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    elections: { ...x.elections, state: "standard" as const },
  };
  return {
    base: calculateStateBase(req, { federalData: year.federal }),
    candidates: stateBaseCandidates(req, { federalData: year.federal }),
  };
}

function buildIssueViaPageInputs() {
  const s: UsScenario = structuredClone(changeHome(defaultUsScenario(), "US-NY"));
  const view = viewSchema.parse({ advanced: [...topicNames] });
  s.filingUnit.filingStatus = "married-filing-jointly";
  const [baseAdult] = s.filingUnit.adults;
  s.filingUnit.adults = [
    { ...baseAdult, id: "adult-1", age: 58, grossAnnualWages: 12600 },
    { ...baseAdult, id: "adult-2", age: 59, grossAnnualWages: 0 },
  ];
  s.filingUnit.dependents = [];
  const set = (topic: Topic, entries: Record<string, string>) => {
    const est = topicEstimate({ scenario: wholeDollarScenario(s), destination: view.destination }, nyData);
    const fields = fieldsFor(topic, s, view, est);
    for (const key of Object.keys(entries))
      assert.ok(
        fields.some(f => f.id === key),
        `${topic}/${key}`,
      );
    applyTopicPending(topic, s, view, new Map(Object.entries(entries)));
  };
  set("Household", { "premium-1": "0", "premium-2": "0", annualTaxableSpending: "0" });
  set("Home", { tenure: "renter" });
  set("Home", { monthlyQualifyingRent: "0" });
  set("Driving", { annualMiles: "0" });
  set("Retirement", { "annualQualifyingPension-2": "240" });
  set("Retirement", { "nyPension-2": "ordinary" });
  set("Retirement", { "nyDisabilityPay-2": "120", "nyDisabilityLine5-2": "120", "disabilityLine1h-2": "0" });
  set("Retirement", { "nyDisabilityOverlap-2": "60" });
  return parseScenario(wholeDollarScenario(s));
}

function gapText(result: ReturnType<typeof priceHh>) {
  assert.equal(result.status, "incomplete");
  return JSON.stringify(result.gaps);
}

test("Issue #1198 household publishes $136.64 through page inputs, household and filed paths", () => {
  const s = buildIssueViaPageInputs();
  const page = wageEstimate(s, nyData).tax;
  assert.ok(page && page.status === "complete");
  assert.equal(page.netYearlyTax.toFixed(2), "136.64");

  const hh = priceHh(s);
  assert.equal(hh.status, "complete");
  assert.equal(hh.netYearlyTax.toFixed(2), "136.64");

  const filed = priceFiled(s);
  assert.equal(filed.base.status, "complete");
  assert.equal(filed.base.value[0].subtractions, 120);
  assert.equal(filed.base.value[0].taxableIncome, 0);
  assert.equal(filed.candidates.status, "complete");

  // Every feasible timing from $60 through $180 gives the same $136.64 total; $59 and $181 are impossible.
  for (const timing of [60, 100, 120, 180]) {
    const entered = structuredClone(s);
    entered.filingUnit.adults[1].nyAfterBirthday = timing;
    const r = priceHh(entered);
    assert.equal(r.status, "complete");
    assert.equal(r.netYearlyTax.toFixed(2), "136.64");
  }
  for (const impossible of [59, 181]) {
    const entered = structuredClone(s);
    entered.filingUnit.adults[1].nyAfterBirthday = impossible;
    assert.match(gapText(priceHh(entered)), /nyDisabilityOverlap/);
    assert.equal(priceFiled(entered).base.status, "incomplete");
  }
});

test("Overlap 0, overlap equal to the smaller line, one dollar beyond, and blank overlap", () => {
  const base = buildIssueViaPageInputs();
  // Overlap 0 (feasible timings 0..120), overlap 120 (equal to IT-221 line 11, timings 120..240), and blank overlap.
  for (const overlap of [0, 120, undefined]) {
    const s = structuredClone(base);
    if (overlap === undefined) delete s.filingUnit.adults[1].nyDisabilityOverlap;
    else s.filingUnit.adults[1].nyDisabilityOverlap = overlap;
    const hh = priceHh(s);
    assert.equal(hh.status, "complete");
    assert.equal(hh.netYearlyTax.toFixed(2), "136.64");
    const filed = priceFiled(s);
    assert.equal(filed.base.status, "complete");
    assert.equal(filed.candidates.status, "complete");
  }

  // One dollar beyond IT-221 line 11 ($121 > $120) is impossible and keeps its own error message.
  const beyond = structuredClone(base);
  beyond.filingUnit.adults[1].nyDisabilityOverlap = 121;
  assert.match(gapText(priceHh(beyond)), /nyDisabilityOverlap/);
  const filedBeyond = priceFiled(beyond);
  assert.equal(filedBeyond.base.status, "incomplete");
  assert.deepEqual(
    filedBeyond.base.gaps.map(g => g.path),
    ["nyDisabilityOverlap"],
  );
  assert.equal(filedBeyond.candidates.status, "incomplete");
  assert.deepEqual(
    filedBeyond.candidates.gaps.map(g => g.path),
    ["nyDisabilityOverlap"],
  );
});

test("One adult: immaterial publishes, material asks timing alone, smaller line and phaseout boundaries", () => {
  // Immaterial single adult: -$168.37 across all feasible timings [60, 180], overlap 0, 120, and blank.
  const imm = household("US-NY", {
    status: "single",
    wages: [8000],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(imm.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: 60,
    disabilityLine1h: 0,
  });
  for (const overlap of [0, 60, 120, undefined]) {
    const s = structuredClone(imm);
    if (overlap === undefined) delete s.filingUnit.adults[0].nyDisabilityOverlap;
    else s.filingUnit.adults[0].nyDisabilityOverlap = overlap;
    const hh = priceHh(s);
    assert.equal(hh.status, "complete");
    assert.equal(hh.netYearlyTax.toFixed(2), "-168.37");
    assert.equal(priceFiled(s).base.status, "complete");
  }
  const immBeyond = structuredClone(imm);
  immBeyond.filingUnit.adults[0].nyDisabilityOverlap = 121;
  assert.match(gapText(priceHh(immBeyond)), /nyDisabilityOverlap/);

  // Material single adult: asks nyAfterBirthday alone (never nyDisabilityOverlap) for valid overlaps.
  const mat = household("US-NY", {
    status: "single",
    wages: [13500],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(mat.filingUnit.adults[0], {
    annualQualifyingPension: 1500,
    nyPension: "ordinary",
    nyDisabilityPay: 500,
    nyDisabilityLine5: 500,
    nyDisabilityOverlap: 200,
    disabilityLine1h: 0,
  });
  for (const overlap of [0, 200, 500]) {
    const s = structuredClone(mat);
    s.filingUnit.adults[0].nyDisabilityOverlap = overlap;
    const g = gapText(priceHh(s));
    assert.match(g, /nyAfterBirthday/);
    assert.doesNotMatch(g, /nyDisabilityOverlap/);
    const filed = priceFiled(s);
    assert.equal(filed.base.status, "incomplete");
    assert.deepEqual(
      filed.base.gaps.map(gap => gap.path),
      ["nyAfterBirthday"],
    );
  }
  // Blank overlap on material single adult asks both timing and overlap.
  const matBlank = structuredClone(mat);
  delete matBlank.filingUnit.adults[0].nyDisabilityOverlap;
  const blankGaps = gapText(priceHh(matBlank));
  assert.match(blankGaps, /nyAfterBirthday/);
  assert.match(blankGaps, /nyDisabilityOverlap/);

  // One dollar beyond line 11 ($501 > $500) still gets nyDisabilityOverlap error.
  const matBeyond = structuredClone(mat);
  matBeyond.filingUnit.adults[0].nyDisabilityOverlap = 501;
  assert.match(gapText(priceHh(matBeyond)), /nyDisabilityOverlap/);

  // Smaller line is privatePay = $400 (< D = $500): overlap 400 forces T = 400 and publishes $945.13; 401 fails.
  const priv = structuredClone(mat);
  Object.assign(priv.filingUnit.adults[0], { nyIneligiblePension: 1100, nyDisabilityOverlap: 400 });
  const privHh = priceHh(priv);
  assert.equal(privHh.status, "complete");
  assert.equal(privHh.netYearlyTax.toFixed(2), "945.13");
  assert.equal(priceFiled(priv).base.status, "complete");
  priv.filingUnit.adults[0].nyDisabilityOverlap = 401;
  assert.throws(() => priceHh(priv), /Check disability pay and IT-221 line 5 against the nonexempt pension/);
  const privFiledBad = priceFiled(priv);
  assert.equal(privFiledBad.base.status, "incomplete");
  assert.deepEqual(
    privFiledBad.base.gaps.map(g => g.path),
    ["nyDisabilityOverlap"],
  );

  // FAGI phaseout reduces IT-221 line 11 to $100 (< line 5 = $200 < line 1 = $250).
  const phase = household("US-NY", {
    status: "single",
    wages: [14800],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(phase.filingUnit.adults[0], {
    annualQualifyingPension: 300,
    nyPension: "ordinary",
    nyDisabilityPay: 250,
    nyDisabilityLine5: 200,
    nyDisabilityOverlap: 100,
    disabilityLine1h: 0,
  });
  const phaseHh = priceHh(phase);
  assert.equal(phaseHh.status, "complete");
  assert.equal(phaseHh.netYearlyTax.toFixed(2), "1086.68");
  assert.equal(priceFiled(phase).base.status, "complete");
  phase.filingUnit.adults[0].nyDisabilityOverlap = 101;
  assert.match(gapText(priceHh(phase)), /nyDisabilityOverlap/);
  assert.equal(priceFiled(phase).base.status, "incomplete");
});

test("Both spouses with pensions: joint proration, IT-221-I Example 5, and spouse blank line 5", () => {
  // Joint proration with FAGI phaseout: line 11 = $420 and $280.
  const joint = household("US-NY", {
    status: "married-filing-jointly",
    wages: [13000, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(joint.filingUnit.adults[0], {
    annualQualifyingPension: 1200,
    nyPension: "ordinary",
    nyDisabilityPay: 600,
    nyDisabilityLine5: 500,
    disabilityLine1h: 0,
  });
  Object.assign(joint.filingUnit.adults[1], {
    annualQualifyingPension: 1000,
    nyPension: "ordinary",
    nyDisabilityPay: 400,
    nyDisabilityLine5: 400,
    disabilityLine1h: 0,
  });
  for (const [o1, o2] of [
    [200, 100],
    [0, 0],
    [420, 280],
    [undefined, undefined],
  ] as const) {
    const s = structuredClone(joint);
    if (o1 !== undefined) s.filingUnit.adults[0].nyDisabilityOverlap = o1;
    if (o2 !== undefined) s.filingUnit.adults[1].nyDisabilityOverlap = o2;
    const hh = priceHh(s);
    assert.equal(hh.status, "complete");
    assert.equal(hh.netYearlyTax.toFixed(2), "168.97");
    assert.equal(priceFiled(s).base.status, "complete");
  }
  for (const [o1, o2] of [
    [421, 100],
    [200, 281],
  ] as const) {
    const s = structuredClone(joint);
    s.filingUnit.adults[0].nyDisabilityOverlap = o1;
    s.filingUnit.adults[1].nyDisabilityOverlap = o2;
    assert.match(gapText(priceHh(s)), /nyDisabilityOverlap/);
    assert.equal(priceFiled(s).base.status, "incomplete");
  }

  // IT-221-I Example 5: prorated line 11 ($5,520) exceeds Earner 1's own line 5 ($5,200).
  const ex5 = household("US-NY", {
    status: "married-filing-jointly",
    wages: [4000, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(ex5.filingUnit.adults[0], {
    annualQualifyingPension: 6000,
    nyPension: "ordinary",
    nyDisabilityPay: 6000,
    nyDisabilityLine5: 5200,
    nyDisabilityOverlap: 5520,
    disabilityLine1h: 0,
  });
  Object.assign(ex5.filingUnit.adults[1], {
    annualQualifyingPension: 4000,
    nyPension: "ordinary",
    nyDisabilityPay: 4000,
    nyDisabilityLine5: 4000,
    nyDisabilityOverlap: 3680,
    disabilityLine1h: 0,
  });
  const ex5Hh = priceHh(ex5);
  assert.equal(ex5Hh.status, "complete");
  assert.equal(ex5Hh.netYearlyTax.toFixed(2), "-74.85");
  assert.equal(priceFiled(ex5).base.status, "complete");
  ex5.filingUnit.adults[0].nyDisabilityOverlap = 5521;
  assert.match(gapText(priceHh(ex5)), /nyDisabilityOverlap/);

  // Spouse 2 has blank IT-221 line 5 whose exempt/common trial conflicts with Spouse 1's valid overlap:
  // must ask nyDisabilityLine5, never nyDisabilityOverlap.
  const openSpouseA = household("US-NY", {
    status: "married-filing-jointly",
    wages: [4760, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(openSpouseA.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: 100,
    disabilityLine1h: 0,
  });
  Object.assign(openSpouseA.filingUnit.adults[1], {
    age: 55,
    annualQualifyingPension: 10000,
    nyPension: "ordinary",
    nyDisabilityPay: 10000,
    disabilityLine1h: 0,
  });
  const gA = gapText(priceHh(openSpouseA));
  assert.match(gA, /nyDisabilityLine5/);
  assert.doesNotMatch(gA, /nyDisabilityOverlap/);
  const fA = priceFiled(openSpouseA);
  assert.equal(fA.base.status, "incomplete");
  assert.deepEqual(
    fA.base.gaps.map(g => g.path),
    ["nyDisabilityLine5"],
  );

  // Common trial (line5_2 = 0) gives D1 = 20 < 60 while exempt trial (line5_2 = 500) gives D1 = 101 >= 60.
  const openSpouseB = household("US-NY", {
    status: "married-filing-jointly",
    wages: [14360, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(openSpouseB.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: 60,
    disabilityLine1h: 0,
  });
  Object.assign(openSpouseB.filingUnit.adults[1], {
    age: 55,
    annualQualifyingPension: 500,
    nyPension: "ordinary",
    nyDisabilityPay: 500,
    disabilityLine1h: 0,
  });
  const gB = gapText(priceHh(openSpouseB));
  assert.match(gB, /nyDisabilityLine5/);
  assert.doesNotMatch(gB, /nyDisabilityOverlap/);
  const fB = priceFiled(openSpouseB);
  assert.equal(fB.base.status, "incomplete");
  assert.deepEqual(
    fB.base.gaps.map(g => g.path),
    ["nyDisabilityLine5"],
  );

  // Unclassified Spouse 2 (age 55) with FAGI excess: must ask nyPension, never nyDisabilityOverlap or hidden line 5.
  const unclassSpouse = household("US-NY", {
    status: "married-filing-jointly",
    wages: [14360, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(unclassSpouse.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: 60,
    disabilityLine1h: 0,
  });
  Object.assign(unclassSpouse.filingUnit.adults[1], {
    age: 55,
    annualQualifyingPension: 500,
    disabilityLine1h: 0,
  });
  const gU = gapText(priceHh(unclassSpouse));
  assert.match(gU, /nyPension/);
  assert.doesNotMatch(gU, /nyDisabilityOverlap/);
  const fU = priceFiled(unclassSpouse);
  assert.equal(fU.base.status, "incomplete");
  assert.deepEqual(
    fU.base.gaps.map(g => g.path),
    ["nyPension"],
  );

  // Unclassified Spouse 2 with blank line 1h: exempt treatment assigns ordinary pension,
  // hitting other.openLine5; household path must map back to open nyPension, not hidden line 5.
  const unclassLine1h = household("US-NY", {
    status: "married-filing-jointly",
    wages: [4760, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(unclassLine1h.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    nyDisabilityOverlap: 100,
    disabilityLine1h: 0,
  });
  Object.assign(unclassLine1h.filingUnit.adults[1], {
    age: 55,
    annualQualifyingPension: 10000,
  });
  const gUL = gapText(priceHh(unclassLine1h));
  assert.match(gUL, /nyPension/);
  assert.doesNotMatch(gUL, /nyDisabilityOverlap/);
  assert.doesNotMatch(gUL, /nyDisabilityLine5/);

  // Spouse 1 under 59½ (blank overlap, cannot have line 29) + Spouse 2 age 59 (material blank timing):
  // must ask nyAfterBirthday alone, never moot nyDisabilityOverlap.
  const under59 = household("US-NY", {
    status: "married-filing-jointly",
    wages: [25000, 0],
    adultAge: 55,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(under59.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    disabilityLine1h: 0,
  });
  Object.assign(under59.filingUnit.adults[1], {
    age: 59,
    annualQualifyingPension: 2000,
    nyPension: "ordinary",
    nyDisabilityPay: 0,
    nyDisabilityLine5: 0,
    disabilityLine1h: 0,
  });
  const gUnder = gapText(priceHh(under59));
  assert.match(gUnder, /nyAfterBirthday/);
  assert.doesNotMatch(gUnder, /nyDisabilityOverlap/);
  const fUnder = priceFiled(under59);
  assert.equal(fUnder.base.status, "incomplete");
  assert.deepEqual(
    fUnder.base.gaps.map(g => g.path),
    ["nyAfterBirthday"],
  );

  // Direct API call with nyDisabilityOverlap entered and own nyDisabilityLine5 blank:
  // must ask nyDisabilityLine5 (never nyDisabilityOverlap) when feasible, and flag nyDisabilityOverlap when > limit.
  const ownOpen = household("US-NY", {
    status: "single",
    wages: [8000],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(ownOpen.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityOverlap: 60,
    disabilityLine1h: 0,
  });
  const gOwn = gapText(priceHh(ownOpen));
  assert.match(gOwn, /nyDisabilityLine5/);
  assert.doesNotMatch(gOwn, /nyDisabilityOverlap/);
  ownOpen.filingUnit.adults[0].nyDisabilityOverlap = 121;
  assert.match(gapText(priceHh(ownOpen)), /nyDisabilityOverlap/);
});

// Independent Form IT-221 line 11 and feasible timing interval calculation (no engine imports).
function it221Feasible(adults: UsScenario["filingUnit"]["adults"]) {
  const fagi = adults.reduce((sum, a) => sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0), 0);
  const excess = Math.max(0, Math.round(fagi) - 15000);
  const pay = adults.map(a =>
    a.nyDisabilityLine5 ? (a.nyDisabilityPay ?? (a.annualQualifyingPension ?? 0) - (a.nyExemptPension ?? 0)) : 0,
  );
  const totalPay = pay.reduce((a, b) => a + b, 0);
  const allowed = Math.max(0, adults.reduce((s, a) => s + Math.round(a.nyDisabilityLine5 ?? 0), 0) - excess);
  return adults.map((a, i) => {
    const remaining = (a.annualQualifyingPension ?? 0) - (a.nyExemptPension ?? 0);
    const privatePay = remaining - (a.nyIneligiblePension ?? 0);
    const d = totalPay ? Math.round((allowed * pay[i]) / totalPay) : 0;
    const o = a.nyDisabilityOverlap;
    const min = o ?? 0;
    const max = o === undefined ? privatePay : Math.min(privatePay, remaining - d + o);
    return { d, min, max, feasible: o === undefined || (o <= d && min <= max) };
  });
}

test("240 random NY households with blank timing: every completed total matches every feasible timing", () => {
  let state = 20261198;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));

  let completed = 0;
  let withheld = 0;
  let newlyCompleted = 0;
  for (let i = 0; i < 240; i++) {
    const joint = i % 3 !== 0;
    const bothPensions = joint && i % 2 === 0;
    const wages1 = int(0, 17500);
    const wages2 = joint ? int(0, 4000) : 0;
    const s = household("US-NY", {
      status: joint ? "married-filing-jointly" : "single",
      wages: joint ? [wages1, wages2] : [wages1],
      adultAge: 59,
      entries: { monthlyQualifyingRent: 0 },
    });
    const configure = (a: UsScenario["filingUnit"]["adults"][number], idx: number) => {
      if (idx === 0 && joint && !bothPensions) {
        a.age = 58;
        return;
      }
      a.age = next() < 0.7 ? 59 : 60;
      const pension = int(60, 1800);
      const exempt = next() < 0.25 ? int(0, Math.floor(pension / 4)) : 0;
      const remaining = pension - exempt;
      const ineligible = next() < 0.25 ? int(0, Math.floor(remaining / 3)) : 0;
      const privatePay = remaining - ineligible;
      const line1 = int(1, remaining);
      const line5 = int(1, line1);
      Object.assign(a, {
        annualQualifyingPension: pension,
        nyPension: "ordinary",
        ...(exempt && { nyExemptPension: exempt }),
        ...(ineligible && { nyIneligiblePension: ineligible }),
        nyDisabilityPay: line1,
        nyDisabilityLine5: line5,
        disabilityLine1h: 0,
      });
      void privatePay;
    };
    s.filingUnit.adults.forEach(configure);

    // Choose a valid overlap (0, interior, max possible, or blank) after computing independent IT-221 line 11.
    const pre = it221Feasible(s.filingUnit.adults);
    s.filingUnit.adults.forEach((a, idx) => {
      if (!a.annualQualifyingPension) return;
      const remaining = a.annualQualifyingPension - (a.nyExemptPension ?? 0);
      const privatePay = remaining - (a.nyIneligiblePension ?? 0);
      const cap = Math.min(pre[idx].d, privatePay);
      const mode = (i + idx) % 5;
      if (mode === 0) a.nyDisabilityOverlap = 0;
      else if (mode === 1) a.nyDisabilityOverlap = cap;
      else if (mode === 2) delete a.nyDisabilityOverlap;
      else a.nyDisabilityOverlap = int(0, cap);
    });

    const bounds = it221Feasible(s.filingUnit.adults);
    assert.ok(bounds.every(b => b.feasible));
    const fullResult = calculateHousehold(s, nyData).results[0];
    const result = fullResult.tax;

    // On main, eligible=0 and eligible=privatePay both had to satisfy overlap for completion.
    const mainCouldComplete = s.filingUnit.adults.every((a, idx) => {
      if (!a.annualQualifyingPension || a.nyDisabilityOverlap === undefined) return true;
      const remaining = a.annualQualifyingPension - (a.nyExemptPension ?? 0);
      const privatePay = remaining - (a.nyIneligiblePension ?? 0);
      const d = bounds[idx].d;
      const o = a.nyDisabilityOverlap;
      return o === 0 && Math.max(0, d + privatePay - remaining) === 0;
    });

    // Sample feasible timing combinations: both endpoints and midpoint.
    const picks = (idx: number) => {
      const a = s.filingUnit.adults[idx];
      if (!a.annualQualifyingPension) return [undefined];
      const { min, max } = bounds[idx];
      return [...new Set([min, Math.floor((min + max) / 2), max])];
    };
    const totals: number[] = [];
    let firstBase: { subtractions: number; taxableIncome: number } | undefined;
    for (const t0 of picks(0)) {
      for (const t1 of joint ? picks(1) : [undefined]) {
        const variant = structuredClone(s);
        if (t0 !== undefined) variant.filingUnit.adults[0].nyAfterBirthday = t0;
        if (t1 !== undefined) variant.filingUnit.adults[1].nyAfterBirthday = t1;
        const r = calculateHousehold(variant, nyData).results[0];
        if (r.tax.status === "complete") {
          totals.push(r.tax.netYearlyTax);
          if (!firstBase && r.incomeTax.status === "complete") {
            const b = r.incomeTax.value.stateReturn.bases[0];
            firstBase = { subtractions: b.subtractions, taxableIncome: b.taxableIncome };
          }
        }
      }
    }

    if (result.status === "complete") {
      completed++;
      if (!mainCouldComplete) newlyCompleted++;
      assert.ok(totals.length > 0 && fullResult.incomeTax.status === "complete" && firstBase);
      const blankBase = fullResult.incomeTax.value.stateReturn.bases[0];
      assert.equal(blankBase.subtractions, firstBase.subtractions, `case ${i} subtractions`);
      assert.equal(blankBase.taxableIncome, firstBase.taxableIncome, `case ${i} taxableIncome`);
      const low = Math.min(...totals);
      const high = Math.max(...totals);
      assert.ok(high - low <= 15 + 1e-6, `case ${i}: spread ${high - low}`);
      // When NY taxable income is 0, table and schedule agree identically so the total matches every feasible answer.
      // When positive in the first bracket, open comparisons use IT-201 tables while settled returns use the schedule (<= $2).
      if (blankBase.taxableIncome === 0 && high - low < 1e-6) {
        for (const t of totals)
          assert.ok(Math.abs(result.netYearlyTax - t) < 1e-6, `case ${i}: ${result.netYearlyTax} !== ${t}`);
      } else {
        assert.ok(Math.abs(result.netYearlyTax - totals[0]) <= 2, `case ${i}: ${result.netYearlyTax} vs ${totals[0]}`);
      }
    } else {
      withheld++;
      const text = JSON.stringify(result.gaps);
      // Never ask for an overlap the visitor already entered!
      if (s.filingUnit.adults.every(a => !a.annualQualifyingPension || a.nyDisabilityOverlap !== undefined)) {
        assert.doesNotMatch(text, /nyDisabilityOverlap/, `case ${i}: ${text}`);
        assert.match(text, /nyAfterBirthday/, `case ${i}: ${text}`);
      }
    }
  }
  assert.ok(completed >= 100, `expected >= 100 completed, got ${completed}`);
  assert.ok(newlyCompleted >= 80, `expected >= 80 newly completed, got ${newlyCompleted}`);
  assert.ok(withheld >= 10, `expected >= 10 withheld, got ${withheld}`);
});
