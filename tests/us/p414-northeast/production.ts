import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { complete as covered } from "../../../scripts/us/test-fixtures/complete.ts";
import { type Fixture, scheduleInput } from "../../../scripts/us/test-fixtures/schedule-input.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import households from "../p8b/households.json" with { type: "json" };
import { complete, moved, near, year } from "../p414-south-central/production.ts";
import imports from "./imports-batch1.json" with { type: "json" };

export { child, household, incomplete, near, year } from "../p414-south-central/production.ts";

type Home = UsScenario["home"];
type Year = typeof year;
export type Status = NonNullable<Fixture["filingStatus"]>;

export function column(home: Home, data = year) {
  const match = data.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(match, home);
  return match;
}

export function forState(home: Home, data = year) {
  return { ...data, jurisdictions: [column(home, data)] };
}

export function stateResult(scenario: UsScenario, data = year) {
  return complete(scenario, forState(scenario.home, data));
}

export function schedule(home: Home, status: Status, taxable: number, agi = taxable, data = year) {
  const input = scheduleInput(
    {
      id: "production",
      jurisdiction: home,
      filingStatus: status,
      wages: status === "married-filing-jointly" ? [agi, 0] : [agi],
      taxableIncome: taxable,
      agi,
      returnLines: { federalAlternativeMinimumTax: 0, federalTentativeMinimumTax: 0 },
      calculation: "Published schedule before credits",
    },
    column(home, data),
  );
  return covered(calculateStateSchedule(input));
}

interface ExpectedHousehold {
  elections: { federal: string; state: string };
  payment: number;
  federalTaxable: number;
  stateTaxable: number[];
  score: number;
  netYearlyTax: number;
  lines: Record<string, number>;
}

export function verifyHousehold(home: Home, id: string, expected: ExpectedHousehold, data: Year = year) {
  const { bar, income } = complete(moved(id, home), data);
  assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
  near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
  near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
  assert.deepEqual(
    income.stateReturn.bases.map(base => base.taxableIncome),
    expected.stateTaxable,
  );
  assert.ok(income.stateReturn.bases.every(base => base.federalTaxSubtraction === 0));
  near(income.score, expected.score, "combined income tax");
  assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(expected.lines).sort());
  for (const line of bar.tax.lines) near(line.amount, expected.lines[line.id], line.id);
  near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
  near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
  assert.equal(bar.healthCost.status, "complete");
  assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
}

export function registerPacketTest(home: Home) {
  const code = home.slice(3);
  test(`${code} collector packets reproduce production defaults`, () => {
    const state = column(home);
    const packet = (kind: string) =>
      readPinned(fileURLToPath(new URL(`../${imports.commit}/packets/${code}-${kind}.json`, import.meta.url)));
    const { gasoline: _gasoline, ...driving } = state.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, state.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, state.sales.spending);
    assert.deepEqual(deriveLocalIncome(packet("local-income")).localIncome, state.localIncome);
  });
}
