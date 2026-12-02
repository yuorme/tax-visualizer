import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { stringify } from "yaml";
import type { Evidence, Unit } from "../../../src/us/contracts/values.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";

const root = path.join(import.meta.dirname, "inputs");
const fixture = () => loadYear(2026, root);
const evidence: Evidence = { sources: ["fixture"], vintage: "2026", basis: "published", estimated: false };
const derived: Evidence = {
  ...evidence,
  basis: "derived",
  estimated: true,
  derivation: "Synthetic benchmark tax divided by gross wages, weighted by resident share.",
};
const datum = <U extends Unit>(value: number, unit: U, source = evidence) => ({
  status: "available" as const,
  value,
  unit,
  evidence: { ...source },
});
function localLoader(t: TestContext) {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "us-p3-levies-"));
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  fs.cpSync(root, temporaryRoot, { recursive: true });
  return (localIncome: JurisdictionData["localIncome"]) => {
    const column = fixture().jurisdictions[0];
    column.localIncome = localIncome;
    fs.writeFileSync(path.join(temporaryRoot, "2026/south-central/TX.yaml"), stringify(column));
    return loadYear(2026, temporaryRoot);
  };
}
function localFixture(
  component: "county" | "city" = "county",
): Extract<JurisdictionData["localIncome"], { status: "available" }> {
  return {
    status: "available",
    countyEffectivePercentOfGross: datum(
      component === "county" ? 1 : 0,
      "percent",
      component === "county" ? derived : evidence,
    ),
    cityEffectivePercentOfGross: datum(
      component === "city" ? 1 : 0,
      "percent",
      component === "city" ? derived : evidence,
    ),
    basicEffectivePercentOfGross: datum(1, "percent", derived),
    benchmark: {
      filingStatus: "single",
      grossAnnualWages: datum(100, "USD/year"),
      dependents: 0,
      residenceAndWork: "same-locality",
    },
    population: {
      stateTotal: datum(1, "count"),
      areas: [
        {
          id: "all-residents",
          residents: datum(1, "count"),
          countyAnnualTaxAtBenchmark: datum(component === "county" ? 1 : 0, "USD/year"),
          cityAnnualTaxAtBenchmark: datum(component === "city" ? 1 : 0, "USD/year"),
          levies: [
            {
              id: "fixture-levy",
              component,
              onlyAboveBenchmark: false,
              statutoryBase: { kind: "gross-wages", definition: "Covered gross wages before payroll exclusions" },
              effective: { from: "2026-01-01", through: "2026-12-31" },
              evidence,
              annualTaxAtBenchmark: datum(1, "USD/year"),
              effectivePercentOfGross: datum(1, "percent", derived),
            },
          ],
        },
      ],
    },
  };
}

test("production loader requires estimate flags and derivations for each prior-year IRS cell/rate", t => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "us-p3-irs-"));
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  fs.cpSync(root, temporaryRoot, { recursive: true });
  const file = path.join(temporaryRoot, "2026/south-central/TX.yaml");
  for (const part of ["cells", "heading"] as const) {
    for (const defect of ["unestimated", "no-derivation"] as const) {
      const column = fixture().jurisdictions[0];
      const s = column.sales.spending;
      if (s.method !== "irs-state-cell" || s.headingRate.status !== "available") throw new Error("bad fixture");
      const target = part === "cells" ? s.evidence : s.headingRate.evidence;
      target.basis = "published"; // The generic carry-forward check must not mask this rejection.
      if (defect === "unestimated") target.estimated = false;
      else delete target.derivation;
      fs.writeFileSync(file, stringify(column));
      assert.throws(() => loadYear(2026, temporaryRoot), /prior-year IRS cells and heading rates/);
    }
  }
  const column = fixture().jurisdictions[0];
  const s = column.sales.spending;
  if (s.method !== "irs-state-cell" || s.headingRate.status !== "available") throw new Error("bad fixture");
  s.evidence = { ...evidence };
  s.headingRate.evidence = { ...evidence };
  fs.writeFileSync(file, stringify(column));
  assert.doesNotThrow(() => loadYear(2026, temporaryRoot)); // Current-year published cells can be final.
});

test("positive weighted local rates require estimates and derivations while verified zeros stay valid", () => {
  assert.doesNotThrow(() => validateYear(fixture()));
  for (const field of [
    "countyEffectivePercentOfGross",
    "cityEffectivePercentOfGross",
    "basicEffectivePercentOfGross",
  ] as const) {
    for (const defect of ["unestimated", "no-derivation"] as const) {
      const data = fixture();
      const local = localFixture(field === "cityEffectivePercentOfGross" ? "city" : "county");
      const rate = local[field];
      if (rate.status !== "available") throw new Error("bad fixture");
      rate.evidence.basis = "published";
      if (defect === "unestimated") rate.evidence.estimated = false;
      else delete rate.evidence.derivation;
      data.jurisdictions[0].localIncome = local;
      assert.throws(() => validateYear(data), /population-weighted local rates/);
    }
  }
  const data = fixture();
  data.jurisdictions[0].localIncome = localFixture();
  assert.doesNotThrow(() => validateYear(data));
});

test("local levies distinguish statutory bases and dates despite identical benchmark tax", () => {
  const data = fixture();
  const local = localFixture();
  data.jurisdictions[0].localIncome = local;
  const levy = local.population?.areas[0].levies[0];
  assert.ok(levy);
  const wages = validateYear(data).jurisdictions[0].localIncome;
  levy.statutoryBase = {
    kind: "state-income-tax",
    definition: "State income tax after specified nonrefundable credits",
  };
  const surtax = validateYear(data).jurisdictions[0].localIncome;
  assert.ok(wages.status === "available" && surtax.status === "available");
  assert.deepEqual(
    wages.population?.areas[0].levies[0].annualTaxAtBenchmark,
    surtax.population?.areas[0].levies[0].annualTaxAtBenchmark,
  );
  assert.equal(surtax.population?.areas[0].levies[0].statutoryBase.kind, "state-income-tax");
  assert.notDeepEqual(
    wages.population?.areas[0].levies[0].statutoryBase,
    surtax.population?.areas[0].levies[0].statutoryBase,
  );
  const raw = JSON.parse(JSON.stringify(data));
  delete raw.jurisdictions[0].localIncome.population.areas[0].levies[0].statutoryBase;
  assert.throws(() => validateYear(raw), /statutoryBase/);
  levy.effective.from = "2025-12-31";
  assert.throws(() => validateYear(data), /effective period must lie in the tax year/);
  levy.effective.from = "2026-01-01";
  levy.effective.through = "2026-02-30";
  assert.throws(() => validateYear(data));
});

test("each taxed county/city component requires a levy in that same component", t => {
  const load = localLoader(t);
  for (const component of ["county", "city"] as const) {
    const local = localFixture(component);
    const area = local.population?.areas[0];
    assert.ok(area);
    assert.doesNotThrow(() => load(local));
    const originalLevy = area.levies[0];
    area.levies = [];
    const message = new RegExp(`positive ${component} benchmark tax requires a matching levy`);
    assert.throws(() => load(local), message);
    area.levies = [{ ...originalLevy, component: component === "county" ? "city" : "county" }];
    assert.throws(() => load(local), message);
  }
});

test("verified untaxed areas may have no levies", t => {
  const load = localLoader(t);
  const local = localFixture();
  const area = local.population?.areas[0];
  assert.ok(area);
  local.countyEffectivePercentOfGross = datum(0, "percent");
  local.basicEffectivePercentOfGross = datum(0, "percent");
  area.countyAnnualTaxAtBenchmark = datum(0, "USD/year");
  area.levies = [];
  assert.doesNotThrow(() => load(local));
});

test("one district levy cannot be doubled across county/city into a 2% Basic rate", t => {
  const load = localLoader(t);
  const local = localFixture();
  const area = local.population?.areas[0];
  assert.ok(area);
  // Reviewer's counterexample: one $1 levy on $100 gross appears in both components.
  local.cityEffectivePercentOfGross = datum(1, "percent", derived);
  local.basicEffectivePercentOfGross = datum(2, "percent", derived);
  area.cityAnnualTaxAtBenchmark = datum(1, "USD/year");
  area.levies.push({ ...structuredClone(area.levies[0]), component: "city" });
  assert.throws(() => load(local), /overlapping dates for the same levy ID within an area/);
});

test("same-ID levy periods cannot share an endpoint but may be successive or occur in different areas", t => {
  const load = localLoader(t);
  const local = localFixture();
  const population = local.population;
  assert.ok(population);
  const area = population.areas[0];
  area.levies.push(structuredClone(area.levies[0]));
  area.levies[0].effective.through = "2026-06-30";
  area.levies[1].effective.from = "2026-06-30";
  assert.throws(() => load(local), /overlapping dates for the same levy ID within an area/);
  area.levies[1].effective.from = "2026-07-01";
  assert.doesNotThrow(() => load(local));
  population.areas.push({ ...structuredClone(area), id: "second-area" });
  population.stateTotal = datum(2, "count");
  assert.doesNotThrow(() => load(local));
});

test("a mixed area records onlyAboveBenchmark separately on each levy", t => {
  const load = localLoader(t);
  const local = localFixture();
  const area = local.population?.areas[0];
  assert.ok(area);
  area.levies.push({
    ...structuredClone(area.levies[0]),
    id: "above-benchmark-levy",
    component: "city",
    onlyAboveBenchmark: true,
    annualTaxAtBenchmark: datum(0, "USD/year"),
    effectivePercentOfGross: datum(0, "percent", derived),
  });
  const parsed = load(local).jurisdictions[0].localIncome;
  assert.ok(parsed.status === "available");
  assert.deepEqual(
    parsed.population?.areas[0].levies.map(levy => [levy.id, levy.onlyAboveBenchmark]),
    [
      ["fixture-levy", false],
      ["above-benchmark-levy", true],
    ],
  );
  const raw = JSON.parse(JSON.stringify(local));
  raw.population.areas[0].onlyAboveBenchmark = true;
  assert.throws(() => load(raw), /unrecognized_keys[\s\S]*"onlyAboveBenchmark"/);
  delete raw.population.areas[0].onlyAboveBenchmark;
  delete raw.population.areas[0].levies[1].onlyAboveBenchmark;
  assert.throws(() => load(raw), /onlyAboveBenchmark/);
});
