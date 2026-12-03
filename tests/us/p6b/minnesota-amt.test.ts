import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { minnesotaMinimumTax } from "../../../src/us/engine/state/schedules/minnesota.ts";
import { complete, data, type GoldenCase, inputFor } from "../p6a-mw/helpers.ts";
import golden from "./minnesota-amt-golden.json" with { type: "json" };

function projection(file: string) {
  return jurisdictionDataSchema.parse(parse(fs.readFileSync(new URL(file, import.meta.url), "utf8")));
}

const schedules = projection("inputs/2026/midwest/MN.yaml").incomeTax.schedule;
const regional = projection("../p6c-mw/inputs/2026/midwest/MN.yaml").incomeTax;
assert.equal(schedules.status, "available");
assert.equal(regional.schedule.status, "available");
assert.equal(regional.credits.status, "available");
const creditPrograms = regional.credits.programs;
function creditProgram(id: string) {
  const program = creditPrograms.find(p => p.program === id);
  assert.ok(program, id);
  return program;
}
const amt = creditProgram("mn-alternative-minimum-tax");
const marriage = creditProgram("mn-marriage-penalty-credit");
// The credit projection supplements the single brackets used by M1MA lines 12 and 16.
const directBrackets = regional.schedule.programs.find(p => p.id === "mn-schedule-single")?.params[
  "m1ma-direct-brackets"
];
assert.ok(directBrackets);
const single = schedules.programs.find(p => p.id === "mn-schedule-single");
assert.ok(single);
single.params["m1ma-direct-brackets"] = directBrackets;

type Example = Omit<GoldenCase, "expected" | "jurisdiction"> & {
  expected: (typeof golden)[number]["expected"];
  marriageCredit?: number;
  net?: number;
};
const cases = golden as Example[];

function scheduleInput(f: Example) {
  const input = inputFor({ ...f, jurisdiction: "US-MN" });
  input.data.incomeTax.schedule = structuredClone(schedules);
  input.data.incomeTax.credits = { status: "available", programs: [amt, ...(f.marriageCredit ? [marriage] : [])] };
  input.data.housingCredits = { status: "available", programs: [] };
  const [base] = complete(calculateStateBase(input, { federalData: data.federal }));
  return { ...input, base };
}

for (const f of cases) {
  test(`Minnesota M1MT: ${f.id}`, () => {
    const input = scheduleInput(f);
    const schedule = complete(calculateStateSchedule(input));
    const result = complete(calculateStateCredits({ ...input, schedule }));
    const lines = schedule.returnLines;
    assert.deepEqual(
      {
        taxable: input.base.taxableIncome,
        income: lines["mn-minimum-tax-income"],
        exemption: lines["mn-minimum-tax-exemption"],
        tentative: lines["mn-minimum-tax-tentative"],
        regular: schedule.scheduleTax,
        additional: lines["mn-minimum-tax"],
        total: schedule.taxBeforeCredits,
      },
      f.expected,
    );
    assert.equal(schedule.surcharges, f.expected.additional);
    assert.equal(result.netIncomeTax, f.expected.total - (f.marriageCredit ?? 0));
    if (f.net !== undefined) assert.equal(result.netIncomeTax, f.net);
    if (f.marriageCredit) assert.equal(result.returnLines["credit:mn-marriage:applied"], f.marriageCredit);
  });
}

test("M1MT runs once in either inventory location and in either schedule order", () => {
  const input = scheduleInput(cases[0]);
  const expected = complete(calculateStateSchedule(input));
  const set = input.data.incomeTax.schedule;
  assert.equal(set.status, "available");
  set.programs.unshift({ ...amt, stage: "state-schedule" });
  assert.deepEqual(complete(calculateStateSchedule(input)), expected);
  input.data.incomeTax.credits = { status: "available", programs: [] };
  set.programs.reverse();
  assert.deepEqual(complete(calculateStateSchedule(input)), expected);
});

test("M1MT reports missing itemized inputs and unidentified M1M adjustments", () => {
  const itemizer = cases.find(f => f.stateElection === "itemized");
  assert.ok(itemizer);
  const input = scheduleInput(itemizer);
  input.base.subtractions = 1;
  const adjustments = calculateStateSchedule(input);
  assert.equal(adjustments.status, "incomplete");
  assert.match(adjustments.gaps[0].reason, /Unidentified Minnesota AMT adjustments/);
  input.base.subtractions = 0;
  input.quantities.annualCharitableGifts = { status: "missing", unit: "USD/year", reason: "Gifts unavailable" };
  const gifts = calculateStateSchedule(input);
  assert.equal(gifts.status, "incomplete");
  assert.match(gifts.gaps[0].reason, /annualCharitableGifts/);
});

test("M1MT line 29 for the standard medical-expense credit-stage fixture and equal regular tax", () => {
  const input = inputFor({ jurisdiction: "US-MN", wages: [100000], medical: 18000, premiums: [2000], afterTax: true });
  const [base] = complete(calculateStateBase(input));
  for (const [regular, additional] of [
    [871, 945],
    [1816, 0],
  ]) {
    assert.deepEqual(minnesotaMinimumTax({ ...input, base }, amt.params, 100000, regular), {
      income: 100000,
      exemption: 73100,
      tentative: 1816,
      additional,
    });
  }
});

test("the joint schedule projection carries the printed base even in isolation", () => {
  const tie = cases.find(f => f.id === "joint-upper-bracket-marriage-credit-tie");
  assert.ok(tie);
  const input = scheduleInput(tie);
  input.data.incomeTax.credits = { status: "missing", reason: "Standalone schedule projection" };
  assert.equal(complete(calculateStateSchedule(input)).scheduleTax, 23876.5);
});

test("M1MT reads the separate state unit's exemption and phaseout", () => {
  const input = scheduleInput(cases[0]);
  // Isolate M1MT from federal filing eligibility and the regular state base election.
  input.base = {
    ...input.base,
    filingStatus: "married-filing-separately",
    election: "standard",
    subtractions: 0,
    adjustedGrossIncome: 150000,
    taxableIncome: 135534,
    returnLines: { federalAdjustedGrossIncome: 150000 },
  };
  const schedule = complete(calculateStateSchedule(input));
  assert.equal(schedule.returnLines["mn-minimum-tax-income"], 150000);
  assert.equal(schedule.returnLines["mn-minimum-tax-exemption"], 29990);
  assert.equal(schedule.returnLines["mn-minimum-tax-tentative"], 8101);
  assert.equal(schedule.scheduleTax, 9271);
  assert.equal(schedule.surcharges, 0);
});
