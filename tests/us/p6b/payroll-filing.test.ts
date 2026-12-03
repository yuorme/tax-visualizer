import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { complete, inputFor as northeastInput } from "../p6a-ne/helpers.ts";
import { inputFor as southAtlanticInput } from "../p6a-sa/helpers.ts";
import { calculator, data, near } from "./helpers.ts";
import cases from "./payroll-filing-golden.json" with { type: "json" };

for (const fixture of cases) {
  for (const preliminary of [true, false]) {
    test(`payroll filing threshold: ${fixture.id} (${preliminary ? "preliminary" : "final"})`, () => {
      const input =
        fixture.jurisdiction === "US-NJ"
          ? northeastInput({
              jurisdiction: "US-NJ",
              wages: fixture.wages,
              traditional: fixture.reductions,
              preliminary,
            })
          : southAtlanticInput({
              jurisdiction: "US-VA",
              wages: fixture.wages,
              premiums: fixture.reductions,
              preliminary,
            });
      const federal = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
      const [base] = complete(calculateStateBase(input));
      const scheduleData = data.jurisdictions.find(j => j.jurisdiction === fixture.jurisdiction);
      assert.ok(scheduleData);
      const schedule = complete(calculator({ ...input, base, data: scheduleData }));
      near(schedule.taxBeforeCredits, fixture.tax, 1e-12);
      assert.equal(base.returnLines.belowFilingThreshold, fixture.exempt);
      assert.equal(base.adjustedGrossIncome, fixture.stateIncome);
      assert.equal(base.taxableIncome, fixture.taxable);
      assert.equal(base.subtractions, fixture.stateSubtractions);
      assert.equal(federal.adjustedGrossIncome, fixture.w2Total);
    });
  }
}
