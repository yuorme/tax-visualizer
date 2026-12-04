import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { assertExpected, complete, data, type GoldenCase, inputFor } from "./helpers.ts";

type KidsCase = Pick<GoldenCase, "id" | "status" | "wages" | "gifts" | "mortgage" | "stateElection" | "expected"> & {
  kidsCredit: number;
};
const cases: KidsCase[] = JSON.parse(fs.readFileSync(new URL("./oregon-charity-golden.json", import.meta.url), "utf8"));

function oregonData(suite: string) {
  const file = new URL(`../${suite}/inputs/2026/west/OR.yaml`, import.meta.url);
  return jurisdictionDataSchema.parse(parse(fs.readFileSync(file, "utf8")));
}
const scheduleData = oregonData("p6b");
const creditData = oregonData("p6c-w");
const calculateCredits = createStateCreditCalculator({ federalData: data.federal });

for (const c of cases) {
  test(`Oregon code 363 and Kids Credit: ${c.id}`, () => {
    const input = inputFor({ ...c, jurisdiction: "US-OR", dependents: 1, dependentAge: 4 });
    if (c.stateElection === "itemized") {
      const standard = { ...input, elections: { ...input.elections, state: "standard" as const } };
      const result = calculateStateBase(standard, { federalData: data.federal });
      assert.equal(result.status, "incomplete");
      assert.deepEqual(
        result.gaps.map(gap => gap.path),
        ["elections.state"],
      );
    }
    const [base] = complete(calculateStateBase(input, { federalData: data.federal }));
    const schedule = complete(calculateStateSchedule({ ...input, data: scheduleData, base }));
    const credits = complete(calculateCredits({ ...input, data: creditData, base, schedule }));
    const kids = credits.refundableCredits.find(credit => credit.programId === "or-kids-credit");
    assert.equal(kids?.amount, c.kidsCredit);
    assertExpected([base], c.expected);
  });
}
