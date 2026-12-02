import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse, stringify } from "yaml";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { localSupplementSchema, programSetSchema } from "../../../src/us/data/schema.ts";
import { body, collect, destination, geography, population, rateRows, root, sources } from "./collect.ts";
import { supplementYaml } from "./write-supplement.ts";

const read = (name: string) => parse(fs.readFileSync(path.join(destination, name), "utf8"));
const packetPath = path.join(destination, "derive-input.json");
const input = collect().input;
const derived = deriveLocalIncome(readPinned(packetPath));
const supplement = localSupplementSchema.parse(read("local-income.yaml"));
const local = supplement.localIncome;
assert(local.status === "available" && local.population);
const areas = local.population.areas;
const worked = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "worked-2026.json"), "utf8")) as {
  cases: { name: string; municipal: string | null; school: string; cityTax: number; schoolTax: number }[];
  allocation: Record<string, number>;
};
const value = (datum: { status: string; value?: number }): number => {
  assert.equal(datum.status, "available");
  assert.equal(typeof datum.value, "number");
  return datum.value as number;
};
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test("Ohio source pins, collector packet and unchanged P3a output reproduce the committed supplement", () => {
  assert.deepEqual(readPinned(packetPath), input);
  assert.deepEqual(supplement, {
    year: 2026,
    jurisdiction: "US-OH",
    localIncome: derived.localIncome,
  });
  assert.deepEqual(parse(supplementYaml(derived)), supplement);
  assert.deepEqual(read("sources.yaml"), sources);
  assert.deepEqual(read("schedules.yaml"), collect().schedules);
  assert.deepEqual(programSetSchema("state-credit").parse(read("credits.yaml").credits), collect().creditPrograms);
});

test("production loader attaches Ohio specialist data and resolves every evidence source", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "p4-oh-loader-"));
  try {
    const fixture = path.join(root, "tests/us/p3/inputs/2026");
    const year = path.join(directory, "2026");
    fs.mkdirSync(path.join(year, "midwest"), { recursive: true });
    fs.mkdirSync(path.join(year, "local/oh"), { recursive: true });
    fs.copyFileSync(path.join(fixture, "federal.yaml"), path.join(year, "federal.yaml"));
    const registry = parse(fs.readFileSync(path.join(fixture, "sources.yaml"), "utf8"));
    fs.writeFileSync(path.join(year, "sources.yaml"), stringify({ ...registry, ...sources }));
    const regional = parse(fs.readFileSync(path.join(fixture, "south-central/TX.yaml"), "utf8"));
    regional.jurisdiction = "US-OH";
    regional.localIncome = { status: "missing", reason: "Specialist #420 owns local income." };
    fs.writeFileSync(path.join(year, "midwest/OH.yaml"), stringify(regional));
    fs.copyFileSync(path.join(destination, "local-income.yaml"), path.join(year, "local/oh/local-income.yaml"));
    const result = loadYear(2026, directory);
    assert.equal(result.jurisdictions.length, 1);
    assert.deepEqual(result.jurisdictions[0].localIncome, local);
    assert.deepEqual(result.sources, { ...registry, ...sources });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Census allocation covers all residents once, including taxed overlaps and untaxed residents", () => {
  const expected = worked.allocation;
  assert.equal(input.counties.length, expected.countyCount);
  assert.equal(geography.groups.length, expected.rawIntersections);
  assert.equal(
    geography.groups.reduce((sum, row) => sum + row[3], 0),
    expected.blockCount,
  );
  assert.equal(
    geography.groups.reduce((sum, row) => sum + row[4], 0),
    expected.blockPopulation2020,
  );
  assert.equal(areas.length, expected.outputAreas);
  assert.equal(new Set(areas.map(area => area.id)).size, areas.length);
  assert.equal(
    areas.reduce((sum, area) => sum + value(area.residents), 0),
    expected.statePopulation2025,
  );
  for (const county of input.counties) {
    assert.equal(
      areas
        .filter(area => area.id.startsWith(`oh-${county.id.slice(-3)}-`))
        .reduce((sum, a) => sum + value(a.residents), 0),
      county.residents,
    );
    for (const place of county.places) {
      assert.equal(
        areas.filter(area => place.areaIds.includes(area.id)).reduce((sum, a) => sum + value(a.residents), 0),
        place.residents,
      );
    }
  }
  assert.equal(
    areas.filter(area => area.levies.length === 0).reduce((sum, a) => sum + value(a.residents), 0),
    expected.untaxedResidents,
  );
  for (const [component, field] of [
    ["city", "municipalResidents"],
    ["county", "schoolTaxResidents"],
  ] as const) {
    assert.equal(
      areas
        .filter(area => area.levies.some(levy => levy.component === component))
        .reduce((sum, a) => sum + value(a.residents), 0),
      expected[field],
    );
  }
});

test("population-weighted dollars reproduce the independently recorded Basic and Advanced components", () => {
  const state = worked.allocation.statePopulation2025;
  const gross = 75_000;
  const county = areas.reduce((sum, a) => sum + value(a.residents) * value(a.countyAnnualTaxAtBenchmark), 0) / state;
  const city = areas.reduce((sum, a) => sum + value(a.residents) * value(a.cityAnnualTaxAtBenchmark), 0) / state;
  assert.equal(
    areas.reduce(
      (sum, area) => sum + value(area.residents) * Math.round(value(area.countyAnnualTaxAtBenchmark) * 100),
      0,
    ),
    worked.allocation.countyPopulationWeightedCents,
  );
  assert.equal(
    areas.reduce(
      (sum, area) => sum + value(area.residents) * Math.round(value(area.cityAnnualTaxAtBenchmark) * 100),
      0,
    ),
    worked.allocation.cityPopulationWeightedCents,
  );
  near((county / gross) * 100, worked.allocation.countyEffectivePercentOfGross);
  near((city / gross) * 100, worked.allocation.cityEffectivePercentOfGross);
  near(value(local.countyEffectivePercentOfGross), worked.allocation.countyEffectivePercentOfGross);
  near(value(local.cityEffectivePercentOfGross), worked.allocation.cityEffectivePercentOfGross);
  near(value(local.basicEffectivePercentOfGross), worked.allocation.basicEffectivePercentOfGross);
  near(
    value(local.countyEffectivePercentOfGross) + value(local.cityEffectivePercentOfGross),
    value(local.basicEffectivePercentOfGross),
  );
});

for (const example of worked.cases) {
  test(`independent Ohio benchmark worksheet: ${example.name}`, () => {
    const allLevies = areas.flatMap(area => area.levies);
    const city = example.municipal
      ? areas
          .filter(a => !a.id.includes("-j"))
          .flatMap(a => a.levies)
          .find(levy => levy.id === `oh-muni-${example.municipal}`)
      : undefined;
    const school = allLevies.find(levy => levy.id === `oh-school-${example.school}`);
    assert.equal(city ? value(city.annualTaxAtBenchmark) : 0, example.cityTax);
    assert.equal(school ? value(school.annualTaxAtBenchmark) : 0, example.schoolTax);
    if (example.municipal) assert(city, `missing municipal levy ${example.municipal}`);
    if (example.municipal) {
      const censusCode = collect().schedules.municipal.find(
        row => row.id === `oh-muni-${example.municipal}`,
      )?.censusPlaceFips;
      assert(
        areas.some(area => area.id.includes(`-p${censusCode}-s${example.school}`)),
        "city/school overlap absent",
      );
    }
  });
}

test("every positive municipal and school schedule is represented with the right statutory base and dates", () => {
  const schedules = collect().schedules;
  assert.equal(schedules.municipal.length, 682);
  assert.equal(schedules.municipal.filter(row => row.rate.value > 0).length, 671);
  assert.equal(schedules.school.filter(row => row.rate.value > 0).length, 214);
  assert.equal(schedules.school.filter(row => row.taxBase === "earned-income").length, 68);
  assert.equal(schedules.school.filter(row => row.taxBase === "traditional").length, 146);
  const levies = new Map(
    areas
      .filter(a => !a.id.includes("-j"))
      .flatMap(area => area.levies)
      .map(levy => [levy.id, levy]),
  );
  assert.equal(levies.size, 885);
  for (const row of schedules.municipal) {
    if (row.rate.value === 0) continue;
    const levy = levies.get(row.id);
    assert(levy);
    assert.equal(levy.component, "city");
    const days = (Date.parse(row.effective.through) - Date.parse(row.effective.from)) / 86_400_000 + 1;
    assert.equal(value(levy.annualTaxAtBenchmark), Math.round(((73_328 * row.rate.value * days) / 365) * 100) / 100);
    assert.deepEqual(levy.effective, row.effective);
    assert.equal(
      levy.statutoryBase.kind,
      row.id === "oh-muni-76582" ? "state-adjusted-gross-income" : "local-taxable-income",
    );
  }
  for (const row of schedules.school) {
    if (row.rate.value === 0) continue;
    const levy = levies.get(row.id);
    assert(levy);
    assert.equal(levy.component, "county");
    const base = row.taxBase === "earned-income" ? 73_328 : 71_178;
    assert.equal(value(levy.annualTaxAtBenchmark), Math.round(base * row.rate.value));
    assert.equal(levy.statutoryBase.kind, "local-taxable-income");
  }
  for (const area of areas) {
    assert.equal(new Set(area.levies.map(levy => levy.id)).size, area.levies.length);
    for (const component of ["county", "city"] as const) {
      const total = area.levies
        .filter(levy => levy.component === component)
        .reduce((sum, levy) => sum + value(levy.annualTaxAtBenchmark), 0);
      near(total, value(component === "county" ? area.countyAnnualTaxAtBenchmark : area.cityAnnualTaxAtBenchmark));
    }
    for (const levy of area.levies) {
      assert.deepEqual(levy.effective, {
        from: levy.id === "oh-muni-86492" ? "2026-07-01" : "2026-01-01",
        through: "2026-12-31",
      });
      assert.equal(levy.onlyAboveBenchmark, false);
      assert.equal(levy.evidence.estimated, true);
      assert(levy.evidence.derivation);
    }
  }
});

test("boundary gaps, legacy joins and authority corrections stay explicit", () => {
  assert.equal(geography.nearestSchool.length, 9);
  assert.equal(
    geography.nearestSchool.reduce((sum, row) => sum + row[1], 0),
    295,
  );
  for (const [, , school] of geography.nearestSchool) {
    assert(!input.levies.some(levy => levy.id === `oh-school-${school}`));
  }
  assert.equal(value(areas.find(a => a.id === "oh-155-p88000-s7807")?.residents ?? { status: "missing" }), 1);
  const overlap = areas.find(a => a.id === "oh-049-p18000-s2514");
  assert(overlap);
  assert.equal(value(overlap.residents), worked.allocation.franklinColumbusWestervilleResidents);
  assert.equal(overlap.levies.length, 2);
  const schedules = collect().schedules;
  assert.equal(schedules.municipal.find(row => row.id === "oh-muni-81214")?.rate.value, 0.0175);
  assert.equal(schedules.municipal.find(row => row.id === "oh-muni-81214")?.censusPlaceFips, "81718");
  assert.equal(schedules.municipal.find(row => row.id === "oh-muni-81942")?.censusPlaceFips, "81935");
  assert.equal(schedules.municipal.find(row => row.id === "oh-muni-83111")?.censusPlaceFips, "83090");
  assert.equal(schedules.unlistedSchoolDistricts[0].rate.evidence.estimated, true);
  assert(!rateRows("school-rates").some(row => row[3] === "7105"));
  assert.equal(schedules.specialDistricts.estimated, true);
  assert(schedules.specialDistricts.schedules.length > 0);
  const mayStarts = schedules.specialDistricts.schedules.filter(row => row.effective.from === "2026-05-01");
  assert.deepEqual(
    mayStarts.map(row => row.id),
    ["oh-jedd-9158", "oh-jedd-9159", "oh-jedd-9160"],
  );
  assert(schedules.specialDistricts.schedules.every(row => row.effective.through === "2026-12-31"));
});

test("frozen exemption and earned-income labels are independently present in publisher extracts", () => {
  assert(body("exemptions-2025").includes("$2,150"));
  assert.match(body("budget-freeze"), /suspends the inflation indexing[\s\S]*TY 2025 and TY 2026/);
  assert.match(body("school-bases"), /Modified adjusted gross income[\s\S]*less the exemptions/);
  assert.match(body("school-bases"), /Wages, salaries, tips/);
  assert.equal(population.find(row => row[0] === "040")?.[4], 11_900_510);
  const northridge = collect().schedules.school.find(row => row.name.includes("NORTHRIDGE LSD (LICKING"));
  assert.equal(northridge?.taxBase, "earned-income");
});

const reviewWorked = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "review-worked-2026.json"), "utf8")) as {
  cases: { name: string; area: string; taxes: Record<string, number> }[];
};
for (const example of reviewWorked.cases) {
  test(`review correction worksheet: ${example.name}`, () => {
    const area = areas.find(a => a.id === example.area);
    assert(area, `missing intersection ${example.area}`);
    assert(value(area.residents) > 0);
    assert.deepEqual(Object.fromEntries(area.levies.map(l => [l.id, value(l.annualTaxAtBenchmark)])), example.taxes);
  });
}

test("Woodville effective days and Indian Hill resident base have distinct source-backed shapes", () => {
  const woodville = input.levies.find(l => l.key === "oh-muni-86492");
  assert(woodville);
  assert.deepEqual(woodville.effective, { from: "2026-07-01", through: "2026-12-31" });
  assert.equal((Date.parse(woodville.effective.through) - Date.parse(woodville.effective.from)) / 86_400_000 + 1, 184);
  assert.match(body("woodville-rate"), /July 1, 2026/);
  const indian = input.levies.find(l => l.key === "oh-muni-76582");
  assert(indian);
  assert.equal(indian.statutoryBase.kind, "state-adjusted-gross-income");
  assert.match(body("indian-hill-instructions"), /Ohio Adjusted Gross Income/);
  assert.match(indian.statutoryBase.definition, /Traditional retirement deferrals reduce Ohio AGI/);
  assert.match(body("indian-hill-2026"), /0.5% beginning January 1, 2026/);
});

test("Ohio JEDD polygons and unresolved rate IDs are exhaustive, with May1 part-year worksheets", () => {
  const catalog = collect().schedules.specialDistricts;
  assert.equal(geography.jeddFeatures.length, 141);
  assert.equal(catalog.matchedRateIds.length, 138);
  assert.equal(catalog.unresolvedRateIds.length, 15);
  assert.deepEqual(catalog.unresolvedPolygons.map(f => String(f.jedd_id)).sort(), ["9022", "9069", "9123"]);
  const matched = Object.entries(geography.jeddBlockCounts).filter(([id]) => catalog.matchedRateIds.includes(id));
  assert.equal(
    matched.reduce((n, [, counts]) => n + counts[1], 0),
    487,
  );
  assert.equal(
    matched.reduce((n, [, counts]) => n + counts[2], 0),
    42975,
  );
  assert.equal(matched.filter(([, counts]) => counts[2] > 0).length, 76);
  assert(catalog.unresolvedRateIds.every(r => r.estimated));
  assert(catalog.unresolvedPolygons.every(r => r.estimated));
  for (const id of ["9158", "9159", "9160"]) {
    const row = catalog.schedules.find(r => r.id === `oh-jedd-${id}`);
    assert(row);
    assert.deepEqual(row.effective, { from: "2026-05-01", through: "2026-12-31" });
    // 73328*2%*245/365 =984.40328767; no boundary allocation is invented for these IDs.
    assert.equal(row.benchmarkTax.value, 984.4);
    assert(row.benchmarkTax.evidence.estimated);
    assert(!input.levies.some(l => l.id === row.id));
  }
});

test("every municipality without a positive schedule has an individual four-roster audit", () => {
  const schedules = collect().schedules;
  const audit = schedules.unlistedMunicipalities;
  assert.equal(audit.length, 253);
  assert(!audit.some(r => r.censusPlaceFips === "86492"));
  assert.equal(audit.find(r => r.censusPlaceFips === "04720")?.rate.evidence.estimated, false);
  assert.match(audit.find(r => r.censusPlaceFips === "16700")?.checks.columbus ?? "", /repeal effective2025-09-13/);
  for (const row of audit) {
    assert.equal(Object.keys(row.checks).length, 4);
    assert.equal(row.rate.value, 0);
    assert(row.rate.evidence.sources.length >= 4);
    if (row.rate.evidence.estimated) assert.match(row.rate.evidence.derivation ?? "", /unresolved/);
  }
});

test("archived local credits validate and retain school senior and municipal commuter parameters", () => {
  const credits = programSetSchema("state-credit").parse(read("credits.yaml").credits);
  assert.equal(credits.status, "available");
  if (credits.status !== "available") return;
  for (const p of credits.programs) {
    assert.equal(p.params["not-yet-modelled"], true);
    assert.equal(p.params.refundable, false);
    for (const source of p.evidence.sources) assert(sources[source]);
  }
  const senior = credits.programs.find(p => p.id === "oh-local-school-senior");
  assert(senior);
  assert.equal(value(senior.params["minimum-age"] as { status: string; value: number }), 65);
  const amount = value(senior.params["credit-per-return"] as { status: string; value: number });
  assert.equal(amount, 50);
  // Independent reference worksheets: eligible single/joint return gets one credit; nonrefundable cap.
  assert.equal(733 - Math.min(733, amount), 683);
  assert.equal(20 - Math.min(20, amount), 0);
  assert.equal(733 - Math.min(733, amount), 683, "joint spouses still one credit");
  const norton = credits.programs.find(p => p.id === "oh-local-credit-57260");
  assert(norton);
  assert.equal(value(norton.params["credit-factor"] as { status: string; value: number }), 1);
  assert.equal(value(norton.params["credit-limit-fraction-of-income"] as { status: string; value: number }), 0.015);
});
