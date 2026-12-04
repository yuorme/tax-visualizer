import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import households from "../p8b/households.json" with { type: "json" };
import golden from "./golden-batch1.json" with { type: "json" };

const year = loadYear(2026);
const codes = ["AZ", "ID", "NV", "UT"] as const;

function moved(id: string, home: UsScenario["home"]) {
  const saved = households.find(household => household.id === id);
  assert.ok(saved, id);
  return changeHome(parseScenario(saved.scenario), home);
}

function near(actual: number | null | undefined, expected: number, field: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-8, `${field}: ${actual} != ${expected}`);
}

for (const code of codes) {
  const home = `US-${code}` as const;
  const column = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(column, home);
  for (const [id, expected] of Object.entries(golden[code])) {
    test(`West batch 1 ${code} production household ${id}`, () => {
      const { results } = calculateHousehold(moved(id, home), year);
      const bar = results.find(r => r.jurisdiction === home);
      assert.ok(bar, home);
      if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      const winner = bar.incomeTax.value;
      near(winner.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(winner.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.equal(winner.stateReturn.bases.length, 1);
      assert.equal(winner.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
      assert.equal(winner.stateReturn.bases[0].federalTaxSubtraction, 0);
      near(winner.score, expected.score, "combined income tax");

      const lines: Record<string, number> = expected.lines;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
      assert.equal(bar.tax.status, "complete");
      assert.equal(bar.tax.eligibleForRanking, true);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
    });
  }

  test(`West batch 1 ${code} publisher packets reproduce production defaults`, () => {
    const packet = (kind: string) =>
      readPinned(fileURLToPath(new URL(`../p4-w/inputs/${code}-${kind}.json`, import.meta.url)));
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs")).sales.spending, column.sales.spending);
    // The collector can append caveats to the derived local-income evidence.
    const values = (value: unknown) =>
      JSON.parse(JSON.stringify(value, (key, entry) => (key === "evidence" ? undefined : entry)));
    assert.deepEqual(values(deriveLocalIncome(packet("local-income")).localIncome), values(column.localIncome));
  });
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
