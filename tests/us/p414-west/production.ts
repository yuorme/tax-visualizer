import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { fileURLToPath } from "node:url";
import { deriveAlaskaSpending } from "../../../scripts/us/derive/alaska-spending.ts";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import households from "../p8b/households.json" with { type: "json" };

export let year = productionYear(2026);
beforeEach(() => {
  year = productionYear(2026);
});

interface ExpectedHousehold {
  elections: { federal: string; state: string };
  payment: number;
  federalTaxable: number;
  stateTaxable: number;
  federalTaxSubtraction?: number;
  score: number;
  netYearlyTax: number;
  lines: Record<string, number | null>;
}

export function moved(id: string, home: UsScenario["home"]) {
  const saved = households.find(household => household.id === id);
  assert.ok(saved, id);
  const scenario = changeHome(parseScenario(saved.scenario), home);
  // Both full-year jobs in the NM worksheet cover all four quarter-ends.
  if (home === "US-NM" && id === "tx-renting-family") scenario.nmCoveredQuarters = { first: 4, second: 4 };
  if (home === "US-OR") {
    scenario.orWbfHours = Object.fromEntries(scenario.filingUnit.adults.map(a => [a.id, "untracked-flat"]));
    for (const a of scenario.filingUnit.adults) a.orSevereDisability = false;
  }
  // The ordinary Hawaii fixtures assume no N-172 claim or county income credit.
  if (home === "US-HI") scenario.seniorResidence = "launch-2026";
  // Both Utah fixtures assume no prior survivor claim.
  if (home === "US-UT") scenario.seniorResidence = "launch-2026";
  return scenario;
}

export function near(actual: number | null | undefined, expected: number, field: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-8, `${field}: ${actual} != ${expected}`);
}

export function registerHouseholdTests(
  batch: number,
  home: UsScenario["home"],
  golden: Record<string, ExpectedHousehold>,
) {
  const code = home.slice(3);
  const column = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(column, home);
  for (const [id, expected] of Object.entries(golden)) {
    test(`West batch ${batch} ${code} production household ${id}`, () => {
      const scenario = moved(id, home);
      const { results } = calculateHousehold(scenario, year);
      const bar = results.find(r => r.jurisdiction === home);
      assert.ok(bar, home);
      if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      const winner = bar.incomeTax.value;
      near(winner.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(winner.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.equal(winner.stateReturn.bases.length, 1);
      assert.equal(winner.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
      assert.equal(winner.stateReturn.bases[0].federalTaxSubtraction, expected.federalTaxSubtraction ?? 0);
      near(winner.score, expected.score, "combined income tax");

      const { lines } = expected;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) {
        const amount = lines[line.id];
        if (amount === null) assert.equal(line.status, "inapplicable", line.id);
        else near(line.amount, amount, line.id);
      }
      assert.equal(bar.tax.status, "complete");
      assert.equal(bar.tax.eligibleForRanking, true);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
    });
  }

  test(`West batch ${batch} ${code} publisher packets reproduce production defaults`, () => {
    const packet = (kind: string) =>
      readPinned(fileURLToPath(new URL(`../p4-w/inputs/${code}-${kind}.json`, import.meta.url)));
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    const { sales } =
      column.sales.spending.method === "bls-alaska"
        ? deriveAlaskaSpending(packet("alaska-spending"))
        : deriveIrsSpending(packet("irs"));
    assert.deepEqual(sales.spending, column.sales.spending);
    // The collector can append caveats to the derived local-income evidence.
    const values = (value: unknown) =>
      JSON.parse(JSON.stringify(value, (key, entry) => (key === "evidence" ? undefined : entry)));
    if (code === "CO") {
      assert.equal(column.localIncome.status, "available");
      // The original packet contains the complete benchmark. #1202 tests the fixed monthly city fee schedules.
      const { fixedMonthlyCityFees, ...benchmark } = column.localIncome;
      assert.equal(fixedMonthlyCityFees?.program, "co-city-occupational-fees-v1");
      assert.deepEqual(values(deriveLocalIncome(packet("local-income")).localIncome), values(benchmark));
    } else {
      assert.deepEqual(values(deriveLocalIncome(packet("local-income")).localIncome), values(column.localIncome));
    }
  });
}
