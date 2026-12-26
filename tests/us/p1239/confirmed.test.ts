import assert from "node:assert/strict";
import test from "node:test";
import policy from "../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden.json" with { type: "json" };

const year = productionYear(2026);
function household(code: string, age = 70, grossAnnualWages = 75000) {
  const s = defaultUsScenario();
  s.home = jurisdictionSchema.parse(`US-${code}`);
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages });
  return s;
}

function price(s: UsScenario, destination = s.home) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === destination);
  const result = calculateHousehold(
    s,
    { ...year, jurisdictions },
    { typicalSeniorHomes: [s.home, destination] },
  ).results.find(r => r.jurisdiction === destination);
  assert.ok(result);
  const bill = result.inputs.annualOwnerTax;
  assert.equal(bill.status, "available", destination);
  assert.equal(result.tax.status, "complete", destination);
  return { total: result.tax.netYearlyTax, bill: bill.value, result };
}

function enterBill(s: UsScenario, annualPropertyBill: number) {
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill };
}

for (const row of golden) {
  const [state, age, wages, field, value, expected] = row as [string, number, number, string, number, number];
  test(`${state} ${age} ${field} on ${wages} wages`, () => {
    const s = household(state, age, wages);
    if (field === "bill") enterBill(s, value);
    if (field === "value") s.household.homeValue = value;
    if (field === "rent") {
      s.tenure = "renter";
      s.household.monthlyQualifyingRent = value;
    }
    const { total, result } = price(s);
    assert.equal(total.toFixed(2), expected.toFixed(2));
    const notes = result.assumedAnswers?.map(a => a.note).join(" ") ?? "";
    if (field === "value") assert.match(notes, /typical senior owner’s bill for a home of this value/);
    if (field === "rent") assert.match(notes, /gross rent of \$1,329.*\$2,392.*15%.*\$13,556/);
    if (field === "bill") assert.ok(!result.assumedAnswers?.some(a => a.control === "annualPropertyBill"));
  });
}

test("all states, working and senior, round the displayed amounts as Home does", () => {
  for (const j of year.jurisdictions) {
    if (j.jurisdiction === "US-DC") continue;
    const { medianOwnerValue: value, monthlyGrossRent: rent } = j.housing;
    assert.equal(value.status, "available");
    assert.equal(rent.status, "available");
    for (const age of [35, 70])
      for (const income of [30000, 75000, 150000]) {
        const s = household(j.jurisdiction.slice(3), age, income);
        const base = price(s);
        const label: string = `${j.jurisdiction} age ${age} on ${income}`;
        s.household.homeValue = value.value;
        assert.equal(price(s).total.toFixed(2), base.total.toFixed(2), label);
        enterBill(s, Math.round(base.bill));
        assert.ok(Math.abs(price(s).total - base.total) <= 5, `${label} both`);
        delete s.household.homeValue;
        assert.ok(Math.abs(price(s).total - base.total) <= 5, `${label} bill`);
        delete s.homeOverrides;
        s.tenure = "renter";
        const tenant = price(s);
        s.household.monthlyQualifyingRent = rent.value;
        assert.equal(price(s).total, tenant.total, `${label} rent`);
        // Each published bill is below $10k. Bound gross changes by that
        // levy and annual rent credits by one third of changed annual rent.
        const sample = (age === 35 ? -1 : 1) * (income === 30000 ? 0.01 : 0.1);
        for (const change of process.env.FULL_HOME_SWEEP ? [-0.1, -0.01, 0.01, 0.1] : [sample]) {
          delete s.homeOverrides;
          s.tenure = "renter";
          s.household = { monthlyQualifyingRent: Math.round(rent.value * (1 + change)) };
          const changed = price(s);
          assert.ok(
            Math.abs(changed.total - tenant.total) <= 4 * rent.value * Math.abs(change) + 5,
            `${label} changed rent`,
          );
          s.household.qualifyingRentMonths = 12;
          assert.equal(price(s).total, changed.total, `${label} rent and months`);
          s.tenure = "owner";
          s.household = { homeValue: Math.round(value.value * (1 + change)) };
          const limit = 10000 * Math.abs(change) + 5;
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed value`);
          enterBill(s, Math.round(Math.round(base.bill) * (1 + change)));
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed both`);
          delete s.household.homeValue;
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed bill`);
        }
      }
  }
});

test("fixed exemptions, a school ceiling, a growth cap and the displayed home denominator", () => {
  const s = household("CA");
  s.household.homeValue = 770700 * 1.1;
  assert.equal(price(s).bill.toFixed(2), "2130.00");
  assert.equal(price(s, "US-TX").bill.toFixed(2), "2880.00");
  assert.equal(price(s, "US-IL").bill.toFixed(2), "3408.00");
  assert.equal(price(s, "US-MD").bill.toFixed(2), "2880.00");
  const ne = price(s, "US-NE");
  assert.equal(ne.bill.toFixed(2), "3872.02");
  const ptc = ne.result.inputs.nePtcQualifiedPaid;
  assert.ok(ptc && ptc.status === "available");
  assert.equal(ptc.value, 57);
  assert.equal(price(s, "US-MA").result.inputs.maExampleAssessment, 550000);
  assert.equal(price(s, "US-VA").bill.toFixed(2), "1650.00");
  const mn = price(s, "US-MN");
  assert.equal(mn.bill.toFixed(2), "4400.00");
  assert.equal(mn.result.incomeTax.status, "complete");
  assert.equal(mn.result.incomeTax.value.stateTaxes[0].returnLines["credit:mn-homeowner-refund:applied"], 2734);
  s.household.homeValue = 770700 * 0.9;
  assert.equal(price(s, "US-TX").bill.toFixed(2), "2320.00");
  s.household.homeValue = 770700 * 2;
  assert.equal(price(s, "US-IN").bill.toFixed(2), "2134.33");
  s.household.homeValue = 77070;
  assert.equal(price(s, "US-WA").bill, 0);
  assert.equal(price(s, "US-CO").bill.toFixed(2), "100.15");
  assert.equal(price(s, "US-NC").bill, 50);
  assert.equal(price(s, "US-NY").bill, 150);
});

test("Maine removes utilities once from the visitor's gross rent and preserves filed qualifying rent", () => {
  const s = household("ME", 35, 35000);
  s.tenure = "renter";
  s.household.monthlyQualifyingRent = 1329;
  s.household.qualifyingRentMonths = 12;
  s.filingUnit.meDisabledVeteran = false;
  assert.equal(price(s).total.toFixed(2), "5249.12");
  const filed = calculateHousehold(
    s,
    { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { requireExplicitAnswers: true },
  );
  assert.equal(filed.results[0].tax.netYearlyTax?.toFixed(2), "4890.12");
  s.household.monthlyQualifyingRent = 0;
  assert.equal(price(s).total.toFixed(2), "5949.12");
});

test("Home shows the Montana levy after PTAP and Minnesota before M1PR", () => {
  const mt = household("MT", 35, 30000);
  assert.equal(price(mt).bill.toFixed(2), "1843.56");
  const mn = household("MN");
  assert.equal(price(mn).bill, 4000);
  enterBill(mn, 4000);
  assert.equal(price(mn).total.toFixed(2), "17685.37");
  assert.ok(mn.homeOverrides);
  mn.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(price(mn).total.toFixed(2), "20107.37");
});

test("personal answers beat the parcel, even a zero or an explicit relief choice", () => {
  for (const state of ["WY", "NJ"]) {
    const s = household(state, 35);
    enterBill(s, 2000);
    const original = structuredClone(s);
    const separate = price(s);
    assert.deepEqual(s, original);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    assert.equal(price(s).total, separate.total);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    assert.ok(price(s).total > separate.total + 500);
  }
  const nj = household("NJ", 70, 30000);
  enterBill(nj, 9000);
  nj.filingUnit.njPropertyPayments = 0;
  nj.filingUnit.njWorksheetH = 9000;
  assert.equal(price(nj).total.toFixed(2), "12918.63");
  const ks = household("KS", 70, 30000);
  ks.homeOverrides = { home: ks.home, year: ks.year, annualPropertyBill: 3000, ksHomestead: { svrBaseYear: false } };
  assert.equal(price(ks).total.toFixed(2), "7343.64");
  const nh = household("NH", 70, 30000);
  nh.household.homeValue = 200000;
  nh.nhHomesteadRelief = { assessedValueAfterExemptions: 0 };
  assert.ok(!price(nh).result.inputs.seniorLaunchParcel);
  enterBill(nh, 0);
  assert.equal(price(nh).bill, 0);
  const ne = household("NE", 70, 30000);
  ne.homeOverrides = { year: 2026, home: ne.home, annualPropertyBill: 3520, nePtcQualifiedPaid: 0 };
  assert.equal(price(ne).total.toFixed(2), "7355.22");
});

test("year data ties each payment convention to a loaded program and source", () => {
  for (const rule of Object.values(policy.exemptions))
    for (const source of rule.sources) assert.ok(year.sources[source], source);
  const programs = year.jurisdictions.flatMap(j =>
    j.housingCredits.status === "available" ? j.housingCredits.programs : [],
  );
  for (const [id, rule] of Object.entries(policy.programs)) {
    assert.ok(
      programs.some(p => p.program === id),
      id,
    );
    for (const source of rule.sources) assert.ok(year.sources[source], source);
  }
});
