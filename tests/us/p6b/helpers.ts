import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach } from "node:test";
import { type Fixture, scheduleInput } from "../../../scripts/us/test-fixtures/schedule-input.ts";
import { yearCopies } from "../../../scripts/us/test-fixtures/year-copies.ts";
import type { StateScheduleCalculator } from "../../../src/us/contracts/stages.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";

export type { Fixture };
export const read = (file: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8"));
const copy = yearCopies(loadYear(2026, path.join(import.meta.dirname, "inputs")));
export let data = copy();
beforeEach(() => {
  data = copy();
  pilot = undefined;
});
let copyPilot: ReturnType<typeof yearCopies> | undefined;
let pilot: ReturnType<typeof loadYear> | undefined;
export function pilotYear() {
  copyPilot ??= yearCopies(loadYear(2026, path.join(import.meta.dirname, "inputs/pilot")));
  pilot ??= copyPilot();
  return pilot;
}
export const calculator: StateScheduleCalculator = calculateStateSchedule;
export function inputFor(f: Fixture) {
  const original = (f.pilot ? pilotYear() : data).jurisdictions.find(j => j.jurisdiction === f.jurisdiction);
  assert.ok(original);
  const jurisdiction = structuredClone(original);
  if (jurisdiction.incomeTax.schedule.status === "available") {
    jurisdiction.incomeTax.schedule.programs = jurisdiction.incomeTax.schedule.programs.filter(
      p => !f.omitPrograms?.includes(p.program),
    );
  }
  return scheduleInput(f, jurisdiction);
}
export function programs(j: JurisdictionData) {
  assert.equal(j.incomeTax.schedule.status, "available");
  if (j.incomeTax.schedule.status !== "available") throw new Error("Fixture must contain schedules");
  return j.incomeTax.schedule.programs;
}
export function near(actual: number, expected: number, tolerance = 0.000001) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
}
