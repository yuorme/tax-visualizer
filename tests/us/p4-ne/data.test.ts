import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { type Parameter, sourcesSchema } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const directory = path.join(root, "data/us/2026/northeast");
const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, "utf8"));
const sources = sourcesSchema.parse(read(path.join(import.meta.dirname, "sources.json")));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p4-ne-loader-"));
test.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
fs.mkdirSync(path.join(temporary, "2026"));
fs.cpSync(directory, path.join(temporary, "2026/northeast"), { recursive: true });
// Isolate the collector's files. The federal collector owns the real shared files.
fs.copyFileSync(path.join(root, "tests/us/p3/inputs/2026/federal.yaml"), path.join(temporary, "2026/federal.yaml"));
const fixtureSources = sourcesSchema.parse(
  parse(fs.readFileSync(path.join(root, "tests/us/p3/inputs/2026/sources.yaml"), "utf8")),
);
fs.writeFileSync(path.join(temporary, "2026/sources.yaml"), stringify({ ...fixtureSources, ...sources }));
const year = loadYear(2026, temporary);
const ny = year.jurisdictions.find(j => j.jurisdiction === "US-NY");
assert.ok(ny);
const number = (parameter: Parameter) => {
  assert.ok(typeof parameter === "object" && !Array.isArray(parameter) && "status" in parameter);
  assert.equal(parameter.status, "available");
  if (parameter.status !== "available") throw new Error("Missing reference parameter");
  return parameter.value;
};

test("Northeast production files load with the regional source registry", () => {
  assert.ok(year.jurisdictions.length > 0);
  for (const j of year.jurisdictions) assert.equal(j.year, 2026);
});

test("retained publisher packets reproduce production defaults and pass source hashes", () => {
  for (const file of fs.readdirSync(path.join(import.meta.dirname, "packets"))) {
    const raw = readPinned(path.join(import.meta.dirname, "packets", file));
    const code = file.slice(0, 2);
    const column = year.jurisdictions.find(j => j.jurisdiction === `US-${code}`);
    assert.ok(column, file);
    if (file.endsWith("-housing.json")) assert.deepEqual(deriveHousing(raw).housing, column.housing, file);
    else if (file.endsWith("-driving.json")) {
      const { gasoline: _gasoline, ...driving } = column.driving;
      assert.deepEqual(deriveDriving(raw).driving, driving, file);
    } else if (file.endsWith("-local-income.json")) {
      assert.deepEqual(deriveLocalIncome(raw).localIncome, column.localIncome, file);
    } else if (file.endsWith("-irs-spending.json")) {
      const result = deriveIrsSpending(raw).sales as { spending: unknown };
      assert.deepEqual(result.spending, column.sales.spending, file);
    } else assert.fail(`Unexpected packet: ${file}`);
  }
});

test("New York published PFL examples, annual cap and top wage rate", () => {
  assert.equal(ny.employeePayroll.status, "available");
  if (ny.employeePayroll.status !== "available") throw new Error("Missing payroll programs");
  const pfl = ny.employeePayroll.programs.find(p => p.id === "ny-paid-family-leave");
  assert.ok(pfl);
  const rate = number(pfl.params.rate) / 100;
  assert.equal(Math.round(519 * rate * 100) / 100, 2.24);
  assert.equal(Math.round(1000 * rate * 100) / 100, 4.32);
  assert.equal(Math.min(100000 * rate, number(pfl.params["annual-cap"])), 411.91);
  assert.equal(ny.incomeTax.schedule.status, "available");
  if (ny.incomeTax.schedule.status !== "available") throw new Error("Missing schedule");
  for (const p of ny.incomeTax.schedule.programs) assert.equal(number(p.params["agi-flat-tax-rate"]), 10.9);
});

test("New York independent local worksheet preserves NYC, Yonkers and untaxed residents", () => {
  assert.equal(ny.localIncome.status, "available");
  if (ny.localIncome.status !== "available") throw new Error("Missing local data");
  assert.equal(number(ny.localIncome.countyEffectivePercentOfGross), 0);
  assert.ok(ny.localIncome.population);
  const areas = ny.localIncome.population.areas;
  const nyc = areas.filter(a => a.id.startsWith("nyc-"));
  assert.equal(
    nyc.reduce((sum, a) => sum + number(a.residents), 0),
    8584629,
  );
  assert.ok(nyc.every(a => number(a.cityAnnualTaxAtBenchmark) === 2201));
  const yonkers = areas.find(a => a.id === "yonkers");
  assert.ok(yonkers);
  assert.equal(number(yonkers.residents), 212603);
  assert.equal(number(yonkers.cityAnnualTaxAtBenchmark), 563);
  assert.equal(number(ny.localIncome.population.stateTotal), 20002427);
  const independent = ((8584629 * 2201 + 212603 * 563) * 100) / (20002427 * 75000);
  assert.equal(number(ny.localIncome.basicEffectivePercentOfGross), independent);
});
