import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { priceNyRetirement } from "../../../src/us/engine/household/ny-retirement.ts";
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

function priceHh(s: UsScenario) {
  return calculateHousehold(s, nyData).results[0].tax;
}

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
  const imm = household("US-NY", { status: "single", wages: [8000], adultAge: 59, entries: { monthlyQualifyingRent: 0 } });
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
  imm.filingUnit.adults[0].nyDisabilityOverlap = 121;
  assert.match(gapText(priceHh(imm)), /nyDisabilityOverlap/);

  const mat = household("US-NY", { status: "single", wages: [13500], adultAge: 59, entries: { monthlyQualifyingRent: 0 } });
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
  const matBlank = structuredClone(mat);
  delete matBlank.filingUnit.adults[0].nyDisabilityOverlap;
  const blankGaps = gapText(priceHh(matBlank));
  assert.match(blankGaps, /nyAfterBirthday/);
  assert.match(blankGaps, /nyDisabilityOverlap/);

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
  const phase = household("US-NY", { status: "single", wages: [14800], adultAge: 59, entries: { monthlyQualifyingRent: 0 } });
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

test("Both spouses with pensions: joint proration, IT-221-I Example 5, joint max, and main-matching limits", () => {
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

  // Out-of-scope spouse blank line 5: behave identically to main (withhold rather than guess through spouse line 5).
  const openSpouse = household("US-NY", {
    status: "married-filing-jointly",
    wages: [14760, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(openSpouse.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 200,
    nyDisabilityLine5: 200,
    nyDisabilityOverlap: 133,
    disabilityLine1h: 0,
  });
  Object.assign(openSpouse.filingUnit.adults[1], {
    age: 58,
    annualQualifyingPension: 100,
    nyPension: "ordinary",
    nyDisabilityPay: 100,
    disabilityLine1h: 0,
  });
  assert.match(gapText(priceHh(openSpouse)), /nyDisabilityOverlap/);
  assert.equal(priceFiled(openSpouse).base.status, "incomplete");

  // Open own line 5 with settled spouse line 5 uses joint maximum: round((200 + 100) * 200 / 1200) = $50.
  const jointMax = household("US-NY", {
    status: "married-filing-jointly",
    wages: [0, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(jointMax.filingUnit.adults[0], {
    annualQualifyingPension: 400,
    nyPension: "ordinary",
    nyDisabilityPay: 200,
    nyDisabilityOverlap: 100,
    disabilityLine1h: 0,
  });
  Object.assign(jointMax.filingUnit.adults[1], {
    age: 58,
    annualQualifyingPension: 1000,
    nyPension: "ordinary",
    nyDisabilityPay: 1000,
    nyDisabilityLine5: 100,
    disabilityLine1h: 0,
  });
  assert.match(gapText(priceHh(jointMax)), /nyDisabilityOverlap/);
  const jmFiled = priceFiled(jointMax);
  assert.equal(jmFiled.base.status, "incomplete");
  assert.deepEqual(
    jmFiled.base.gaps.map(g => g.path),
    ["nyDisabilityOverlap"],
  );
  jointMax.filingUnit.adults[0].nyDisabilityOverlap = 50;
  const jmOk = gapText(priceHh(jointMax));
  assert.match(jmOk, /nyDisabilityLine5/);
  assert.doesNotMatch(jmOk, /nyDisabilityOverlap/);

  // Open own line 5 with FAGI phaseout: FAGI $15,140 -> excess $140 -> maxSelf = $200 - $140 = $60.
  const ownPhase = household("US-NY", {
    status: "single",
    wages: [14900],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(ownPhase.filingUnit.adults[0], {
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 200,
    nyDisabilityOverlap: 60,
    disabilityLine1h: 0,
  });
  const opOk = gapText(priceHh(ownPhase));
  assert.match(opOk, /nyDisabilityLine5/);
  assert.doesNotMatch(opOk, /nyDisabilityOverlap/);
  ownPhase.filingUnit.adults[0].nyDisabilityOverlap = 61;
  assert.match(gapText(priceHh(ownPhase)), /nyDisabilityOverlap/);
});

test("Saved zero timing only suppresses overlap in partial year; full-year and table pricing match main", () => {
  // Editor flow: age 59 with saved nyAfterBirthday = 0, then edited to age 61 (zero survives).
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
    for (const home of ["US-NY", "US-TX"] as const) {
      assert.match(gapText(priceHh({ ...fullYear, home })), /nyDisabilityOverlap/);
    }
    const fBlank = priceFiled(fullYear);
    assert.equal(fBlank.base.status, "incomplete");
    assert.deepEqual(
      fBlank.base.gaps.map(g => g.path),
      ["nyDisabilityOverlap"],
    );
    assert.equal(fBlank.candidates.status, "incomplete");

    for (const [overlap, net, sub] of [
      [0, "710.86", 2700],
      [600, "741.62", 2100],
      [1200, "771.96", 1500],
    ] as const) {
      const entered = structuredClone(fullYear);
      entered.filingUnit.adults[0].nyDisabilityOverlap = overlap;
      const r = priceHh(entered);
      assert.equal(r.status, "complete");
      assert.equal(r.netYearlyTax.toFixed(2), net);
      const f = priceFiled(entered);
      assert.equal(f.base.status, "complete");
      assert.equal(f.base.value[0].subtractions, sub);
    }
  }

  // Table pricing stays independent of narrowed prompts: single 58 with blank overlap equals main ($6,582.90).
  const tableCase = household("US-NY", {
    status: "single",
    wages: [34001],
    adultAge: 58,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(tableCase.filingUnit.adults[0], {
    annualQualifyingPension: 1700,
    nyPension: "ordinary",
    nyDisabilityPay: 500,
    nyDisabilityLine5: 500,
    disabilityLine1h: 0,
  });
  const tableHh = priceHh(tableCase);
  assert.equal(tableHh.status, "complete");
  assert.equal(tableHh.netYearlyTax.toFixed(2), "6582.90");

  // Narrowed prompt guards: partial-year zero timing, under-59, and both zero-private guards suppress moot prompts.
  const basePair = () => {
    const p = household("US-NY", {
      status: "married-filing-jointly",
      wages: [25000, 0],
      adultAge: 59,
      entries: { monthlyQualifyingRent: 0 },
    });
    Object.assign(p.filingUnit.adults[1], {
      age: 59,
      annualQualifyingPension: 2000,
      nyPension: "ordinary",
      nyDisabilityPay: 0,
      nyDisabilityLine5: 0,
      disabilityLine1h: 0,
    });
    return p;
  };
  // 1) Partial-year saved zero timing suppresses nyDisabilityOverlap.
  const zeroPartial = basePair();
  Object.assign(zeroPartial.filingUnit.adults[0], {
    annualQualifyingPension: 1500,
    nyPension: "ordinary",
    nyDisabilityPay: 500,
    nyDisabilityLine5: 500,
    nyAfterBirthday: 0,
    disabilityLine1h: 0,
  });
  assert.doesNotMatch(gapText(priceHh(zeroPartial)), /nyDisabilityOverlap/);
  assert.deepEqual(
    priceFiled(zeroPartial).base.status === "incomplete" ? priceFiled(zeroPartial).base.gaps.map(g => g.path) : [],
    ["nyAfterBirthday"],
  );
  // 2) Under-59 suppresses nyDisabilityOverlap.
  const under59 = basePair();
  Object.assign(under59.filingUnit.adults[0], {
    age: 55,
    annualQualifyingPension: 240,
    nyPension: "ordinary",
    nyDisabilityPay: 120,
    nyDisabilityLine5: 120,
    disabilityLine1h: 0,
  });
  assert.doesNotMatch(gapText(priceHh(under59)), /nyDisabilityOverlap/);
  assert.deepEqual(
    priceFiled(under59).base.status === "incomplete" ? priceFiled(under59).base.gaps.map(g => g.path) : [],
    ["nyAfterBirthday"],
  );
  // 3) Zero privatePay suppresses nyDisabilityOverlap.
  const zeroPrivOverlap = basePair();
  Object.assign(zeroPrivOverlap.filingUnit.adults[0], {
    annualQualifyingPension: 500,
    nyPension: "ordinary",
    nyIneligiblePension: 500,
    nyDisabilityPay: 500,
    nyDisabilityLine5: 500,
    disabilityLine1h: 0,
  });
  assert.doesNotMatch(gapText(priceHh(zeroPrivOverlap)), /nyDisabilityOverlap/);
  assert.deepEqual(
    priceFiled(zeroPrivOverlap).base.status === "incomplete"
      ? priceFiled(zeroPrivOverlap).base.gaps.map(g => g.path)
      : [],
    ["nyAfterBirthday"],
  );
  // 4) Zero privatePay suppresses nyAfterBirthday when spouse has a material blank.
  const zeroPrivTiming = household("US-NY", {
    status: "married-filing-jointly",
    wages: [25000, 0],
    adultAge: 59,
    entries: { monthlyQualifyingRent: 0 },
  });
  Object.assign(zeroPrivTiming.filingUnit.adults[0], {
    annualQualifyingPension: 500,
    nyPension: "ordinary",
    nyIneligiblePension: 500,
    nyDisabilityPay: 0,
    nyDisabilityLine5: 0,
    disabilityLine1h: 0,
  });
  Object.assign(zeroPrivTiming.filingUnit.adults[1], {
    age: 62,
    annualQualifyingPension: 2000,
    disabilityLine1h: 0,
  });
  const gPrivTiming = gapText(priceHh(zeroPrivTiming));
  assert.match(gPrivTiming, /nyPension/);
  assert.doesNotMatch(gPrivTiming, /nyAfterBirthday/);
  const fPrivTiming = priceFiled(zeroPrivTiming);
  assert.equal(fPrivTiming.base.status, "incomplete");
  assert.deepEqual(
    fPrivTiming.base.gaps.map(g => g.path),
    ["nyPension"],
  );
});

test("Bounded timing caps interior pricings by table-step count: care household asks in 3 pricings", () => {
  function careScenario(pension: number) {
    const s = household("US-NY", {
      status: "head-of-household",
      wages: [7200],
      adultAge: 59,
      entries: { monthlyQualifyingRent: 0 },
    });
    s.filingUnit.dependents = [child(5)];
    s.filingUnit.dependentCare = {
      persons: [{ personId: s.filingUnit.dependents[0].id, ageAtCare: 5, netExpenses: 600 }],
    };
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: pension,
      nyPension: "ordinary",
      nyDisabilityPay: 200,
      nyDisabilityLine5: 200,
      nyDisabilityOverlap: 100,
      disabilityLine1h: 0,
    });
    return s;
  }

  // Verdict care household (pension 2000 -> 1,799 interior steps > maxNyInteriorSteps) asks nyAfterBirthday alone.
  const verdictCare = careScenario(2000);
  const careGaps = gapText(priceHh(verdictCare));
  assert.match(careGaps, /nyAfterBirthday/);
  assert.doesNotMatch(careGaps, /nyDisabilityOverlap/);
  const careFiled = priceFiled(verdictCare);
  assert.equal(careFiled.base.status, "incomplete");
  assert.deepEqual(
    careFiled.base.gaps.map(g => g.path),
    ["nyAfterBirthday"],
  );

  // Deterministic pricing-count guard on both household (priceNyRetirement) and filed (priceNortheast).
  function countHouseholdPricings(s: UsScenario) {
    const settled = structuredClone(s);
    settled.filingUnit.adults[0].nyAfterBirthday = 100;
    const baseOut = calculateHousehold(settled, nyData);
    assert.equal(baseOut.quantities.workers.status, "complete");
    const inputs = baseOut.results[0].inputs;
    let calls = 0;
    const res = priceNyRetirement(s, nyJurisdiction, year.federal, inputs, baseOut.quantities.workers.value, () => false, (v, j) => {
      calls++;
      const sub =
        j.nyTrialSubtraction ??
        (j.northeastPensionBound === "exempt" ? v.filingUnit.adults[0].annualQualifyingPension! : 200);
      const copy = structuredClone(baseOut.results[0]);
      assert.equal(copy.incomeTax.status, "complete");
      copy.incomeTax.value.stateReturn.bases[0] = {
        ...copy.incomeTax.value.stateReturn.bases[0],
        subtractions: sub,
      };
      return copy;
    });
    return { calls, res };
  }
  function countFiledPricings(s: UsScenario) {
    const req = filedReq(s);
    let calls = 0;
    const res = priceNortheast(
      nyJurisdiction,
      s.filingUnit,
      s.tenure,
      s.housingSubsidyStatus,
      req.jurisdictionInputs,
      j => {
        calls++;
        const sub =
          j.nyTrialSubtraction ??
          (j.northeastPensionBound === "exempt" ? s.filingUnit.adults[0].annualQualifyingPension! : 200);
        return {
          status: "complete",
          value: {
            base: {
              jurisdiction: "US-NY",
              filingStatus: s.filingUnit.filingStatus,
              adjustedGrossIncome: 7200 + s.filingUnit.adults[0].annualQualifyingPension!,
              subtractions: sub,
              deduction: 11200,
              taxableIncome: 0,
              returnLines: {},
            },
            total: 0,
          },
        };
      },
      v => v.total,
      undefined,
      59.5,
      65,
      v => v.base,
    );
    return { calls, res };
  }

  // At limit (span = maxNyInteriorSteps + 1 -> exactly maxNyInteriorSteps interior steps): completes in 3 + limit calls.
  const atLimit = careScenario(200 + maxNyInteriorSteps + 1);
  const hhAt = countHouseholdPricings(atLimit);
  assert.equal(hhAt.res?.status, "complete");
  assert.equal(hhAt.calls, 3 + maxNyInteriorSteps);
  const flAt = countFiledPricings(atLimit);
  assert.equal(flAt.res.status, "complete");
  assert.equal(flAt.calls, 3 + maxNyInteriorSteps);

  // One step above limit and verdict's 1,799-step care household: stop at 3 pricings and ask nyAfterBirthday.
  for (const s of [careScenario(200 + maxNyInteriorSteps + 2), verdictCare]) {
    const hhOver = countHouseholdPricings(s);
    assert.equal(hhOver.res?.status, "incomplete");
    assert.equal(hhOver.calls, 3);
    const flOver = countFiledPricings(s);
    assert.equal(flOver.res.status, "incomplete");
    assert.equal(flOver.calls, 3);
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
    const s = household("US-NY", {
      status: joint ? "married-filing-jointly" : "single",
      wages: joint ? [wages1, wages2] : [wages1],
      adultAge: 59,
      entries: { monthlyQualifyingRent: 0 },
    });
    s.filingUnit.adults.forEach((a, idx) => {
      if (idx === 0 && joint && !bothPensions) {
        a.age = 58;
        return;
      }
      a.age = extra ? int(57, 62) : next() < 0.7 ? 59 : 60;
      if (extra && a.age === 60 && next() < 0.5) a.januaryFirstBirthday = true;
      const pension = int(60, 1800);
      const exempt = next() < 0.25 ? int(0, Math.floor(pension / 4)) : 0;
      const remaining = pension - exempt;
      const ineligible = next() < 0.25 ? int(0, Math.floor(remaining / 3)) : 0;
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
        ...(extra && next() < 0.45 && { nyAfterBirthday: 0 }),
      });
    });

    const pre = it221Feasible(s.filingUnit.adults);
    s.filingUnit.adults.forEach((a, idx) => {
      if (!a.annualQualifyingPension) return;
      const { d, privatePay, partial, fullYear } = pre[idx];
      const eligibleCap = fullYear ? privatePay : partial ? (a.nyAfterBirthday ?? privatePay) : 0;
      const cap = Math.min(d, eligibleCap);
      const remaining = a.annualQualifyingPension - (a.nyExemptPension ?? 0);
      const floor = fullYear ? Math.max(0, d + privatePay - remaining) : 0;
      const mode = (i + idx) % 5;
      if (mode === 0) a.nyDisabilityOverlap = floor;
      else if (mode === 1) a.nyDisabilityOverlap = cap;
      else if (mode === 2) delete a.nyDisabilityOverlap;
      else a.nyDisabilityOverlap = int(floor, Math.max(floor, cap));
    });

    const bounds = it221Feasible(s.filingUnit.adults);
    const fullResult = calculateHousehold(s, nyData).results[0];
    const result = fullResult.tax;

    const picks = (idx: number) => {
      const a = s.filingUnit.adults[idx];
      if (!a.annualQualifyingPension) return [{ timing: undefined as number | undefined, overlap: undefined as number | undefined }];
      const { d, privatePay, partial, fullYear, min, max } = bounds[idx];
      const remaining = a.annualQualifyingPension - (a.nyExemptPension ?? 0);
      const timings = partial && a.nyAfterBirthday === undefined ? [...new Set([min, Math.floor((min + max) / 2), max])] : [a.nyAfterBirthday];
      const out: { timing: number | undefined; overlap: number | undefined }[] = [];
      for (const t of timings) {
        const elig = fullYear ? privatePay : partial ? (t ?? 0) : 0;
        const lo = Math.max(0, d + elig - remaining);
        const hi = Math.min(d, elig);
        const overlaps = a.nyDisabilityOverlap === undefined ? [...new Set([lo, Math.floor((lo + hi) / 2), hi])] : [a.nyDisabilityOverlap];
        for (const o of overlaps) out.push({ timing: t, overlap: o });
      }
      return out;
    };

    if (result.status === "complete") {
      completed++;
      const totals: number[] = [];
      for (const p0 of picks(0)) {
        for (const p1 of joint ? picks(1) : [{ timing: undefined, overlap: undefined }]) {
          const v = structuredClone(s);
          if (p0.timing !== undefined) v.filingUnit.adults[0].nyAfterBirthday = p0.timing;
          if (p0.overlap !== undefined) v.filingUnit.adults[0].nyDisabilityOverlap = p0.overlap;
          if (joint) {
            if (p1.timing !== undefined) v.filingUnit.adults[1].nyAfterBirthday = p1.timing;
            if (p1.overlap !== undefined) v.filingUnit.adults[1].nyDisabilityOverlap = p1.overlap;
          }
          const r = calculateHousehold(v, nyData).results[0].tax;
          if (r.status === "complete") totals.push(r.netYearlyTax);
        }
      }
      assert.ok(totals.length > 0, `case ${i}: no settled completions`);
      const spread = Math.max(...totals) - Math.min(...totals);
      assert.ok(spread <= 15 + 1e-6, `case ${i}: spread ${spread}`);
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
