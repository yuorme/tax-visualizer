import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { z } from "zod";
import { alaskaInput, deriveAlaskaSpending } from "../../../scripts/us/derive/alaska-spending.ts";
import { deriveDriving, drivingInput } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing, housingInput } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending, irsInput } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome, localInput } from "../../../scripts/us/derive/local-income.ts";
import { readPinned, serialize } from "../../../scripts/us/derive/shared.ts";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import { jurisdictionDataSchema, localIncomeSchema, spendingSchema } from "../../../src/us/data/schema.ts";

const directory = path.join(import.meta.dirname, "fixtures");
const root = path.resolve(import.meta.dirname, "../../..");
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(directory, `${name}.json`), "utf8"));
const local = () => localInput.parse(read("local-income"));
const alaska = () => alaskaInput.parse(read("alaska-spending"));
const irs = () => irsInput.parse(read("irs-spending"));
const housing = () => housingInput.parse(read("housing"));
const driving = () => drivingInput.parse(read("driving"));
// Independently calculated constants, not captured from these scripts. Arithmetic is in the verification note.
const golden = read("golden");
const reviewGolden = read("review-golden");
const value = (d: Datum) => {
  assert.equal(d.status, "available");
  if (d.status !== "available") throw new Error("missing fixture value");
  return d.value;
};
const localResult = (input: z.infer<typeof localInput>) => {
  const result = localIncomeSchema.parse(deriveLocalIncome(input).localIncome);
  assert.equal(result.status, "available");
  if (result.status !== "available" || !result.population) throw new Error("missing local output");
  return { ...result, population: result.population };
};
const spendingResult = (result: ReturnType<typeof deriveIrsSpending>) => {
  const sales = result.sales as { spending: unknown };
  const spending = spendingSchema.parse(sales.spending);
  assert.notEqual(spending.method, "missing");
  if (spending.method === "missing") throw new Error("missing spending");
  return spending;
};

test("local benchmark dollars, untaxed denominator, exact population allocation and county/city reconciliation", () => {
  const r = localResult(local());
  assert.deepEqual(
    r.population.areas.map(a => value(a.residents)),
    golden.localIncome.populations,
  );
  assert.equal(value(r.population.stateTotal), 100);
  assert.equal(value(r.population.areas[0].countyAnnualTaxAtBenchmark), golden.localIncome.countyAreaTax);
  assert.equal(value(r.population.areas[0].cityAnnualTaxAtBenchmark), golden.localIncome.cityAreaTax);
  const district = r.population.areas[0].levies.find(l => l.id === "district");
  assert.ok(district);
  assert.equal(value(district.annualTaxAtBenchmark), 200); // 10% of $2,000 state tax, not 10% of wages.
  assert.equal(value(r.countyEffectivePercentOfGross), golden.localIncome.countyPercent);
  assert.equal(value(r.cityEffectivePercentOfGross), golden.localIncome.cityPercent);
  assert.equal(value(r.basicEffectivePercentOfGross), golden.localIncome.basicPercent);
  assert.equal(
    value(r.basicEffectivePercentOfGross),
    value(r.countyEffectivePercentOfGross) + value(r.cityEffectivePercentOfGross),
  );
  assert.equal(r.population.areas[0].levies.find(l => l.id === "above")?.onlyAboveBenchmark, true);
  assert.deepEqual(r.population.areas[2].levies, []);
});

test("local allocation is independent of input order; all counts and every block are checked", () => {
  const original = local();
  const shuffled = structuredClone(original);
  shuffled.counties[0].areas.reverse();
  shuffled.counties[0].blocks.reverse();
  shuffled.counties[0].places.reverse();
  shuffled.levies.reverse();
  assert.equal(serialize(deriveLocalIncome(shuffled)), serialize(deriveLocalIncome(original)));
  const badTotal = local();
  badTotal.statePopulation++;
  assert.throws(() => deriveLocalIncome(badTotal), /reconcile/);
  const overlap = local();
  overlap.counties[0].areas[1].blockIds.push("0");
  assert.throws(() => deriveLocalIncome(overlap), /duplicate block allocation/);
  const omitted = local();
  omitted.counties[0].areas.pop();
  assert.throws(() => deriveLocalIncome(omitted), /every Census block/);
  const unverifiedZero = local();
  delete unverifiedZero.counties[0].areas[2].noLevySource;
  assert.throws(() => deriveLocalIncome(unverifiedZero), /source verifying no employee levy/);
});

test("current place population replaces stale block city shares: 70 of 100 residents at 1% gives 0.70%", () => {
  const input = localInput.parse(read("local-current-places"));
  const r = localResult(input);
  assert.deepEqual(
    r.population.areas.map(a => value(a.residents)),
    reviewGolden.local.populations,
  );
  assert.equal(value(r.cityEffectivePercentOfGross), reviewGolden.local.cityPercent);
  assert.equal(value(r.basicEffectivePercentOfGross), 0.7);
  // Published place/county controls require no blocks when there are no taxing-area overlaps.
  input.counties[0].blocks = [];
  delete input.counties[0].blocksSource;
  input.counties[0].areas.forEach(a => {
    a.blockIds = [];
  });
  assert.equal(value(localResult(input).basicEffectivePercentOfGross), 0.7);
});

test("blocks split overlaps within a current place; place and county controls reconcile including untaxed residents", () => {
  const input = localInput.parse(read("local-current-places"));
  const county = input.counties[0];
  county.places[0].areaIds = ["city-a", "city-b"];
  county.blocks = [
    { id: "city-a", residents: 2 },
    { id: "city-b", residents: 1 },
    { id: "outside-old", residents: 50 },
  ];
  county.areas = [
    { id: "city-a", blockIds: ["city-a"], levyKeys: ["city"] },
    { id: "city-b", blockIds: ["city-b"], levyKeys: ["city"] },
    county.areas[1],
  ];
  const r = localResult(input);
  assert.deepEqual(
    r.population.areas.map(a => value(a.residents)),
    reviewGolden.local.overlapPopulations,
  );
  assert.equal(value(r.basicEffectivePercentOfGross), 0.7);
  const tooMany = structuredClone(input);
  tooMany.counties[0].places[0].residents = 101;
  assert.throws(() => deriveLocalIncome(tooMany), /place counts exceed county/);
  const duplicated = structuredClone(input);
  duplicated.counties[0].places.push({ id: "another-place", source: "fixture", residents: 0, areaIds: ["city-a"] });
  assert.throws(() => deriveLocalIncome(duplicated), /duplicate place area/);
  const oldPlace = structuredClone(input);
  oldPlace.counties[0].places[0].source = "fixture-blocks";
  assert.throws(() => deriveLocalIncome(oldPlace), /common population vintage/);
  const noRemainder = structuredClone(input);
  noRemainder.counties[0].blocks = noRemainder.counties[0].blocks.slice(0, 2);
  noRemainder.counties[0].areas.pop();
  assert.throws(() => deriveLocalIncome(noRemainder), /remainder needs an area/);
});

test("a place crossing counties uses each current county-place part, without scaling its shares from old blocks", () => {
  const input = localInput.parse(read("local-current-places"));
  input.counties = [
    [60, 40],
    [40, 30],
  ].map(([countyResidents, cityResidents], i) => ({
    id: `county-${i}`,
    residents: countyResidents,
    blocks: [],
    places: [{ id: "same-city", source: "fixture", residents: cityResidents, areaIds: [`city-${i}`] }],
    areas: [
      { id: `city-${i}`, blockIds: [], levyKeys: ["city"] },
      { id: `outside-${i}`, blockIds: [], levyKeys: [], noLevySource: "fixture" },
    ],
  }));
  const r = localResult(input);
  assert.equal(value(r.basicEffectivePercentOfGross), 0.7);
  assert.deepEqual(
    r.population.areas.map(a => value(a.residents)),
    [40, 20, 30, 10],
  );
});

test("local benchmark is always $75,000, even if another wage packet has matching gross-wage schedules", () => {
  for (const wages of [0, 74_999, 75_001, 100_000]) {
    const input = read("local-current-places");
    input.benchmark.grossAnnualWages = wages;
    input.levies[0].calculation.baseAtBenchmark = wages;
    assert.throws(() => deriveLocalIncome(input), /75000/);
  }
});

test("local fixed charges and nonrefundable credits each affect the benchmark, and excess credit floors at zero", () => {
  const input = localInput.parse(read("local-current-places"));
  const c = input.levies[0].calculation;
  if (c.kind !== "schedule") throw new Error("wrong fixture");
  c.fixedAnnualAmount = 80;
  c.nonrefundableCredit = 30;
  assert.equal(
    value(localResult(input).population.areas[0].cityAnnualTaxAtBenchmark),
    reviewGolden.local.feeAndCreditTax,
  );
  c.nonrefundableCredit = 0;
  assert.equal(value(localResult(input).population.areas[0].cityAnnualTaxAtBenchmark), 830);
  c.fixedAnnualAmount = 0;
  c.nonrefundableCredit = 30;
  assert.equal(value(localResult(input).population.areas[0].cityAnnualTaxAtBenchmark), 720);
  c.nonrefundableCredit = 1000;
  assert.equal(value(localResult(input).population.areas[0].cityAnnualTaxAtBenchmark), 0);
});

test("local periods, bracket boundaries, fees, credits, above-benchmark levies and worksheets", () => {
  const threshold = local();
  const levy = threshold.levies[0];
  assert.equal(levy.calculation.kind, "schedule");
  if (levy.calculation.kind !== "schedule") throw new Error("bad fixture");
  levy.calculation.baseAtBenchmark = 30_000;
  assert.equal(value(localResult(threshold).population.areas[0].countyAnnualTaxAtBenchmark), 300);
  levy.calculation.baseAtBenchmark = 0;
  assert.equal(value(localResult(threshold).population.areas[0].countyAnnualTaxAtBenchmark), 0);
  const period = local();
  period.levies[0].effective.through = "2026-06-30";
  assert.equal(value(localResult(period).population.areas[0].countyAnnualTaxAtBenchmark), (900 * 181) / 365);
  const worksheet = local();
  worksheet.levies[0].calculation = {
    kind: "worksheet",
    taxForEffectivePeriod: 123,
    derivation: "Independent cross-levy-credit and rounding worksheet in the pinned extract.",
  };
  assert.equal(value(localResult(worksheet).population.areas[0].countyAnnualTaxAtBenchmark), 123);
  const double = local();
  double.levies.push({ ...structuredClone(double.levies[2]), key: "district-copy", component: "county" });
  double.counties[0].areas[0].levyKeys.push("district-copy");
  assert.throws(() => deriveLocalIncome(double), /one component only/);
  const above = local();
  above.levies[0].onlyAboveBenchmark = true;
  assert.throws(() => deriveLocalIncome(above), /zero at benchmark/);
  const outside = local();
  outside.levies[0].effective.from = "2025-12-31";
  assert.throws(() => deriveLocalIncome(outside), /tax year/);
  const dc = local();
  dc.jurisdiction = "US-DC";
  assert.throws(() => deriveLocalIncome(dc), /inapplicable/);
});

test("Alaska weights independent CE surveys, annualizes, removes included tax and sums taxable categories", () => {
  const s = spendingResult(deriveAlaskaSpending(alaska()));
  assert.equal(s.method, "bls-alaska");
  assert.equal(s.rows[0].value, golden.alaska.total);
  assert.equal(golden.alaska.clothing + golden.alaska.food, s.rows[0].value);
  assert.equal(s.evidence.estimated, true);
  assert.match(s.evidence.derivation ?? "", /within its own survey/);
  const zero = alaska();
  zero.categories.forEach(c => {
    c.taxableFraction = 0;
  });
  assert.equal(spendingResult(deriveAlaskaSpending(zero)).rows[0].value, 0);
});

test("Alaska empty or overlapping cells cannot silently invent spending; pooling is explicit", () => {
  const empty = alaska();
  empty.cells[0].incomeFrom = 50_000;
  assert.throws(() => deriveAlaskaSpending(empty), /empty CE/);
  empty.cells[0].sampleBounds = { incomeFrom: 0, incomeThrough: null, familySizeFrom: 1, familySizeThrough: null };
  assert.throws(() => deriveAlaskaSpending(empty), /pooling needs a reason/);
  empty.cells[0].poolingReason = "Sparse high-income cell pooled across all synthetic incomes and family sizes.";
  assert.equal(spendingResult(deriveAlaskaSpending(empty)).rows[0].value, 1520);
  assert.match(spendingResult(deriveAlaskaSpending(empty)).evidence.derivation ?? "", /Sparse high-income/);
  const overlap = alaska();
  overlap.cells.push(structuredClone(overlap.cells[0]));
  assert.throws(() => deriveAlaskaSpending(overlap), /overlap/);
  const missingCategory = alaska();
  delete missingCategory.records[0].expenditures.clothing;
  assert.throws(() => deriveAlaskaSpending(missingCategory), /every selected category/);
});

test("Alaska retains signed refunds until the final spending cell, which must remain nonnegative and finite", () => {
  const input = alaska();
  input.records[0].expenditures.clothing = -105;
  const r = spendingResult(deriveAlaskaSpending(input));
  assert.equal(r.rows[0].value, reviewGolden.alaska.refundTotal);
  assert.equal(r.rows[0].value - golden.alaska.food, reviewGolden.alaska.refundClothing);
  input.records[0].expenditures.clothing = -1050;
  // The clothing mean can be -$100 while the final cell is still -$100 + $520 = $420.
  assert.equal(spendingResult(deriveAlaskaSpending(input)).rows[0].value, 420);
  input.records[1].expenditures.clothing = -315;
  assert.throws(() => deriveAlaskaSpending(input), /final spending cell/);
  input.records[0].expenditures.clothing = Number.MAX_VALUE;
  assert.throws(() => deriveAlaskaSpending(input), /final spending cell/);
  input.records[0].expenditures.clothing = Number.POSITIVE_INFINITY;
  assert.throws(() => deriveAlaskaSpending(input));
});

test("Alaska respects both family-size bounds, income boundaries and negative-income observations", () => {
  const input = alaskaInput.parse(read("alaska-bounds"));
  assert.deepEqual(
    spendingResult(deriveAlaskaSpending(input)).rows.map(r => r.value),
    reviewGolden.alaska.boundedCells,
  );
});

test("Alaska pooling output retains all actual sample bounds and their target cell", () => {
  const input = alaskaInput.parse(read("alaska-bounds"));
  const sampleBounds = { incomeFrom: 0, incomeThrough: 19999, familySizeFrom: 1, familySizeThrough: 2 };
  const targetBounds = { incomeFrom: 5000, incomeThrough: 9999, familySizeFrom: 2, familySizeThrough: 2 };
  input.cells = [
    {
      ...targetBounds,
      sampleBounds,
      poolingReason: "Sparse family-two target pooled across adjacent incomes and family sizes.",
    },
  ];
  const r = spendingResult(deriveAlaskaSpending(input));
  const derivation = r.evidence.derivation ?? "";
  const pools = JSON.parse(derivation.slice(derivation.indexOf("Pools: ") + 7, -1));
  assert.deepEqual(pools, [{ targetBounds, sampleBounds, observations: 4, reason: input.cells[0].poolingReason }]);
  assert.equal(r.rows[0].value, 450); // (100 + 300 + 600 + 800) / 4.
});

test("IRS fallback averages implied spending, preserving source-edition rates and prior-year flags", () => {
  const s = spendingResult(deriveIrsSpending(irs()));
  assert.equal(s.method, "population-weighted-irs");
  assert.equal(s.rows[0].value, golden.irs.fallback);
  const direct = irs();
  direct.mode = "state-cell";
  direct.jurisdiction = "US-AL";
  direct.tables = [direct.tables[0]];
  delete direct.population;
  const d = spendingResult(deriveIrsSpending(direct));
  assert.equal(d.method, "irs-state-cell");
  if (d.method !== "irs-state-cell") throw new Error("wrong method");
  assert.equal(d.rows[0].value / value(d.headingRate), golden.irs.firstDonorSpending);
  assert.equal(d.evidence.vintage, "2025");
  assert.equal(d.evidence.basis, "carry-forward");
  assert.equal(d.evidence.estimated, true);
  assert.equal(d.headingRate.status, "available");
  if (d.headingRate.status === "available") assert.equal(d.headingRate.evidence.vintage, "2025");
});

test("IRS rejects zero rates, missing donor populations, mismatched bounds and Alaska fallback", () => {
  const rate = irs();
  rate.tables[0].headingRateFraction = 0;
  assert.throws(() => deriveIrsSpending(rate));
  const weights = irs();
  weights.population?.residents.pop();
  assert.throws(() => deriveIrsSpending(weights), /donor sets/);
  const grids = irs();
  grids.tables[1].rows[0].incomeFrom = 1;
  assert.throws(() => deriveIrsSpending(grids), /identical/);
  const ak = irs();
  ak.jurisdiction = "US-AK";
  assert.throws(() => deriveIrsSpending(ak), /BLS/);
});

test("IRS fallback uses each matching donor row, with one table edition independent of Census vintage", () => {
  const input = irsInput.parse(read("irs-multiple-rows"));
  assert.deepEqual(
    spendingResult(deriveIrsSpending(input)).rows.map(r => r.value),
    reviewGolden.irs.fallbackRows,
  );
  input.tables.forEach(t => {
    t.rows.reverse();
  });
  assert.deepEqual(
    spendingResult(deriveIrsSpending(input)).rows.map(r => r.value),
    reviewGolden.irs.fallbackRows,
  );
  input.sources.population = { ...input.sources.fixture, vintage: "2020" };
  input.pins.push({ ...input.pins[0], source: "population" });
  if (!input.population) throw new Error("missing population");
  input.population.source = "population";
  assert.deepEqual(
    spendingResult(deriveIrsSpending(input)).rows.map(r => r.value),
    reviewGolden.irs.fallbackRows,
  );
  input.sources.previous = { ...input.sources.fixture, vintage: "2024" };
  input.pins.push({ ...input.pins[0], source: "previous" });
  input.tables[1].source = "previous";
  assert.throws(() => deriveIrsSpending(input), /one common IRS edition/);
});

test("pinned IRS publisher extract gives $306 / 4% = $7,650, with the exclusive $20,000 bound normalized", () => {
  const packet = readPinned(path.join(directory, "irs-publisher.json"));
  const s = spendingResult(deriveIrsSpending(packet));
  assert.equal(s.method, "irs-state-cell");
  if (s.method !== "irs-state-cell") throw new Error("wrong method");
  assert.equal(s.rows[0].value, 306);
  assert.equal(value(s.headingRate), 0.04);
  assert.equal(s.rows[0].value / value(s.headingRate), 7650);
  assert.equal(s.rows[0].incomeThrough, 19999);
});

test("committed publisher method/table extracts match their recorded SHA-256 pins", () => {
  const folder = path.join(root, "docs/verification/2026/sources");
  const pins: Record<string, { path: string; sha256: string }> = JSON.parse(
    fs.readFileSync(path.join(folder, "p3a-publisher-pins.json"), "utf8"),
  );
  for (const pin of Object.values(pins)) {
    assert.equal(
      createHash("sha256")
        .update(fs.readFileSync(path.join(folder, pin.path)))
        .digest("hex"),
      pin.sha256,
    );
  }
});

test("ACS keeps matching aggregate numerator/denominator, median value and monthly rent distinct", () => {
  const h = jurisdictionDataSchema.shape.housing.parse(deriveHousing(housing()).housing);
  assert.equal(value(h.ownerEffectiveRate), golden.housing.rate);
  assert.equal(value(h.aggregateOwnerTaxes), golden.housing.taxes);
  assert.equal(value(h.aggregateOwnerValue), golden.housing.value);
  assert.equal(value(h.medianOwnerValue), golden.housing.median);
  assert.equal(value(h.monthlyGrossRent), golden.housing.rent);
  const zero = housing();
  zero.acs.B25090_001E = 0;
  assert.equal(value(jurisdictionDataSchema.shape.housing.parse(deriveHousing(zero).housing).ownerEffectiveRate), 0);
  zero.acs.B25082_001E = 0;
  assert.equal(
    jurisdictionDataSchema.shape.housing.parse(deriveHousing(zero).housing).ownerEffectiveRate.status,
    "missing",
  );
  zero.acs.B25090_001E = null;
  zero.acs.B25064_001E = null;
  const suppressed = jurisdictionDataSchema.shape.housing.parse(deriveHousing(zero).housing);
  assert.equal(suppressed.aggregateOwnerTaxes.status, "missing");
  assert.equal(suppressed.monthlyGrossRent.status, "missing");
  const sentinel = housing();
  sentinel.acs.B25077_001E = -666666666;
  assert.throws(() => deriveHousing(sentinel));
});

test("FHWA applies matching road-class shares, converts millions and divides by licensed drivers", () => {
  const d = jurisdictionDataSchema.shape.driving.omit({ gasoline: true }).parse(deriveDriving(driving()).driving);
  assert.equal(value(d.lightDutyMiles), golden.driving.miles);
  assert.equal(value(d.milesPerDriver), golden.driving.perDriver);
  assert.equal(value(d.licensedDrivers), 100);
  const zero = driving();
  zero.roads.forEach(r => {
    r.millionVehicleMiles = 0;
  });
  assert.equal(
    value(
      jurisdictionDataSchema.shape.driving.omit({ gasoline: true }).parse(deriveDriving(zero).driving).milesPerDriver,
    ),
    0,
  );
  const missing = driving();
  missing.roads[0].carPercent = null;
  assert.throws(() => deriveDriving(missing), /missing VM-4/);
  const mixed = driving();
  mixed.sources.other = { ...mixed.sources.fixture, vintage: "2023" };
  mixed.pins.push({ ...mixed.pins[0], source: "other" });
  mixed.driversSource = "other";
  assert.throws(() => deriveDriving(mixed), /common vintage/);
  const duplicates = driving();
  duplicates.roads[1] = structuredClone(duplicates.roads[0]);
  assert.throws(() => deriveDriving(duplicates), /duplicate road/);
});

const scripts: { name: string; fixture?: string; derive: (raw: unknown) => unknown }[] = [
  { name: "local-income", derive: deriveLocalIncome },
  { name: "alaska-spending", derive: deriveAlaskaSpending },
  { name: "irs-spending", derive: deriveIrsSpending },
  { name: "housing", derive: deriveHousing },
  { name: "driving", derive: deriveDriving },
  { name: "local-income", fixture: "local-current-places", derive: deriveLocalIncome },
  { name: "alaska-spending", fixture: "alaska-bounds", derive: deriveAlaskaSpending },
  { name: "irs-spending", fixture: "irs-multiple-rows", derive: deriveIrsSpending },
];
for (const script of scripts) {
  const fixtureName = script.fixture ?? script.name;
  test(`${script.name} (${fixtureName}): CLI reruns are byte-identical and merge into the unchanged P3 year contract`, () => {
    const args = [
      "--import",
      "tsx",
      `scripts/us/derive/${script.name}.ts`,
      path.join(directory, `${fixtureName}.json`),
    ];
    const first = execFileSync(process.execPath, args, { cwd: root, encoding: "utf8" });
    const second = execFileSync(process.execPath, args, {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, TZ: "Pacific/Auckland" },
    });
    assert.equal(first, second);
    assert.equal(first, serialize(script.derive(read(fixtureName))));
    const result = JSON.parse(first);
    const data = loadYear(2026, path.join(root, "tests/us/p3/inputs"));
    const original = data.jurisdictions[0];
    data.sources = { ...data.sources, ...result.sources };
    data.jurisdictions[0] = {
      ...original,
      jurisdiction: result.jurisdiction,
      localIncome: result.localIncome ?? original.localIncome,
      housing: result.housing ?? original.housing,
      sales: { ...original.sales, ...result.sales },
      driving: { ...original.driving, ...result.driving },
    };
    assert.doesNotThrow(() => validateYear(data));
  });
}

test("CLI refuses changed publisher bytes, absent pins and unknown source IDs", t => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p3a-pins-"));
  t.after(() => fs.rmSync(temporary, { force: true, recursive: true }));
  fs.cpSync(directory, temporary, { recursive: true });
  fs.appendFileSync(path.join(temporary, "publisher.txt"), "changed\n");
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/us/derive/housing.ts", path.join(temporary, "housing.json")],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /SHA-256 mismatch/);
  const noPin = housing();
  noPin.pins = [];
  assert.throws(() => deriveHousing(noPin));
  const unknown = housing();
  unknown.acs.source = "unknown";
  assert.throws(() => deriveHousing(unknown), /unknown source/);
});
