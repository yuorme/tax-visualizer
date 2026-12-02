import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { loadYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData, Parameter, ProgramSet, UsYearData } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
let cached: UsYearData | undefined;

export function assembledYear(): UsYearData {
  if (cached) return cached;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "p4-w-loader-"));
  const year = path.join(directory, "2026");
  const fixture = path.join(root, "tests/us/p3/inputs/2026");
  const readYaml = (file: string) => parse(fs.readFileSync(file, "utf8"));
  fs.mkdirSync(year);
  fs.cpSync(path.join(root, "data/us/2026/west"), path.join(year, "west"), { recursive: true });
  fs.copyFileSync(path.join(fixture, "federal.yaml"), path.join(year, "federal.yaml"));
  fs.writeFileSync(
    path.join(year, "sources.yaml"),
    JSON.stringify({
      ...readYaml(path.join(fixture, "sources.yaml")),
      ...readYaml(path.join(import.meta.dirname, "sources.yaml")),
    }),
  );
  try {
    cached = loadYear(2026, directory);
    return cached;
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

export function amount(parameter: Parameter | undefined): number {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter);
  assert.equal(parameter.status, "available");
  if (parameter.status !== "available") throw new Error("expected available numeric datum");
  return parameter.value;
}

export function fields(parameter: Parameter | undefined): Record<string, Parameter> {
  assert.ok(parameter && typeof parameter === "object" && "fields" in parameter);
  return parameter.fields;
}

export function programs(set: ProgramSet) {
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("expected available program set");
  return set.programs;
}

export function params(set: ProgramSet, id: string) {
  const program = programs(set).find(p => p.id === id);
  assert.ok(program, id);
  return program.params;
}

export function column(code: string): JurisdictionData {
  const result = assembledYear().jurisdictions.find(j => j.jurisdiction === `US-${code}`);
  assert.ok(result, code);
  return result;
}

export const filingStatuses = ["single", "head-of-household", "married-filing-jointly"] as const;

export function operativeTopPercent(column: JurisdictionData, status: (typeof filingStatuses)[number]): number {
  const applicable = programs(column.incomeTax.schedule).filter(p => p.filingStatuses.includes(status));
  const schedules = applicable.filter(p => /-schedule-|-flat-income-tax$/.test(p.id));
  if (!schedules.length) {
    const zeros = applicable.filter(p => p.program === "verified-zero");
    assert.ok(zeros.length, `${column.jurisdiction}/${status}: no operative schedule or verified zero`);
    for (const p of zeros) assert.equal(amount(p.params.amount), 0);
    return 0;
  }
  assert.equal(schedules.length, 1, `${column.jurisdiction}/${status}`);
  const p = schedules[0].params;
  const regular = Array.isArray(p.brackets) ? amount(fields(p.brackets.at(-1)).rate) : amount(p.rate);
  const surcharge = applicable.find(p => p.id === "ca-behavioral-health-tax");
  // Fixed annual charges and alternative minimum taxes are not additive marginal surcharges.
  return Math.round((regular + (surcharge ? amount(surcharge.params.rate) : 0)) * 100000000) / 1000000;
}
