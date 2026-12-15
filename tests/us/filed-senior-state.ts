// State worksheets with a filed federal AGI and EIC. These fixtures isolate state worksheets pending complete jurisdiction verification.
import assert from "node:assert/strict";
import type { UsScenario } from "../../src/us/contracts/household.ts";
import { stateBaseCandidates } from "../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../src/us/engine/state/schedules/index.ts";
import { complete, input as creditInput } from "./p6c-sc/helpers.ts";
import { year } from "./p414-south-central/production.ts";

export function filedSeniorState(scenario: UsScenario, agi: number, federalEitc = 0) {
  const fixture = creditInput(
    {
      id: "filed-senior-return",
      jurisdiction: scenario.home,
      income: agi,
      federalEitc,
      status: scenario.filingUnit.filingStatus,
      wages: scenario.filingUnit.adults.map(a => a.grossAnnualWages),
      premium: scenario.filingUnit.adults[0].annualHealthPremium,
      tenure: scenario.tenure,
      expected: {},
      tax: 0,
      net: 0,
    },
    year,
  );
  assert.equal(fixture.federal.pass, "final");
  const input = {
    ...fixture,
    // The fixture creates positional IDs. Preserve ownership when spouses change order.
    workers: fixture.workers.map((worker, i) => ({ ...worker, workerId: scenario.filingUnit.adults[i].id })),
    filingUnit: scenario.filingUnit,
    federal: fixture.federal,
    pass: "final" as const,
    federalTaxSubtraction: 0,
  };
  // The fixtures check the state return for the federal filing unit under the standard deduction.
  const candidates = complete(stateBaseCandidates(input, { federalData: year.federal }));
  const returns = [...candidates]
    .filter(c => c.filing === "federal-unit")
    .map(({ bases }) => {
      assert.equal(bases.length, 1);
      const [base] = bases;
      const schedule = complete(calculateStateSchedule({ ...input, base }));
      const tax = complete(createStateCreditCalculator({ federalData: year.federal })({ ...input, base, schedule }));
      return { base, schedule, tax };
    });
  assert.ok(returns.length);
  return returns.reduce((best, next) => (next.tax.netIncomeTax < best.tax.netIncomeTax ? next : best));
}
