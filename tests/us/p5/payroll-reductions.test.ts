import assert from "node:assert/strict";
import test from "node:test";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { complete, data, scenario } from "./helpers.ts";
import cases from "./payroll-reductions-golden.json" with { type: "json" };

for (const fixture of cases) {
  test(`accepted payroll reductions: ${fixture.id}`, () => {
    const household = scenario([fixture.gross]);
    Object.assign(household.filingUnit.adults[0], {
      age: fixture.age,
      annualHealthPremium: fixture.premium,
      traditional401kAnnual: fixture.traditional,
      roth401kAnnual: fixture.roth,
    });
    const [worker] = complete(calculateWageBases(household, data));
    assert.equal(worker.socialSecurityWages, fixture.ficaWages);
    assert.equal(worker.medicareWages, fixture.ficaWages);
    assert.equal(worker.federalIncomeWages, fixture.incomeWages);
    assert.equal(worker.traditional401kReduction, fixture.acceptedTraditional);
    assert.equal(worker.roth401kPayment, fixture.acceptedRoth);
  });
}
