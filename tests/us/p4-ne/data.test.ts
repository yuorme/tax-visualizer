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
import { type Parameter, type ProgramSet, sourcesSchema } from "../../../src/us/data/schema.ts";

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
  assert.deepEqual(year.jurisdictions.map(j => j.jurisdiction).sort(), [
    "US-CT",
    "US-MA",
    "US-ME",
    "US-NH",
    "US-NJ",
    "US-NY",
    "US-PA",
    "US-RI",
    "US-VT",
  ]);
  for (const j of year.jurisdictions) assert.equal(j.year, 2026);
});

const programs = (set: ProgramSet) => {
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Missing reference program set");
  return set.programs;
};
const column = (code: string) => {
  const result = year.jurisdictions.find(j => j.jurisdiction === code);
  assert.ok(result, code);
  return result;
};
const grouped = (p: Parameter) => {
  assert.ok(typeof p === "object" && !Array.isArray(p) && "fields" in p);
  return p.fields;
};
type PublishedCase = {
  id: string;
  jurisdiction: string;
  sources: string[];
  filingStatus?: string;
  taxableIncome?: number;
  initialTax?: number;
  weeklyWages?: number;
  weeklyPremium?: number;
  annualWages?: number;
  annualPremium?: number;
  creditPerChild?: number;
  adjustedGrossIncome?: number;
  dependentChildren?: number;
  eligibilityIncome?: number;
  forgivenessPercent?: number;
};
const references = read(path.join(import.meta.dirname, "references.json")) as {
  topWageRates: { jurisdiction: string; ratePercent: number; sources: string[] }[];
  publishedCases: PublishedCase[];
};

test("all nine state top wage rates match retained external references, including NH zero", () => {
  assert.equal(references.topWageRates.length, 9);
  for (const reference of references.topWageRates) {
    for (const source of reference.sources) assert.ok(sources[source], source);
    const schedules = programs(column(reference.jurisdiction).incomeTax.schedule).filter(
      p => p.id !== "ct-alternative-minimum",
    );
    assert.ok(schedules.length > 0);
    for (const schedule of schedules) {
      const value = schedule.params["top-wage-rate"] ?? schedule.params["agi-flat-tax-rate"] ?? schedule.params.rate;
      assert.equal(number(value), reference.ratePercent, schedule.id);
    }
  }
});

test("published worksheet cases independently exercise the collected parameters", () => {
  for (const c of references.publishedCases) {
    for (const source of c.sources) assert.ok(sources[source], source);
    const j = column(c.jurisdiction);
    if (c.initialTax !== undefined && c.taxableIncome !== undefined) {
      const p = programs(j.incomeTax.schedule).find(p => p.filingStatuses.includes(c.filingStatus as "single"));
      assert.ok(p);
      assert.ok(Array.isArray(p.params.brackets));
      const b = p.params.brackets.map(grouped).findLast(b => number(b.from) <= (c.taxableIncome ?? 0));
      assert.ok(b);
      assert.equal(
        Math.round(number(b["tax-at-floor"]) + ((c.taxableIncome - number(b.from)) * number(b.rate)) / 100),
        c.initialTax,
        c.id,
      );
    } else if (c.weeklyWages !== undefined) {
      const p = programs(j.employeePayroll).find(p => p.id === "ny-paid-family-leave");
      assert.ok(p);
      assert.equal(Math.round(c.weeklyWages * number(p.params.rate)) / 100, c.weeklyPremium, c.id);
    } else if (c.annualWages !== undefined && c.annualPremium !== undefined) {
      const p = programs(j.employeePayroll).find(p => p.id === "me-pfml");
      assert.ok(p);
      // The uncapped published case identifies the rate; the capped case's published dollar award
      // identifies the implied wage base independently. The federal collector owns the production cap.
      const expected = c.annualWages === 50000 ? (c.annualWages * number(p.params.rate)) / 100 : 184500 * 0.005;
      assert.equal(expected, c.annualPremium, c.id);
    } else if (c.creditPerChild !== undefined && c.jurisdiction === "US-NJ") {
      const p = programs(j.incomeTax.credits).find(p => p.id === "nj-child-credit");
      assert.ok(p);
      const bands = p.params["credit-bands-through"];
      assert.ok(Array.isArray(bands));
      const band = bands.map(grouped).find(b => number(b.through) >= (c.taxableIncome ?? 0));
      assert.ok(band);
      assert.equal(number(band.credit), c.creditPerChild, c.id);
    } else if (c.creditPerChild !== undefined && c.jurisdiction === "US-VT") {
      const p = programs(j.incomeTax.credits).find(p => p.id === "vt-child-credit");
      assert.ok(p);
      const steps = Math.ceil(
        Math.max(0, (c.adjustedGrossIncome ?? 0) - number(p.params["phaseout-start"])) /
          number(p.params["phaseout-step"]),
      );
      assert.equal(
        number(p.params["per-child"]) - steps * number(p.params["reduction-per-step-per-child"]),
        c.creditPerChild,
        c.id,
      );
    } else if (c.forgivenessPercent !== undefined) {
      const p = programs(j.incomeTax.credits).find(p => p.id === "pa-tax-forgiveness");
      assert.ok(p);
      const floor = number(
        p.params[c.filingStatus === "married-filing-jointly" ? "married-full-income-cap" : "unmarried-full-income-cap"],
      );
      const limit = floor + (c.dependentChildren ?? 0) * number(p.params["per-dependent-child"]);
      const steps = Math.ceil(Math.max(0, (c.eligibilityIncome ?? 0) - limit) / number(p.params["phaseout-step"]));
      assert.equal(Math.max(0, 100 - steps * number(p.params["reduction-per-step"])), c.forgivenessPercent, c.id);
    } else assert.fail(`Unexercised publisher case ${c.id}`);
  }
});

test("authorized NJ sales approximation and reconciled fuel coverage remain explicit", () => {
  const nj = column("US-NJ").sales;
  assert.equal(number(nj.weightedLocalRate), 0);
  assert.equal(number(nj.combinedRate), 6.625);
  assert.equal(nj.combinedRate.status === "available" && nj.combinedRate.evidence.estimated, true);
  const pa = column("US-PA").driving.gasoline;
  const ct = column("US-CT").driving.gasoline;
  assert.ok(pa.status === "available" && ct.status === "available");
  assert.ok(pa.periods.every(p => number(p.rate) === 0.587));
  assert.ok(
    ct.periods.every(p => number(p.rate) === 0.5143 && p.rate.status === "available" && p.rate.evidence.estimated),
  );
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
