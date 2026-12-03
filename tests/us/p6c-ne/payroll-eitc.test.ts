import assert from "node:assert/strict";
import test from "node:test";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { earnedIncome } from "../../../src/us/engine/state/credits/shared.ts";
import { candidate, data as federalData, scenario } from "../p5/helpers.ts";
import { calculate, complete, input } from "./helpers.ts";
import cases from "./payroll-eitc-golden.json" with { type: "json" };

for (const fixture of cases) {
  for (const jurisdiction of ["US-ME", "US-NJ"] as const) {
    test(`payroll to ${jurisdiction} EITC: ${fixture.id}`, () => {
      const program = jurisdiction === "US-ME" ? "me-earned-income" : "nj-earned-income";
      const creditInput = input({
        id: fixture.id,
        jurisdiction,
        programs: [program],
        adultAge: 18,
        status: fixture.wages.length === 1 ? "single" : "married-filing-jointly",
        wages: fixture.wages,
        section125: fixture.premium,
        income: 0,
        tax: 0,
        expected: {},
        net: 0,
      });
      const { filingUnit, workers } = creditInput;
      const household = { ...scenario(fixture.wages), home: jurisdiction, filingUnit };
      const lines = complete(
        calculateFederal({ scenario: household, filingUnit, workers, candidate: candidate(), data: federalData }),
      );
      creditInput.federal = { pass: "final", lines };
      const result = complete(calculate(creditInput));
      const credit = result.refundableCredits.find(line => line.programId === program);
      const expected = jurisdiction === "US-ME" ? fixture.maine : fixture.newJersey;
      assert.equal(credit?.amount, expected);
      assert.equal(result.netIncomeTax, expected === 0 ? 0 : -expected);
      assert.equal(lines.earnedIncomeCredit, 0);
      assert.equal(lines.adjustedGrossIncome, fixture.income);
      assert.equal(lines.additionalLines.earnedIncome, fixture.income);
      assert.equal(earnedIncome(creditInput), fixture.income);
    });
  }
}
