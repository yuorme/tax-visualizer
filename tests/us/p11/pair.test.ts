import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadYear as loadCanadaYear } from "../../../src/data/load.ts";
import { blank, compute, type Household } from "../../../src/engine/index.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { type Fx, fxSchema, parseFx } from "../../../src/us/engine/pair/fx.ts";
import {
  calculatePair,
  type PairCategory,
  type PairData,
  type PairResult,
  pairScenarioSchema,
  SENIOR_ONLY_UNMODELLED_RELIEF,
} from "../../../src/us/engine/pair/index.ts";
import { loadFx } from "../../../src/us/engine/pair/load.ts";

interface Expected {
  wages: PairResult["inputs"]["grossAnnualWages"];
  spending: { usd: number; cad: number };
  housing: { kind: string; usd: number; cad: number };
  us: { byCategory: Record<PairCategory, number>; nativeTotal: number };
  canada: { byCategory: Record<PairCategory, number>; nativeTotal: number };
  difference: number;
  grossAnnualWageDenominator: number;
  healthCostDisplay: number;
}
interface Mapping {
  id: string;
  scenario: Record<string, unknown>;
  us: UsScenario;
  canada: Omit<Household, "people"> & { people: { ord: number; age: number; birthMonth: number }[] };
  provenance: {
    spending: string;
    housing: string;
    distance: string;
    litresPer100Km: string;
    premium: { origin: string; usd: number; cad: number };
  };
  grossAnnualWageDenominator: number;
}
const golden: {
  cadPerUsd: number;
  cases: { id: string; scenario: Record<string, unknown>; expected: Expected }[];
  mappings: Mapping[];
} = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));

const us = loadYear(2026);
const canada = loadCanadaYear(2026);
const fx = loadFx(2026);
const data: PairData = { us, canada, fx };
const caOnly = { ...us, jurisdictions: us.jurisdictions.filter(j => j.jurisdiction === "US-CA") };
const near = (actual: number, expected: number, label: string, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
const base = golden.cases[0].scenario;
const withFx = (value: number, kind: Fx["cadPerUsd"]["kind"] = "annual-average"): Fx => ({
  ...fx,
  cadPerUsd: { ...fx.cadPerUsd, value, kind, evidence: { ...fx.cadPerUsd.evidence } },
});

test("the provisional 2026 rate is the dated Bank of Canada daily average, flagged as an estimate (#750)", () => {
  assert.equal(fx.cadPerUsd.value, golden.cadPerUsd);
  assert.equal(fx.cadPerUsd.unit, "CAD/USD");
  assert.equal(fx.cadPerUsd.kind, "daily-average");
  assert.equal(fx.cadPerUsd.observedOn, "2026-12-09");
  assert.equal(fx.cadPerUsd.evidence.estimated, true);
  const [id] = fx.cadPerUsd.evidence.sources;
  assert.equal(fx.sources[id].publisher, "Bank of Canada");
  assert.match(fx.sources[id].url, /^https:\/\/www\.bankofcanada\.ca\/valet\/observations\/FXUSDCAD\//);
});

test("the rate file rejects a stand-in presented as final, another year or an unknown source", () => {
  const raw = structuredClone(fx);
  assert.equal(fxSchema.safeParse(raw).success, true);
  const final = structuredClone(raw);
  final.cadPerUsd.evidence = { ...final.cadPerUsd.evidence, basis: "published", estimated: false };
  delete final.cadPerUsd.evidence.derivation;
  assert.equal(fxSchema.safeParse(final).success, false);
  final.cadPerUsd.kind = "annual-average";
  assert.equal(parseFx(final).cadPerUsd.kind, "annual-average");
  assert.equal(
    fxSchema.safeParse({ ...raw, cadPerUsd: { ...raw.cadPerUsd, observedOn: "2025-12-31" } }).success,
    false,
  );
  assert.equal(
    fxSchema.safeParse({
      ...raw,
      cadPerUsd: { ...raw.cadPerUsd, evidence: { ...raw.cadPerUsd.evidence, sources: ["x"] } },
    }).success,
    false,
  );
  assert.equal(fxSchema.safeParse({ ...raw, cadPerUsd: { ...raw.cadPerUsd, value: 0 } }).success, false);
});

for (const { id, scenario, expected } of golden.cases) {
  test(`golden ${id}: native totals, converted inputs and the US-minus-Canada difference`, () => {
    const r = calculatePair(scenario, data);
    assert.deepEqual(r.inputs.grossAnnualWages, expected.wages);
    assert.equal(r.inputs.annualTaxableSpending.usd, expected.spending.usd);
    assert.equal(r.inputs.annualTaxableSpending.cad, expected.spending.cad);
    assert.equal(r.inputs.housing.kind, expected.housing.kind);
    assert.equal(r.inputs.housing.usd, expected.housing.usd);
    assert.equal(r.inputs.housing.cad, expected.housing.cad);
    // The US engine receives exactly the USD amounts reported as shared.
    assert.equal(r.inputs.us.household.annualTaxableSpending, expected.spending.usd);
    const rent = expected.housing.kind === "monthly-rent";
    assert.equal(r.inputs.us.household[rent ? "monthlyQualifyingRent" : "homeValue"], expected.housing.usd);
    assert.equal(r.inputs.canada[rent ? "rent" : "homeValue"], expected.housing.cad);
    for (const side of ["us", "canada"] as const) {
      for (const [category, amount] of Object.entries(expected[side].byCategory))
        near(r[side].byCategory[category as PairCategory], amount, `${side} ${category}`);
      near(r[side].nativeTotal, expected[side].nativeTotal, `${side} total`);
    }
    assert.equal(r.us.currency, "USD");
    assert.equal(r.canada.currency, "CAD");
    assert.equal(r.matched.status, "complete");
    near(r.matched.difference ?? Number.NaN, expected.difference, "difference");
    near(r.grossAnnualWageDenominator, expected.grossAnnualWageDenominator, "denominator");
    assert.equal(r.healthCost.us.status, "complete");
    if (r.healthCost.us.status === "complete")
      near(r.healthCost.us.value.display, expected.healthCostDisplay, "health");
  });
}

for (const m of golden.mappings) {
  test(`mapping ${m.id}: each engine receives the hand-mapped household, and its own result passes through`, () => {
    const r = calculatePair(m.scenario, data);
    assert.deepEqual(r.inputs.us, m.us);
    const direct = calculateHousehold(m.us, caOnly);
    const household: Household = {
      ...m.canada,
      people: m.canada.people.map(p => ({ ...blank(p.ord), age: p.age, birthMonth: p.birthMonth })),
    };
    assert.deepEqual(r.inputs.canada, household);
    assert.deepEqual(r.canada.gaps, []);

    assert.equal(r.inputs.annualTaxableSpending.origin, m.provenance.spending);
    assert.equal(r.inputs.housing.origin, m.provenance.housing);
    assert.equal(r.inputs.driving.distance.origin, m.provenance.distance);
    assert.equal(r.inputs.driving.litresPer100Km.origin, m.provenance.litresPer100Km);
    for (const shared of [
      r.inputs.annualTaxableSpending,
      r.inputs.housing,
      r.inputs.driving.distance,
      r.inputs.driving.litresPer100Km,
    ])
      assert.equal("evidence" in shared && shared.evidence !== undefined, shared.origin === "Default");

    // Native results are exactly the single-country engines' own answers for those inputs.
    const usDirect = direct.results[0];
    assert.deepEqual(r.us.result, usDirect);
    assert.equal(usDirect.tax.status, "complete");
    assert.equal(r.us.nativeTotal, usDirect.tax.netYearlyTax);
    const province = canada.provinces.find(p => p.code === m.scenario.province);
    assert.ok(province);
    const caDirect = compute(canada, province, household);
    assert.equal(r.canada.nativeTotal, caDirect.total);

    const display = m.scenario.displayCurrency;
    const toDisplay = (amount: number, from: "USD" | "CAD") =>
      from === display ? amount : from === "USD" ? amount * golden.cadPerUsd : amount / golden.cadPerUsd;
    near(
      r.matched.difference ?? Number.NaN,
      toDisplay(r.us.nativeTotal, "USD") - toDisplay(caDirect.total, "CAD"),
      "diff",
    );
    near(r.grossAnnualWageDenominator, m.grossAnnualWageDenominator, "denominator");

    const health = r.healthCost.us;
    assert.equal(health.status, "complete");
    if (health.status === "complete") {
      const [payment] = health.value.native.payments;
      assert.equal(payment.premium.status === "available" && payment.premium.origin, m.provenance.premium.origin);
      assert.equal(health.value.native.annualEmployeePremium, m.provenance.premium.usd);
      near(health.value.display, display === "CAD" ? m.provenance.premium.cad : m.provenance.premium.usd, "premium");
    }
    assert.deepEqual(r.healthCost.canada, { annualEmployeePremium: 0, display: 0, basis: "public-coverage" });
  });
}

test("category subtotals reconcile to each side's native total; the health premium is in neither", () => {
  for (const scenario of [...golden.cases.map(c => c.scenario), ...golden.mappings.map(m => m.scenario)]) {
    const r = calculatePair(scenario, data);
    for (const side of [r.us, r.canada]) {
      const sum = Object.values(side.byCategory).reduce((a, b) => a + b, 0);
      near(sum, side.nativeTotal, "category sum", 1e-6);
    }
    near(
      r.us.nativeTotal,
      r.us.result.tax.lines.reduce((a, l) => a + (l.amount ?? 0), 0),
      "US lines",
    );
  }
  const premium = calculatePair(
    {
      ...base,
      adults: [
        {
          id: "a",
          age: 40,
          eligibleSsn: true,
          grossAnnualWages: 100000,
          annualHealthPremium: 5000,
          healthPremiumTreatment: "after-tax",
        },
      ],
    },
    data,
  );
  assert.equal(premium.us.nativeTotal, golden.cases[0].expected.us.nativeTotal);
  assert.equal(premium.matched.difference, calculatePair(base, data).matched.difference);
  assert.equal(premium.healthCost.us.status === "complete" && premium.healthCost.us.value.display, 5000);
});

test("every province is honoured, and the US side never depends on it", () => {
  const usTotals = new Set<number>();
  for (const province of canada.provinces) {
    const r = calculatePair({ ...golden.mappings[0].scenario, province: province.code }, data);
    assert.equal(r.canada.province, province.code);
    assert.equal(r.canada.nativeTotal, compute(canada, province, r.inputs.canada).total);
    const sum = Object.values(r.canada.byCategory).reduce((a, b) => a + b, 0);
    near(sum, r.canada.nativeTotal, `${province.code} category sum`);
    usTotals.add(r.us.nativeTotal);
  }
  assert.equal(usTotals.size, 1);
});

test("a provincial carbon charge must be classified before it can be paired", () => {
  const withCarbon = structuredClone(canada);
  const ontario = withCarbon.provinces.find(p => p.code === "ON");
  const charge = loadCanadaYear(2024).provinces.find(p => p.code === "ON")?.carbon;
  assert.ok(ontario && charge);
  ontario.carbon = charge;
  const scenario = { ...golden.mappings[0].scenario, province: "ON" };
  assert.throws(() => calculatePair(scenario, { ...data, canada: withCarbon }), /carbon/);
});

test("a rate change moves converted entries and the difference, not either side's native-currency entries", () => {
  const scenario = golden.cases[1].scenario;
  const at = (value: number) => calculatePair(scenario, { ...data, fx: withFx(value) });
  const low = at(1.25);
  const high = at(1.5);
  assert.deepEqual(low.inputs.canada, high.inputs.canada);
  assert.deepEqual(
    low.inputs.grossAnnualWages.map(w => w.usd),
    [96000, 48000],
  );
  assert.deepEqual(
    high.inputs.grossAnnualWages.map(w => w.usd),
    [80000, 40000],
  );
  assert.equal(low.canada.nativeTotal, high.canada.nativeTotal);
  near(low.matched.difference ?? 0, low.us.nativeTotal * 1.25 - low.canada.nativeTotal, "low");
  near(high.matched.difference ?? 0, high.us.nativeTotal * 1.5 - high.canada.nativeTotal, "high");
  assert.equal(at(1.25).fx.kind, "annual-average");
});

test("kilometre and mile entries stay exact on their own side", () => {
  // 15000 km / 1.609344 × 1.609344 is 14999.999999999998 in binary floating point, so only the entry is exact.
  const km = calculatePair({ ...base, household: { annualDistance: 15000, distanceUnit: "km" } }, data);
  near(km.inputs.us.household.annualMiles ?? 0, 9320.567883560008, "miles from km");
  assert.equal(km.inputs.canada.driving?.km, 15000);
  assert.equal(km.inputs.driving.distance.km, 15000);
  const miles = calculatePair({ ...base, household: { annualDistance: 10000, distanceUnit: "miles" } }, data);
  assert.equal(miles.inputs.us.household.annualMiles, 10000);
  near(miles.inputs.canada.driving?.km ?? 0, 16093.44, "km from miles");
  assert.equal(miles.inputs.driving.distance.origin, "User-entered");
});

test("a property bill replaces only its own side's estimate", () => {
  const owner = { ...base, tenure: "owner", household: { homeValue: 500000 } };
  const none = calculatePair(owner, data);
  const usBill = calculatePair({ ...owner, actualPropertyBill: { side: "US", annualAmount: 1234 } }, data);
  const caBill = calculatePair({ ...owner, actualPropertyBill: { side: "CA", annualAmount: 1234 } }, data);
  assert.equal(usBill.us.byCategory.property, 1234);
  assert.equal(usBill.canada.byCategory.property, none.canada.byCategory.property);
  assert.equal(usBill.inputs.canada.propertyTaxBills, undefined);
  assert.equal(caBill.canada.byCategory.property, 1234);
  assert.equal(caBill.us.byCategory.property, none.us.byCategory.property);
  assert.equal(caBill.inputs.us.homeOverrides, undefined);
  // The shared value, not a bill, is what each side's own rate applies to.
  assert.equal(none.inputs.canada.homeValue, 714400);
  assert.equal(none.inputs.us.household.homeValue, 500000);
});

test("an unpriced US line suppresses the difference but keeps both known subtotals", () => {
  const broken = structuredClone(us);
  const column = broken.jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(column);
  column.sales.combinedRate = { status: "missing", unit: "percent", reason: "test: rate withheld" };
  const r = calculatePair(base, { ...data, us: broken });
  assert.equal(r.matched.status, "incomplete");
  assert.equal(r.matched.difference, null);
  assert.deepEqual(r.matched.status === "incomplete" && r.matched.gaps, [
    { path: "sales", reason: "test: rate withheld" },
    { path: "income-election", reason: "eligibleGeneralSalesTax: test: rate withheld" },
  ]);
  assert.deepEqual(r.canada.gaps, []);
  assert.equal(r.us.nativeTotal, r.us.result.tax.knownTaxSubtotal);
  near(r.canada.nativeTotal, golden.cases[0].expected.canada.nativeTotal, "Canada unaffected");
});

test("only the supported shared profile is accepted", () => {
  const adult = (id: string) => ({ id, age: 40, eligibleSsn: true, grossAnnualWages: 1 });
  const reject = (patch: Record<string, unknown>) =>
    assert.equal(pairScenarioSchema.safeParse({ ...base, ...patch }).success, false, JSON.stringify(patch));
  // A couple's Canadian status never selects joint filing; two adults outside joint filing are two US tax units.
  reject({ adults: [adult("a"), adult("b")], usFilingStatus: "single" });
  reject({ adults: [adult("a"), adult("b")], eligibleForUsFilingStatus: false });
  reject({ usFilingStatus: "married-filing-jointly" });
  reject({ usFilingStatus: "head-of-household" });
  reject({ usFilingStatus: "married-filing-separately" });
  reject({ adults: [{ ...adult("a"), age: 65 }] });
  // The Canadian engine does not price the year CPP contributions start (age 18).
  reject({ adults: [{ ...adult("a"), age: 18 }] });
  reject({ adults: [{ ...adult("a"), birthMonth: 13 }] });
  reject({ children: [{ id: "c", age: 18, eligibleSsn: true }] });
  reject({ children: [{ id: "a", age: 3, eligibleSsn: true }] });
  reject({ tenure: "owner", household: { monthlyRent: 1 } });
  reject({ household: { homeValue: 1 } });
  reject({ actualPropertyBill: { side: "US", annualAmount: 1 } });
  reject({ household: { annualDistance: 1 } });
  reject({ household: { distanceUnit: "km" } });
  reject({ province: "XX" });
  reject({ inputCurrency: "EUR" });
  reject({ year: 2025 });
  assert.equal(
    pairScenarioSchema.safeParse({
      ...base,
      usFilingStatus: "head-of-household",
      children: [{ id: "c", age: 0, eligibleSsn: true }],
    }).success,
    true,
  );
  assert.throws(() => calculatePair(base, { ...data, fx: { ...fx, year: 2025 as 2026 } }), /one tax year/);
});

// Review round 1 (#752): concrete households the reviewer found priced as complete or with a dropped program.
const cadSingle = (province: string, wages: number, extra: Record<string, unknown> = {}) => ({
  year: 2026,
  province,
  inputCurrency: "CAD",
  displayCurrency: "CAD",
  usFilingStatus: "single",
  eligibleForUsFilingStatus: true,
  adults: [{ id: "a", age: 40, eligibleSsn: true, grossAnnualWages: wages }],
  children: [],
  tenure: "owner",
  ...extra,
});
const gapPaths = (r: PairResult) => (r.matched.status === "incomplete" ? r.matched.gaps.map(g => g.path) : []);

test("Canadian property relief the engine cannot price leaves the pair incomplete", () => {
  const noKm = { annualDistance: 0, distanceUnit: "km" };
  const mbHousehold = { homeValue: 400000, annualTaxableSpending: 20000, ...noKm };
  const winnipeg = calculatePair(cadSingle("MB", 80000, { household: mbHousehold }), data);
  assert.equal(winnipeg.matched.status, "complete");
  const mbBill = calculatePair(
    cadSingle("MB", 80000, { household: mbHousehold, actualPropertyBill: { side: "CA", annualAmount: 5286 } }),
    data,
  );
  assert.deepEqual(gapPaths(mbBill), ["canada.propertyRelief.mb-homeowners-school-tax-credit"]);
  assert.equal(mbBill.matched.difference, null);
  const halifax = calculatePair(cadSingle("NS", 30000, { household: { homeValue: 88106, ...noKm } }), data);
  assert.deepEqual(gapPaths(halifax), ["canada.propertyRelief.halifax-low-income-property-exemption"]);
  const bcZero = calculatePair(
    cadSingle("BC", 80000, {
      household: { homeValue: 0, ...noKm },
      actualPropertyBill: { side: "CA", annualAmount: 3000 },
    }),
    data,
  );
  assert.deepEqual(gapPaths(bcZero), [
    "canada.propertyRelief.bc-home-owner-grant",
    "canada.propertyRelief.bc-low-income-grant-supplement",
  ]);
  assert.deepEqual(
    bcZero.canada.gaps.map(g => g.path),
    gapPaths(bcZero),
  );
});

test("senior-only unmodelled relief is excluded only by its exact current name", () => {
  for (const [code, name] of Object.entries(SENIOR_ONLY_UNMODELLED_RELIEF)) {
    const province = canada.provinces.find(p => p.code === code);
    assert.ok(
      province?.propertyRelief?.some(r => r.name === name),
      `${code} still declares ${name}`,
    );
  }
  const nunavut = calculatePair(cadSingle("NU", 60000, { household: {} }), data);
  assert.equal(nunavut.matched.status, "complete");
  // Any other unmodelled relief is a gap: the same line under another name no longer matches the exclusion.
  const renamed = structuredClone(canada);
  const relief = renamed.provinces.find(p => p.code === "NU")?.propertyRelief?.find(r => r.name);
  assert.ok(relief);
  relief.name = "Nunavut property tax relief";
  const other = calculatePair(cadSingle("NU", 60000, { household: {} }), { ...data, canada: renamed });
  assert.deepEqual(gapPaths(other), ["canada.propertyRelief.property-relief-not-modelled"]);
});

test("adult ages reach Canada: Manitoba 55 PLUS pays ages 55 to 64, by birth quarter at 55", () => {
  const renter = {
    tenure: "renter",
    household: { annualTaxableSpending: 6000, monthlyRent: 800, annualDistance: 0, distanceUnit: "km" },
  };
  const at = (adults: Record<string, unknown>[], status = "single") =>
    calculatePair({ ...cadSingle("MB", 0, renter), usFilingStatus: status, adults }, data);
  const person = (id: string, age: number, wages: number, birthMonth?: number) => ({
    id,
    age,
    eligibleSsn: true,
    grossAnnualWages: wages,
    ...(birthMonth && { birthMonth }),
  });
  // Reviewer's independent figures: without the age, Manitoba's total was 647.20 and 1,391.20 too high.
  near(at([person("a", 56, 8000)]).canada.nativeTotal, -1949.05, "single 56", 0.005);
  near(
    at([person("a", 58, 7000), person("b", 56, 7000)], "married-filing-jointly").canada.nativeTotal,
    -4410.5,
    "couple",
    0.005,
  );
  near(at([person("a", 54, 8000)]).canada.nativeTotal, -1301.85, "54 is outside", 0.005);
  const unknownMonth = at([person("a", 55, 8000)]);
  assert.deepEqual(unknownMonth.matched.status === "incomplete" && unknownMonth.matched.gaps, [
    { path: "adults.0.birthMonth", reason: "The MB result depends on the birth month at age 55" },
  ]);
  // One quarter of 647.20 is 161.80: born January to March, all four quarters; October to December, one.
  near(at([person("a", 55, 8000, 3)]).canada.nativeTotal, -1949.05, "Q1", 0.005);
  near(at([person("a", 55, 8000, 4)]).canada.nativeTotal, -1787.25, "Q2", 0.005);
  near(at([person("a", 55, 8000, 12)]).canada.nativeTotal, -1463.65, "Q4", 0.005);
  assert.equal(at([person("a", 55, 8000, 12)]).matched.status, "complete");
});

test("an unresolved California default becomes a gap on both sides, and zero distance needs no efficiency", () => {
  const broken = structuredClone(us);
  const column = broken.jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(column);
  column.sales.spending = { method: "missing", reason: "test: spending withheld" };
  const r = calculatePair({ ...base, household: {} }, { ...data, us: broken });
  assert.deepEqual(r.inputs.annualTaxableSpending, {
    origin: "Missing",
    usd: null,
    cad: null,
    reason: "test: spending withheld",
  });
  assert.equal(r.inputs.canada.monthlySpending, 0);
  assert.deepEqual(gapPaths(r), ["sales", "income-election", "canada.household.annualTaxableSpending"]);

  const noEfficiency = structuredClone(us);
  noEfficiency.federal.defaults.drivingEfficiency = {
    status: "missing",
    unit: "L/100km",
    reason: "test: efficiency withheld",
  };
  const withoutEfficiency = { ...data, us: noEfficiency };
  const parked = calculatePair({ ...base, household: { annualDistance: 0, distanceUnit: "km" } }, withoutEfficiency);
  assert.equal(parked.matched.status, "complete");
  assert.equal(parked.inputs.driving.litresPer100Km.origin, "Missing");
  const driven = calculatePair({ ...base, household: { annualDistance: 10, distanceUnit: "km" } }, withoutEfficiency);
  assert.deepEqual(gapPaths(driven), ["federal-gasoline", "state-gasoline", "canada.household.litresPer100Km"]);
});

test("a missing default premium leaves the health cost incomplete and outside the tax comparison", () => {
  const broken = structuredClone(us);
  broken.federal.defaults.health.singleAnnualPremium = {
    status: "missing",
    unit: "USD/year",
    reason: "test: premium withheld",
  };
  const adults = [{ id: "a", age: 40, eligibleSsn: true, grossAnnualWages: 100000 }];
  const r = calculatePair({ ...base, adults }, { ...data, us: broken });
  const health = r.healthCost.us;
  assert.equal(health.status, "incomplete");
  assert.ok(health.status === "incomplete" && health.gaps.some(g => /premium withheld/.test(g.reason)));
  assert.deepEqual(r.healthCost.canada, { annualEmployeePremium: 0, display: 0, basis: "public-coverage" });
});

test("US refundable credits sit beside Canada's credits and benefits, not in income tax", () => {
  const r = calculatePair(
    {
      ...base,
      province: "ON",
      usFilingStatus: "head-of-household",
      adults: [{ id: "a", age: 30, eligibleSsn: true, grossAnnualWages: 20000, annualHealthPremium: 0 }],
      children: [{ id: "c", age: 2, eligibleSsn: true }],
    },
    data,
  );
  const election = r.us.result.incomeTax;
  assert.ok(election.status === "complete");
  const { federal, stateTaxes } = election.value;
  const refundable =
    federal.earnedIncomeCredit +
    federal.additionalChildTaxCredit +
    federal.otherRefundableCredits +
    stateTaxes.flatMap(t => t.refundableCredits).reduce((a, c) => a + c.amount, 0);
  assert.ok(federal.earnedIncomeCredit > 0 && federal.additionalChildTaxCredit > 0);
  near(r.us.byCategory["credits-and-benefits"], -refundable, "US refundable");
  const incomeLines = r.us.result.tax.lines.filter(l => l.category === "income" || l.category === "local-income");
  near(r.us.byCategory.income, incomeLines.reduce((a, l) => a + (l.amount ?? 0), 0) + refundable, "US income");
  assert.ok(r.canada.byCategory["credits-and-benefits"] < 0);
});

test("a 17-year-old is an other dependent in the US and a child for Canadian benefits", () => {
  const withChild = (age: number) =>
    calculatePair(
      { ...base, usFilingStatus: "head-of-household", children: [{ id: "c", age, eligibleSsn: true }] },
      data,
    );
  const r = withChild(17);
  const [child] = r.inputs.us.filingUnit.dependents;
  assert.equal(child.childTaxCreditQualifyingChild, false);
  assert.equal(child.otherDependentCreditEligible, true);
  assert.equal(child.eitcQualifyingChild, true);
  assert.equal(withChild(16).inputs.us.filingUnit.dependents[0].childTaxCreditQualifyingChild, true);
  assert.equal(r.inputs.canada.kids, 1);
  assert.deepEqual(r.inputs.canada.childAges, [17]);
});

test("a US bill stays in USD when the other entries are in CAD", () => {
  const r = calculatePair(
    {
      ...golden.cases[1].scenario,
      tenure: "owner",
      household: { homeValue: 500000 },
      actualPropertyBill: { side: "US", annualAmount: 9000 },
    },
    data,
  );
  assert.equal(r.inputs.us.homeOverrides?.annualPropertyBill, 9000);
  assert.equal(r.us.byCategory.property, 9000);
  assert.equal(r.inputs.us.household.homeValue, 349944);
});
