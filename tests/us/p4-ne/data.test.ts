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
      const p = schedule.params;
      const bracketRate = Array.isArray(p.brackets) ? number(grouped(p.brackets.at(-1) as Parameter).rate) : 0;
      const operative =
        bracketRate +
        (p["surcharge-rate"] ? number(p["surcharge-rate"]) : 0) +
        (p["surtax-rate"] ? number(p["surtax-rate"]) : 0) +
        (p["wage-rate"] ? number(p["wage-rate"]) : 0) +
        (p.rate ? number(p.rate) : 0);
      assert.equal(Math.round(operative * 100) / 100, reference.ratePercent, schedule.id);
      if (p["agi-flat-tax-rate"]) assert.equal(number(p["agi-flat-tax-rate"]), reference.ratePercent);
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
      const expected = (Math.min(c.annualWages, number(p.params["annual-wage-cap"])) * number(p.params.rate)) / 100;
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

const parameterSet = (set: ProgramSet, id: string) => {
  const p = programs(set).find(p => p.id === id);
  assert.ok(p, id);
  return p.params;
};
// Remove binary representation noise at exact half-cent ties before decimal half-up comparison.
const dollars = (n: number) => Math.round(n * 100 + 1e-6) / 100;
const initialTax = (p: Record<string, Parameter>, income: number) => {
  assert.ok(Array.isArray(p.brackets));
  const b = p.brackets.map(grouped).findLast(b => number(b.from) <= income);
  assert.ok(b);
  return number(b["tax-at-floor"]) + ((income - number(b.from)) * number(b.rate)) / 100;
};
const payroll = (p: Record<string, Parameter>, gross: number, premium = 0, retirement = 0) => {
  const wages =
    gross -
    (p["exclude-section-125"] === true ? premium : 0) -
    (p["exclude-traditional-401k"] === true ? retirement : 0);
  const base = p["annual-wage-cap"] ? Math.min(wages, number(p["annual-wage-cap"])) : wages;
  const tax = (base * number(p.rate)) / 100;
  return dollars(p["annual-cap"] && typeof p["annual-cap"] !== "string" ? Math.min(tax, number(p["annual-cap"])) : tax);
};

test("Astra NY examples: 10% medical floor and separate line40 limitation before line46", () => {
  const p = parameterSet(ny.incomeTax.base, "ny-itemized");
  assert.equal(Math.max(0, 20000 - (80000 * number(p["medical-floor"])) / 100), 12000);
  for (const [status, threshold] of [
    ["single", 340700],
    ["head", 374800],
    ["joint", 408850],
    ["separate", 204400],
  ] as const) {
    assert.equal(number(p[`line-40-threshold-${status}`]), threshold);
    const reduction = Math.min(
      (20000 * number(p["line-40-subject-deductions-cap"])) / 100,
      ((threshold + 1000 - number(p[`line-40-threshold-${status}`])) * number(p["line-40-agi-reduction-rate"])) / 100,
    );
    assert.equal(20000 - reduction, 19970, status);
  }
  // At $1m AGI, $12k excluded medical leaves only $8k subject to the 80% limit.
  const limited = (total: number, excluded: number) =>
    total -
    Math.min(
      (Math.max(0, total - excluded) * number(p["line-40-subject-deductions-cap"])) / 100,
      ((1000000 - number(p["line-40-threshold-single"])) * number(p["line-40-agi-reduction-rate"])) / 100,
    );
  assert.equal(limited(20000, 12000), 13600);
  assert.equal(limited(20000, 20000), 20000);
  assert.match(String(p["line-40-excluded-deductions"]), /4 .*14 .*16a .*20 .*29 .*30 .*37 /);
});

test("Astra NY child examples round AGI down: 75001, 75999 and first reduction at76000", () => {
  const p = parameterSet(ny.incomeTax.credits, "ny-empire-child");
  assert.equal(p["round-phaseout-up"], false);
  const credit = (agi: number) => {
    const unit = number(p["agi-round-down-to"]);
    const rounded = Math.floor(agi / unit) * unit;
    const steps = Math.max(0, (rounded - number(p["phaseout-single-head"])) / number(p["phaseout-step"]));
    return Math.max(0, number(p["under-four"]) - steps * number(p["reduction-per-step"]));
  };
  assert.equal(credit(75001), 1000);
  assert.equal(credit(75999), 1000);
  assert.equal(credit(76000), 983.5);
});

test("Astra Maine indexing:2600 property base, dependent315 and statutory credit rounding", () => {
  const me = column("US-ME");
  const property = parameterSet(me.housingCredits, "me-property-fairness");
  for (const [key, expected] of [
    ["single", 2600],
    ["head-zero-one-dependent", 3350],
    ["head-two-plus-dependent", 4150],
  ] as const) {
    const value = property[`benefit-base-${key}`];
    assert.equal(number(value), expected);
    assert.ok(typeof value === "object" && "evidence" in value && value.evidence.estimated);
  }
  const dependent = parameterSet(me.incomeTax.credits, "me-dependent-credit");
  assert.equal(number(dependent["per-dependent"]), 315);
  assert.equal(number(dependent["per-dependent"]) * number(dependent["under-six-multiplier"]), 630);
  for (const [status, expected] of [
    ["single", 102350],
    ["head", 127950],
    ["joint", 153500],
    ["separate", 76750],
  ] as const) {
    assert.equal(number(dependent[`phaseout-${status}`]), expected);
  }
  const steps = Math.ceil((102351 - number(dependent["phaseout-single"])) / number(dependent["phaseout-step"]));
  assert.equal(number(dependent["per-dependent"]) - steps * number(dependent["reduction-per-step"]), 295);
  for (const [id, income, expected] of [
    ["me-sales-fairness-single", 26050, 155],
    ["me-sales-fairness-single", 26051, 145],
    ["me-sales-fairness-head-of-household", 39050, 220],
    ["me-sales-fairness-married-filing-jointly", 52100, 220],
  ] as const) {
    const p = parameterSet(me.incomeTax.credits, id);
    assert.ok(Array.isArray(p["income-table"]));
    const row = p["income-table"]
      .map(grouped)
      .find(b => income >= number(b["income-from"]) && income <= number(b["income-through"]));
    assert.ok(row && Array.isArray(row.amounts));
    assert.equal(number(row.amounts[0]), expected);
  }
});

test("Astra MA and RI payroll examples use the correct Section125 and401k bases", () => {
  const ma = column("US-MA");
  const family = parameterSet(ma.employeePayroll, "ma-pfml-family");
  const medical = parameterSet(ma.employeePayroll, "ma-pfml-medical");
  assert.equal(family["exclude-section-125"], false);
  assert.equal(medical["exclude-section-125"], false);
  assert.equal(payroll(family, 75000, 1672) + payroll(medical, 75000, 1672), 345);
  const ri = parameterSet(column("US-RI").employeePayroll, "ri-tdi-tci");
  assert.equal(ri["exclude-section-125"], true);
  assert.equal(ri["exclude-traditional-401k"], true);
  assert.equal(payroll(ri, 75000, 1672, 10000), 696.61);
  assert.equal(payroll(ri, 110000, 1672, 10000), 1081.61, "exclude before cap");
  assert.equal(payroll(ri, 111672, 1672, 10000), 1100, "exact cap after exclusions");
});

test("Astra RI deduction example retains3290 at290800 and zero strictly above", () => {
  const p = parameterSet(column("US-RI").incomeTax.base, "ri-federal-agi-base");
  const allowance = (agi: number) => {
    if (agi > number(p["phaseout-end"])) return 0;
    const steps = Math.ceil(Math.max(0, agi - number(p["phaseout-agi-start"])) / number(p["phaseout-step"]));
    return dollars(
      (number(p["standard-single-separate"]) + number(p["personal-dependent-exemption"])) *
        Math.max(0, 1 - (steps * number(p["phaseout-step-percent"])) / 100),
    );
  };
  assert.equal(allowance(261000), 16450);
  assert.equal(allowance(261001), 13160);
  assert.equal(allowance(290800), 3290);
  assert.equal(allowance(290801), 0);
});

test("Astra VT medical example allows16750 in addition to ordinary allowances", () => {
  const vt = column("US-VT");
  const ordinary = parameterSet(vt.incomeTax.base, "vt-federal-agi-base");
  const medical = parameterSet(vt.incomeTax.base, "vt-medical-deduction");
  assert.equal(medical["requires-federal-itemization"], true);
  assert.equal(medical["subtract-standard-deduction"], true);
  assert.equal(medical["subtract-personal-exemptions"], true);
  assert.equal(
    Math.max(
      0,
      30000 - number(ordinary["standard-single-separate"]) - number(ordinary["personal-dependent-exemption"]),
    ),
    16750,
  );
});

test("VT county-weighted renter estimate applies county eligibility before averaging", () => {
  const p = parameterSet(column("US-VT").housingCredits, "vt-renter-credit");
  assert.ok(Array.isArray(p["county-schedule"]));
  const counties = p["county-schedule"].map(grouped);
  assert.equal(counties.length, 14);
  const total = number(p["population-total"]);
  assert.equal(
    counties.reduce((s, c) => s + number(c.residents), 0),
    total,
  );
  const award = (income: number) =>
    counties.reduce((s, c) => {
      assert.ok(
        Array.isArray(c["maximum-awards"]) &&
          Array.isArray(c["full-credit-income-limits"]) &&
          Array.isArray(c["partial-credit-income-limits"]),
      );
      const eli = number(c["full-credit-income-limits"][0]);
      const vli = number(c["partial-credit-income-limits"][0]);
      return (
        s +
        (number(c.residents) *
          number(c["maximum-awards"][0]) *
          Math.max(0, Math.min(1, (vli - income) / (vli - eli)))) /
          total
      );
    }, 0);
  // Independent decimal calculation from the retained VT tables and Census rows: numerator1121267307.50.
  assert.equal(dollars(award(0)), 1739.31);
  assert.equal(dollars(award(40000)), 737.29);
  assert.equal(award(100000), 0);
  const addison = counties.find(c => c.county === "Addison");
  assert.ok(addison && Array.isArray(addison["maximum-awards"]));
  assert.equal(number(addison["maximum-awards"][0]), 1655);
});

test("operative surtaxes and high brackets reconcile independent schedule calculations", () => {
  const me = parameterSet(column("US-ME").incomeTax.schedule, "me-tax-single");
  const meTax =
    initialTax(me, 2000000) +
    (Math.max(0, 2000000 - number(me["surcharge-over-taxable"])) * number(me["surcharge-rate"])) / 100;
  assert.equal(dollars(meTax), 162480.23);
  const ma = parameterSet(column("US-MA").incomeTax.schedule, "ma-wage-schedule");
  const maTax =
    (2000000 * number(ma["wage-rate"])) / 100 +
    (Math.max(0, 2000000 - number(ma["surtax-over-taxable"])) * number(ma["surtax-rate"])) / 100;
  assert.equal(maTax, 135690);
  assert.equal(
    dollars(initialTax(parameterSet(column("US-RI").incomeTax.schedule, "ri-uniform-schedule"), 400000)),
    20827.53,
  );
  for (const p of programs(column("US-VT").incomeTax.schedule)) {
    assert.equal(number(p.params["minimum-tax-agi-over"]), 150000);
    assert.equal((200000 * number(p.params["minimum-rate"])) / 100, 6000);
  }
});

test("every operative bracket row is exercised above its boundary and within its band", () => {
  const reference = read(path.join(import.meta.dirname, "operative-references.json")) as {
    cases: { jurisdiction: string; program: string; taxableIncome: number; initialTaxCents: number; source: string }[];
  };
  for (const c of reference.cases) {
    assert.ok(sources[c.source], c.source);
    const p = parameterSet(column(c.jurisdiction).incomeTax.schedule, c.program);
    assert.equal(
      Math.round(dollars(initialTax(p, c.taxableIncome)) * 100),
      c.initialTaxCents,
      `${c.program}@${c.taxableIncome}`,
    );
  }
});

test("all capped payroll programs use operative wage or dollar caps at high wages", () => {
  for (const [code, id, expected] of [
    ["US-CT", "ct-paid-leave", 922.5],
    ["US-ME", "me-pfml", 922.5],
    ["US-MA", "ma-pfml-family", 332.1],
    ["US-MA", "ma-pfml-medical", 516.6],
    ["US-NJ", "nj-temporary-disability", 325.09],
    ["US-NJ", "nj-family-leave", 393.53],
    ["US-NJ", "nj-unemployment", 171.36],
    ["US-NJ", "nj-workforce", 19.04],
    ["US-RI", "ri-tdi-tci", 1100],
    ["US-NY", "ny-paid-family-leave", 411.91],
  ] as const)
    assert.equal(payroll(parameterSet(column(code).employeePayroll, id), 300000), expected, id);
  const pa = parameterSet(column("US-PA").employeePayroll, "pa-employee-unemployment");
  assert.equal(payroll(pa, 75000, 1672, 10000), 52.5, "PA employee-funded cafeteria and401k retained");
  assert.equal(payroll(pa, 300000), 210, "PA worker tax uncapped");
  const db = parameterSet(ny.employeePayroll, "ny-disability");
  assert.equal(number(db["weekly-cap"]) * number(db.weeks), 31.2);
});

test("minor review examples preserve NJ derived280 floor and published ANCHOR amounts", () => {
  for (const p of programs(column("US-NJ").incomeTax.schedule)) {
    assert.ok(Array.isArray(p.params.brackets));
    const b = p.params.brackets.map(grouped).find(b => number(b.from) === 20000);
    assert.ok(b);
    assert.equal(number(b["tax-at-floor"]), 280);
    const v = b["tax-at-floor"];
    assert.ok(typeof v === "object" && "evidence" in v && v.evidence.estimated && v.evidence.basis === "derived");
  }
  const anchor = parameterSet(column("US-NJ").housingCredits, "nj-anchor-prior-year-proxy");
  assert.equal(number(anchor["owner-full-cap"]), 1500);
  assert.equal(number(anchor["tenant-award"]), 450);
  const nyPacket = read(path.join(import.meta.dirname, "packets/NY-local-income.json")) as {
    levies: { source: string; calculation: { derivation: string } }[];
  };
  assert.equal(nyPacket.levies[0].source, "p4-ne-ny-estimated-2026");
  assert.match(nyPacket.levies[0].calculation.derivation, /2026 IT-2105-I page 8/);
});

test("zero-local inventories and primary CT NH RI extracts remain reviewable", () => {
  for (const code of ["US-CT", "US-ME", "US-MA", "US-NH", "US-NJ", "US-RI", "US-VT"]) {
    const local = column(code).localIncome;
    assert.ok(local.status === "available");
    assert.equal(number(local.basicEffectivePercentOfGross), 0, code);
  }
  for (const id of [
    "p4-ne-ct-local-zero",
    "p4-ne-fix-nh-acfr",
    "p4-ne-fix-nh-ui69",
    "p4-ne-fix-nh-pfml-currentlaw",
    "p4-ne-fix-ri-local-zero",
  ]) {
    const text = fs.readFileSync(path.join(root, "docs/verification/2026/sources", `${id}.txt`), "utf8");
    assert.match(text, /SHA-256 of the original: [a-f0-9]{64}/, id);
    assert.doesNotMatch(text, /paraphrased official search-index|not a successful original-document/);
  }
});

test("all nine credit inventories preserve unmodelled dependent-care and narrow-population parameters", () => {
  const inventory: Record<string, string[]> = {
    "US-CT": [
      "ct-dependent-care-inventory",
      "ct-stillbirth-credit",
      "ct-family-child-care-home-owner",
      "ct-prior-minimum-tax-credit",
      "ct-senior-disabled-homeowner",
      "ct-senior-disabled-renter",
    ],
    "US-ME": [
      "me-child-dependent-care",
      "me-adult-dependent-care",
      "me-student-loan-repayment",
      "me-fairness-age-disability-extension",
    ],
    "US-MA": [
      "ma-dependent-care-replaced",
      "ma-child-family-adult-extension",
      "ma-senior-circuit-breaker",
      "ma-residential-improvement-credits",
      "ma-conservation-land-donation",
      "ma-community-investment",
    ],
    "US-NH": ["nh-dependent-care-inventory", "nh-veterans-property-relief"],
    "US-NJ": ["nj-child-dependent-care", "nj-wounded-warrior-caregiver", "nj-senior-property-programs"],
    "US-NY": [
      "ny-dependent-care-2026",
      "ny-noncustodial-earned-income",
      "ny-volunteer-fire-ambulance",
      "ny-college-tuition",
      "ny-long-term-care-insurance",
      "ny-nursing-assessment",
      "nyc-dependent-care-inventory",
      "ny-enhanced-star",
      "ny-solar-energy-equipment",
      "ny-geothermal-energy",
      "ny-historic-homeownership",
      "ny-organ-donation",
      "ny-central-business-district-toll",
      "ny-conservation-easement",
      "ny-clean-heating-fuel",
      "ny-employer-compensation-expense-wage-credit",
    ],
    "US-PA": ["pa-child-dependent-care", "pa-property-tax-rent-rebate"],
    "US-RI": ["ri-child-dependent-care", "ri-elderly-disabled-property", "ri-residential-lead-credit"],
    "US-VT": [
      "vt-dependent-care",
      "vt-elderly-disabled",
      "vt-veteran",
      "vt-education-savings",
      "vt-farm-income-averaging",
    ],
  };
  for (const [code, ids] of Object.entries(inventory)) {
    const c = column(code);
    const all = [...programs(c.incomeTax.credits), ...programs(c.housingCredits)];
    for (const id of ids) {
      const p = all.find(p => p.id === id);
      assert.ok(p, id);
      assert.equal(p.params["modelled-at-launch"], false, id);
      assert.equal(p.params["not-yet-modelled"], true, id);
      assert.ok(p.evidence.sources.length > 0, id);
    }
  }
  const care = parameterSet(ny.incomeTax.credits, "ny-dependent-care-2026");
  assert.ok(Array.isArray(care["expense-caps-by-person-count"]));
  assert.equal(number(care["expense-caps-by-person-count"][4]), 9000);
  assert.equal((9000 * number(care["initial-rate"])) / 100, 4950);
  assert.equal(number(parameterSet(column("US-MA").housingCredits, "ma-senior-circuit-breaker")["credit-cap"]), 2890);
});

test("round two NY line41 prorates the state-tax subtraction after line40", () => {
  const p = parameterSet(ny.incomeTax.base, "ny-itemized");
  assert.equal(p["line-41-prorate-adjustment-a"], true);
  const worksheet = (agi: number, total: number, excluded: number, stateTax: number) => {
    const subject = Math.max(0, total - excluded);
    const reduction = Math.min(
      (subject * number(p["line-40-subject-deductions-cap"])) / 100,
      (Math.max(0, agi - number(p["line-40-threshold-single"])) * number(p["line-40-agi-reduction-rate"])) / 100,
    );
    const scale = 10 ** number(p["line-41-ratio-decimals"]);
    const disallowedFraction = subject === 0 ? 0 : Math.round((reduction / subject) * scale) / scale;
    const line40 = total - reduction;
    const line41 = stateTax * (p["line-41-prorate-adjustment-a"] === true ? 1 - disallowedFraction : 1);
    return { line40: dollars(line40), line41: dollars(line41), line42: dollars(line40 - line41) };
  };
  assert.deepEqual(worksheet(500700, 40000, 0, 10000), { line40: 35200, line41: 8800, line42: 26400 });
  assert.equal(worksheet(500701, 40000, 0, 10000).line41, 8800, "round the ratio to four decimal places");
  assert.equal(worksheet(500700, 40000, 12000, 10000).line42, 26914, "divide by subject deductions");
  assert.equal(worksheet(340700, 40000, 0, 10000).line42, 30000, "no line40 reduction at the threshold");
});

test("round two PA care freezes the 2022 federal percentages:600 at60000 AGI", () => {
  const p = parameterSet(column("US-PA").incomeTax.credits, "pa-child-dependent-care");
  assert.equal(number(p["federal-percentage-reference-year"]), 2022);
  assert.equal(p["use-current-year-federal-credit"], false);
  assert.equal(p["round-percentage-phaseout-steps-up"], true);
  const credit = (agi: number, expenses: number, people = 1) => {
    const steps = Math.ceil(
      Math.max(0, agi - number(p["federal-full-rate-agi-through"])) / number(p["federal-rate-agi-step"]),
    );
    const rate = Math.max(
      number(p["federal-minimum-applicable-percent"]),
      number(p["federal-maximum-applicable-percent"]) - steps * number(p["federal-rate-reduction-points"]),
    );
    const eligible = Math.min(expenses, number(p[people === 1 ? "expense-cap-one" : "expense-cap-two-plus"]));
    // Sufficient earned income and federal tax liability in these cases.
    return dollars((eligible * rate * number(p["federal-credit-percent"])) / 10000);
  };
  assert.equal(credit(60000, 3000), 600);
  assert.equal(credit(60000, 6000, 2), 1200);
  assert.equal(credit(15000, 3000), 1050);
  assert.equal(credit(15001, 3000), 1020);
  assert.equal(credit(43000, 3000), 630);
  assert.equal(credit(43001, 3000), 600);
});

test("round two NH surviving-spouse optional maximum remains2000 throughout2026", () => {
  const p = parameterSet(column("US-NH").housingCredits, "nh-veterans-property-relief");
  assert.equal(number(p["optional-service-death-credit-max"]), 2000);
  assert.equal(number(p["surviving-spouse-service-death-credit"]), 700);
  assert.match(String(p.eligibility), /2500.*April1,2027.*NOT.*2026/);
});

test("round two ME adult-care bills used federally are removed before the expense cap", () => {
  const p = parameterSet(column("US-ME").incomeTax.credits, "me-adult-dependent-care");
  assert.equal(p["exclude-federally-used-expenses-before-cap"], true);
  const expenseBase = (bills: number, federallyUsed: number, adults = 1) => {
    const cap = number(p[adults === 1 ? "expense-cap-one" : "expense-cap-two-plus"]);
    return p["exclude-federally-used-expenses-before-cap"] === true
      ? Math.min(Math.max(0, bills - federallyUsed), cap)
      : Math.max(0, Math.min(bills, cap) - federallyUsed);
  };
  assert.equal(expenseBase(6000, 3000), 3000);
  assert.equal(expenseBase(4000, 3000), 1000);
  assert.equal(expenseBase(7000, 3000), 3000);
  assert.equal(expenseBase(12000, 6000, 2), 6000);
  assert.equal(expenseBase(6000, 6000), 0);
});

test("round two NY historic-home spouses may allocate40000 as24000 and16000", () => {
  const p = parameterSet(ny.incomeTax.credits, "ny-historic-homeownership");
  assert.equal(p["credit-cap-applies-to"], "taxpayer");
  assert.equal(p["spouses-may-allocate-credit"], true);
  const totalCredit = (200000 * number(p["qualified-rehabilitation-percent"])) / 100;
  const cap = number(p["credit-cap"]);
  const claims = [0.6, 0.4].map(share => Math.min(totalCredit * share, cap));
  assert.deepEqual(claims, [24000, 16000]);
  assert.equal(
    claims.reduce((a, b) => a + b, 0),
    40000,
  );
  assert.equal(Math.min(totalCredit, cap), 25000, "one taxpayer retains the annual25000 limit");
});

test("round two NYC care applies75percent only to the under-four expense share", () => {
  const p = parameterSet(ny.incomeTax.credits, "nyc-dependent-care-inventory");
  assert.equal(p["allocate-state-credit-by-under-four-expenses"], true);
  const cityCreditFraction = (agi: number, children: { age: number; expenses: number }[]) => {
    assert.ok(agi <= number(p["state-credit-percent-full-through-agi"]));
    const total = children.reduce((sum, child) => sum + child.expenses, 0);
    const young = children
      .filter(child => child.age < number(p["child-age-under"]))
      .reduce((sum, child) => sum + child.expenses, 0);
    const scale = 10 ** number(p["under-four-expense-ratio-decimals"]);
    const allocation = total === 0 ? 0 : Math.min(1, Math.round((young / total) * scale) / scale);
    const fraction = p["allocate-state-credit-by-under-four-expenses"] === true ? allocation : 1;
    return (fraction * number(p["maximum-state-credit-percent"])) / 100;
  };
  assert.equal(
    cityCreditFraction(20000, [
      { age: 2, expenses: 3000 },
      { age: 8, expenses: 3000 },
    ]),
    0.375,
  );
  assert.equal(cityCreditFraction(20000, [{ age: 4, expenses: 3000 }]), 0);
  assert.equal(cityCreditFraction(20000, [{ age: 2, expenses: 3000 }]), 0.75);
  assert.equal(cityCreditFraction(20000, [{ age: 2, expenses: 0 }]), 0);
});

test("round two special MA ME credits exclude separate filers and MA circuit breaker includes part-year residents", () => {
  for (const [code, id] of [
    ["US-MA", "ma-child-family-adult-extension"],
    ["US-MA", "ma-senior-circuit-breaker"],
    ["US-ME", "me-fairness-age-disability-extension"],
  ]) {
    const c = column(code);
    const p = [...programs(c.incomeTax.credits), ...programs(c.housingCredits)].find(p => p.id === id);
    assert.ok(p, id);
    assert.deepEqual(p.filingStatuses, ["single", "head-of-household", "married-filing-jointly"], id);
  }
  const cb = parameterSet(column("US-MA").housingCredits, "ma-senior-circuit-breaker");
  assert.deepEqual(cb["eligible-residencies"], ["full-year", "part-year"]);
});
