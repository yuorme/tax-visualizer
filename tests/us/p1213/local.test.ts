import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import golden from "./golden.json" with { type: "json" };

const year = productionYear(2026);
const held = withheldJurisdictions(2026);
const cents = (n?: number) => Number(n?.toFixed(2));
function renter(home: UsScenario["home"], wages: number, pension: number, age: number, joint = false) {
  const s = defaultUsScenario();
  s.home = home;
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  const u = s.filingUnit;
  Object.assign(u.adults[0], {
    age,
    grossAnnualWages: wages,
    annualHealthPremium: 0,
    annualQualifyingPension: pension,
  });
  if (joint) {
    u.filingStatus = "married-filing-jointly";
    u.adults.push({ ...u.adults[0], id: "adult-2" });
  }
  return s;
}
function page(s: UsScenario, state = s.home) {
  const scenario = wholeDollarScenario(restoreUsScenario(s));
  const p = topicEstimate(
    { scenario, destination: state === s.home ? undefined : state, chartMembers: [state] },
    year,
    held,
  );
  const col = state === s.home ? p.home : p.destination;
  assert.equal(col.status, "available");
  const row = p.states.find(r => r.jurisdiction === state);
  assert.ok(row);
  assert.equal(row.subtotal, p.chart[0].subtotal);
  const line = (id: string) => col.tax.lines.find(l => l.id === id);
  return { row, county: line("county-income"), city: line("city-income") };
}
function partial(result: ReturnType<typeof page>, g: { county: number; city: number; subtotal: number }, path: string) {
  const { row, county, city } = result;
  assert.equal(row.status, "blank");
  assert.deepEqual(
    row.questions.map(q => q.path),
    [path],
  );
  assert.equal(cents(county?.amount), cents(g.county));
  assert.equal(cents(city?.amount), cents(g.city));
  assert.equal(cents(row.subtotal), g.subtotal);
}
function payroll(s: UsScenario) {
  Object.assign(s.filingUnit.adults[0], {
    nyPension: "ordinary",
    nyDisabilityPay: 1000,
    nyDisabilityLine5: 0,
    disabilityLine1h: 1000,
  });
}

test("KY occupational bills survive a blank payroll answer and respect each override", () => {
  const s = renter("US-KY", 150000, 41000, 54, true);
  const usual = page(s);
  assert.equal(usual.row.status, "complete");
  assert.equal(cents(usual.county?.amount), cents(golden.KY.county));
  assert.equal(cents(usual.city?.amount), cents(golden.KY.city));
  payroll(s);
  const open = page(s);
  partial(open, golden.KY, "disabilityPayrollExempt");
  for (const line of [open.county, open.city]) assert.equal(line?.independentOfReturn, true);
  s.homeOverrides = { home: s.home, year: 2026, cityEffectivePercentOfGross: 1 };
  partial(page(s), { ...golden.KY, city: 3000, subtotal: golden.KY.cityOverride }, "disabilityPayrollExempt");
  s.homeOverrides.countyEffectivePercentOfGross = 0;
  partial(page(s), { county: 0, city: 3000, subtotal: 26400 }, "disabilityPayrollExempt");
});

for (const g of golden.payroll)
  test(`${g.state} local return is independent of the FICA split once 1h is fixed`, () => {
    const state = jurisdictionSchema.parse(g.state);
    const s = renter("US-NY", g.wages, 1000, 51);
    payroll(s);
    const a = s.filingUnit.adults[0];
    if (state === "US-MD") a.mdPension = "ordinary";
    if (state === "US-IA") a.iaDisabledForPensionExclusion = false;
    partial(page(s, state), g, "disabilityPayrollExempt");
    a.disabilityPayrollExempt = false;
    partial(page(s, state), g, "taxableSickPay");
    a.disabilityPayrollExempt = true;
    const fixed = page(s, state);
    assert.equal(fixed.row.status, "complete");
    assert.equal(cents(fixed.county?.amount), g.county);
    assert.equal(cents(fixed.city?.amount), g.city);
  });

test("NYC's refundable credits remain signed and enter the partial subtotal once", () => {
  const s = renter("US-NY", 11600, 1000, 58);
  s.filingUnit.filingStatus = "married-filing-jointly";
  s.filingUnit.adults.push({ id: "adult-2", age: 58, grossAnnualWages: 0, annualHealthPremium: 0, eligibleSsn: true });
  payroll(s);
  partial(page(s), golden.nyRefund, "disabilityPayrollExempt");
});

test("Oregon keeps its local bills across payroll trials, including the usual disability answer", () => {
  const s = renter("US-NY", 300000, 57000, 61);
  payroll(s);
  partial(page(s, "US-OR"), golden.OR, "disabilityPayrollExempt");
  s.filingUnit.adults[0].disabilityPayrollExempt = false;
  partial(page(s, "US-OR"), golden.OR, "taxableSickPay");
});

test("Oregon rounds each district before weighting, including the exact Metro half", () => {
  for (const g of golden.oregonRounding) {
    const s = renter("US-OR", g.wages, 57000, 61);
    s.filingUnit.adults[0].orPension = "federal";
    partial(page(s), g, "orPriorService");
  }
});

for (const home of ["US-OR", "US-TX"] as const)
  test(`Oregon service months from ${home}`, () => {
    const s = renter(home, 300000, 57000, 61);
    const a = s.filingUnit.adults[0];
    const or = () => page(s, "US-OR");
    assert.equal(or().row.status, "complete");
    a.orPension = "federal";
    partial(or(), golden.OR, "orPriorService");
    a.orPriorService = 12;
    partial(or(), golden.OR, "orTotalService");
    const data = {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-OR"),
    };
    const answered = structuredClone(s);
    answered.filingUnit.adults[0].orTotalService = 120;
    const { quantities, results } = calculateHousehold(answered, data);
    const r = results.find(r => r.jurisdiction === "US-OR");
    assert.ok(r && r.incomeTax.status === "complete" && quantities.workers.status === "complete");
    const { federal, elections } = r.incomeTax.value;
    const oregon = data.jurisdictions.find(j => j.jurisdiction === "US-OR");
    assert.ok(oregon);
    const filed = calculateStateBase(
      {
        data: oregon,
        filingUnit: s.filingUnit,
        workers: quantities.workers.value,
        quantities,
        jurisdictionInputs: r.inputs,
        elections,
        pass: "final",
        federalTaxSubtraction: 0,
        federal: { pass: "final", lines: federal },
      },
      { federalData: year.federal },
    );
    assert.equal(filed.status, "incomplete");
    assert.equal(filed.gaps[0].path, "orTotalService");
    delete a.orPriorService;
    a.orTotalService = 120;
    partial(or(), golden.OR, "orPriorService");
    for (const prior of [0, 1, 60, 119, 120]) {
      a.orPriorService = prior;
      const full = or();
      assert.equal(full.row.status, "complete");
      assert.equal(cents(full.county?.amount), golden.OR.county);
      assert.equal(cents(full.city?.amount), golden.OR.city);
    }
    delete a.orPriorService;
    if (home === "US-OR") {
      s.homeOverrides = { home, year: 2026, countyEffectivePercentOfGross: 0 };
      assert.equal(or().county?.amount, 0);
      s.homeOverrides.countyEffectivePercentOfGross = 1;
      assert.equal(or().county?.amount, 3000);
    }
  });

test("An open net property bill can move Oregon across a county threshold", () => {
  const s = renter("US-OR", 150000, 1000, 68);
  s.tenure = "owner";
  s.filingUnit.adults[0].orPension = "ordinary";
  s.homeOverrides = { home: "US-OR", year: 2026, annualPropertyBill: 40000, propertyReliefAlreadyIncluded: false };
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OR") };
  const county = () => calculateHousehold(s, data).results[0].tax.lines.find(l => l.id === "county-income");
  s.filingUnit.adults[0].grossAnnualWages = 125000;
  assert.equal(county()?.amount, 0);
  s.filingUnit.adults[0].grossAnnualWages = 150000;
  const line = county();
  assert.equal(line?.status, "missing");
  assert.equal(line.amount, undefined);
  assert.match(line.reason, /return/);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(county()?.amount, 0);
  s.homeOverrides.annualPropertyBill = 0;
  assert.ok((county()?.amount ?? 0) > 0);
});
