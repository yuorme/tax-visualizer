import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { deriveLocalIncome, localInput } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { localSupplementSchema } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const directory = path.join(root, "data/us/2026/local/pa");
const sourcesDirectory = path.join(root, "docs/verification/2026/sources");
const packet = localInput.parse(readPinned(path.join(directory, "local-input.json")));
const derived = deriveLocalIncome(packet).localIncome;
const supplementText = fs.readFileSync(path.join(directory, "local-income.yaml"), "utf8");
const supplement = localSupplementSchema.parse(parse(supplementText, { uniqueKeys: true }));
if (derived.status !== "available" || !derived.population || supplement.localIncome.status !== "available") {
  throw new Error("PA must contain the complete population derivation");
}
const local = derived;
const population = derived.population;
type Rational = { numerator: string; denominator: string };
const reference = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "independent-2026.json"), "utf8")) as {
  statePopulation: number;
  basicPercentOfGross: Rational;
  populationWeightedBenchmarkDollars: Rational;
  cases: { psd: string; name: string; annualTaxAtBenchmark: Rational }[];
  bennerAllocation: Record<string, number>;
  conservativeAllocationSensitivityPercent: Rational;
  unresolvedBoundarySensitivityPercent: Rational;
};
type Period = {
  effective: { from: string; through: string };
  nonresidentPercent: number;
  municipalResidentPercent: number;
  schoolResidentPercent: number;
  municipalLst: number;
  schoolLst: number;
  sources: string[];
  estimated: boolean;
};
type Schedule = {
  psd: string;
  municipality: string;
  schoolDistrictId: string;
  municipalEitExemption: number;
  schoolEitExemption: number;
  municipalLstExemption: number;
  schoolLstExemption: number;
  schoolPitPercent: number;
  periods: Period[];
};
const schedules = JSON.parse(fs.readFileSync(path.join(directory, "schedules.json"), "utf8")) as {
  records: Schedule[];
};
const rational = (r: Rational) => Number(r.numerator) / Number(r.denominator);
const value = (d: { status: string; value?: number }) => {
  assert.equal(d.status, "available");
  assert.equal(typeof d.value, "number");
  return d.value as number;
};
const close = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

// These exact CSV projections are the official XLS values, not engine results.
function csvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      fields.push(field);
      field = "";
    } else field += char;
  }
  fields.push(field);
  return fields;
}
function extract(name: string): string[][] {
  const text = fs.readFileSync(path.join(sourcesDirectory, `p4-pa-${name}.txt`), "utf8");
  return text
    .split(/\n={80}\n\n/)[1]
    .trimEnd()
    .split("\n")
    .slice(1)
    .map(csvLine);
}
const publisher = [1, 2, 3].flatMap(i => extract(`register-2026-${i}`));
const publisherByPsd = new Map(publisher.map(row => [row[23], row]));
const priorByPsd = new Map(extract("register-2025-prior").map(row => [row[23], row]));
const iso = (date: string) => `${date.slice(6)}-${date.slice(0, 2)}-${date.slice(3, 5)}`;

test("PA retains every official PSD and every nonresident rate, threshold and resident school overlap", () => {
  assert.equal(publisher.length, 2627);
  assert.equal(publisherByPsd.size, 2619);
  assert.equal(schedules.records.length, 2619);
  assert.deepEqual(new Set(schedules.records.map(r => r.psd)), new Set(publisherByPsd.keys()));
  for (const record of schedules.records) {
    const row = publisherByPsd.get(record.psd);
    assert.ok(row, record.psd);
    assert.equal(record.schoolDistrictId, row[4]);
    for (const [field, column] of [
      ["municipalEitExemption", 14],
      ["schoolEitExemption", 15],
      ["municipalLstExemption", 21],
      ["schoolLstExemption", 22],
      ["schoolPitPercent", 12],
    ] as const) {
      assert.equal(record[field], Number(row[column]), `${record.psd} ${field}`);
    }
    assert.equal(record.schoolPitPercent, 0);
    for (const period of record.periods) {
      assert.equal(period.estimated, false); // Published/enacted schedules, unlike the derived defaults.
      for (const [field, column] of [
        ["nonresidentPercent", 6],
        ["municipalResidentPercent", 8],
        ["schoolResidentPercent", 10],
        ["municipalLst", 16],
        ["schoolLst", 18],
      ] as const) {
        let expected: number = Number(row[column]);
        if (row[column + 1] && iso(row[column + 1]) > period.effective.from) {
          const old = priorByPsd.get(record.psd);
          assert.ok(old, `Missing prior schedule for ${record.psd}`);
          expected = Number(old[column]);
        }
        if (record.psd === "510101" && period.effective.from === "2026-07-01") {
          if (field === "municipalResidentPercent") expected = 3.735;
          if (field === "nonresidentPercent") expected = 3.425;
        }
        if (record.municipality === "LANCASTER CITY") {
          if (field === "municipalLst") expected = 47;
          if (field === "schoolLst") expected = 5;
        }
        assert.equal(period[field], expected, `${record.psd} ${field} ${period.effective.from}`);
      }
    }
  }
});

test("the committed supplement reproduces the unmodified P3a derivation including every evidence field", () => {
  assert.deepEqual(supplement.localIncome, local);
  assert.equal(packet.counties.length, 67);
  assert.equal(population.areas.length, 2634);
  assert.equal(packet.levies.length, 7239);
  assert.deepEqual(new Set(population.areas.map(a => a.id.slice(-6))), new Set(publisherByPsd.keys()));
});

test("current municipal populations, split districts, county totals and statewide denominator reconcile", () => {
  const census = extract("census-population");
  assert.equal(packet.statePopulation, Number(census.find(row => row[0] === "040")?.[6]));
  for (const county of packet.counties) {
    const countyId = county.id.slice(-3);
    const published = census.find(row => row[0] === "050" && row[2] === countyId);
    assert.ok(published);
    assert.equal(county.residents, Number(published[6]));
    assert.equal(
      county.places.reduce((sum, place) => sum + place.residents, 0),
      county.residents,
    );
    for (const place of county.places) {
      const mcd = place.id.slice(-5);
      const current = census.find(
        row => row[2] === countyId && (countyId === "101" ? row[0] === "157" : row[0] === "061" && row[4] === mcd),
      );
      assert.ok(current, place.id);
      assert.equal(place.residents, Number(current[6]));
    }
  }
  assert.equal(
    population.areas.reduce((sum, area) => sum + value(area.residents), 0),
    reference.statePopulation,
  );
  for (const [id, residents] of Object.entries(reference.bennerAllocation)) {
    const area = population.areas.find(area => area.id === id);
    assert.ok(area);
    assert.equal(value(area.residents), residents);
  }
});

test("published-rate worked cases independently verify overlap, higher nonresident rate, LST and midyear dates", () => {
  for (const example of reference.cases) {
    const areas = population.areas.filter(area => area.id.endsWith(`-psd-${example.psd}`));
    assert.ok(areas.length, example.name);
    for (const area of areas) {
      close(value(area.cityAnnualTaxAtBenchmark), rational(example.annualTaxAtBenchmark));
      assert.equal(value(area.countyAnnualTaxAtBenchmark), 0);
      close(
        area.levies.reduce((sum, levy) => sum + value(levy.annualTaxAtBenchmark), 0),
        rational(example.annualTaxAtBenchmark),
      );
    }
  }
  const pennsbury = population.areas.find(area => area.id.endsWith("-psd-151104"));
  assert.ok(pennsbury);
  const excess = pennsbury.levies.filter(levy => levy.id.endsWith("-nonresident-excess"));
  assert.equal(excess.length, 1);
  close(value(excess[0].annualTaxAtBenchmark), 516); // $234 resident EIT + $516 workplace excess + $52 LST.
});

test("the independent rational statewide result includes all residents and equals city plus county", () => {
  close(value(local.basicEffectivePercentOfGross), rational(reference.basicPercentOfGross), 1e-12);
  assert.equal(value(local.countyEffectivePercentOfGross), 0);
  assert.equal(value(local.cityEffectivePercentOfGross), value(local.basicEffectivePercentOfGross));
  close(
    population.areas.reduce((sum, area) => sum + value(area.residents) * value(area.cityAnnualTaxAtBenchmark), 0) /
      reference.statePopulation,
    rational(reference.populationWeightedBenchmarkDollars),
  );
  const untaxed = population.areas.find(area => area.id.endsWith("-psd-091204"));
  assert.ok(untaxed && value(untaxed.residents) > 0);
  assert.equal(value(untaxed.cityAnnualTaxAtBenchmark), 0);
});

test("boundary gaps stay explicit and use the documented higher benchmark tax where rates differ", () => {
  const lowerAllen = population.areas.filter(area => area.id.startsWith("pa-mcd-041-44832-"));
  const young = population.areas.filter(area => area.id.startsWith("pa-mcd-063-87160-"));
  for (const [areas, selectedPsd, count] of [
    [lowerAllen, "210604", 21254],
    [young, "320106", 1670],
  ] as const) {
    assert.equal(areas.length, 2);
    for (const area of areas) assert.equal(value(area.residents), area.id.endsWith(selectedPsd) ? count : 0);
  }
  close(rational(reference.conservativeAllocationSensitivityPercent), ((21254 + 1670) * 0.25) / 13059432, 1e-15);
  close(
    rational(reference.unresolvedBoundarySensitivityPercent),
    ((21254 + 1105 + 1670) * 0.25) / 13059432 + (541 * 5) / (13059432 * 750),
    1e-15,
  );
  const eastMarlborough = schedules.records.find(row => row.psd === "150501");
  assert.ok(eastMarlborough);
  assert.equal(eastMarlborough.periods[0].schoolResidentPercent, 1); // Real-time 0.5% starts in 2027.
});

test("every derived numeric datum retains sources, estimate flags and a derivation", () => {
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const object = node as Record<string, unknown>;
    if (object.evidence) {
      const evidence = object.evidence as { sources: string[]; estimated: boolean; derivation: string };
      assert.equal(evidence.estimated, true);
      assert.ok(evidence.derivation.length);
      for (const id of evidence.sources) assert.ok(packet.sources[id], id);
    }
    for (const child of Object.values(object)) visit(child);
  };
  visit(local);
  assert.ok(packet.levies.every(levy => !levy.onlyAboveBenchmark));
});

test("the production loader attaches the specialist PA supplement without any other collector's production files", t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p4-pa-loader-"));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const fixtureRoot = path.join(root, "tests/us/p3/inputs");
  fs.cpSync(fixtureRoot, temporary, { recursive: true });
  const fixture = loadYear(2026, temporary);
  // Synthetic non-local fields only exercise the loader. They make no claims about Pennsylvania state taxes.
  const column = structuredClone(fixture.jurisdictions[0]);
  column.jurisdiction = "US-PA";
  column.name = "Pennsylvania specialist-loader fixture; other fields synthetic";
  column.localIncome = { status: "missing", reason: "Owned by Pennsylvania local specialist" };
  fs.mkdirSync(path.join(temporary, "2026/northeast"));
  fs.writeFileSync(path.join(temporary, "2026/northeast/PA.yaml"), stringify(column));
  fs.mkdirSync(path.join(temporary, "2026/local/pa"), { recursive: true });
  fs.writeFileSync(path.join(temporary, "2026/local/pa/local-income.yaml"), supplementText);
  fs.writeFileSync(path.join(temporary, "2026/sources.yaml"), stringify({ ...fixture.sources, ...packet.sources }));
  const loaded = loadYear(2026, temporary).jurisdictions.find(column => column.jurisdiction === "US-PA");
  assert.ok(loaded);
  assert.deepEqual(loaded.localIncome, local);
});
