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

function parameter(code: string, id: string, kind = "credits") {
  const set = kind === "housing" ? column(code).housingCredits : column(code).incomeTax[kind as "base" | "credits"];
  const found = programs(set).find(p => p.id === id);
  assert.ok(found, `${code}: ${id}`);
  return found.params;
}

function residentTax(code: string, income: number, filingStatus = "single") {
  const schedule = programs(column(code).incomeTax.schedule).find(p =>
    p.filingStatuses.includes(filingStatus as "single"),
  );
  assert.ok(schedule);
  const params = schedule.params;
  const threshold = params["table-below"] ?? params["table-through"];
  if (threshold && (params["table-below"] ? income < number(threshold) : income <= number(threshold))) {
    const rows = params["tax-table-rows"];
    if (Array.isArray(rows)) {
      const row = rows.find(row => {
        const f = fields(row);
        return income >= number(f.from) && (f.below ? income < number(f.below) : income <= number(f.through));
      });
      assert.ok(row, `${code} table ${income}`);
      return number(fields(row).tax);
    }
    // Delaware publishes table dollars from the midpoint of each $50 bin.
    const width = number(params["table-bin"]);
    return Math.floor(graduated(code, Math.floor(income / width) * width + width / 2) + 0.5);
  }
  const brackets = params.brackets;
  assert.ok(Array.isArray(brackets));
  const rows = brackets.map(row => ({ from: number(fields(row).from), rate: number(fields(row).rate) }));
  const exact = rows.reduce(
    (tax, row, i) => tax + (Math.max(0, Math.min(income, rows[i + 1]?.from ?? Infinity) - row.from) * row.rate) / 100,
    0,
  );
  if (code !== "DE") return exact;
  const cutoff = number(params["table-below"]);
  const base = graduated(code, cutoff);
  return Math.floor(base + Math.floor((exact - base) * 100 + 0.5) / 100 + 0.5);
}

function contribution(rows: unknown, income: number) {
  assert.ok(Array.isArray(rows));
  return rows.reduce((total, row, i) => {
    const from = number(fields(row).from);
    const to = rows[i + 1] ? number(fields(rows[i + 1]).from) : Infinity;
    return total + (Math.max(0, Math.min(income, to) - from) * number(fields(row).rate)) / 100;
  }, 0);
}

function dcRentCredit(params: Record<string, unknown>, rent: number, income: number) {
  assert.equal(params["income-contribution-method"], "whole-income-rate-band");
  const bands = params["income-contribution-bands"];
  assert.ok(Array.isArray(bands));
  const band = bands.findLast(row => number(fields(row).from) <= income);
  assert.ok(band);
  return Math.min(
    number(params.maximum),
    Math.max(
      0,
      (rent * number(params["rent-property-tax-percent"])) / 100 - (income * number(fields(band).rate)) / 100,
    ),
  );
}

function scTwoEarner(params: Record<string, unknown>, lowerIncome: number) {
  return Math.min(
    number(params["credit-cap"]),
    (Math.min(lowerIncome, number(params["lower-spouse-income-cap"])) * number(params["lower-spouse-income-percent"])) /
      100,
  );
}

function mdOwnerCredit(params: Record<string, unknown>, tax: number, income: number) {
  return Math.max(0, tax - contribution(params["income-contribution-bands"], income));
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
    assert.equal(residentTax("DE", example.taxableIncome), example.tax, `DE ${example.taxableIncome}`);
  }
  assert.equal(residentTax("DE", 60000), references.reviewCases.delawareBoundary.tax);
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
  for (const example of cases.slice(0, 2)) {
    const deduction = number(fields(base["standard-deduction"])[example.filingStatus]);
    assert.equal(residentTax("DC", Math.max(0, example.federalAgi - deduction)), example.netIncomeTax);
  }
  const eitc = programs(dc.incomeTax.credits).find(p => p.id === "dc-eitc-with-children");
  assert.ok(eitc);
  assert.equal(number(eitc.params["federal-credit-percent"]), 85);
  assert.equal((cases[2].federalEitcGiven * number(eitc.params["federal-credit-percent"])) / 100, 1700);
  assert.equal(cases[2].netIncomeTax, -1700);
  const housing = programs(dc.housingCredits)[0].params;
  assert.equal(dcRentCredit(housing, cases[3].annualQualifyingRent, cases[3].federalAgi), cases[3].credit);
  assert.equal(dcRentCredit(housing, 8000, 30000), 400, "The selected 4% band applies to whole income");
});

test("P4-SA: SC new SCIAD boundaries, published dependent deductions and capped EITC", () => {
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
  const example = references.publishedWorkedCases.find((c: { jurisdiction: string }) => c.jurisdiction === "SC");
  assert.equal(
    scTwoEarner(
      parameter("SC", "sc-two-wage-earner"),
      Math.min(...example.spouseWages) - example.lowerSpouseIraDeduction,
    ),
    example.credit,
  );
});

test("P4-SA: Calculation J allocates the combined deduction before a table lookup per spouse", () => {
  const params = parameter("DC", "dc-separate-on-combined-return-calculation-j", "base");
  const example = references.reviewCases.dcCalculationJ;
  assert.equal(params["modelled-at-launch"], true);
  assert.match(String(params["implementation-owner"]), /P6a/);
  const combined = number(params["combined-standard-deduction"]);
  assert.equal(
    example.allocatedDeductions.reduce((sum: number, v: number) => sum + v, 0),
    combined,
  );
  const taxes = example.spouseAgi.map((agi: number, i: number) =>
    residentTax("DC", agi - example.allocatedDeductions[i]),
  );
  assert.deepEqual(taxes, example.spouseTaxes);
  assert.equal(
    taxes.reduce((sum: number, tax: number) => sum + tax, 0),
    example.separateTotal,
  );
  assert.equal(
    residentTax("DC", example.spouseAgi.reduce((a: number, b: number) => a + b, 0) - combined),
    example.jointTax,
  );
  assert.equal(example.jointTax - example.separateTotal, example.saving);
});

test("P4-SA: Georgia under-six credit and age62-64 exclusion; Delaware age60-64 additional credit", () => {
  const ga = parameter("GA", "ga-qualifying-child-under-six");
  const childCredit = (age: number, tax: number) =>
    age < number(ga["age-under"]) ? Math.min(tax, number(ga["per-child"])) : 0;
  assert.equal(childCredit(5, 1000), 250);
  assert.equal(childCredit(6, 1000), 0);
  assert.equal(childCredit(5, 100), 100);
  assert.equal(ga.refundable, false);
  const retirement = parameter("GA", "ga-retirement-earned-income-exclusion", "base");
  for (const age of [61, 62, 64]) {
    const excluded =
      age >= number(retirement["minimum-age"]) ? Math.min(20000, number(retirement["earned-income-cap"])) : 0;
    assert.ok(
      Math.abs(
        graduated("GA", 20000) -
          graduated("GA", 20000 - excluded) -
          (age === 61 ? 0 : references.reviewCases.georgiaEarnedExclusion.taxSaving),
      ) < 1e-9,
    );
  }
  const de = parameter("DE", "de-personal-credit");
  for (const age of [59, 60, 64]) {
    const credit =
      number(de["per-person"]) +
      (age >= number(de["additional-age-minimum"]) ? number(de["additional-age-credit"]) : 0);
    assert.equal(credit, age === 59 ? 110 : 220);
  }
});

test("P4-SA: resident table routes preserve Maryland, South Carolina and projected WV rows", () => {
  for (const c of references.reviewCases.residentTables)
    assert.equal(residentTax(c.jurisdiction, c.taxableIncome), c.tax);
  for (const code of ["MD", "SC", "WV"]) {
    const rows = programs(column(code).incomeTax.schedule)[0].params["tax-table-rows"];
    assert.ok(Array.isArray(rows));
    assert.equal(number(fields(rows[0]).from), 0);
    for (let i = 1; i < rows.length; i++)
      assert.equal(number(fields(rows[i]).from), number(fields(rows[i - 1]).below), `${code} gap ${i}`);
    assert.equal(number(fields(rows.at(-1)).below), 100000);
    assert.equal(residentTax(code, 100000), graduated(code, 100000));
  }
  const local = readJson(path.join(here, "inputs/derive/MD-local-income.json"));
  assert.equal(local.levies.find((p: { id: string }) => p.id === "md-003").calculation.taxForEffectivePeriod, 1892);
  assert.equal(local.levies.find((p: { id: string }) => p.id === "md-021").calculation.taxForEffectivePeriod, 2024.64);
  const md = column("MD").localIncome;
  assert.equal(md.status, "available");
  assert.ok("basicEffectivePercentOfGross" in md);
  assert.equal(number(md.basicEffectivePercentOfGross).toFixed(6), "2.829142");
});

test("P4-SA: Virginia itemization follows its medical floor, property treatment and limitation", () => {
  const p = programs(column("VA").incomeTax.base)[0].params;
  const c = references.reviewCases.virginiaMedical;
  const medical = Math.max(0, c.medicalExpenses - (c.agi * number(p["medical-agi-floor-percent"])) / 100);
  assert.equal(medical, c.virginiaDeduction);
  assert.ok(
    Math.abs(graduated("VA", c.agi - medical) - graduated("VA", c.agi - c.federalDeduction) - c.taxDifference) < 1e-9,
  );
  assert.equal(p["property-tax-salt-cap-applies"], false);
  const itemized = (agi: number, protectedDeductions: number, other: number, property: number, incomeSalt: number) => {
    const unprotected = other + property + incomeSalt;
    const reduction = Math.min(
      (unprotected * number(p["itemized-phaseout-maximum-percent"])) / 100,
      (Math.max(0, agi - number(fields(p["itemized-phaseout-threshold"]).single)) *
        number(p["itemized-phaseout-rate"])) /
        100,
    );
    const ratio = unprotected ? Math.round((reduction / unprotected) * 1000) / 1000 : 0;
    return protectedDeductions + unprotected - reduction - incomeSalt * (1 - ratio);
  };
  assert.equal(itemized(100000, 10000, 0, 50000, 0), 60000, "Actual property taxes exceed the federal SALT cap");
  assert.equal(itemized(440750, 10000, 20000, 0, 10000), 28000, "Proportional income-SALT removal after limitation");
  assert.equal(itemized(1000000, 10000, 1000, 0, 0), 10200, "80% applies only to unprotected deductions");
  const schedule = programs(column("VA").incomeTax.schedule)[0].params;
  assert.equal(schedule["tax-table-bin"], undefined);
  assert.equal(residentTax("VA", 1500), 30);
});

test("P4-SA: Virginia published spouse adjustment and Maryland published homeowner example", () => {
  const va = references.reviewCases.virginiaSpouse;
  const p = parameter("VA", "va-spouse-tax-adjustment");
  const joint = residentTax("VA", va.taxableIncome);
  const adjustment = Math.min(
    number(p.maximum),
    joint - va.spouseTaxableIncome.reduce((sum: number, income: number) => sum + residentTax("VA", income), 0),
  );
  assert.equal(joint, va.jointTax);
  assert.equal(adjustment, va.adjustment);
  assert.equal(joint - adjustment, va.netTax);
  const md = references.publishedWorkedCases.find((c: { jurisdiction: string }) => c.jurisdiction === "MD");
  const owner = parameter("MD", "md-homeowners-credit", "housing");
  assert.equal(contribution(owner["income-contribution-bands"], md.householdIncome), md.incomeContribution);
  assert.equal(mdOwnerCredit(owner, md.propertyTax, md.householdIncome), md.credit);
});

test("P4-SA: WV ordinary-owner HEPTC refund and low-income exclusion", () => {
  const p = parameter("WV", "wv-homestead-excess-property-tax-credit", "housing");
  const c = references.reviewCases.wvHomeowner;
  const limit = number(p["poverty-first-person"]) * number(p["poverty-eligibility-multiplier"]);
  assert.ok(c.householdIncome <= limit);
  assert.equal(p["requires-senior-homestead-exemption"], false);
  assert.equal(p["ordinary-owner-default-eligible"], true);
  assert.equal(
    Math.min(
      number(p.maximum),
      Math.max(0, c.propertyTax - (c.householdIncome * number(p["income-contribution-percent"])) / 100),
    ),
    c.refund,
  );
  const exclusion = parameter("WV", "wv-low-income-earned-income-exclusion", "base");
  for (const [status, agi, wages, expected] of [
    ["single", 10000, 10000, 10000],
    ["single", 10001, 10001, 0],
    ["married-filing-separately", 5000, 4000, 4000],
    ["married-filing-separately", 5001, 5001, 0],
  ] as const) {
    const amount =
      agi <= number(fields(exclusion["agi-eligibility-maximum"])[status])
        ? Math.min(agi, wages, number(fields(exclusion["exclusion-maximum"])[status]))
        : 0;
    assert.equal(amount, expected);
  }
});

test("P4-SA: reference assertions reject the reviewer's three zero-rate mutations", () => {
  const dc = structuredClone(parameter("DC", "dc-schedule-h", "housing"));
  const sc = structuredClone(parameter("SC", "sc-two-wage-earner"));
  const md = structuredClone(parameter("MD", "md-homeowners-credit", "housing"));
  (dc["rent-property-tax-percent"] as { value: number }).value = 0;
  (sc["lower-spouse-income-percent"] as { value: number }).value = 0;
  const bands = md["income-contribution-bands"];
  assert.ok(Array.isArray(bands));
  (fields(bands.find(row => number(fields(row).from) === 12000)).rate as { value: number }).value = 0;
  assert.throws(() => assert.equal(dcRentCredit(dc, 18000, 20000), 1475));
  assert.throws(() => assert.equal(scTwoEarner(sc, 16000), 112));
  assert.throws(() => assert.equal(mdOwnerCredit(md, 990, 16000), 570));
});

test("P4-SA: all nine retain sourced dependent-care and narrow-population programs for later modelling", () => {
  const careIds: Record<string, string> = {
    DC: "dc-dependent-care-default",
    DE: "de-dependent-care",
    FL: "fl-dependent-care-no-personal-tax",
    GA: "ga-dependent-care",
    MD: "md-dependent-care-default",
    NC: "nc-dependent-care-repealed",
    SC: "sc-dependent-care",
    VA: "va-dependent-care-deduction",
    WV: "wv-dependent-care-default",
  };
  for (const code of codes) {
    const care = parameter(code, careIds[code], code === "VA" ? "base" : "credits");
    assert.equal(care["modelled-at-launch"], false, code);
    assert.equal(typeof care["not-modelled-reason"], "string", code);
    const collected = [column(code).incomeTax.base, column(code).incomeTax.credits, column(code).housingCredits]
      .flatMap(programs)
      .filter(p => p.params["modelled-at-launch"] === false);
    assert.ok(collected.length >= 2, `${code} narrow-population inventory`);
    for (const p of collected) for (const source of p.evidence.sources) assert.ok(sources[source], source);
  }
  for (const [code, id, key, expected] of [
    ["DC", careIds.DC, "federal-credit-percent", 32],
    ["DE", careIds.DE, "federal-credit-percent", 50],
    ["GA", careIds.GA, "federal-credit-percent", 50],
    ["MD", careIds.MD, "federal-credit-percent", 32],
    ["SC", careIds.SC, "eligible-expense-percent", 7],
    ["WV", careIds.WV, "federal-credit-percent", 50],
    ["MD", careIds.MD, "individual-eligibility-cap", 115550],
    ["MD", careIds.MD, "joint-eligibility-cap", 179600],
    ["MD", careIds.MD, "individual-refundable-income-cap", 62800],
    ["MD", careIds.MD, "joint-refundable-income-cap", 94200],
    ["GA", "ga-qualified-education-expense-credit", "single-head-cap", 2500],
    ["GA", "ga-qualified-education-expense-credit", "joint-cap", 5000],
  ] as const)
    assert.equal(number(parameter(code, id)[key]), expected, `${code} ${key}`);
  const sc = programs(column("SC").incomeTax.base)[0].params;
  for (const key of ["dependent-exemption", "additional-under-six-deduction"]) {
    const datum = sc[key];
    assert.equal(number(datum), 5040, key);
    assert.ok(datum && typeof datum === "object" && "evidence" in datum);
    assert.deepEqual(datum.evidence, {
      sources: ["p4-sa-fix-sc-instructions"],
      vintage: "2026",
      basis: "published",
      estimated: false,
    });
  }
  const ctc = parameter("DC", "dc-child-tax-credit-conservative-default");
  assert.equal(number(ctc["annual-default"]), 0);
  assert.match(String(ctc["repeal-and-expiry-rationale"]), /7062/);
  assert.match(String(ctc["repeal-and-expiry-rationale"]), /225days/);
});

test("P4-SA: both Georgia adoption periods include age18 and stop new credit at age19", () => {
  for (const [id, adopted] of [
    ["ga-foster-adoption-pre2021-credit", 2019],
    ["ga-foster-adoption-credit", 2021],
  ] as const) {
    const p = parameter("GA", id);
    assert.equal(p["modelled-at-launch"], false);
    assert.equal(p["child-age-under"], undefined);
    assert.equal(number(p["child-age-through"]), 18);
    const annualCredit = (age: number) => {
      if (age > number(p["child-age-through"])) return 0;
      if (p["initial-years"] && 2026 - adopted < number(p["initial-years"]))
        return number(p["first-five-years-per-child"]);
      return number(p["later-years-per-child"] ?? p["per-child-annual-credit"]);
    };
    assert.equal(annualCredit(18), 2000, `${id}: final accrual year`);
    assert.equal(annualCredit(19), 0, `${id}: no new credit after final year`);
    assert.equal(p["carryforward-allowed"], adopted === 2019);
  }
  assert.match(String(parameter("GA", "ga-foster-adoption-pre2021-credit")["carryforward-rule"]), /until used/);
});

test("P4-SA: Maryland care estimates index statutory2018 bases using the September2025 release", () => {
  const cached = fs.readFileSync(
    path.join(root, "docs/verification/2026/sources/p4-sa-fix-md-care-cpi-vintage.txt"),
    "utf8",
  );
  const rows = cached
    .split("\n")
    .filter(line => /^\d{4}-\d{2}-01,/.test(line))
    .map(line => line.split(","));
  const average = (from: string, through: string) => {
    const window = rows.filter(([date]) => date >= from && date <= through);
    assert.equal(window.length, 12);
    return window.reduce((sum, [, value]) => sum + Number(value), 0) / window.length;
  };
  const factor = average("2024-09-01", "2025-08-01") / average("2017-09-01", "2018-08-01");
  const p = parameter("MD", "md-dependent-care-default");
  for (const [key, statutoryBase, expected] of [
    ["individual-eligibility-cap", 92000, 115550],
    ["joint-eligibility-cap", 143000, 179600],
    ["individual-refundable-income-cap", 50000, 62800],
    ["joint-refundable-income-cap", 75000, 94200],
  ] as const) {
    assert.equal(statutoryBase + Math.floor((statutoryBase * (factor - 1)) / 50) * 50, expected);
    assert.equal(number(p[key]), expected);
    assert.ok(p[key] && typeof p[key] === "object" && "evidence" in p[key]);
    assert.equal(p[key].evidence.estimated, true);
  }
});

test("P4-SA: deferred eligibility and SC care/donation credits retain published limits", () => {
  const fl = parameter("FL", "fl-optional-senior-homestead-exemption", "housing");
  assert.equal(fl["modelled-at-launch"], false);
  assert.equal(number(fl["household-income-maximum"]), 38686);
  assert.equal(number(fl["long-residence-minimum"]), 25);
  assert.equal(number(fl["initial-just-value-below"]), 250000);
  const dc = parameter("DC", "dc-keeping-child-care-affordable-credit");
  assert.equal(dc["modelled-at-launch"], false);
  assert.equal(dc["age-test-date"], "2026-09-30");
  assert.equal(dc["pre-k-eligible-expenses-through"], "2026-08-31");
  assert.match(String(dc["pre-k-expense-cutoff-rule"]), /only to children meeting the enrollment age/);
  const md = parameter("MD", "md-disabled-child-credit-deferred");
  assert.equal(md["modelled-at-launch"], false);
  assert.equal(md["disability-definition"], "Maryland Education Article8-401(a)(2).");
  assert.equal(md["requires-appropriate-assessment"], true);
  assert.equal(md["requires-special-education-and-related-services"], true);
  assert.equal(md["requires-total-permanent-disability"], false);
  assert.doesNotMatch(String(md["not-modelled-reason"]), /donation/);
  const nursing = parameter("SC", "sc-nursing-care-credit");
  assert.equal(nursing["modelled-at-launch"], false);
  assert.equal(nursing["requires-physician-certification"], true);
  assert.equal(nursing["carryforward-allowed"], false);
  const nursingCredit = (expenses: number) =>
    Math.min(number(nursing["annual-cap"]), (expenses * number(nursing["eligible-expense-percent"])) / 100);
  assert.equal(nursingCredit(1000), 200);
  assert.equal(nursingCredit(2000), 300);
  const pregnancy = parameter("SC", "sc-pregnancy-resource-credit");
  assert.equal(pregnancy["modelled-at-launch"], false);
  assert.equal(pregnancy["requires-dor-preapproval"], true);
  assert.equal(number(pregnancy["tax-liability-cap-percent"]), 50);
  assert.equal(number(pregnancy["statewide-cap"]), 3500000);
  assert.equal(number(pregnancy["carryforward-years"]), 5);
  const education = parameter("GA", "ga-qualified-education-expense-credit");
  for (const key of ["single-head-cap", "joint-cap"]) {
    const datum = education[key];
    assert.ok(datum && typeof datum === "object" && "evidence" in datum);
    assert.deepEqual(datum.evidence, {
      sources: ["p4-sa-fix-ga-qee-2026"],
      vintage: "2026",
      basis: "published",
      estimated: false,
    });
  }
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
  assert.equal(at("GA", "2026-06-02"), 0.0075);
  assert.equal(at("GA", "2026-06-03"), 0.3405);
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
