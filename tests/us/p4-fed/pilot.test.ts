import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { year } from "./parameters.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "./pilot-parameters.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "pilot", file), "utf8"));
const imports = read("imports.json") as Record<
  string,
  {
    commit: string;
    files: { path: string; sha256: string; productionSha256?: string; change?: string }[];
    sources: Record<string, string>;
  }
>;

test("P4 pilot loads CA/TX/NY with production federal inputs and all 117 pilot sources", () => {
  assert.deepEqual(
    year.jurisdictions.map(j => j.jurisdiction).filter(code => Object.hasOwn(imports, code.slice(3))),
    ["US-CA", "US-NY", "US-TX"],
  );
  const regionalSources = new Set(Object.values(imports).flatMap(item => Object.keys(item.sources)));
  const pilotSources = Object.keys(year.sources).filter(id => id.startsWith("p4-fed-") || regionalSources.has(id));
  assert.equal(pilotSources.length, 117);
  assert.equal(year.federal.incomeTax.status, "available");
  for (const column of year.jurisdictions) assert.equal(column.year, 2026);
});

test("P4 pilot preserves approved regional files and resolves every imported source to its retained extract", () => {
  assert.deepEqual(Object.keys(imports).sort(), ["CA", "NY", "TX"]);
  const approved = { CA: "bcc261f", TX: "89bcccf", NY: "b1733b4" };
  for (const [code, item] of Object.entries(imports)) {
    assert.ok(item.commit.startsWith(approved[code as keyof typeof approved]), code);
    for (const file of item.files) {
      const bytes = fs.readFileSync(path.join(root, file.path));
      if (file.path === "data/us/2026/west/CA.yaml") {
        assert.equal(file.sha256, "a687c05de11fc7c773c46cf04b0667c72b41ba32e019e5f62de1e602c322921d");
        assert.ok(file.change?.includes("/issues/669"));
        assert.equal(createHash("sha256").update(bytes).digest("hex"), file.productionSha256, file.path);
      } else if (file.path === "data/us/2026/northeast/NY.yaml") {
        assert.equal(file.sha256, "ecef98331480df637b49d40214d497cc7b507facb895fec50025b8e0ce52bbf6");
        assert.ok(file.change?.includes("/issues/669"));
        assert.equal(createHash("sha256").update(bytes).digest("hex"), file.productionSha256, file.path);
      } else assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256, file.path);
    }
    for (const [id, extract] of Object.entries(item.sources)) {
      assert.ok(year.sources[id], id);
      const text = fs.readFileSync(path.join(root, extract), "utf8");
      const url = year.sources[id].url;
      if (id === "p4-w-acs-ca" || id === "p4-sc-acs-housing" || id === "p4-ne-ny-acs-2025") {
        // The ACS registry names the directory; the composite extract pins each of its four original tables.
        for (const table of ["b25064", "b25077", "b25090", "b25082"]) {
          assert.ok(text.includes(`URL: ${url}acsdt1y2025-${table}.dat\n`), `${id}/${table}`);
        }
      } else assert.ok(text.includes(`URL: ${url}\n`), `${id}: ${extract}`);
    }
  }
});

for (const [code, item] of Object.entries(imports)) {
  test(`P4 pilot ${code}: pinned packets reproduce production housing, driving, spending and local income`, () => {
    const column = pilotColumn(code);
    const packets = item.files.filter(f => f.path.startsWith("tests/") && f.path.endsWith(".json"));
    assert.equal(packets.length, code === "TX" ? 3 : 4);
    for (const file of packets) {
      const raw = readPinned(path.join(root, file.path));
      if (file.path.endsWith("-housing.json")) assert.deepEqual(deriveHousing(raw).housing, column.housing);
      else if (file.path.endsWith("-driving.json")) {
        const { gasoline: _gasoline, ...driving } = column.driving;
        assert.deepEqual(deriveDriving(raw).driving, driving);
      } else if (file.path.endsWith("-irs.json") || file.path.endsWith("-spending.json")) {
        assert.deepEqual(deriveIrsSpending(raw).sales.spending, column.sales.spending);
      } else if (file.path.endsWith("-local-income.json")) {
        const derived = deriveLocalIncome(raw).localIncome;
        if (code === "CA") {
          // The reviewed CA evidence appends a statutory-continuation caveat after derivation.
          // Compare all values/population/levies; the exact evidence text is separately SHA-256 pinned above.
          const withoutEvidence = (value: unknown) =>
            JSON.parse(JSON.stringify(value, (key, value) => (key === "evidence" ? undefined : value)));
          assert.deepEqual(withoutEvidence(derived), withoutEvidence(column.localIncome));
        } else assert.deepEqual(derived, column.localIncome);
      } else assert.fail(`unexpected pilot packet ${file.path}`);
    }
  });
}

test("P4 pilot California retains the FTB Smith joint worked example", () => {
  const ca = pilotColumn("CA");
  const cases = read("CA-references.json").workedCases;
  assert.equal(cases.length, 1);
  for (const c of cases) {
    assert.ok(year.sources[c.source], c.source);
    const schedule = pilotPrograms(ca.incomeTax.schedule).find(p => p.id === `ca-schedule-${c.filingStatus}`);
    assert.ok(schedule && Array.isArray(schedule.params.brackets));
    const row = schedule.params.brackets.map(pilotFields).findLast(b => pilotAmount(b.from) < c.taxableIncome);
    assert.ok(row);
    assert.equal(pilotAmount(row.from), c.lowerBound);
    assert.equal(pilotAmount(row.rate), c.rateFraction);
    const tax = pilotAmount(row["base-tax"]) + (c.taxableIncome - c.lowerBound) * c.rateFraction;
    assert.equal(tax, c.scheduleTaxBeforeRounding);
    assert.equal(Math.round(tax), c.returnLine31);
  }
});

test("P4 pilot Texas retains zero-income-tax cases, published local zero and the employee-payroll estimate", () => {
  const tx = pilotColumn("TX");
  const cases = read("TX-references.json").workedCases;
  assert.deepEqual(
    cases.map((c: { grossWages: number }) => c.grossWages),
    [75000, 200000],
  );
  const income = pilotPrograms(tx.incomeTax.schedule)[0];
  for (const c of cases) {
    assert.equal(income.program, "verified-zero");
    assert.equal(pilotAmount(income.params.amount), c.stateIncomeTax);
  }
  assert.equal(tx.localIncome.status, "available");
  if (tx.localIncome.status !== "available") throw new Error("missing Texas local income");
  for (const component of [
    "countyEffectivePercentOfGross",
    "cityEffectivePercentOfGross",
    "basicEffectivePercentOfGross",
  ] as const) {
    const datum: Datum = tx.localIncome[component];
    assert.equal(pilotAmount(datum), 0);
    assert.ok(datum.status === "available" && !datum.evidence.estimated);
  }
  const payroll = pilotPrograms(tx.employeePayroll)[0];
  assert.equal(payroll.program, "verified-zero");
  assert.equal(pilotAmount(payroll.params.amount), 0);
});

test("P4 pilot New York retains independently calculated schedule boundaries and official PFL examples", () => {
  const ny = pilotColumn("NY");
  const schedules = read("NY-schedule-references.json").cases as {
    program: string;
    taxableIncome: number;
    initialTaxCents: number;
    source: string;
  }[];
  assert.equal(schedules.length, 54);
  for (const c of schedules) {
    assert.ok(year.sources[c.source], c.source);
    const schedule = pilotPrograms(ny.incomeTax.schedule).find(p => p.id === c.program);
    assert.ok(schedule && Array.isArray(schedule.params.brackets));
    const row = schedule.params.brackets.map(pilotFields).findLast(b => pilotAmount(b.from) <= c.taxableIncome);
    assert.ok(row);
    const tax =
      pilotAmount(row["tax-at-floor"]) + ((c.taxableIncome - pilotAmount(row.from)) * pilotAmount(row.rate)) / 100;
    assert.equal(Math.round(tax * 100), c.initialTaxCents, `${c.program}/${c.taxableIncome}`);
  }
  const examples = read("NY-references.json").publishedCases;
  const pfl = pilotPrograms(ny.employeePayroll).find(p => p.id === "ny-paid-family-leave");
  assert.ok(pfl);
  assert.equal(examples.length, 2);
  for (const c of examples) {
    for (const source of c.sources) assert.ok(year.sources[source], source);
    assert.equal(Math.round(c.weeklyWages * pilotAmount(pfl.params.rate)) / 100, c.weeklyPremium, c.id);
  }
});

test("P4 pilot New York local benchmark retains NYC, Yonkers and untaxed populations", () => {
  const local = pilotColumn("NY").localIncome;
  assert.equal(local.status, "available");
  if (local.status !== "available") throw new Error("missing New York local income");
  assert.ok(local.population);
  assert.equal(pilotAmount(local.population.stateTotal), 20002427);
  assert.equal(
    local.population.areas.reduce((sum, area) => sum + pilotAmount(area.residents), 0),
    pilotAmount(local.population.stateTotal),
  );
  assert.equal(pilotAmount(local.countyEffectivePercentOfGross), 0);
  const expectedPercent = (100 * (8584629 * 2201 + 212603 * 563)) / (20002427 * 75000);
  assert.equal(pilotAmount(local.cityEffectivePercentOfGross), expectedPercent);
  assert.equal(pilotAmount(local.basicEffectivePercentOfGross), expectedPercent);
  const packet = JSON.parse(fs.readFileSync(path.join(root, "tests/us/p4-ne/packets/NY-local-income.json"), "utf8"));
  assert.deepEqual(
    packet.levies.map((l: { calculation: { taxForEffectivePeriod: number } }) => l.calculation.taxForEffectivePeriod),
    [2201, 563],
  );
});
