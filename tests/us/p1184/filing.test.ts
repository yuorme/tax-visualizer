import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import {
  marylandLocalPayment,
  marylandLocalTaxes,
} from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, inputFor } from "../p6a-sa/helpers.ts";
import { near, year } from "../p414-midwest/production.ts";

function filed(preliminary: boolean, wages: number, eic: number, city = 0, dependentSsn = true) {
  const input = inputFor({
    jurisdiction: "US-MD",
    wages: [wages],
    preliminary,
    status: "head-of-household",
    dependents: 1,
    dependentSsn: [dependentSsn],
  });
  const md = year.jurisdictions.find(j => j.jurisdiction === "US-MD");
  assert.ok(md && md.localIncome.status === "available");
  input.data = md;
  const county = md.localIncome.countyEffectivePercentOfGross;
  assert.equal(county.status, "available");
  input.jurisdictionInputs.countyEffectivePercentOfGross = { ...county, origin: "Default" };
  input.jurisdictionInputs.cityEffectivePercentOfGross = {
    status: "available",
    origin: "User-entered",
    unit: "percent",
    estimated: false,
    value: city,
  };
  federalLines(input).earnedIncomeCredit = eic;
  const options = { federalData: year.federal };
  const base = complete(calculateStateBase(input, options))[0];
  const schedule = complete(calculateStateSchedule({ ...input, base }));
  const stage = { ...input, base, schedule };
  const state = complete(createStateCreditCalculator(options)(stage));
  const local = marylandLocalTaxes(stage, year.federal, state);
  if (city) near(marylandLocalPayment(stage, local), (wages * city) / 100, "entered city payment");
  return local;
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
      const entered = filed(preliminary, wages, 4380, 1);
      near(entered.returnLines.cityIncomeTax, wages / 100, "city");
      assert.equal(entered.localSupplement?.amount, state.localSupplement?.amount);
      assert.equal(filed(preliminary, wages, 0).localSupplement, undefined);
    }
  });

  test(`An ITIN child alone does not extend county eligibility, preliminary ${preliminary}`, () => {
    const state = filed(preliminary, 25000, 0, 0, false);
    assert.equal(state.refundableCredits.find(c => c.programId === "md-eitc-reconciliation:refundable")?.amount, 1404);
    assert.equal(state.localSupplement, undefined);
  });
}
