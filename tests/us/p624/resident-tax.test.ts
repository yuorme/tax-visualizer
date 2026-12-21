import assert from "node:assert/strict";
import test from "node:test";
import { scheduleInput } from "../../../scripts/us/test-fixtures/schedule-input.ts";
import type { Jurisdiction, StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import owners from "./owners.json" with { type: "json" };

function column(home: Jurisdiction) {
  const data = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(data, home);
  return data;
}

for (const { state, interest, payment, federalTaxable, federalTax } of owners) {
  const published = column(`US-${state}` as Jurisdiction);
  function assertOwner(data: JurisdictionData) {
    const scenario = household(data.jurisdiction, {
      wages: [80013],
      tenure: "owner",
      entries: { homeValue: 400000, annualMortgageInterest: interest },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    if (state === "UT") scenario.seniorResidence = "launch-2026"; // No qualifying prior-year rent.
    const { income } = complete(scenario, { ...year, jurisdictions: [data] });
    assert.equal(income.elections.federal, "itemized-income-tax");
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payment, "Schedule A line 5a");
    assert.equal(income.federal.allowedSalt, payment + 2000);
    assert.equal(income.federal.taxableIncome, federalTaxable);
    assert.equal(income.federal.regularIncomeTax, federalTax);
  }
  test(`${state} original row-edge homeowner on the filed resident return`, () => assertOwner(published));

  const parameter = state === "NM" ? "table-bin" : "tax-decimal-places";
  test(`${state} changing ${parameter} breaks the published Schedule A payment`, () => {
    const mutated = structuredClone(published);
    const schedule = mutated.incomeTax.schedule;
    assert.equal(schedule.status, "available");
    const single = schedule.programs.find(p => p.filingStatuses.includes("single"));
    const datum = single?.params[parameter];
    assert.ok(datum && typeof datum === "object" && "value" in datum);
    datum.value = state === "NM" ? 1 : 2;
    assert.throws(() => assertOwner(mutated), /Schedule A line 5a/);
  });
}

type ScheduleCases = [Jurisdiction, StateFilingStatus, [taxableIncome: number, filedTax: number][]];
const cases: ScheduleCases[] = [
  [
    "US-MT",
    "single",
    [
      [47499, 2232],
      [47500, 2233],
      [47501, 2233],
      [57815, 2815],
    ],
  ],
  ["US-MT", "head-of-household", [[71260, 3349]]],
  ["US-MT", "married-filing-jointly", [[95009, 4466]]],
  [
    "US-UT",
    "single",
    [
      [94999, 4227],
      [95000, 4228],
      [95001, 4228],
    ],
  ],
  // PIT-TRT pp. T-1–T-7: irregular first two bands, Brown example, inclusive endpoints and both worksheet rates.
  [
    "US-NM",
    "single",
    [
      [0, 0],
      [60, 0],
      [61, 1],
      [100, 1],
      [101, 2],
      [99900, 4351],
      [99901, 4356],
      [100000, 4356],
      [100001, 4356],
      [100011, 4357],
      [100500, 4381],
      [210000, 9746],
      [210500, 9776],
    ],
  ],
  [
    "US-NM",
    "married-filing-jointly",
    [
      [25300, 675],
      [25301, 679],
      [25325, 679],
      [100000, 4087],
      [100500, 4112],
    ],
  ],
  [
    "US-NM",
    "head-of-household",
    [
      [25325, 679],
      [315000, 14622],
      [315500, 14652],
    ],
  ],
];

for (const [home, filingStatus, examples] of cases) {
  test(`${home} ${filingStatus} resident schedule boundaries`, () => {
    const data = column(home);
    for (const [taxableIncome, expected] of examples) {
      const input = scheduleInput(
        {
          id: "resident",
          jurisdiction: home,
          filingStatus,
          taxableIncome,
          calculation: "Filed tax",
        },
        data,
      );
      const result = calculateStateSchedule(input);
      assert.equal(result.status, "complete", JSON.stringify(result));
      assert.equal(result.value.taxBeforeCredits, expected, `taxable income ${taxableIncome}`);
    }
  });
}
