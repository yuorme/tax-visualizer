import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { priceNyRetirement } from "../../../src/us/engine/household/ny-retirement.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { priceNortheast } from "../../../src/us/engine/state/northeast.ts";
import { maxNyInteriorSteps } from "../../../src/us/engine/state/ny-tables.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { wageEstimate } from "../../../src/us/ui/wages/estimate.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";

const nyData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NY") };
const nyJurisdiction = nyData.jurisdictions[0];
type AdultPatch = Partial<UsScenario["filingUnit"]["adults"][number]>;

function p(pen: number, l1?: number, l5?: number, ov?: number, extra?: AdultPatch): AdultPatch {
  return {
    annualQualifyingPension: pen,
    ...(l1 !== undefined && { nyDisabilityPay: l1 }),
    ...(l5 !== undefined && { nyDisabilityLine5: l5 }),
    ...(ov !== undefined && { nyDisabilityOverlap: ov }),
    ...extra,
  };
}

function ny(wages: number[], adults: AdultPatch[], status?: UsScenario["filingUnit"]["filingStatus"]) {
  const s = household("US-NY", {
    status: status ?? (wages.length > 1 ? "married-filing-jointly" : "single"),
    wages,
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  adults.forEach((patch, i) => {
    if (Object.keys(patch).length)
      Object.assign(s.filingUnit.adults[i], { nyPension: "ordinary", disabilityLine1h: 0, ...patch });
  });
  return s;
}

const priceHh = (s: UsScenario) => calculateHousehold(s, nyData).results[0].tax;

function filedReq(s: UsScenario) {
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
  return {
    ...x,
    filingUnit: s.filingUnit,
    workers: x.workers.map((w, i) => ({ ...w, workerId: s.filingUnit.adults[i].id })),
    federal: x.federal,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    elections: { ...x.elections, state: "standard" as const },
  };
}

function priceFiled(s: UsScenario) {
  const req = filedReq(s);
  return {
    base: calculateStateBase(req, { federalData: year.federal }),
    candidates: stateBaseCandidates(req, { federalData: year.federal }),
  };
}

function editViaPage(s: UsScenario, steps: [Topic, Record<string, string>][]) {
  const view = viewSchema.parse({ advanced: [...topicNames] });
  for (const [topic, entries] of steps) {
    const est = topicEstimate({ scenario: wholeDollarScenario(s), destination: view.destination }, nyData);
    const fields = fieldsFor(topic, s, view, est);
    for (const key of Object.keys(entries))
      assert.ok(
        fields.some(f => f.id === key),
        `${topic}/${key}`,
      );
    applyTopicPending(topic, s, view, new Map(Object.entries(entries)));
  }
  return parseScenario(wholeDollarScenario(s));
}

function buildIssueViaPageInputs() {
  const s: UsScenario = structuredClone(changeHome(defaultUsScenario(), "US-NY"));
  s.filingUnit.filingStatus = "married-filing-jointly";
  const [baseAdult] = s.filingUnit.adults;
  s.filingUnit.adults = [
    { ...baseAdult, id: "adult-1", age: 58, grossAnnualWages: 12600 },
    { ...baseAdult, id: "adult-2", age: 59, grossAnnualWages: 0 },
  ];
  s.filingUnit.dependents = [];
  return editViaPage(s, [
    ["Household", { "premium-1": "0", "premium-2": "0", annualTaxableSpending: "0" }],
    ["Home", { tenure: "renter" }],
    ["Home", { monthlyQualifyingRent: "0" }],
    ["Driving", { annualMiles: "0" }],
    ["Retirement", { "annualQualifyingPension-2": "240" }],
    ["Retirement", { "nyPension-2": "ordinary" }],
    ["Retirement", { "nyDisabilityPay-2": "120", "nyDisabilityLine5-2": "120", "disabilityLine1h-2": "0" }],
    ["Retirement", { "nyDisabilityOverlap-2": "60" }],
  ]);
}

function gapText(result: ReturnType<typeof priceHh>) {
  assert.equal(result.status, "incomplete");
  return JSON.stringify(result.gaps);
}

function filedPaths(s: UsScenario) {
  const f = priceFiled(s).base;
  assert.equal(f.status, "incomplete");
  return f.gaps.map(g => g.path);
}

function assertComplete(s: UsScenario, net: string) {
  const hh = priceHh(s);
  assert.equal(hh.status, "complete");
  assert.equal(hh.netYearlyTax.toFixed(2), net);
  return priceFiled(s);
}

test("Issue #1198 household publishes $136.64 through page inputs, household and filed paths", () => {
  const s = buildIssueViaPageInputs();
  const page = wageEstimate(s, nyData).tax;
  assert.ok(page && page.status === "complete");
  assert.equal(page.netYearlyTax.toFixed(2), "136.64");

  const filed = assertComplete(s, "136.64");
  assert.equal(filed.base.status, "complete");
  assert.equal(filed.base.value[0].subtractions, 120);
  assert.equal(filed.base.value[0].taxableIncome, 0);
  assert.equal(filed.candidates.status, "complete");

  for (const timing of [60, 100, 120, 180]) {
    const entered = structuredClone(s);
    entered.filingUnit.adults[1].nyAfterBirthday = timing;
    assertComplete(entered, "136.64");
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
  for (const overlap of [0, 120, undefined]) {
    const s = structuredClone(base);
    if (overlap === undefined) delete s.filingUnit.adults[1].nyDisabilityOverlap;
    else s.filingUnit.adults[1].nyDisabilityOverlap = overlap;
    const f = assertComplete(s, "136.64");
    assert.equal(f.base.status, "complete");
    assert.equal(f.candidates.status, "complete");
  }
  const beyond = structuredClone(base);
  beyond.filingUnit.adults[1].nyDisabilityOverlap = 121;
  assert.match(gapText(priceHh(beyond)), /nyDisabilityOverlap/);
  const fb = priceFiled(beyond);
  assert.deepEqual(fb.base.status === "incomplete" ? fb.base.gaps.map(g => g.path) : [], ["nyDisabilityOverlap"]);
  assert.deepEqual(fb.candidates.status === "incomplete" ? fb.candidates.gaps.map(g => g.path) : [], [
    "nyDisabilityOverlap",
  ]);
});

test("One adult: immaterial publishes, material asks timing alone, smaller line and phaseout boundaries", () => {
  for (const ov of [0, 60, 120, undefined])
    assert.equal(assertComplete(ny([8000], [p(240, 120, 120, ov)]), "-168.37").base.status, "complete");
  assert.match(gapText(priceHh(ny([8000], [p(240, 120, 120, 121)]))), /nyDisabilityOverlap/);

  for (const ov of [0, 200, 500]) {
    const s = ny([13500], [p(1500, 500, 500, ov)]);
    const g = gapText(priceHh(s));
    assert.match(g, /nyAfterBirthday/);
    assert.doesNotMatch(g, /nyDisabilityOverlap/);
    assert.deepEqual(filedPaths(s), ["nyAfterBirthday"]);
  }
  const blankGaps = gapText(priceHh(ny([13500], [p(1500, 500, 500)])));
  assert.match(blankGaps, /nyAfterBirthday/);
  assert.match(blankGaps, /nyDisabilityOverlap/);
  assert.match(gapText(priceHh(ny([13500], [p(1500, 500, 500, 501)]))), /nyDisabilityOverlap/);

  // Smaller line is privatePay = $400 (< D = $500): overlap 400 forces T = 400 ($945.13); 401 fails.
  const priv = ny([13500], [p(1500, 500, 500, 400, { nyIneligiblePension: 1100 })]);
  assert.equal(assertComplete(priv, "945.13").base.status, "complete");
  priv.filingUnit.adults[0].nyDisabilityOverlap = 401;
  assert.throws(() => priceHh(priv), /Check disability pay and IT-221 line 5 against the nonexempt pension/);
  assert.deepEqual(filedPaths(priv), ["nyDisabilityOverlap"]);

  // FAGI phaseout reduces IT-221 line 11 to $100 (< line 5 = $200 < line 1 = $250).
  const phase = ny([14800], [p(300, 250, 200, 100)]);
  assert.equal(assertComplete(phase, "1086.68").base.status, "complete");
  phase.filingUnit.adults[0].nyDisabilityOverlap = 101;
  assert.match(gapText(priceHh(phase)), /nyDisabilityOverlap/);
  assert.equal(priceFiled(phase).base.status, "incomplete");
});

test("Both spouses with pensions: joint proration, IT-221-I Example 5, joint max, and main-matching limits", () => {
  for (const [o1, o2] of [
    [200, 100],
    [0, 0],
    [420, 280],
    [undefined, undefined],
  ] as const) {
    const s = ny([13000, 0], [p(1200, 600, 500, o1), p(1000, 400, 400, o2)]);
    assert.equal(assertComplete(s, "168.97").base.status, "complete");
  }
  for (const [o1, o2] of [
    [421, 100],
    [200, 281],
  ] as const) {
    const s = ny([13000, 0], [p(1200, 600, 500, o1), p(1000, 400, 400, o2)]);
    assert.match(gapText(priceHh(s)), /nyDisabilityOverlap/);
    assert.equal(priceFiled(s).base.status, "incomplete");
  }

  // IT-221-I Example 5: prorated line 11 ($5,520) exceeds Earner 1's own line 5 ($5,200).
  const ex5 = ny([4000, 0], [p(6000, 6000, 5200, 5520), p(4000, 4000, 4000, 3680)]);
  assert.equal(assertComplete(ex5, "-74.85").base.status, "complete");
  ex5.filingUnit.adults[0].nyDisabilityOverlap = 5521;
  assert.match(gapText(priceHh(ex5)), /nyDisabilityOverlap/);

  // Out-of-scope spouse blank line 5: behave identically to main (withhold rather than guess through spouse line 5).
  const openSpouse = ny([14760, 0], [p(240, 200, 200, 133), p(100, 100, undefined, undefined, { age: 58 })]);
  assert.match(gapText(priceHh(openSpouse)), /nyDisabilityOverlap/);
  assert.equal(priceFiled(openSpouse).base.status, "incomplete");
  const openSpouseLow = ny([4760, 0], [p(240, 200, 200, 50), p(100, 100, undefined, undefined, { age: 58 })]);
  assert.match(gapText(priceHh(openSpouseLow)), /nyDisabilityOverlap/);

  // Open own line 5 with settled spouse line 5 uses joint maximum: round((200 + 100) * 200 / 1200) = $50.
  const jointMax = ny([0, 0], [p(400, 200, undefined, 100), p(1000, 1000, 100, undefined, { age: 58 })]);
  assert.match(gapText(priceHh(jointMax)), /nyDisabilityOverlap/);
  assert.deepEqual(filedPaths(jointMax), ["nyDisabilityOverlap"]);
  jointMax.filingUnit.adults[0].nyDisabilityOverlap = 50;
  const jmOk = gapText(priceHh(jointMax));
  assert.match(jmOk, /nyDisabilityLine5/);
  assert.doesNotMatch(jmOk, /nyDisabilityOverlap/);

  // Open own line 5 with FAGI phaseout: FAGI $15,140 -> excess $140 -> maxSelf = $200 - $140 = $60.
  const ownPhase = ny([14900], [p(240, 200, undefined, 60)]);
  const opOk = gapText(priceHh(ownPhase));
  assert.match(opOk, /nyDisabilityLine5/);
  assert.doesNotMatch(opOk, /nyDisabilityOverlap/);
  ownPhase.filingUnit.adults[0].nyDisabilityOverlap = 61;
  assert.match(gapText(priceHh(ownPhase)), /nyDisabilityOverlap/);
});

test("Saved zero timing only suppresses overlap in partial year; full-year and table pricing match main", () => {
  const s: UsScenario = structuredClone(changeHome(defaultUsScenario(), "US-NY"));
  s.filingUnit.filingStatus = "single";
  s.filingUnit.adults = [{ ...s.filingUnit.adults[0], id: "adult-1", age: 59, grossAnnualWages: 12000 }];
  s.filingUnit.dependents = [];
  const saved = editViaPage(s, [
    ["Household", { "premium-1": "0", annualTaxableSpending: "0" }],
    ["Home", { tenure: "renter" }],
    ["Home", { monthlyQualifyingRent: "0" }],
    ["Driving", { annualMiles: "0" }],
    ["Retirement", { "annualQualifyingPension-1": "3000" }],
    ["Retirement", { "nyPension-1": "ordinary" }],
    [
      "Retirement",
      {
        "nyIneligiblePension-1": "1500",
        "nyDisabilityPay-1": "1200",
        "nyDisabilityLine5-1": "1200",
        "disabilityLine1h-1": "0",
        "nyAfterBirthday-1": "0",
      },
    ],
  ]);
  const age61 = structuredClone(saved);
  age61.filingUnit.adults[0].age = 61;
  assert.equal(age61.filingUnit.adults[0].nyAfterBirthday, 0);

  const jan1Age60 = structuredClone(saved);
  jan1Age60.filingUnit.adults[0].age = 60;
  jan1Age60.filingUnit.adults[0].januaryFirstBirthday = true;

  for (const fullYear of [age61, jan1Age60]) {
    for (const home of ["US-NY", "US-TX"] as const)
      assert.match(gapText(priceHh({ ...fullYear, home })), /nyDisabilityOverlap/);
    assert.deepEqual(filedPaths(fullYear), ["nyDisabilityOverlap"]);
    assert.equal(priceFiled(fullYear).candidates.status, "incomplete");
    for (const [overlap, net, sub] of [
      [0, "710.86", 2700],
      [600, "741.62", 2100],
      [1200, "771.96", 1500],
    ] as const) {
      const entered = structuredClone(fullYear);
      entered.filingUnit.adults[0].nyDisabilityOverlap = overlap;
      const f = assertComplete(entered, net);
      assert.equal(f.base.status, "complete");
      assert.equal(f.base.value[0].subtractions, sub);
    }
  }

  // Table pricing stays independent of narrowed prompts: single 58 with blank overlap equals main ($6,582.90).
  assertComplete(ny([34001], [p(1700, 500, 500, undefined, { age: 58 })]), "6582.90");

  // Narrowed prompt guards: partial-year zero timing, under-59, and both zero-private guards suppress moot prompts.
  const openTimingSpouse = p(2000, 0, 0);
  for (const first of [
    p(1500, 500, 500, undefined, { nyAfterBirthday: 0 }),
    p(240, 120, 120, undefined, { age: 55 }),
    p(500, 500, 500, undefined, { nyIneligiblePension: 500 }),
  ]) {
    const pair = ny([25000, 0], [first, openTimingSpouse]);
    assert.doesNotMatch(gapText(priceHh(pair)), /nyDisabilityOverlap/);
    assert.deepEqual(filedPaths(pair), ["nyAfterBirthday"]);
  }
  const zeroPrivTiming = ny(
    [25000, 0],
    [
      p(500, 0, 0, undefined, { nyIneligiblePension: 500 }),
      p(2000, undefined, undefined, undefined, { age: 62, nyPension: undefined }),
    ],
  );
  const gPrivTiming = gapText(priceHh(zeroPrivTiming));
  assert.match(gPrivTiming, /nyPension/);
  assert.doesNotMatch(gPrivTiming, /nyAfterBirthday/);
  assert.deepEqual(filedPaths(zeroPrivTiming), ["nyPension"]);
});

test("Bounded timing caps interior pricings by table-step count: care household asks in 3 pricings", () => {
  function careScenario(pension: number) {
    const s = ny([7200], [p(pension, 200, 200, 100)], "head-of-household");
    s.filingUnit.dependents = [child(5)];
    s.filingUnit.dependentCare = {
      persons: [{ personId: s.filingUnit.dependents[0].id, ageAtCare: 5, netExpenses: 600 }],
    };
    return s;
  }

  const verdictCare = careScenario(2000);
  const careGaps = gapText(priceHh(verdictCare));
  assert.match(careGaps, /nyAfterBirthday/);
  assert.doesNotMatch(careGaps, /nyDisabilityOverlap/);
  assert.deepEqual(filedPaths(verdictCare), ["nyAfterBirthday"]);

  function countPricings(s: UsScenario) {
    const settled = structuredClone(s);
    settled.filingUnit.adults[0].nyAfterBirthday = 100;
    const baseOut = calculateHousehold(settled, nyData);
    assert.equal(baseOut.quantities.workers.status, "complete");
    assert.equal(baseOut.results[0].incomeTax.status, "complete");
    const templateBase = baseOut.results[0].incomeTax.value.stateReturn.bases[0];
    const pension = s.filingUnit.adults[0].annualQualifyingPension ?? 0;
    const subFor = (j: { nyTrialSubtraction?: number; northeastPensionBound?: string }) =>
      j.nyTrialSubtraction ?? (j.northeastPensionBound === "exempt" ? pension : 200);
    let hhCalls = 0;
    const hhRes = priceNyRetirement(
      s,
      nyJurisdiction,
      year.federal,
      baseOut.results[0].inputs,
      baseOut.quantities.workers.value,
      () => false,
      (_v, j) => {
        hhCalls++;
        const copy = structuredClone(baseOut.results[0]);
        assert.equal(copy.incomeTax.status, "complete");
        copy.incomeTax.value.stateReturn = {
          ...copy.incomeTax.value.stateReturn,
          bases: [{ ...templateBase, subtractions: subFor(j) }],
        };
        return copy;
      },
    );
    const req = filedReq(s);
    let flCalls = 0;
    const flRes = priceNortheast(
      nyJurisdiction,
      s.filingUnit,
      s.tenure,
      s.housingSubsidyStatus,
      req.jurisdictionInputs,
      j => {
        flCalls++;
        const sub = subFor(j);
        const base = {
          ...templateBase,
          adjustedGrossIncome: 7200 + pension - sub,
          subtractions: sub,
          taxableIncome: 0,
        };
        return { status: "complete", value: { base, total: 0 } };
      },
      v => v.total,
      undefined,
      59.5,
      65,
      v => v.base,
    );
    return [
      [hhRes?.status, hhCalls],
      [flRes.status, flCalls],
    ];
  }

  assert.deepEqual(countPricings(careScenario(200 + maxNyInteriorSteps + 1)), [
    ["complete", 3 + maxNyInteriorSteps],
    ["complete", 3 + maxNyInteriorSteps],
  ]);
  for (const s of [careScenario(200 + maxNyInteriorSteps + 2), verdictCare]) {
    assert.deepEqual(countPricings(s), [
      ["incomplete", 3],
      ["incomplete", 3],
    ]);
  }
});

// Independent Form IT-221 line 11 and feasible timing interval calculation (no engine imports).
function it221Feasible(adults: UsScenario["filingUnit"]["adults"]) {
  const fagi = adults.reduce((sum, a) => sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0), 0);
  const excess = Math.max(0, Math.round(fagi) - 15000);
  const pay = adults.map(a =>
    a.age < 65 && a.nyDisabilityLine5
      ? (a.nyDisabilityPay ?? (a.annualQualifyingPension ?? 0) - (a.nyExemptPension ?? 0))
      : 0,
  );
  const totalPay = pay.reduce((a, b) => a + b, 0);
  const allowed = Math.max(
    0,
    adults.reduce((s, a) => s + (a.age < 65 ? Math.round(a.nyDisabilityLine5 ?? 0) : 0), 0) - excess,
  );
  return adults.map((a, i) => {
    const remaining = (a.annualQualifyingPension ?? 0) - (a.nyExemptPension ?? 0);
    const privatePay = remaining - (a.nyIneligiblePension ?? 0);
    const d = totalPay ? Math.round((allowed * pay[i]) / totalPay) : 0;
    const o = a.nyDisabilityOverlap;
    const fullYear = a.age > 60 || (a.age === 60 && a.januaryFirstBirthday);
    const partial = !fullYear && a.age >= 59;
    const min = !partial ? (fullYear ? privatePay : 0) : (a.nyAfterBirthday ?? o ?? 0);
    const max = !partial
      ? fullYear
        ? privatePay
        : 0
      : (a.nyAfterBirthday ?? (o === undefined ? privatePay : Math.min(privatePay, remaining - d + o)));
    return { d, privatePay, partial, fullYear, min, max };
  });
}

test("440 random NY households (240 original + 200 ages 57–62 with saved zeros): every completed total matches feasible answers within $15", () => {
  let state = 20261198;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));

  let completed = 0;
  let withheld = 0;
  for (let i = 0; i < 440; i++) {
    const extra = i >= 240;
    const joint = i % 3 !== 0;
    const bothPensions = joint && i % 2 === 0;
    const wages1 = int(0, extra ? 22000 : 17500);
    const wages2 = joint ? int(0, 4000) : 0;
    const s = ny(joint ? [wages1, wages2] : [wages1], []);
    s.filingUnit.adults.forEach((a, idx) => {
      if (idx === 0 && joint && !bothPensions) {
        a.age = 58;
        return;
      }
      const age = extra ? int(57, 62) : next() < 0.7 ? 59 : 60;
      const pen = int(60, 1800);
      const exempt = next() < 0.25 ? int(0, Math.floor(pen / 4)) : 0;
      const rem = pen - exempt;
      const inel = next() < 0.25 ? int(0, Math.floor(rem / 3)) : 0;
      const l1 = int(1, rem);
      Object.assign(a, {
        age,
        ...(extra && age === 60 && next() < 0.5 && { januaryFirstBirthday: true }),
        nyPension: "ordinary",
        disabilityLine1h: 0,
        ...p(pen, l1, int(1, l1)),
        ...(exempt && { nyExemptPension: exempt }),
        ...(inel && { nyIneligiblePension: inel }),
        ...(extra && next() < 0.45 && { nyAfterBirthday: 0 }),
      });
    });

    const pre = it221Feasible(s.filingUnit.adults);
    s.filingUnit.adults.forEach((a, idx) => {
      if (!a.annualQualifyingPension) return;
      const { d, privatePay, partial, fullYear } = pre[idx];
      const cap = Math.min(d, fullYear ? privatePay : partial ? (a.nyAfterBirthday ?? privatePay) : 0);
      const floor = fullYear ? Math.max(0, d + privatePay - (a.annualQualifyingPension - (a.nyExemptPension ?? 0))) : 0;
      const mode = (i + idx) % 5;
      if (mode === 2) delete a.nyDisabilityOverlap;
      else a.nyDisabilityOverlap = mode === 0 ? floor : mode === 1 ? cap : int(floor, Math.max(floor, cap));
    });

    const bounds = it221Feasible(s.filingUnit.adults);
    const result = priceHh(s);
    const picks = (idx: number) => {
      const a = s.filingUnit.adults[idx];
      if (!a.annualQualifyingPension) return [[undefined, undefined] as const];
      const { d, privatePay, partial, fullYear, min, max } = bounds[idx];
      const rem = a.annualQualifyingPension - (a.nyExemptPension ?? 0);
      const timings =
        partial && a.nyAfterBirthday === undefined
          ? [...new Set([min, Math.floor((min + max) / 2), max])]
          : [a.nyAfterBirthday];
      return timings.flatMap(t => {
        const elig = fullYear ? privatePay : partial ? (t ?? 0) : 0;
        const lo = Math.max(0, d + elig - rem);
        const hi = Math.min(d, elig);
        const ovs =
          a.nyDisabilityOverlap === undefined
            ? [...new Set([lo, Math.floor((lo + hi) / 2), hi])]
            : [a.nyDisabilityOverlap];
        return ovs.map(o => [t, o] as const);
      });
    };

    if (result.status === "complete") {
      completed++;
      const totals: number[] = [];
      for (const [t0, o0] of picks(0)) {
        for (const [t1, o1] of joint ? picks(1) : [[undefined, undefined] as const]) {
          const v = structuredClone(s);
          if (t0 !== undefined) v.filingUnit.adults[0].nyAfterBirthday = t0;
          if (o0 !== undefined) v.filingUnit.adults[0].nyDisabilityOverlap = o0;
          if (joint) {
            if (t1 !== undefined) v.filingUnit.adults[1].nyAfterBirthday = t1;
            if (o1 !== undefined) v.filingUnit.adults[1].nyDisabilityOverlap = o1;
          }
          const r = priceHh(v);
          if (r.status === "complete") totals.push(r.netYearlyTax);
        }
      }
      assert.ok(totals.length > 0, `case ${i}: no settled completions`);
      assert.ok(Math.max(...totals) - Math.min(...totals) <= 15 + 1e-6, `case ${i}`);
      for (const t of totals)
        assert.ok(Math.abs(result.netYearlyTax - t) <= 15 + 1e-6, `case ${i}: ${result.netYearlyTax} vs ${t}`);
    } else {
      withheld++;
      const text = JSON.stringify(result.gaps);
      if (s.filingUnit.adults.every(a => !a.annualQualifyingPension || a.nyDisabilityOverlap !== undefined))
        assert.doesNotMatch(text, /nyDisabilityOverlap/, `case ${i}: ${text}`);
    }
  }
  assert.ok(completed >= 200, `expected >= 200 completed, got ${completed}`);
  assert.ok(withheld >= 40, `expected >= 40 withheld, got ${withheld}`);
});
