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
  philadelphiaNonresidentDollars: Rational;
  countyParcelAllocations: Record<string, number>;
  municipalBoundaryAllocations: Record<string, number>;
  sourceBlockPartitions: Record<string, { population2025: number; population2020: number }>;
  parcelFallbackPopulation2020: Record<string, number>;
  parcelFallbackUpperSensitivityPercent: Rational;
  remainingZeroWeightSensitivityPercent: Rational;
  pennsburyOnlyCorrectedBasicPercent: Rational;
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

function assertFullYearSchedules(records: Schedule[]): void {
  for (const record of records) {
    const row = publisherByPsd.get(record.psd);
    assert.ok(row);
    const starts = new Set(["2026-01-01"]);
    for (const column of [7, 9, 11, 17, 19]) {
      const date = row[column] ? iso(row[column]) : "";
      if (date > "2026-01-01" && date <= "2026-12-31") starts.add(date);
    }
    if (record.psd === "510101") starts.add("2026-07-01"); // City's published Wage Tax transition.
    const ordered = [...starts].sort();
    assert.deepEqual(
      record.periods.map(period => period.effective.from),
      ordered,
      `${record.psd}: transition dates`,
    );
    for (const [index, period] of record.periods.entries()) {
      const through = ordered[index + 1]
        ? new Date(Date.parse(ordered[index + 1]) - 86_400_000).toISOString().slice(0, 10)
        : "2026-12-31";
      assert.equal(period.effective.through, through, `${record.psd}: continuous nonoverlapping coverage`);
    }
  }
}

test("all schedules cover exactly 2026 and reject Philadelphia deletion and Collingdale overlap", () => {
  assertFullYearSchedules(schedules.records);
  const missing = structuredClone(schedules.records);
  const philadelphia = missing.find(record => record.psd === "510101");
  assert.ok(philadelphia);
  philadelphia.periods.pop();
  assert.throws(() => assertFullYearSchedules(missing), /510101: transition dates/);
  const overlapping = structuredClone(schedules.records);
  const collingdale = overlapping.find(record => record.psd === "231101");
  assert.ok(collingdale);
  collingdale.periods[0].effective.through = "2026-07-31";
  assert.throws(() => assertFullYearSchedules(overlapping), /231101: continuous nonoverlapping coverage/);
  const levies = new Map(packet.levies.map(levy => [levy.key, levy]));
  for (const county of packet.counties) {
    for (const area of county.areas) {
      const record = schedules.records.find(record => record.psd === area.id.slice(-6));
      assert.ok(record);
      const municipal = area.levyKeys
        .filter(key => /-municipal-eit-\d+$/.test(key))
        .map(key => levies.get(key)?.effective)
        .sort((a, b) => (a?.from ?? "").localeCompare(b?.from ?? ""));
      assert.deepEqual(
        municipal,
        record.periods.map(period => period.effective),
        area.id,
      );
    }
  }
});

test("Pennsbury resident benchmark owes resident EIT and LST, with the nonresident schedule retained separately", () => {
  const area = population.areas.find(area => area.id.endsWith("-psd-151104"));
  const schedule = schedules.records.find(record => record.psd === "151104");
  assert.ok(area && schedule);
  assert.equal(schedule.periods[0].municipalResidentPercent, 0.312);
  assert.equal(schedule.periods[0].nonresidentPercent, 1);
  close(value(area.cityAnnualTaxAtBenchmark), 286);
  assert.equal(area.levies.filter(levy => levy.id.endsWith("-nonresident-excess")).length, 0);
});

test("Lower Allen Annex uses its seven matched blocks and 331 current residents", () => {
  const area = population.areas.find(area => area.id === "pa-mcd-041-44832-psd-210604");
  assert.ok(area);
  assert.equal(value(area.residents), 331);
  const county = packet.counties.find(county => county.id === "pa-county-041");
  const input = county?.areas.find(input => input.id === area.id);
  assert.ok(county && input);
  assert.equal(input.blockIds.length, 7);
  const counts = new Map(county.blocks.map(block => [block.id, block.residents]));
  assert.equal(
    input.blockIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0),
    313,
  );
  assert.equal(reference.sourceBlockPartitions["pa-mcd-041-44832"].population2020, 20099);
});

test("Philadelphia nonresident benchmark uses both published wage-tax periods", () => {
  const record = schedules.records.find(record => record.psd === "510101");
  assert.ok(record);
  assert.deepEqual(
    record.periods.map(period => period.nonresidentPercent),
    [3.43, 3.425],
  );
  const dollars = record.periods.reduce((sum, period) => {
    const days = (Date.parse(period.effective.through) - Date.parse(period.effective.from)) / 86_400_000 + 1;
    return sum + (75000 * period.nonresidentPercent * days) / 100 / 365;
  }, 0);
  close(dollars, rational(reference.philadelphiaNonresidentDollars));
});

test("the benchmark pin contains only the excerpt at a fixed revision", () => {
  const pin = packet.pins.find(pin => pin.source === "p4-pa-benchmark");
  assert.ok(pin);
  assert.ok(pin.path.endsWith("/p4-pa-benchmark.txt"));
  assert.ok(packet.pins.every(pin => !pin.path.endsWith("/docs/us-scoping.md")));
  assert.match(packet.sources["p4-pa-benchmark"].url, /blob\/[a-f0-9]{40}\/docs\/us-scoping.md/);
  const text = fs.readFileSync(path.resolve(directory, pin.path), "utf8");
  assert.match(text, /single worker, \$75,000 gross, no dependents, lives and works in the/);
  assert.ok(text.length < 2000);
});

test("Keystone's January 1 reporting switch covers both former Sandy and DuBois pieces", () => {
  const county = packet.counties.find(county => county.id === "pa-county-033");
  assert.ok(county);
  for (const cousub of ["20136", "67792"]) {
    const place: (typeof county.places)[number] | undefined = county.places.find(
      candidate => candidate.id === `pa-mcd-033-${cousub}`,
    );
    assert.ok(place);
    assert.deepEqual(place.areaIds, [`pa-mcd-033-${cousub}-psd-170303`]);
  }
  const sandy = packet.levies.filter(
    levy => levy.key.startsWith("pa-mcd-033-67792-") && levy.calculation.kind === "schedule",
  );
  assert.equal(sandy.length, 2);
  for (const levy of sandy) {
    assert.deepEqual(levy.effective, { from: "2026-01-01", through: "2026-12-31" });
    assert.equal(levy.calculation.kind === "schedule" && levy.calculation.baseSource, "p4-pa-dubois-sandy-guidance");
  }
  assert.match(
    fs.readFileSync(path.join(sourcesDirectory, "p4-pa-dubois-sandy-guidance.txt"), "utf8"),
    /January 1, 2026/,
  );
});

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
  assert.equal(population.areas.length, 2636);
  assert.equal(packet.levies.length, 7243);
  assert.deepEqual(new Set(population.areas.map(a => a.id.slice(-6))), new Set(publisherByPsd.keys()));
});

test("every packet block count and taxing assignment matches the corrected cached projection", () => {
  const rows = extract("current-block-allocation");
  const byId = new Map(rows.map(row => [row[0], row]));
  assert.equal(rows.length, 22808);
  assert.equal(byId.size, rows.length);
  const seen = new Set<string>();
  for (const county of packet.counties) {
    for (const block of county.blocks) {
      assert.ok(!seen.has(block.id));
      seen.add(block.id);
      const row = byId.get(block.id);
      assert.ok(row);
      assert.equal(block.residents, Number(row[4]));
      assert.equal(county.id, `pa-county-${row[1]}`);
    }
    for (const area of county.areas) {
      for (const id of area.blockIds) {
        const row = byId.get(id);
        assert.ok(row);
        assert.equal(area.id, `pa-mcd-${row[1]}-${row[2]}-psd-${row[3]}`);
      }
    }
  }
  assert.deepEqual(seen, new Set(byId.keys()));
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

test("published-rate worked cases independently verify resident scope, overlap, LST and midyear dates", () => {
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
  assert.equal(excess.length, 0);
  close(
    pennsbury.levies
      .filter(levy => levy.statutoryBase.kind !== "per-worker")
      .reduce((sum, levy) => sum + value(levy.annualTaxAtBenchmark), 0),
    234,
  );
  close(rational(reference.pennsburyOnlyCorrectedBasicPercent), 1.5903482998, 1e-10);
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

test("county parcel school splits replace the all-resident overrides in Lower Allen, Young and Black Lick", () => {
  for (const [id, count] of Object.entries(reference.countyParcelAllocations)) {
    const area = population.areas.find(area => area.id === id);
    assert.ok(area);
    assert.equal(value(area.residents), count, id);
  }
  assert.equal(reference.countyParcelAllocations["pa-mcd-063-87160-psd-320106"], 29);
  assert.equal(reference.countyParcelAllocations["pa-mcd-063-06752-psd-030105"], 54);
  const summary = JSON.parse(fs.readFileSync(path.join(directory, "normalization-summary.json"), "utf8")) as {
    conservativeAllocations: unknown[];
    resolvedTaxingPortions: {
      county: string;
      cousub: string;
      psd: string;
      previousCensusSchoolPolygonMatches: number;
      finalResidents: number;
    }[];
    unallocatedTaxingPortions: { county: string; cousub: string; psd: string }[];
    countyParcelFallbacks: { municipality: string; population2020: number }[];
  };
  assert.deepEqual(summary.conservativeAllocations, []);
  for (const portion of summary.resolvedTaxingPortions) {
    assert.equal(portion.previousCensusSchoolPolygonMatches, 0);
    assert.ok(portion.finalResidents > 0);
    const area = population.areas.find(
      area => area.id === `pa-mcd-${portion.county}-${portion.cousub}-psd-${portion.psd}`,
    );
    assert.ok(area);
    assert.equal(value(area.residents), portion.finalResidents);
  }
  for (const portion of summary.unallocatedTaxingPortions) {
    const area = population.areas.find(
      area => area.id === `pa-mcd-${portion.county}-${portion.cousub}-psd-${portion.psd}`,
    );
    assert.ok(area);
    assert.equal(value(area.residents), 0);
  }
  for (const [name, count] of Object.entries(reference.parcelFallbackPopulation2020)) {
    assert.equal(
      summary.countyParcelFallbacks
        .filter(row => row.municipality === name)
        .reduce((sum, row) => sum + row.population2020, 0),
      count,
    );
  }
  const eastMarlborough = schedules.records.find(row => row.psd === "150501");
  assert.ok(eastMarlborough);
  assert.equal(eastMarlborough.periods[0].schoolResidentPercent, 1); // Real-time 0.5% starts in 2027.
});

test("2026 Census boundaries transfer the Landisburg block while no block crosses Pittston and Jenkins", () => {
  for (const [id, count] of Object.entries(reference.municipalBoundaryAllocations)) {
    const area = population.areas.find(area => area.id === id);
    assert.ok(area);
    assert.equal(value(area.residents), count);
  }
  const rows = extract("census-2026-boundary-changes");
  const transfer = rows.find(row => row[0] === "420990306011011");
  assert.ok(transfer);
  assert.deepEqual(transfer.slice(1, 5), ["19", "099", "41272", "78184"]);
  assert.equal(
    rows.filter(row => row[2] === "079" && row[3] !== row[4] && row[3] !== "outside-pair" && row[4] !== "outside-pair")
      .length,
    0,
  );
  assert.equal(reference.municipalBoundaryAllocations["pa-mcd-099-41272-psd-500412"], 19);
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
