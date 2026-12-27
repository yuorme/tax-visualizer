import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = productionYear(2026);
const view = viewSchema.parse({});

function local(scenario: UsScenario, kind: "county" | "city", year = data) {
  const estimate = topicEstimate({ scenario }, year, []);
  const { home } = estimate;
  assert.equal(home.status, "available");
  assert.equal(home.tax.status, "complete");
  const field = fieldsFor("Household", scenario, view, estimate).find(f => f.id === `${kind}EffectivePercentOfGross`);
  assert.ok(field?.set);
  const charge = home.tax.lines.find(l => l.id === `${kind}-income`)?.amount;
  assert.ok(charge !== undefined);
  return { field, charge, total: home.tax.netYearlyTax.toFixed(2), set: field.set };
}

test("#1274 uses the Michigan city returns until a wage percentage is entered", () => {
  const s = defaultUsScenario();
  s.home = "US-MI";
  s.household = { homeValue: 544562, annualMortgageInterest: 7311 };
  const unit = s.filingUnit;
  unit.filingStatus = "head-of-household";
  Object.assign(unit.adults[0], { age: 73, grossAnnualWages: 18409 });
  unit.dependents = [
    {
      id: "dependent-1",
      age: 5,
      eligibleSsn: true,
      monthsInHome: 12,
      relationship: "child",
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
    },
  ];
  unit.dependentCare = { persons: [{ personId: "dependent-1", ageAtCare: 5, netExpenses: 3000 }] };
  const blank = local(s, "city");
  assert.equal(blank.total, "1543.61");
  assert.equal(blank.field.entry, "");
  assert.equal(blank.field.entered, false);
  assert.equal(blank.field.effective, "Estimated annual tax $22.58");
  assert.equal(blank.charge.toFixed(2), "22.58");
  assert.equal(blank.field.resolved, null); // No percentage was used on gross wages.
  assert.doesNotMatch(blank.field.hint ?? "", /0\.246449/);
  blank.set(blank.field.entry);
  const saved = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(saved);
  assert.equal(saved.homeOverrides?.cityEffectivePercentOfGross, undefined);
  assert.equal(local(saved, "city").total, "1543.61");

  // #1274's old prefill is still a valid override. It adds $45.36887 on $18,409
  // instead of the $22.58061 city estimate, so zero leaves $1,521.02.
  for (const [rate, total] of [
    ["0.24644940799084983", "1566.39"],
    ["0", "1521.02"],
  ]) {
    blank.set(rate);
    const typed = local(s, "city");
    assert.equal(typed.field.entry, rate);
    assert.equal(typed.field.entered, true);
    assert.equal(typed.total, total);
  }
  blank.set("");
  assert.equal(local(s, "city").field.entry, "");
  assert.equal(local(s, "city").total, "1543.61");
});

test("Detroit alone uses the filed amount, including the exemption", () => {
  // Isolate the Detroit return in the population weights. Form 5118 in p812:
  // ($75,000 − $600) × 2.4% = $1,785.60, filed as $1,786.
  const s = defaultUsScenario();
  s.home = "US-MI";
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 75000, annualHealthPremium: 0 });
  const mi = data.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(mi && mi.localIncome.status === "available");
  const area = mi.localIncome.population?.areas.find(a => a.levies.some(l => l.id === "mi-detroit"));
  assert.ok(area);
  const population = { areas: [area], stateTotal: area.residents };
  const year = { ...data, jurisdictions: [{ ...mi, localIncome: { ...mi.localIncome, population } }] };
  const city = local(s, "city", year);
  assert.equal(city.field.entry, "");
  assert.equal(city.field.effective, "Estimated annual tax $1,786.00");
  city.set("2.4");
  assert.equal(local(s, "city", year).charge, 1800);
});

test("Michigan still shows an entered zero with a separate retirement charge", () => {
  const s = defaultUsScenario();
  s.home = "US-MI";
  s.tenure = "renter";
  const adult = s.filingUnit.adults[0];
  Object.assign(adult, { age: 50, grossAnnualWages: 20000, annualHealthPremium: 0, annualQualifyingPension: 5000 });
  adult.iaSurvivorPensions = [
    {
      amount: 5000,
      beneficiary: "insurable-interest",
      inheritedIra: true,
      coveredPublicSafetyPlan: false,
      decedentWouldQualifyByAgeOrDisability: true,
    },
  ];
  const blank = local(s, "city");
  assert.equal(blank.field.entry, "");
  blank.set("0");
  const mixed = local(s, "city");
  assert.equal(mixed.field.entry, "0");
  assert.equal(mixed.field.entered, true);
  assert.equal(mixed.charge.toFixed(2), "2.63"); // p812, exemptions already used by wages
});

test("Hamilton County uses CT-40 while the Indiana city rate remains zero", () => {
  const s = defaultUsScenario();
  s.home = "US-IN";
  s.tenure = "renter";
  s.household = { monthlyQualifyingRent: 3000, qualifyingRentMonths: 1 };
  s.homeOverrides = { home: s.home, year: s.year, inCountyFips: "057" };
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 70000, annualHealthPremium: 0 });
  // p608-in: ($70,000 − $3,000 rent − $1,000 exemption) × 1.1%.
  const county = local(s, "county");
  assert.equal(county.field.entry, "");
  assert.equal(county.field.effective, "Estimated annual tax $726.00");
  assert.equal(local(s, "city").field.entry, "0");
  delete s.homeOverrides;
  assert.equal(local(s, "county").field.effective, "Estimated annual tax $1,157.33");
});

test("Missouri can still prefill the earnings rate when all gross wages count", () => {
  const s = defaultUsScenario();
  s.home = "US-MO";
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 70000, annualHealthPremium: 0 });
  const blank = local(s, "city");
  assert.ok(Number(blank.field.entry) > 0);
  blank.set(blank.field.entry);
  assert.equal(local(s, "city").total, blank.total);
});

for (const [home, kind] of [
  ["US-IA", "city"],
  ["US-IA", "county"],
  ["US-PA", "city"],
  ["US-MO", "city"],
] as const)
  test(`${home} ${kind} shows a bill, with an independent gross-pay override`, () => {
    const s = defaultUsScenario();
    s.home = home;
    Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 70000, annualHealthPremium: 2000 });
    const blank = local(s, kind);
    assert.equal(blank.field.entry, "");
    const charge = blank.charge.toLocaleString("en-US", { style: "currency", currency: "USD" });
    assert.equal(blank.field.effective, `Estimated annual tax ${charge}`);
    blank.set("1");
    assert.equal(local(s, kind).field.entry, "1");
    assert.equal(local(s, kind).charge, 700);
    blank.set("0");
    assert.equal(local(s, kind).charge, 0);
    blank.set("");
    assert.equal(local(s, kind).total, blank.total);
  });
