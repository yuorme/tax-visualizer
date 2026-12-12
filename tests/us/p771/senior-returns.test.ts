import assert from "node:assert/strict";
import test from "node:test";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { number } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { calculate, candidate } from "../p5/helpers.ts";
import { complete, household, near, year } from "../p414-midwest/production.ts";
import goldens from "./senior-returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
test("2026 property relief parameters use assessed dollars, tax years and household income", () => {
  for (const [state, key, unit, expected] of [
    ["US-AK", "municipal-senior-age", "years", 65],
    ["US-AK", "senior-assessed-value-exemption", "USD", 150000],
    ["US-NV", "blind-assessed-value-current-roll", "USD", 5460],
    ["US-SD", "freeze-single-income-below", "USD/year", 56595],
    ["US-SD", "freeze-household-income-below", "USD/year", 66885],
    ["US-SD", "freeze-first-application-value-limit", "USD", 514500],
    ["US-SD", "freeze-residence-years", "years", 5],
    ["US-SD", "freeze-minimum-prior-occupancy", "days", 200],
    ["US-WY", "long-term-owner-minimum-age", "years", 65],
    ["US-WY", "long-term-owner-qualifying-tax-years", "years", 25],
    ["US-WY", "long-term-owner-exempt-share", "fraction", 0.5],
  ] as const) {
    const set = year.jurisdictions.find(j => j.jurisdiction === state)?.housingCredits;
    assert.ok(set?.status === "available");
    const rule = set.programs.find(p => Object.hasOwn(p.params, key));
    assert.ok(rule, key);
    assert.equal(number(rule.params, key, unit), expected, key);
  }
});

for (const [id, agi, standard, enhanced, taxable, federal] of [
  ["single-senior-retired", 23500, 18150, 6000, 0, 0],
  ["mfj-senior-retired", 41100, 35500, 12000, 0, 0],
  ["single-senior-working-pension", 140400, 18150, 2076, 120174, 21439.76],
] as const) {
  test(`${id} federal pension and Social Security worksheet`, () => {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    const s = profileScenario(profile, "renter", "US-TX");
    const result = calculate(s, candidate(), year.federal);
    assert.equal(result.adjustedGrossIncome, agi);
    assert.equal(result.deduction, standard);
    assert.equal(result.additionalLines.enhancedSeniorDeduction, enhanced);
    assert.equal(result.taxableIncome, taxable);
    near(result.netIncomeTax, federal, "Form 1040");
  });
}

for (const [code, expected] of Object.entries(goldens)) {
  const home = jurisdictionSchema.parse(code);
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
  for (const [id, totals] of Object.entries(expected.launch)) {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile, id);
    for (const tenure of ["renter", "owner"] as const) {
      test(`${code} ${id} ${tenure} matches the independent household worksheet`, () => {
        const scenario = profileScenario(profile, tenure, home);
        const row = calculateHousehold(scenario, data).results[0];
        assert.ok(row.incomeTax.status === "complete", JSON.stringify(row.incomeTax));
        if (id === "mfj-senior-working") {
          assert.equal(row.incomeTax.value.federal.taxableIncome, 40650);
          assert.equal(row.incomeTax.value.federal.netIncomeTax, 4385);
        }
        assert.equal(row.tax.netYearlyTax?.toFixed(2), totals[tenure].toFixed(2));
      });
    }
  }

  test(`${code} single renter, age and blindness independently`, () => {
    const s = household(home, { wages: [50000], adultAge: 65 });
    const adult = s.filingUnit.adults[0];
    if (home === "US-AK") Object.assign(adult, { age: 64, januaryFirstBirthday: true });
    const senior = complete(s, data);
    assert.equal(senior.income.federal.taxableIncome, 25850);
    assert.equal(senior.tax("federal-income"), 2857);
    assert.equal(senior.tax("property"), 0);
    near(senior.bar.tax.netYearlyTax, expected.seniorRenter, "age 65");
    Object.assign(adult, { age: 42, legallyBlind: true, januaryFirstBirthday: false });
    if (expected.blindRenter === null) {
      const row = calculateHousehold(s, data).results[0];
      assert.equal(row.tax.netYearlyTax, null);
      assert.match(JSON.stringify(row.incomeTax), /sdSeniorSalesTaxRefund/);
      return;
    }
    const blind = complete(s, data);
    assert.equal(blind.income.federal.taxableIncome, 31850);
    assert.equal(blind.tax("federal-income"), 3577);
    near(blind.bar.tax.netYearlyTax, expected.blindRenter, "blind only");
  });

  test(`${code} joint owner, January 1 birthday in either column, itemized net bill`, () => {
    const s = household(home, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: home !== "US-SD" });
    for (let i = 0; i < 2; i++) {
      const owner = complete(s, data);
      assert.match(owner.income.elections.federal, /^itemized/);
      assert.equal(owner.income.federal.additionalLines.enhancedSeniorDeduction, 6000);
      near(owner.tax("property"), 2000, "entered bill");
      near(owner.tax("federal-income"), expected.jointFederal, "filed federal return");
      near(owner.bar.tax.netYearlyTax, expected.jointOwner, "itemized joint return");
      s.filingUnit.adults.reverse();
    }
  });
}

test("Nevada applies the historic age-program repeal and keeps the blind property allocation separate", () => {
  const s = household("US-NV", { wages: [50000], adultAge: 70, tenure: "owner" });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  assert.equal(complete(s, data).tax("property")?.toFixed(2), "2389.25");
  s.filingUnit.adults[0].legallyBlind = true;
  const row = calculateHousehold(s, data).results[0];
  assert.equal(row.tax.netYearlyTax, null);
  assert.match(JSON.stringify(row.incomeTax), /blind assessment exemption/);
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, { annualPropertyBill: 0, propertyReliefAlreadyIncluded: false });
  assert.equal(complete(s, data).tax("property"), 0);
});

test("South Dakota tests January 1 of the refund year against the actual birthday", () => {
  const s = household("US-SD", { wages: [50000], adultAge: 66 });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  assert.equal(complete(s, data).bar.tax.netYearlyTax, 6682);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.match(JSON.stringify(calculateHousehold(s, data).results[0].incomeTax), /sdSeniorSalesTaxRefund/);
});

test("a home bill does not resolve the Texas school ceiling in a destination column", () => {
  const s = household("US-FL", {
    wages: [50000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 1234 },
  });
  const data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-FL", "US-TX", "US-OK"].includes(j.jurisdiction)),
  };
  const rows = calculateHousehold(s, data).results;
  assert.equal(rows.find(r => r.jurisdiction === "US-FL")?.inputs.annualOwnerTax.status, "available");
  const texas = rows.find(r => r.jurisdiction === "US-TX");
  assert.equal(texas?.tax.netYearlyTax, null);
  assert.equal(texas?.tax.lines.find(l => l.id === "property")?.status, "missing");
  assert.match(JSON.stringify(texas?.incomeTax), /school homestead exemption, tax ceiling/);
  assert.match(JSON.stringify(rows.find(r => r.jurisdiction === "US-OK")?.incomeTax), /unverified for US-OK/);
});

test("a Texas owner can resolve the gross bill with an actual net bill, including zero", () => {
  const s = household("US-TX", {
    wages: [50000],
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: 1500, propertyReliefAlreadyIncluded: false },
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const gross = calculateHousehold(s, data).results[0];
  assert.equal(gross.tax.netYearlyTax, null);
  near(gross.tax.knownTaxSubtotal, 3825, "independent payroll");
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  near(complete(s, data).bar.tax.netYearlyTax, 8182, "1500 net bill plus 6682");
  s.homeOverrides.annualPropertyBill = 0;
  near(complete(s, data).bar.tax.netYearlyTax, 6682, "zero net bill");
});

test("a year file without the senior program keeps its original jurisdiction guard", () => {
  const s = household("US-TX", { wages: [50000], adultAge: 65 });
  const column = structuredClone(year.jurisdictions.find(j => j.jurisdiction === s.home));
  assert.ok(column?.housingCredits.status === "available");
  for (const rule of column.housingCredits.programs) delete rule.params["senior-household-program"];
  const row = calculateHousehold(s, { ...year, jurisdictions: [column] }).results[0];
  assert.equal(row.tax.netYearlyTax, null);
  assert.equal(row.tax.knownTaxSubtotal, 3825);
  assert.match(JSON.stringify(row.incomeTax), /unverified for US-TX/);
});

test("a real bill replaces only the home parcel, and an entered value cannot inherit the launch ceiling", () => {
  const profile = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-FL");
  const columns = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-FL", "US-TX"].includes(j.jurisdiction)),
  };
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 1234 };
  const { results } = calculateHousehold(s, columns);
  const bill = (code: string) => results.find(r => r.jurisdiction === code)?.inputs.annualOwnerTax;
  assert.deepEqual(bill("US-FL"), {
    status: "available",
    origin: "User-entered",
    unit: "USD/year",
    value: 1234,
    estimated: false,
  });
  const texas = bill("US-TX");
  assert.ok(texas?.status === "available" && texas.origin === "Default");
  assert.equal(texas.value, 2700);
  assert.match(texas.evidence.derivation ?? "", /2025.*ceiling \$900/);
  s.household.homeValue = 310000;
  const changed = calculateHousehold(s, columns).results.find(r => r.jurisdiction === "US-TX");
  assert.equal(changed?.tax.netYearlyTax, null);
  assert.match(JSON.stringify(changed?.incomeTax), /school homestead exemption/);
});

test("South Dakota needs the prior claim at the applicable income ceiling, including equality", () => {
  for (const [id, key] of [
    ["single-senior-retired", "single-income-ceiling"],
    ["mfj-senior-retired", "multi-person-income-ceiling"],
  ] as const) {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    const scenario = profileScenario(profile, "renter", "US-SD");
    const sd = structuredClone(year.jurisdictions.find(j => j.jurisdiction === scenario.home));
    assert.ok(sd?.housingCredits.status === "available");
    const limit = sd.housingCredits.programs.find(p => key in p.params)?.params[key];
    assert.ok(limit && typeof limit === "object" && "value" in limit);
    const data = { ...year, jurisdictions: [sd] };
    limit.value = 35000;
    assert.match(JSON.stringify(calculateHousehold(scenario, data).results[0].incomeTax), /sdSeniorSalesTaxRefund/);
    limit.value = 34999;
    assert.equal(calculateHousehold(scenario, data).results[0].tax.status, "complete");
  }
});

test("an entered DP-8 parcel cannot use the launch property's bill", () => {
  const profile = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-NH");
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    nhHomesteadRelief: {
      assessedValueAfterExemptions: 100000,
      qualifyingHomesteadPercent: 100,
      equalizationRatio: 1,
      stateEducationTaxPerThousand: 1,
    },
  };
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const row = calculateHousehold(s, data).results[0];
  assert.equal(row.tax.netYearlyTax, null);
  assert.match(JSON.stringify(row.incomeTax), /annualPropertyBill/);
  s.homeOverrides.annualPropertyBill = 1500;
  const entered = calculateHousehold(s, data).results[0];
  assert.equal(entered.tax.netYearlyTax?.toFixed(2), "1629.89"); // $189.89 + $1,500 − $60 DP-8
});

test("the assumed Manchester award only covers its approved age band and personal exemption facts", () => {
  const profile = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(profile);
  const s = profileScenario(profile, "owner", "US-NH");
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  for (const [age, legallyBlind, available] of [
    [65, false, false],
    [66, false, true],
    [74, false, true],
    [75, false, false],
    [70, true, false],
  ] as const) {
    Object.assign(s.filingUnit.adults[0], { age, legallyBlind });
    const row = calculateHousehold(s, data).results[0];
    assert.equal(row.inputs.annualOwnerTax.status, available ? "available" : "missing");
    assert.equal(row.tax.netYearlyTax?.toFixed(2) ?? null, available ? "2402.81" : null);
  }
});
