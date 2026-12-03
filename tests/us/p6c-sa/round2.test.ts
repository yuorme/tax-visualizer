import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { inputFor as baseInputFor } from "../p6a-sa/helpers.ts";
import { calculate, complete, data, input } from "./helpers.ts";

test("GA Form 500 line 19 uses the state base election for a resident with qualifying mortgage interest", () => {
  const context = baseInputFor({
    jurisdiction: "US-GA",
    wages: [95000],
    mortgage: 25000,
    stateElection: "itemized",
    federalElection: "itemized-income-tax",
  });
  const [base] = complete(calculateStateBase(context, { federalData: data.federal }));
  assert.equal(base.deduction, 25000);
  assert.equal(base.taxableIncome, 70000);
  const scheduleFile = new URL("../p6b/inputs/2026/south-atlantic/GA.yaml", import.meta.url);
  const scheduleState = jurisdictionDataSchema.parse(parse(readFileSync(scheduleFile, "utf8")));
  const creditState = data.jurisdictions.find(j => j.jurisdiction === "US-GA");
  assert.ok(creditState);
  const schedule = complete(calculateStateSchedule({ ...context, data: scheduleState, base }));
  assert.equal(schedule.taxBeforeCredits, 3493);
  const result = complete(calculate({ ...context, data: creditState, base, schedule }));
  assert.equal(result.nonrefundableCredits.find(c => c.programId === "ga-eligible-itemizer")?.amount, 300);
  assert.equal(result.netIncomeTax, 3193);
});

test("MD under-60 subsidy disqualification resolves even when rent and rental months are missing", () => {
  const value = input({
    id: "subsidized-parent",
    jurisdiction: "US-MD",
    programs: ["md-renters-credit-v1"],
    tenure: "renter",
    subsidy: "subsidized",
    income: 11000,
    childAges: [6],
    tax: 0,
    expected: {},
    net: 0,
  });
  value.jurisdictionInputs.annualQualifyingRent = { status: "missing", unit: "USD/year", reason: "Unknown rent" };
  value.quantities.qualifyingRentMonths = { status: "missing", unit: "months", reason: "Unknown months" };
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 0);
});

test("MD older subsidized renters need actual qualifying rent to establish a zero from rent", () => {
  const value = input({
    id: "older-tenant",
    jurisdiction: "US-MD",
    programs: ["md-renters-credit-v1"],
    tenure: "renter",
    subsidy: "subsidized",
    income: 11000,
    adultAge: 61,
    annualRent: 1000,
    tax: 0,
    expected: {},
    net: 0,
  });
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 0);
  value.quantities.rentBasis = "acs-gross-rent-proxy";
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
  if (result.status === "incomplete") assert.ok(result.gaps.some(g => g.reason.includes("actual occupancy rent")));
  value.quantities.qualifyingRentMonths = { status: "missing", unit: "months", reason: "Unknown months" };
  value.quantities.rentBasis = "actual-qualifying-rent";
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 0);
});
