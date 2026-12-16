import assert from "node:assert/strict";
import test from "node:test";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { number } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { calculate, candidate } from "../p5/helpers.ts";
import { complete as filedComplete, calculate as filedCredits, input as filedInput } from "../p6c-w/helpers.ts";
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
    if (home === "US-SD") {
      assert.match(JSON.stringify(calculateHousehold(s, data).results[0].incomeTax), /sdSeniorSalesTaxRefund/);
      s.seniorResidence = "launch-2026"; // Prior income of $35,000 rules out the refund.
    }
    const senior = complete(s, data);
    assert.equal(senior.income.federal.taxableIncome, 25850);
    assert.equal(senior.tax("federal-income"), 2857);
    assert.equal(senior.tax("property"), 0);
    near(senior.bar.tax.netYearlyTax, expected.seniorRenter, "age 65");
    Object.assign(adult, { age: 42, legallyBlind: true, januaryFirstBirthday: false });
    delete s.seniorResidence;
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
      if (home === "US-SD") {
        delete s.seniorResidence;
        assert.match(JSON.stringify(calculateHousehold(s, data).results[0].incomeTax), /sdSeniorSalesTaxRefund/);
        s.seniorResidence = "launch-2026";
      }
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

test("South Dakota prior disability can qualify a currently nonblind renter turning 65", () => {
  const s = household("US-SD", { wages: [15000], adultAge: 65, entries: { annualTaxableSpending: 10000 } });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 15000, taxable: 0, nontaxable: 15000 };
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const row = calculateHousehold(s, data).results[0];
  assert.equal(row.tax.netYearlyTax, null);
  assert.match(JSON.stringify(row.incomeTax), /sdSeniorSalesTaxRefund/);
  near(row.tax.knownTaxSubtotal - goldens["US-SD"].possibleSingleRefund, 1258.5, "with maximum refund");
  s.seniorResidence = "launch-2026";
  assert.equal(complete(s, data).bar.tax.netYearlyTax, 1758.5);
});

test("Wyoming counts the pension on both the household and filed gross-bill refund", () => {
  const s = household("US-WY", {
    wages: [20000],
    adultAge: 62,
    tenure: "owner",
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 200000;
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const owner = complete(s, data);
  assert.equal(owner.tax("federal-income"), 41704);
  assert.equal(owner.credit("wy-property-tax-refund"), 0);
  assert.equal(owner.bar.tax.netYearlyTax, goldens["US-WY"].highPensionGrossOwner);
  const input = filedInput({
    id: "filed-wy-pension",
    jurisdiction: "US-WY",
    income: 220000,
    wages: [20000],
    ownerTax: 2000,
    programs: ["wy-property-tax-refund"],
    tax: 0,
    expected: {},
    net: 0,
  });
  input.filingUnit.adults[0].annualQualifyingPension = 200000;
  assert.equal(filedComplete(filedCredits(input)).returnLines["credit:wy-property-tax-refund:applied"], 0);
});

test("Alaska before-tax spending follows the retired couple to Texas", () => {
  const profile = profiles.find(p => p.id === "mfj-senior-retired");
  assert.ok(profile);
  const scenario = profileScenario(profile, "renter", "US-AK");
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-AK", "US-TX"].includes(j.jurisdiction)) };
  const texas = calculateHousehold(scenario, data).results.find(r => r.jurisdiction === "US-TX");
  assert.equal(texas?.tax.netYearlyTax?.toFixed(2), goldens["US-AK"].retiredJointTexasFromAlaska.toFixed(2));
});

test("Juneau uses actual preceding December 31 age for the owner exemption", () => {
  const s = household("US-AK", {
    wages: [50000],
    adultAge: 64,
    tenure: "owner",
    overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const owner = complete(s, data);
  assert.equal(owner.income.federal.additionalLines.enhancedSeniorDeduction, 6000);
  assert.equal(owner.bar.tax.netYearlyTax, goldens["US-AK"].grossOwnerJanuaryBirthday);
  for (const [age, status] of [
    [65, "available"],
    [66, "missing"],
  ] as const) {
    s.filingUnit.adults[0].age = age;
    assert.equal(calculateHousehold(s, data).results[0].inputs.annualOwnerTax.status, status);
  }
});

for (const [status, wages, rebate, signed] of [
  ["single", [0], 325, goldens["US-AK"].hardship.singleAfterRebate],
  ["married-filing-jointly", [0, 0], 650, goldens["US-AK"].hardship.jointAfterRebate],
] as const) {
  test(`Juneau ${status} needs claim facts for the $${rebate} hardship rebate`, () => {
    const s = household("US-AK", {
      status,
      wages: [...wages],
      adultAge: 70,
      entries: { annualTaxableSpending: 5000 },
      overrides: { combinedSalesPercent: 5 },
    });
    const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
    const row = calculateHousehold(s, data).results[0];
    assert.equal(row.tax.netYearlyTax, null);
    assert.match(JSON.stringify(row.incomeTax), /akSeniorSalesTax/);
    assert.equal(row.tax.knownTaxSubtotal - rebate, signed);
    s.seniorResidence = "launch-2026";
    assert.equal(complete(s, data).bar.tax.netYearlyTax, goldens["US-AK"].hardship.sales);
  });
}

test("Texas entered gross bill bounds unresolved relief at the inclusive materiality limit", () => {
  const s = household("US-TX", {
    wages: [50000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 10, propertyReliefAlreadyIncluded: false },
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  assert.equal(complete(s, data).bar.tax.netYearlyTax, goldens["US-TX"].tenDollarGrossOwner);
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 15;
  assert.equal(complete(s, data).bar.tax.netYearlyTax, 6697);
  s.homeOverrides.annualPropertyBill = 15.01;
  assert.equal(calculateHousehold(s, data).results[0].tax.netYearlyTax, null);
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
  const oklahoma = rows.find(r => r.jurisdiction === "US-OK");
  assert.equal(oklahoma?.tax.netYearlyTax, null);
  assert.equal(oklahoma?.inputs.annualOwnerTax.status, "missing");
  assert.match(oklahoma.inputs.annualOwnerTax.reason, /Oklahoma senior freeze and regular and additional homestead/);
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
