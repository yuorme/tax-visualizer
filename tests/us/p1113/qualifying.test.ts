import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MAX_SCENARIO_HASH_LENGTH } from "../../../src/ui/country/fragment.ts";
import {
  defaultUsScenario,
  readUsDraft,
  restoreUsScenario,
  usScenarioHash,
} from "../../../src/ui/country/us-scenario.ts";
import { readCountryScenario } from "../../../src/ui/scenario-url.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child } from "../p5/helpers.ts";
import { input as midwestInput } from "../p6c-mw/helpers.ts";
import { complete, input as northeastInput } from "../p6c-ne/helpers.ts";

interface Golden {
  id: string;
  state: "US-ME" | "US-IL";
  why: string;
  status: "single" | "joint";
  age: number;
  kids: number;
  wages: number;
  bill: number;
  qualifying: number | null;
  deferral?: number;
  veteran?: boolean;
  // State tax before credits, the applied property credit and the signed annual total, all worked in p1113.md.
  stateTax: number;
  credit: number;
  total: number;
}
const cases: Golden[] = JSON.parse(readFileSync(new URL("golden.json", import.meta.url), "utf8"));
const data = loadYear(2026);
const calculateFiled = createStateCreditCalculator({ federalData: data.federal });

test("every existing launch link and device save still loads", () => {
  const { profiles } = loadProfiles(2026);
  let count = 0;
  for (const { jurisdiction } of data.jurisdictions)
    for (const profile of profiles)
      for (const tenure of profile.tenures) {
        const s = profileScenario(profile, tenure, jurisdiction, jurisdiction, data.nhDp8Towns);
        const saved = JSON.parse(JSON.stringify(s));
        assert.deepEqual(restoreUsScenario(saved), saved);
        assert.deepEqual(
          readCountryScenario(usScenarioHash(s), () => null, readUsDraft),
          { country: "US", state: saved },
        );
        count++;
      }
  assert.equal(count, 1530);
});

for (const [state, bill, share, region] of [
  ["US-ME", "meComparisonPropertyBill", "meEligiblePropertyTax", "northeast"],
  ["US-IL", "ilComparisonPropertyBill", "ilEligiblePropertyTax", "midwest"],
] as const) {
  test(`${state} restores qualifying payments only with their own bill (#1113)`, () => {
    const s = changeHome(defaultUsScenario(), "US-NV");
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 3300 };
    s.filingUnit[share] = 2300;
    assert.equal(parseScenario(s).filingUnit[share], undefined);
    s[bill] = 3300;
    const moved = changeHome(s, "US-TX");
    assert.equal(moved[bill], 3300);
    assert.equal(moved.filingUnit[share], 2300);
    const home = changeHome(moved, state);
    assert.equal(home[bill], undefined);
    assert.equal(home.filingUnit[share], undefined);
    home.homeOverrides = { home: state, year: home.year, annualPropertyBill: 3300 };
    home.filingUnit[share] = 2300;
    assert.equal(changeHome(home, "US-NV").filingUnit[share], undefined);
    const orphan = changeHome(defaultUsScenario(), state);
    orphan.filingUnit[share] = 0;
    const billOnly = { ...changeHome(defaultUsScenario(), "US-NV"), [bill]: 0 };
    const bothZero = { ...billOnly, filingUnit: { ...billOnly.filingUnit, [share]: 0 } };
    for (const input of [home, s, orphan, billOnly, bothZero]) {
      const saved = input === orphan ? changeHome(defaultUsScenario(), state) : input;
      assert.deepEqual(restoreUsScenario(input), saved);
      const hash = usScenarioHash(input);
      assert.deepEqual(readUsDraft(new URLSearchParams(hash.slice(1))), saved);
      assert.deepEqual(
        readCountryScenario(hash, () => null, readUsDraft),
        { country: "US", state: saved },
      );
    }
    for (const bad of [
      { ...s, [bill]: -1 },
      { ...s, [bill]: "0" },
      { ...s, filingUnit: { ...s.filingUnit, [share]: -1 } },
      { ...home, [bill]: 1 },
    ]) {
      assert.throws(() => restoreUsScenario(bad));
      const hash = usScenarioHash(bad);
      assert.equal(readUsDraft(new URLSearchParams(hash.slice(1))), null);
      assert.deepEqual(
        readCountryScenario(hash, () => ({}), readUsDraft),
        { country: "CA", state: {} },
      );
    }
    for (const scenario of [home, s]) {
      for (const view of [{ region }, { destination: state }]) {
        const ids = fieldsFor("Home", scenario, viewSchema.parse(view)).map(field => field.id);
        assert.ok(ids.includes(share));
        assert.equal(ids.includes(bill), scenario === s);
      }
    }
    assert.throws(() => parseScenario({ ...s, [bill]: -1 }));
    assert.throws(() => parseScenario({ ...home, [bill]: 3300 }));
    assert.throws(() => parseScenario({ ...moved, tenure: "renter" }));
    assert.throws(() => parseScenario({ ...s, filingUnit: { ...s.filingUnit, [share]: -1 } }));
  });
}

test("the link size limit still includes both payments", () => {
  const s = defaultUsScenario();
  s.meComparisonPropertyBill = 3300.25;
  s.ilComparisonPropertyBill = 1200.75;
  s.filingUnit.meEligiblePropertyTax = 2300;
  s.filingUnit.ilEligiblePropertyTax = 0;
  const adult = s.filingUnit.adults[0];
  adult.id += "x".repeat(MAX_SCENARIO_HASH_LENGTH - usScenarioHash(s).length);
  assert.deepEqual(restoreUsScenario(s), s);
  adult.id += "x";
  assert.throws(() => restoreUsScenario(s), RangeError);
});

test("only a personal Maine comparison bill replaces the launch veteran default", () => {
  const s = changeHome(defaultUsScenario(), "US-NV");
  s.seniorResidence = "launch-2026";
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  Object.assign(s.filingUnit.adults[0], { age: 70, grossAnnualWages: 40000, annualHealthPremium: 0 });
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-NV" || j.jurisdiction === "US-ME");
  const maine = (scenario = s) => {
    const row = calculateHousehold(scenario, { ...data, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
    assert.ok(row);
    return row;
  };
  const original = maine();
  assert.equal(original.inputs.northeastLaunchClaims, true);
  s.meComparisonPropertyBill = 1615;
  assert.equal(maine().tax.netYearlyTax, 7500);
  s.meComparisonPropertyBill = 1616;
  assert.match(JSON.stringify(maine().tax), /meDisabledVeteran/);
  s.meComparisonPropertyBill = 0;
  s.filingUnit.meDeferredTax = 2400;
  assert.match(JSON.stringify(maine().tax), /meDisabledVeteran/);
  const home = changeHome(s, "US-ME");
  home.homeOverrides = { home: home.home, year: home.year, annualPropertyBill: 0 };
  home.filingUnit.meDeferredTax = 2400;
  assert.equal(maine(home).inputs.northeastLaunchClaims, true);
  assert.equal(maine(home).tax.netYearlyTax, 5100);
  delete s.meComparisonPropertyBill;
  delete s.filingUnit.meDeferredTax;
  assert.deepEqual(maine().tax, original.tax);
});

// Standalone filed lines can retain a qualifying amount even when the cash bill is unknown.
// A null credit means the possible net taxes differ by more than $15 (see p1113.md).
for (const [state, qualifying, deferred, veteran, tax, credit] of [
  ["US-ME", 0, 2400, false, 983, 800],
  ["US-ME", 0, 2400, true, 983, 1600],
  ["US-ME", 0, 2400, undefined, 983, null],
  ["US-ME", 1615, 0, false, 983, 0],
  ["US-ME", 1616, 0, false, 983, null],
  ["US-ME", 7, 2400, true, 983, 1600],
  ["US-ME", 8, 2400, true, 983, null],
  ["US-ME", 5, 1605, undefined, 983, 5],
  ["US-ME", 6, 1605, undefined, 983, null],
  ["US-ME", undefined, 3600, false, 983, 2000],
  ["US-ME", undefined, 3985, true, 983, 3985],
  ["US-ME", undefined, 3984, true, 983, null],
  ["US-IL", 0, 0, false, 1786, 0],
  ["US-IL", 309, 0, false, 1786, 0],
  ["US-IL", 310, 0, false, 1786, null],
  ["US-IL", undefined, 0, false, 15, 0],
  ["US-IL", undefined, 0, false, 16, null],
] as const) {
  test(`${state} missing bill, eligible ${qualifying}, deferral ${deferred}, veteran ${veteran}, liability ${tax}`, () => {
    const me = state === "US-ME";
    const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === state);
    assert.ok(jurisdiction);
    const filed = (me ? northeastInput : midwestInput)({
      id: "missing-bill",
      jurisdiction: state,
      income: 40000,
      adultAge: 70,
      tax,
      expected: {},
      net: 0,
    });
    filed.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "Unknown bill" };
    const result = calculateFiled({
      ...filed,
      data: jurisdiction,
      filingUnit: {
        ...filed.filingUnit,
        ...(me
          ? { meEligiblePropertyTax: qualifying, meDeferredTax: deferred, meDisabledVeteran: veteran }
          : { ilEligiblePropertyTax: qualifying }),
      },
    });
    if (credit === null) {
      assert.equal(result.status, "incomplete");
      const paths = result.gaps.map(gap => gap.path);
      assert.equal(paths.includes("jurisdictionInputs.annualOwnerTax"), qualifying !== 0);
      if (veteran === undefined) assert.ok(paths.includes("meDisabledVeteran"));
      return;
    }
    const value = complete(result);
    assert.equal(
      value.returnLines[me ? "credit:me-property-fairness:applied" : "credit:il-property-credit:applied"],
      credit,
    );
    assert.equal(value.netIncomeTax, tax - credit);
  });
}

// $35 federal gives $9 regular or $18 Star 5. At $50,000 income the first
// $2,000 earns no PTFC. Each dollar above that adds $1 of uncertainty from
// either missing cash (filed) or the veteran multiplier (known household bill).
for (const extra of [5, 6, 7, 15]) {
  const eligible = 2000 + extra;
  function owner(home: "US-ME" | "US-NV") {
    const s = changeHome(defaultUsScenario(), home);
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    if (home === "US-ME") s.homeOverrides = { home, year: s.year, annualPropertyBill: 3300 };
    else s.meComparisonPropertyBill = 3300;
    const unit = s.filingUnit;
    unit.filingStatus = "head-of-household";
    Object.assign(unit.adults[0], {
      id: "adult-0",
      age: 35,
      grossAnnualWages: 50000,
      annualHealthPremium: 0,
      traditional401kAnnual: 0,
    });
    unit.dependents = [child("child-0", { age: 5 })];
    unit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 100 }] };
    unit.meEligiblePropertyTax = eligible;
    return s;
  }
  function maine(s: ReturnType<typeof owner>) {
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === "US-ME");
    const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
    assert.ok(row);
    return row;
  }

  test(`Maine filed cash and care span $${extra + 9} together`, () => {
    const s = owner("US-ME");
    s.filingUnit.meDisabledVeteran = false;
    const row = maine(s);
    const income = complete(row.incomeTax);
    assert.equal(income.federal.additionalLines.dependentCareCredit, 35);
    const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === "US-ME");
    assert.ok(jurisdiction);
    const filed = northeastInput({
      id: "cash-care",
      jurisdiction: "US-ME",
      status: "head-of-household",
      income: 50000,
      adultAge: 35,
      childAges: [5],
      ownerTax: null,
      tax: 1227,
      expected: {},
      net: 0,
    });
    filed.data = jurisdiction;
    filed.filingUnit = s.filingUnit;
    filed.federal = { pass: "final", lines: income.federal };
    const blank = calculateFiled(filed);
    // $1,227 less $630 dependent, $63 EITC and $9 regular care.
    if (extra <= 6) assert.equal(complete(blank).netIncomeTax, 525);
    else {
      assert.equal(blank.status, "incomplete");
      assert.ok(blank.gaps.some(g => g.path === "jurisdictionInputs.annualOwnerTax"));
      assert.ok(blank.gaps.some(g => g.path === "me-child-dependent-care"));
    }
    filed.filingUnit.meCareProviderExpenses = { regular: 0, star5: 100 };
    assert.equal(complete(calculateFiled(filed)).netIncomeTax, 516);
    filed.jurisdictionInputs = row.inputs;
    assert.equal(complete(calculateFiled(filed)).netIncomeTax, 516 - extra);
  });

  for (const home of ["US-ME", "US-NV"] as const) {
    test(`Maine veteran and care span $${extra + 9} together from ${home}`, () => {
      const s = owner(home);
      const blank = maine(s);
      assert.equal(blank.tax.eligibleForRanking, extra <= 6);
      assert.equal(blank.tax.netYearlyTax, extra <= 6 ? 8165 - extra : null);
      if (extra > 6) {
        assert.equal(blank.incomeTax.status, "incomplete");
        assert.ok(blank.incomeTax.gaps.some(g => g.path === "meDisabledVeteran"));
        assert.ok(blank.incomeTax.gaps.some(g => g.path === "me-child-dependent-care"));
      }
      s.filingUnit.meDisabledVeteran = false;
      assert.equal(maine(s).tax.netYearlyTax, 8165 - extra);
      s.filingUnit.meDisabledVeteran = true;
      s.filingUnit.meCareProviderExpenses = { regular: 0, star5: 100 };
      assert.equal(maine(s).tax.netYearlyTax, 8156 - 2 * extra);
    });
  }
}

// With no personal bill, a deferral alone makes this an owner claim. A home worth $0 has no estimated bill.
for (const [deferred, expected] of [
  [2006, 4859],
  [2007, null],
] as const) {
  test(`Maine combines veteran status and care when $${deferred} deferred is the only claim`, () => {
    const s = changeHome(defaultUsScenario(), "US-ME");
    s.household = { annualTaxableSpending: 0, annualMiles: 0, homeValue: 0 };
    const unit = s.filingUnit;
    unit.filingStatus = "head-of-household";
    Object.assign(unit.adults[0], {
      age: 35,
      grossAnnualWages: 50000,
      annualHealthPremium: 0,
      traditional401kAnnual: 0,
    });
    unit.dependents = [child("child-0", { age: 5 })];
    unit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 100 }] };
    unit.meDeferredTax = deferred;
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-ME");
    const [row] = calculateHousehold(s, { ...data, jurisdictions }).results;
    assert.equal(row.tax.netYearlyTax, expected);
  });
}

test("Maine counts the filed care refund and usable offset once across missing cash and veteran status", () => {
  const filed = northeastInput({
    id: "care-offset",
    jurisdiction: "US-ME",
    status: "head-of-household",
    income: 50000,
    childAges: [5, 6],
    ownerTax: null,
    tax: 3,
    expected: {},
    net: 0,
  });
  const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === "US-ME");
  assert.ok(jurisdiction);
  filed.data = jurisdiction;
  assert.equal(filed.federal.pass, "final");
  filed.federal.lines.additionalLines = {
    dependentCareCredit: 1960,
    careNetExpenses: 5600,
    careExpenseBasis: 5600,
    careQualifyingPersons: 2,
  };
  // $490 regular vs $500 refundable plus $3 usable. With both owner facts
  // blank, another $1 above the income share can add $2 PTFC, or $4 for $2.
  filed.filingUnit.meEligiblePropertyTax = 2001;
  const regular = complete(calculateFiled(filed));
  assert.equal(regular.returnLines["credit:me-child-dependent-care:applied"], 490);
  assert.ok(regular.netIncomeTax < 0);
  filed.filingUnit.meEligiblePropertyTax = 2002;
  const missing = calculateFiled(filed);
  assert.equal(missing.status, "incomplete");
  assert.deepEqual(
    new Set(missing.gaps.map(g => g.path)),
    new Set(["jurisdictionInputs.annualOwnerTax", "meDisabledVeteran", "me-child-dependent-care"]),
  );
  filed.filingUnit.meDisabledVeteran = false;
  assert.equal(complete(calculateFiled(filed)).netIncomeTax, regular.netIncomeTax);
});

// $850 taxable is at most 85% of the net benefit, so between $150 and the rest of the gross is nontaxable.
// PTFC changes signed tax only. A different pension deduction can still cross a federal row. See p1113.md.
for (const home of ["US-ME", "US-NV"] as const) {
  function maineTotal(
    facts: { wages: number; bill: number; eligible: number; gross: number; pension?: number },
    nontaxable?: number,
    veteran?: boolean,
  ) {
    const s = changeHome(defaultUsScenario(), home);
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    if (home === "US-ME") s.homeOverrides = { home, year: s.year, annualPropertyBill: facts.bill };
    else s.meComparisonPropertyBill = facts.bill;
    Object.assign(s.filingUnit.adults[0], {
      age: 70,
      grossAnnualWages: facts.wages,
      annualHealthPremium: 0,
      traditional401kAnnual: 0,
      socialSecurityBenefits: { gross: facts.gross, taxable: 850, ...(nontaxable !== undefined && { nontaxable }) },
      ...(facts.pension && { annualQualifyingPension: facts.pension, mePension: "ordinary" }),
    });
    s.filingUnit.meEligiblePropertyTax = facts.eligible;
    if (veteran !== undefined) s.filingUnit.meDisabledVeteran = veteran;
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-ME");
    const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
    assert.ok(row);
    if (row.tax.netYearlyTax !== null) return row.tax.netYearlyTax;
    assert.equal(row.incomeTax.status, "incomplete");
    return row.incomeTax.gaps.map(g => g.path);
  }

  test(`Maine keeps the same federal row as refundable property relief changes from ${home}`, () => {
    const facts = { wages: 60000, bill: 19502, eligible: 2557, gross: 1500 };
    assert.equal(maineTotal(facts, 150, false), 30093);
    assert.equal(maineTotal(facts, 163, false), 30094);
    assert.equal(maineTotal(facts, 175, false), 30094);
    assert.equal(maineTotal(facts, 650, false), 30113);
    assert.deepEqual(maineTotal(facts, undefined, false), ["nontaxable"]);
    // $537 nontaxable is exactly $15 above the smallest total. $538 is $16 above it.
    assert.equal(maineTotal({ ...facts, gross: 1387 }, undefined, false), 30108);
    assert.deepEqual(maineTotal({ ...facts, gross: 1388 }, undefined, false), ["nontaxable"]);
    assert.deepEqual(maineTotal({ ...facts, gross: 1412 }, undefined, false), ["nontaxable"]);
    assert.deepEqual(maineTotal({ ...facts, gross: 1413 }, undefined, false), ["nontaxable"]);
  });

  test(`Maine prices unknown benefits through the pension deduction from ${home}`, () => {
    const facts = { wages: 30000, bill: 17620, eligible: 0, gross: 1390, pension: 55000 };
    assert.equal(maineTotal(facts, 150, false), 29173);
    assert.equal(maineTotal(facts, 497, false), 29193);
    assert.equal(maineTotal(facts, 540, false), 29185);
    assert.deepEqual(maineTotal(facts, undefined, false), ["nontaxable"]);
  });

  test(`Maine prices unknown benefits and veteran status together from ${home}`, () => {
    const facts = { wages: 90000, bill: 21036, eligible: 3651, gross: 1400 };
    assert.equal(maineTotal(facts, 150, false), 40370);
    assert.equal(maineTotal(facts, 150, true), 40359);
    assert.equal(maineTotal(facts, 163, true), 40361);
    assert.equal(maineTotal(facts, 550, false), 40381);
    assert.equal(maineTotal(facts, 550, true), 40381);
    // Without the doubled credit the range is $40,370 to $40,381. Doubling the credit widens it to $22.
    assert.equal(maineTotal(facts, undefined, false), 40381);
    assert.deepEqual(new Set(maineTotal(facts) as string[]), new Set(["nontaxable", "meDisabledVeteran"]));
  });
}

interface Answer {
  nontaxable: number;
  first?: "ordinary" | "ineligible";
  second?: "ordinary" | "ineligible";
  star5?: number;
  total: number;
}
interface Range {
  id: string;
  wages: number;
  joint?: true;
  pensions?: number[];
  bill?: number;
  rent?: number;
  gifts?: number;
  eligible?: number;
  care?: number;
  gross: number;
  taxable?: number;
  interior?: Answer;
  low: Answer;
  high: Answer;
  blank: number | null;
}

const ranges: Range[] = JSON.parse(readFileSync(new URL("maine-ranges.json", import.meta.url), "utf8"));
for (const c of ranges) {
  test(`Maine prices benefits together with other unknowns for ${c.id}`, () => {
    const s = changeHome(defaultUsScenario(), "US-ME");
    s.household = { annualTaxableSpending: 0, annualMiles: 0, annualCharitableGifts: c.gifts };
    const u = s.filingUnit;
    u.meDisabledVeteran = false;
    if (c.rent) {
      s.tenure = "renter";
      s.housingSubsidyStatus = "unsubsidized";
      s.household.monthlyQualifyingRent = c.rent;
    } else {
      s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: c.bill };
      u.meEligiblePropertyTax = c.eligible;
    }
    const [a] = u.adults;
    Object.assign(a, {
      age: c.care ? 35 : 70,
      grossAnnualWages: c.wages,
      annualHealthPremium: 0,
      traditional401kAnnual: 0,
    });
    if (c.joint) {
      u.filingStatus = "married-filing-jointly";
      u.adults.push({ ...a, id: "second", grossAnnualWages: 0 });
    }
    if (c.care) {
      u.filingStatus = "head-of-household";
      u.dependents = [child("child", { age: 5 })];
      u.dependentCare = { persons: [{ personId: "child", ageAtCare: 5, netExpenses: c.care }] };
    }
    a.socialSecurityBenefits = { gross: c.gross, taxable: c.taxable ?? 850 };
    if (c.pensions) {
      for (const [i, pension] of c.pensions.entries()) u.adults[i].annualQualifyingPension = pension;
      if (!c.joint) a.mePension = "ordinary";
    }
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-ME");
    const run = () => calculateHousehold(s, { ...data, jurisdictions }).results[0];
    const blank = run();
    assert.equal(blank.tax.netYearlyTax, c.blank);
    if (c.blank === null) {
      assert.equal(blank.incomeTax.status, "incomplete");
      const paths = blank.incomeTax.gaps.map(g => g.path);
      assert.ok(paths.includes("nontaxable"));
      if (c.care) assert.ok(paths.includes("me-child-dependent-care"));
      if (c.joint && c.pensions) {
        assert.ok(paths.includes("mePension"));
        u.adults.reverse();
        assert.equal(run().tax.netYearlyTax, null);
        u.adults.reverse();
      }
    }
    for (const answer of [c.low, c.high, ...(c.interior ? [c.interior] : [])]) {
      a.socialSecurityBenefits.nontaxable = answer.nontaxable;
      if (answer.first) a.mePension = answer.first;
      if (answer.second) u.adults[1].mePension = answer.second;
      if (c.care && answer.star5 !== undefined)
        u.meCareProviderExpenses = { regular: c.care - answer.star5, star5: answer.star5 };
      assert.equal(run().tax.netYearlyTax, answer.total);
    }
  });
}

for (const c of cases) {
  const me = c.state === "US-ME";
  const joint = c.status === "joint";
  const key = me ? "meEligiblePropertyTax" : "ilEligiblePropertyTax";
  const line = me ? "credit:me-property-fairness:applied" : "credit:il-property-credit:applied";
  for (const home of [c.state, "US-NV"] as const) {
    test(`${c.id} as ${home === c.state ? "home" : "a comparison"}. ${c.why}`, () => {
      const s = changeHome(defaultUsScenario(), home);
      s.household = { annualTaxableSpending: 0, annualMiles: 0 };
      const unit = s.filingUnit;
      const [adult] = unit.adults;
      Object.assign(adult, { age: c.age, grossAnnualWages: c.wages, annualHealthPremium: 0, traditional401kAnnual: 0 });
      if (joint) {
        unit.filingStatus = "married-filing-jointly";
        unit.adults = [adult, { ...adult, id: "adult-2", grossAnnualWages: 0 }];
      }
      unit.dependents = Array.from({ length: c.kids }, (_, i) => child(`child-${i}`));
      if (home === c.state) s.homeOverrides = { home, year: s.year, annualPropertyBill: c.bill };
      else if (me) s.meComparisonPropertyBill = c.bill;
      else s.ilComparisonPropertyBill = c.bill;
      if (c.qualifying !== null) unit[key] = c.qualifying;
      if (me) unit.meDisabledVeteran = !!c.veteran;
      if (c.deferral) unit.meDeferredTax = c.deferral;
      assert.equal(unit[key], c.qualifying ?? undefined);
      const params = new URLSearchParams(usScenarioHash(s).slice(1));
      const draft = JSON.parse(params.get("draft") ?? "null");
      assert.deepEqual(parseScenario({ ...draft, country: s.country, year: s.year }), s);
      assert.deepEqual(readUsDraft(params), s);

      // Reproduce the same return with the two payment boxes on Home.
      const entered = structuredClone(s);
      delete entered.homeOverrides;
      delete entered.meComparisonPropertyBill;
      delete entered.ilComparisonPropertyBill;
      delete entered.filingUnit[key];
      const bill =
        home === c.state ? "annualPropertyBill" : me ? "meComparisonPropertyBill" : "ilComparisonPropertyBill";
      const view = viewSchema.parse({ destination: home === c.state ? undefined : c.state });
      applyTopicPending(
        "Home",
        entered,
        view,
        new Map([
          [bill, String(c.bill)],
          [key, c.qualifying?.toString() ?? ""],
        ]),
      );
      assert.deepEqual(entered, s);

      const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === c.state);
      const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === c.state);
      assert.ok(row);
      assert.equal(row.tax.lines.find(l => l.id === "property")?.amount, c.bill);
      if (c.id.includes("itemized")) assert.equal(complete(row.incomeTax).federal.allowedSalt, me ? 17672 : 19705);
      const tax = complete(row.incomeTax).stateTaxes[0];
      assert.equal(tax.taxBeforeCredits, c.stateTax);
      assert.equal(tax.returnLines[line], c.credit);
      assert.ok(row.tax.netYearlyTax !== null);
      assert.equal(Math.round(row.tax.netYearlyTax * 100) / 100, c.total);

      // The filed calculation starts from the published return lines.
      const jurisdiction = jurisdictions.find(j => j.jurisdiction === c.state);
      assert.ok(jurisdiction);
      const filed = (me ? northeastInput : midwestInput)({
        id: c.id,
        jurisdiction: c.state,
        income: c.wages,
        adultAge: c.age,
        ...(joint && { status: "married-filing-jointly" }),
        childAges: unit.dependents.map(d => d.age),
        tax: c.stateTax,
        expected: {},
        net: 0,
      });
      const { meDeferredTax, meDisabledVeteran } = unit;
      const result = complete(
        calculateFiled({
          ...filed,
          data: jurisdiction,
          jurisdictionInputs: row.inputs,
          filingUnit: { ...filed.filingUnit, [key]: unit[key], ...(me && { meDeferredTax, meDisabledVeteran }) },
        }),
      );
      assert.equal(result.returnLines[line], c.credit);
    });
  }
}

test("the Illinois credit rounds every half dollar up", () => {
  const rule = data.jurisdictions.find(j => j.jurisdiction === "US-IL")?.housingCredits;
  assert.ok(rule?.status === "available");
  const rate = rule.programs[0].params.rate as { value: number };
  for (let payment = 10; payment < 100000; payment += 20)
    assert.equal(Math.round(payment * rate.value), (payment + 10) / 20, String(payment));
});
