import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { loadYear } from "../../../src/us/data/load.ts";
import type { Parameter } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const readYaml = (file: string) => parse(fs.readFileSync(file, "utf8"));
const codes = fs.readdirSync(path.join(root, "data/us/2026/west")).map(f => f.replace(".yaml", ""));
const fixture = path.join(root, "tests/us/p3/inputs/2026");

function assembledYear() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "p4-w-loader-"));
  const year = path.join(directory, "2026");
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
    return loadYear(2026, directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("P4-W production columns validate through the loader with an isolated federal fixture", () => {
  assert.deepEqual(codes.sort(), ["AK", "AZ", "CA", "CO", "HI", "ID", "MT", "NM", "NV", "OR", "UT", "WA", "WY"]);
  const year = assembledYear();
  assert.deepEqual(
    year.jurisdictions.map(j => j.jurisdiction),
    codes.map(c => `US-${c}`).sort(),
  );
  assert.equal(year.jurisdictions.length, codes.length);
});

test("P4-W pinned publisher packets reproduce default inputs through the unchanged derivation CLIs", () => {
  const year = assembledYear();
  for (const file of fs
    .readdirSync(path.join(import.meta.dirname, "inputs"))
    .filter(f => /^[A-Z]{2}-.+\.json$/.test(f))) {
    const code = file.slice(0, 2);
    const kind = file.slice(3, -5);
    const script = kind === "irs" ? "irs-spending" : kind;
    const input = path.join(import.meta.dirname, "inputs", file);
    const output = JSON.parse(
      execFileSync(process.execPath, ["--import", "tsx", `scripts/us/derive/${script}.ts`, input], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 30 * 1024 * 1024,
      }),
    );
    const column = year.jurisdictions.find(j => j.jurisdiction === `US-${code}`);
    assert.ok(column, file);
    if (kind === "housing") assert.deepEqual(column.housing, output.housing, file);
    else if (kind === "driving") {
      const { gasoline: _gasoline, ...driving } = column.driving;
      assert.deepEqual(driving, output.driving, file);
    } else if (kind === "irs" || kind === "alaska-spending") {
      assert.deepEqual(column.sales.spending, output.sales.spending, file);
    } else if (kind === "local-income") {
      assert.equal(column.localIncome.status, "available");
      if (column.localIncome.status !== "available") throw new Error(file);
      for (const key of [
        "countyEffectivePercentOfGross",
        "cityEffectivePercentOfGross",
        "basicEffectivePercentOfGross",
        "population",
      ] as const) {
        // A collector may append a statutory-continuation caveat to the rate evidence after derivation.
        if (key === "population") assert.deepEqual(column.localIncome[key], output.localIncome[key], file);
        else assert.deepEqual(column.localIncome[key].status, output.localIncome[key].status, file);
      }
      assert.deepEqual(
        JSON.parse(JSON.stringify(column.localIncome, (key, value) => (key === "evidence" ? undefined : value))),
        JSON.parse(JSON.stringify(output.localIncome, (key, value) => (key === "evidence" ? undefined : value))),
        file,
      );
    }
  }
});

function amount(parameter: Parameter | undefined): number {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter);
  assert.equal(parameter.status, "available");
  if (parameter.status !== "available") throw new Error("expected available numeric datum");
  return parameter.value;
}

test("West state top wage rates agree with the independently collected publisher reference inventory", () => {
  const year = assembledYear();
  const references = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "reference-values.json"), "utf8"));
  for (const column of year.jurisdictions) {
    const reference = references[column.jurisdiction.slice(3)];
    assert.ok(reference, column.jurisdiction);
    for (const source of reference.topRateSources) assert.ok(year.sources[source], source);
    assert.equal(column.incomeTax.schedule.status, "available");
    if (column.incomeTax.schedule.status !== "available") throw new Error(column.jurisdiction);
    const published = column.incomeTax.schedule.programs.find(p => p.params["published-top-wage-rate"]);
    if (published) {
      assert.equal(amount(published.params["published-top-wage-rate"]), reference.topWageRatePercent);
    } else {
      assert.equal(reference.topWageRatePercent, 0);
      assert.ok(column.incomeTax.schedule.programs.some(p => p.program === "verified-zero"));
    }
  }
});

test("Colorado published current-law case, 2026 credits, FAMLI cap and October fuel change", () => {
  const co = assembledYear().jurisdictions.find(j => j.jurisdiction === "US-CO");
  assert.ok(co);
  assert.equal(co.incomeTax.schedule.status, "available");
  assert.equal(co.incomeTax.credits.status, "available");
  assert.equal(co.employeePayroll.status, "available");
  if (
    co.incomeTax.schedule.status !== "available" ||
    co.incomeTax.credits.status !== "available" ||
    co.employeePayroll.status !== "available"
  )
    throw new Error("Colorado inputs unavailable");
  const flat = co.incomeTax.schedule.programs.find(p => p.id === "co-flat-income-tax");
  assert.ok(flat);
  assert.equal(125000 * amount(flat.params.rate), 5500);
  const eitc = co.incomeTax.credits.programs.find(p => p.id === "co-earned-income-credit");
  assert.ok(eitc);
  assert.equal(amount(eitc.params["fraction-of-federal-eitc"]), 0.25);
  const family = co.incomeTax.credits.programs.find(p => p.id === "co-family-affordability-unavailable");
  assert.ok(family);
  assert.equal(amount(family.params.amount), 0);
  const famli = co.employeePayroll.programs.find(p => p.id === "co-famli");
  assert.ok(famli);
  assert.equal(amount(famli.params["wage-cap"]), 184500);
  assert.equal(Math.round(184500 * amount(famli.params["employee-rate"]) * 100), 81180);
  assert.equal(co.driving.gasoline.status, "available");
  if (co.driving.gasoline.status !== "available") throw new Error("Colorado gasoline unavailable");
  assert.deepEqual(
    co.driving.gasoline.periods.map(p => [p.effective.from, amount(p.rate)]),
    [
      ["2026-01-01", 0.29175],
      ["2026-07-01", 0.30175],
      ["2026-10-01", 0.298625],
    ],
  );
});

test("California publisher references: Smith example, published top wage rate, tax-table boundary and projections", () => {
  const ca = assembledYear().jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(ca);
  assert.equal(ca.incomeTax.schedule.status, "available");
  if (ca.incomeTax.schedule.status !== "available") throw new Error("CA schedule unavailable");
  const joint = ca.incomeTax.schedule.programs.find(p => p.id === "ca-schedule-married-filing-jointly");
  assert.ok(joint);
  const brackets = joint.params.brackets;
  assert.ok(Array.isArray(brackets));
  const smith = brackets.find(p => typeof p === "object" && "fields" in p && amount(p.fields.from) === 118996);
  assert.ok(smith && typeof smith === "object" && "fields" in smith);
  assert.equal(amount(smith.fields.rate), 0.08);
  assert.equal(amount(smith.fields["base-tax"]), 4109.92);
  assert.equal(Math.round((125000 - 118996) * amount(smith.fields.rate) * 100) / 100 + 4109.92, 4590.24);
  assert.equal(Math.round(4590.24), 4590);
  const surcharge = ca.incomeTax.schedule.programs.find(p => p.id === "ca-behavioral-health-tax");
  assert.ok(surcharge);
  assert.equal(amount(surcharge.params["published-top-wage-rate"]), 13.3);
  const last = brackets.at(-1);
  assert.ok(last && typeof last === "object" && "fields" in last);
  assert.equal(Math.round((amount(last.fields.rate) + amount(surcharge.params.rate)) * 1000) / 10, 13.3);
  const table = ca.incomeTax.schedule.programs.find(p => p.id === "ca-published-tax-table");
  assert.ok(table && Array.isArray(table.params.rows));
  assert.equal(table.params.rows.length, 1001);
  const finalRow = table.params.rows.at(-1);
  assert.ok(finalRow && typeof finalRow === "object" && "fields" in finalRow);
  assert.equal(amount(finalRow.fields.through), 100000);
  assert.equal(amount(finalRow.fields["married-filing-jointly"]), 2969);
  assert.equal(ca.incomeTax.credits.status, "available");
  if (ca.incomeTax.credits.status !== "available") throw new Error("CA credits unavailable");
  const exemptions = ca.incomeTax.credits.programs.find(p => p.id === "ca-exemption-credits");
  assert.ok(exemptions);
  const thresholds = exemptions.params["phaseout-start"];
  assert.ok(thresholds && typeof thresholds === "object" && "fields" in thresholds);
  // Independent decimal products: 252203 × 1034 / 1000 = 260777.902; 504411 × 1034 / 1000 = 521560.974.
  assert.equal(amount(thresholds.fields.single), 260778);
  assert.equal(amount(thresholds.fields["married-filing-jointly"]), 521561);
  assert.equal(exemptions.evidence.estimated, true);
  assert.equal(ca.employeePayroll.status, "available");
  if (ca.employeePayroll.status !== "available") throw new Error("CA payroll unavailable");
  const sdi = ca.employeePayroll.programs.find(p => p.id === "ca-state-disability");
  assert.ok(sdi);
  assert.equal(amount(sdi.params.rate), 0.013);
  assert.equal(sdi.params["wage-ceiling"], "unlimited");
  assert.equal(ca.driving.gasoline.status, "available");
  if (ca.driving.gasoline.status !== "available") throw new Error("CA fuel unavailable");
  assert.equal(ca.driving.gasoline.periods[0].effective.through, "2026-06-30");
  assert.equal(ca.driving.gasoline.periods[1].effective.from, "2026-07-01");
  assert.ok(Math.abs(amount(ca.driving.gasoline.periods[0].rate) - 0.6342857142857143) < 1e-14);
  assert.ok(Math.abs(amount(ca.driving.gasoline.periods[1].rate) - 0.6563571428571429) < 1e-14);
});

test("Hawaii Brown tax-table example and published employee-premium limits", () => {
  const hi = assembledYear().jurisdictions.find(j => j.jurisdiction === "US-HI");
  assert.ok(hi);
  if (hi.incomeTax.schedule.status !== "available" || hi.employeePayroll.status !== "available") {
    throw new Error("Hawaii inputs unavailable");
  }
  const table = hi.incomeTax.schedule.programs.find(p => p.id === "hi-published-tax-table");
  assert.ok(table && Array.isArray(table.params.rows));
  assert.equal(table.params.rows.length, 2000);
  const brown = table.params.rows.find(p => typeof p === "object" && "fields" in p && amount(p.fields.from) === 23250);
  assert.ok(brown && typeof brown === "object" && "fields" in brown);
  assert.equal(amount(brown.fields["through-exclusive"]), 23300);
  assert.equal(amount(brown.fields["married-filing-jointly"]), 399);
  const tdi = hi.employeePayroll.programs.find(p => p.id === "hi-temporary-disability");
  assert.ok(tdi);
  // DLIR's $300 wage / $2.40 premium example is limited by half the actual plan premium.
  assert.equal(Math.min(300 * amount(tdi.params.rate), amount(tdi.params["weekly-cap"]), 2.4 * 0.5), 1.2);
  assert.equal(amount(tdi.params["weekly-cap"]), 7.5);
});

test("Oregon enacted EITC and published schedule differ from superseded withholding estimates", () => {
  const or = assembledYear().jurisdictions.find(j => j.jurisdiction === "US-OR");
  assert.ok(or);
  if (or.incomeTax.schedule.status !== "available" || or.incomeTax.credits.status !== "available") {
    throw new Error("Oregon inputs unavailable");
  }
  const joint = or.incomeTax.schedule.programs.find(p => p.id === "or-schedule-married-filing-jointly");
  assert.ok(joint && Array.isArray(joint.params.brackets));
  const bracket = joint.params.brackets[2];
  assert.ok(bracket && typeof bracket === "object" && "fields" in bracket);
  // DOR's Allan/Louise example publishes $5,312 before credits for $68,000 taxable income.
  assert.equal(amount(bracket.fields["base-tax"]) + (68000 - amount(bracket.fields.from)) * 0.0875, 5312);
  const eitc = or.incomeTax.credits.programs.find(p => p.id === "or-earned-income-credit");
  assert.ok(eitc);
  assert.equal(amount(eitc.params["ordinary-federal-eitc-fraction"]), 0.14);
  assert.equal(amount(eitc.params["youngest-dependent-under3-fraction"]), 0.17);
});

test("Washington hourly employee withholding and Alaska published UI cap retain their distinct bases", () => {
  const year = assembledYear();
  const wa = year.jurisdictions.find(j => j.jurisdiction === "US-WA");
  const ak = year.jurisdictions.find(j => j.jurisdiction === "US-AK");
  assert.ok(wa && ak);
  if (wa.employeePayroll.status !== "available" || ak.employeePayroll.status !== "available") {
    throw new Error("Washington/Alaska payroll unavailable");
  }
  const wc = wa.employeePayroll.programs.find(p => p.id === "wa-workers-compensation-employee");
  assert.ok(wc);
  // L&I's published 2026 class 4904 employee column is $0.10070 per hour.
  assert.equal(amount(wc.params["employee-hourly-amount"]), 0.1007);
  assert.ok(Math.abs((0.0099 + 0.0003 + 0.1912) / 2 - amount(wc.params["employee-hourly-amount"])) < 1e-15);
  assert.equal(wc.evidence.estimated, true);
  const ui = ak.employeePayroll.programs.find(p => p.id === "ak-unemployment-employee");
  assert.ok(ui);
  assert.equal(amount(ui.params["annual-maximum"]), 271);
  assert.equal(amount(ui.params.rate) * amount(ui.params["wage-base-cap"]), 271);
  assert.equal(ui.params["health125-reduces-wages"], true);
  assert.equal(ui.params["traditional401k-reduces-wages"], true);
  assert.equal(ak.sales.spending.method, "bls-alaska");
  assert.equal(ak.sales.spending.rows.length, 25);
  assert.equal(ak.sales.spending.evidence.estimated, true);
  assert.match(ak.sales.spending.evidence.derivation ?? "", /2024.*carried forward/);
});
