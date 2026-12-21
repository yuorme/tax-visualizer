import assert from "node:assert/strict";
import { parameterYear } from "../../../scripts/us/test-fixtures/parameter-year.ts";
import type { Parameter, ProgramSet } from "../../../src/us/data/schema.ts";

export function pilotColumn(code: string) {
  const column = parameterYear().jurisdictions.find(j => j.jurisdiction === `US-${code}`);
  assert.ok(column, `missing pilot jurisdiction ${code}`);
  return column;
}

export function pilotPrograms(set: ProgramSet) {
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("missing pilot programs");
  return set.programs;
}

export function pilotAmount(parameter: Parameter | undefined): number {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter);
  assert.equal(parameter.status, "available");
  if (parameter.status !== "available") throw new Error("missing pilot parameter");
  return parameter.value;
}

export function pilotFields(parameter: Parameter | undefined) {
  assert.ok(parameter && typeof parameter === "object" && "fields" in parameter);
  return parameter.fields;
}
