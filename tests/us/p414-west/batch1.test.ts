import assert from "node:assert/strict";
import test from "node:test";
import { validateYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden-batch1.json" with { type: "json" };
import { moved, registerHouseholdTests, year } from "./production.ts";

for (const code of ["AZ", "ID", "NV", "UT"] as const) {
  registerHouseholdTests(1, `US-${code}`, golden[code]);
}

for (const [home, section, program, field, gapPath] of [
  ["US-AZ", "credits", "az-family-income-credit", "dependent-count-cap", "dependent-count-cap"],
  ["US-ID", "schedule", "id-permanent-building-fund", "wage-only-filing-threshold", "US-ID.incomeTax.schedule"],
  ["US-NV", "schedule", "nv-wage-tax-zero", "amount", "US-NV.incomeTax.schedule"],
  ["US-UT", "credits", "ut-at-home-parent", "infant-age-at-year-end", "infant-age-at-year-end"],
] as const) {
  test(`West batch 1 ${home} reports a coverage gap without ${field}`, () => {
    const scenario = moved("tx-renting-family", home);
    if (home === "US-UT") {
      // Put the at-home-parent rule in range with a newborn and a parent with zero wages.
      Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: 49000, traditional401kAnnual: 0 });
      scenario.filingUnit.adults[1].grossAnnualWages = 0;
      scenario.filingUnit.dependents[0].age = 0;
      const bar = calculateHousehold(scenario, year).results.find(r => r.jurisdiction === home);
      assert.ok(bar && bar.incomeTax.status === "complete");
      assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["credit:ut-at-home-parent:entitlement"], 100);
    }
    const data = structuredClone(year);
    const column = data.jurisdictions.find(j => j.jurisdiction === home);
    assert.ok(column);
    const set = column.incomeTax[section];
    assert.ok(set.status === "available");
    const rule = set.programs.find(p => p.id === program);
    assert.ok(rule && Object.hasOwn(rule.params, field));
    delete rule.params[field];

    const bar = calculateHousehold(scenario, validateYear(data)).results.find(r => r.jurisdiction === home);
    assert.ok(bar);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.ok(
      bar.incomeTax.gaps.some(gap => gap.path === gapPath),
      JSON.stringify(bar.incomeTax.gaps),
    );
    assert.equal(bar.tax.status, "incomplete");
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
  });
}

for (const [filingStatus, wages, charge] of [
  ["single", 16099, 0],
  ["single", 16100, 10],
  ["head-of-household", 24149, 0],
  ["head-of-household", 24150, 10],
  ["married-filing-jointly", 32199, 0],
  ["married-filing-jointly", 32200, 10],
] as const) {
  test(`Production Idaho building-fund charge for ${filingStatus} at $${wages}`, () => {
    const scenario = moved("tx-renting-family", "US-ID");
    const filing = scenario.filingUnit;
    filing.filingStatus = filingStatus;
    const joint = filingStatus === "married-filing-jointly";
    if (!joint) filing.adults.pop();
    if (filingStatus !== "head-of-household") filing.dependents = [];
    Object.assign(filing.adults[0], {
      grossAnnualWages: joint ? 16000 : wages,
      annualHealthPremium: 0,
      traditional401kAnnual: 0,
    });
    if (joint) filing.adults[1].grossAnnualWages = wages - 16000;

    const bar = calculateHousehold(scenario, year).results.find(r => r.jurisdiction === "US-ID");
    assert.ok(bar && bar.incomeTax.status === "complete");
    assert.equal(bar.tax.eligibleForRanking, true);
    assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["id-permanent-building-fund"], charge);
  });
}

for (const [age, entitlement] of [
  [0, 100],
  [1, 0],
] as const) {
  test(`Production Utah at-home-parent credit with a child aged ${age}`, () => {
    const scenario = moved("tx-renting-family", "US-UT");
    Object.assign(scenario.filingUnit.adults[0], { grossAnnualWages: 49000, traditional401kAnnual: 0 });
    scenario.filingUnit.adults[1].grossAnnualWages = 0;
    scenario.filingUnit.dependents[0].age = age;

    const bar = calculateHousehold(scenario, year).results.find(r => r.jurisdiction === "US-UT");
    assert.ok(bar && bar.incomeTax.status === "complete");
    assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["credit:ut-at-home-parent:entitlement"], entitlement);
  });
}
