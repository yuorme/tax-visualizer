import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse, stringify } from "yaml";
import { loadYear } from "../../../src/us/data/load.ts";
import type { ProgramSet } from "../../../src/us/data/schema.ts";

const here = import.meta.dirname;
const root = path.resolve(here, "../../..");
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const sources = readJson(path.join(here, "sources.json"));
const references = readJson(path.join(here, "references.json"));
const codes = ["DC", "DE", "FL", "GA", "MD", "NC", "SC", "VA", "WV"];

function withRegionalYear() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p4-sa-loader-"));
  const year = path.join(temporary, "2026");
  fs.mkdirSync(year);
  fs.cpSync(path.join(root, "data/us/2026/south-atlantic"), path.join(year, "south-atlantic"), {
    recursive: true,
  });
  // The P3 federal file is synthetic schema scaffolding, never a production federal estimate.
  fs.copyFileSync(path.join(root, "tests/us/p3/inputs/2026/federal.yaml"), path.join(year, "federal.yaml"));
  const fixtureSources = parse(fs.readFileSync(path.join(root, "tests/us/p3/inputs/2026/sources.yaml"), "utf8"));
  fs.writeFileSync(path.join(year, "sources.yaml"), stringify({ ...fixtureSources, ...sources }));
  try {
    return loadYear(2026, temporary);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}
const data = withRegionalYear();
const column = (code: string) => {
  const found = data.jurisdictions.find(j => j.jurisdiction === `US-${code}`);
  assert.ok(found, code);
  return found;
};
function programs(set: ProgramSet) {
  assert.equal(set.status, "available");
  assert.ok("programs" in set);
  return set.programs;
}
function number(value: unknown): number {
  assert.ok(value && typeof value === "object" && "status" in value && "value" in value);
  assert.equal(value.status, "available");
  assert.equal(typeof value.value, "number");
  return value.value as number;
}
function fields(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === "object" && "fields" in value);
  return value.fields as Record<string, unknown>;
}
function schedule(code: string) {
  const rows = programs(column(code).incomeTax.schedule)[0].params.brackets;
  assert.ok(Array.isArray(rows));
  return rows.map(row => ({ from: number(fields(row).from), rate: number(fields(row).rate) }));
}
function graduated(code: string, income: number) {
  const rows = schedule(code);
  return rows.reduce(
    (tax, row, i) => tax + (Math.max(0, Math.min(income, rows[i + 1]?.from ?? Infinity) - row.from) * row.rate) / 100,
    0,
  );
}

test("P4-SA: production loader accepts exactly the nine 2026 regional columns", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction.slice(3)),
    codes,
  );
  assert.equal(data.year, 2026);
  for (const code of codes) {
    const c = column(code);
    assert.ok("rows" in c.sales.spending);
    assert.equal(c.sales.spending.rows.length, 114);
    assert.equal(c.driving.gasoline.status, "available");
    assert.equal(c.housing.ownerEffectiveRate.status, "available");
    assert.equal(c.driving.milesPerDriver.status, "available");
  }
});

test("P4-SA: published top state wage rates, including Florida's verified zero", () => {
  for (const code of codes) {
    const reference = references.topWageRates[code];
    assert.equal(Math.max(...schedule(code).map(r => r.rate)), reference.percent, code);
    assert.ok(sources[reference.source]);
    assert.ok(fs.existsSync(path.join(root, "docs/verification/2026/sources", `${reference.source}.txt`)));
  }
});

test("P4-SA: independent schedule arithmetic preserves the published bracket inputs", () => {
  for (const example of references.independentScheduleCases) {
    assert.ok(Math.abs(graduated(example.jurisdiction, example.taxableIncome) - example.tax) < 1e-8);
  }
});

test("P4-SA: Delaware official worked cases retain table and intermediate-cent rounding", () => {
  for (const example of references.publishedWorkedCases.filter(
    (c: { jurisdiction: string }) => c.jurisdiction === "DE",
  )) {
    const income = example.taxableIncome;
    let tax: number;
    if (income <= 60000) tax = Math.floor(graduated("DE", Math.floor(income / 50) * 50 + 25) + 0.5);
    else {
      const roundedExcess = Math.floor((income - 60000) * 0.066 * 100 + 0.5) / 100;
      tax = Math.floor(graduated("DE", 60000) + roundedExcess + 0.5);
    }
    assert.equal(tax, example.tax, `DE ${income}`);
  }
});

test("P4-SA: DC's carried published table and independent D-40 cases use the newer 2026 notice", () => {
  const dc = column("DC");
  const base = programs(dc.incomeTax.base)[0].params;
  assert.equal(number(fields(base["standard-deduction"]).single), 15000);
  const rows = programs(dc.incomeTax.schedule)[0].params["tax-table-rows"];
  assert.ok(Array.isArray(rows));
  assert.equal(rows.length, 2001);
  for (const reference of references.dcPublishedTableRows) {
    const found: unknown = rows.find(row => number(fields(row).from) === reference.from);
    assert.ok(found);
    assert.equal(number(fields(found).through), reference.through);
    assert.equal(number(fields(found).tax), reference.tax);
  }
  for (const [i, row] of rows.entries()) {
    assert.equal(number(fields(row).from), i * 50);
    assert.equal(number(fields(row).through), i === 2000 ? 100000 : i * 50 + 49);
  }
  const cases = references.dcD40WorkedCases;
  assert.equal(cases[0].netIncomeTax, 2202);
  assert.equal(graduated("DC", cases[1].taxableIncome), cases[1].netIncomeTax);
  const eitc = programs(dc.incomeTax.credits).find(p => p.id === "dc-eitc-with-children");
  assert.ok(eitc);
  assert.equal(number(eitc.params["federal-credit-percent"]), 85);
  assert.equal((cases[2].federalEitcGiven * number(eitc.params["federal-credit-percent"])) / 100, 1700);
  assert.equal(cases[2].netIncomeTax, -1700);
  const housing = programs(dc.housingCredits)[0].params;
  assert.equal(Math.min(number(housing.maximum), 18000 * 0.2 - 20000 * 0.03), cases[3].credit);
});

test("P4-SA: SC new SCIAD boundaries, indexed dependent estimate and capped EITC", () => {
  const base = programs(column("SC").incomeTax.base)[0].params;
  const maximum = number(fields(base["sciad-maximum"]).single);
  const start = number(fields(base["sciad-phaseout-start"]).single);
  const end = number(fields(base["sciad-phaseout-end"]).single);
  const deduction = (agi: number) =>
    Math.max(0, maximum - Math.floor((maximum * Math.max(0, agi - start)) / (end - start) / 10) * 10);
  assert.equal(deduction(40000), 15000);
  assert.equal(deduction(40036), 15000);
  assert.equal(deduction(40037), 14990);
  assert.equal(deduction(75000), 5460);
  assert.equal(deduction(95000), 0);
  assert.equal(number(base["dependent-exemption"]), 5040);
  const credit = programs(column("SC").incomeTax.credits)[0].params;
  assert.equal(Math.min(1000 * number(credit["federal-credit-multiplier"]), number(credit["annual-cap"])), 200);
  assert.equal(
    16000 * 0.007,
    references.publishedWorkedCases.find((c: { jurisdiction: string }) => c.jurisdiction === "SC").credit,
  );
});

test("P4-SA: Maryland indexes each deduction separately; Delaware payroll applies the approved assumption", () => {
  const standard = fields(programs(column("MD").incomeTax.base)[0].params["standard-deduction"]);
  assert.equal(number(standard.single), 3400);
  assert.equal(number(standard["married-filing-jointly"]), 6850);
  const leave = programs(column("DE").employeePayroll)[0];
  assert.equal(leave.evidence.estimated, true);
  assert.equal(number(leave.params["combined-employee-rate"]), 0.4);
  assert.equal(number(leave.params["per-worker-wage-cap"]), 184500);
  assert.equal(number(leave.params["maximum-annual-per-worker"]), 738);
  assert.equal(Math.min(75000, 184500) * 0.004, 300);
  for (const code of ["MD", "VA", "DC"])
    assert.equal(number(programs(column(code).employeePayroll)[0].params["annual-amount"]), 0);
});

test("P4-SA: dated gasoline intervals preserve holidays, fee floors and DC's October surcharge", () => {
  const at = (code: string, date: string) => {
    const gas = column(code).driving.gasoline;
    assert.equal(gas.status, "available");
    assert.ok("periods" in gas);
    const period = gas.periods.find(p => p.effective.from <= date && p.effective.through >= date);
    assert.ok(period);
    return number(period.rate);
  };
  assert.equal(at("NC", "2026-10-09"), 0.4125);
  assert.equal(at("NC", "2026-10-10"), 0.0025);
  assert.equal(at("NC", "2026-12-01"), 0.4125);
  assert.equal(at("GA", "2026-09-29"), 0.0075);
  assert.equal(at("GA", "2026-12-30"), 0.0075);
  assert.equal(at("GA", "2026-12-31"), 0.3405);
  assert.equal(at("DC", "2026-09-30"), 0.357);
  assert.equal(at("DC", "2026-10-01"), 0.359);
});

test("P4-SA: all thirty pinned derivations reproduce exactly in two time zones", () => {
  const inputDirectory = path.join(here, "inputs/derive");
  const files = fs
    .readdirSync(inputDirectory)
    .filter(file => file.endsWith(".json"))
    .sort();
  assert.equal(files.length, 30);
  for (const file of files) {
    const kind = file.slice(3, -5);
    const script = kind;
    const input = path.join(inputDirectory, file);
    const expected = fs.readFileSync(path.join(here, "derived", file), "utf8");
    let canonicalOutput: string | undefined;
    for (const timezone of ["UTC", "Pacific/Honolulu"]) {
      const result = spawnSync(process.execPath, ["--import", "tsx", `scripts/us/derive/${script}.ts`, input], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, TZ: timezone },
        timeout: 30000,
      });
      assert.equal(result.status, 0, `${file}: ${result.stderr}`);
      assert.deepEqual(JSON.parse(result.stdout), JSON.parse(expected), `${file} ${timezone}`);
      if (canonicalOutput !== undefined) assert.equal(result.stdout, canonicalOutput, `${file}: time-zone determinism`);
      canonicalOutput = result.stdout;
    }
    const c = column(file.slice(0, 2));
    const output = JSON.parse(expected);
    if (kind === "local-income") assert.deepEqual(c.localIncome, output.localIncome);
    if (kind === "housing") assert.deepEqual(c.housing, output.housing);
    if (kind === "irs-spending") assert.deepEqual(c.sales.spending, output.sales.spending);
    if (kind === "driving") {
      assert.deepEqual(c.driving.milesPerDriver, output.driving.milesPerDriver);
      assert.deepEqual(c.driving.lightDutyMiles, output.driving.lightDutyMiles);
      assert.deepEqual(c.driving.licensedDrivers, output.driving.licensedDrivers);
    }
  }
});
