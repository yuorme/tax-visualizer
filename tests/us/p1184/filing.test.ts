import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, inputFor } from "../p6a-sa/helpers.ts";
import { near, year } from "../p414-midwest/production.ts";

function filed(preliminary: boolean, wages: number, eic: number) {
  const input = inputFor({
    jurisdiction: "US-MD",
    wages: [wages],
    preliminary,
    status: "head-of-household",
    dependents: 1,
  });
  const md = year.jurisdictions.find(j => j.jurisdiction === "US-MD");
  assert.ok(md && md.localIncome.status === "available");
  input.data = md;
  const county = md.localIncome.countyEffectivePercentOfGross;
  assert.equal(county.status, "available");
  input.jurisdictionInputs.countyEffectivePercentOfGross = { ...county, origin: "Default" };
  federalLines(input).earnedIncomeCredit = eic;
  const options = { federalData: year.federal };
  const base = complete(calculateStateBase(input, options))[0];
  const schedule = complete(calculateStateSchedule({ ...input, base }));
  const stage = { ...input, base, schedule };
  const state = complete(createStateCreditCalculator(options)(stage));
  return marylandLocalTaxes(stage, year.federal, state);
}

for (const preliminary of [true, false]) {
  test(`Filed EIC controls on both sides of the Maryland filing floor, ${preliminary ? "preliminary" : "final"}`, () => {
    for (const [wages, tax, match] of [
      [24149, 0, 1104],
      [24150, 466, 843],
    ]) {
      const state = filed(preliminary, wages, 4380);
      assert.equal(state.taxBeforeCredits, tax);
      near(state.localSupplement?.amount, (match * 1074582) / 6265347, "county share");
      assert.equal(filed(preliminary, wages, 0).localSupplement, undefined);
    }
  });
}
