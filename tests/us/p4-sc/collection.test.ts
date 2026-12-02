import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { loadYear } from "../../../src/us/data/load.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const collection = path.join(root, "data/us/2026/south-central");
const references = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "reference.json"), "utf8"));

test("South Central collection loads with its source registry through the production loader", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "p4-sc-"));
  try {
    const year = path.join(temporary, "2026");
    fs.mkdirSync(year);
    fs.cpSync(collection, path.join(year, "south-central"), { recursive: true });
    // National parameters belong to #414. The synthetic national fixture only supplies loader scaffolding.
    fs.copyFileSync(path.join(root, "tests/us/p3/inputs/2026/federal.yaml"), path.join(year, "federal.yaml"));
    const registry = parse(fs.readFileSync(path.join(import.meta.dirname, "sources.yaml"), "utf8"));
    const fixture = parse(fs.readFileSync(path.join(root, "tests/us/p3/inputs/2026/sources.yaml"), "utf8"));
    fs.writeFileSync(path.join(year, "sources.yaml"), JSON.stringify({ ...fixture, ...registry }));
    const loaded = loadYear(2026, temporary);
    assert.equal(loaded.jurisdictions.length, Object.keys(references).length);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

for (const [code, reference] of Object.entries(references) as [string, Record<string, number>][]) {
  test(`${code}: pinned publisher packets reproduce the collected defaults`, () => {
    const column = parse(fs.readFileSync(path.join(collection, `${code}.yaml`), "utf8"));
    if (reference.topWageRatePercent === 0) {
      // A zero schedule has zero liability at every wage level, hence a zero top wage rate.
      assert.equal(column.incomeTax.schedule.programs[0].program, "verified-zero");
      assert.equal(column.incomeTax.schedule.programs[0].params.amount.value, 0);
    } else {
      assert.equal(
        column.incomeTax.schedule.programs[0].params["top-rate-percent"].value,
        reference.topWageRatePercent,
      );
    }
    const packet = (kind: string) => readPinned(path.join(import.meta.dirname, "packets", `${code}-${kind}.json`));
    assert.deepEqual(column.housing, deriveHousing(packet("housing")).housing);
    assert.deepEqual(column.sales.spending, deriveIrsSpending(packet("spending")).sales.spending);
    const { gasoline, ...driving } = column.driving;
    assert.deepEqual(driving, deriveDriving(packet("driving")).driving);
    if (fs.existsSync(path.join(import.meta.dirname, "packets", `${code}-local.json`))) {
      assert.deepEqual(column.localIncome, deriveLocalIncome(packet("local")).localIncome);
      assert.equal(
        column.localIncome.population.areas.reduce(
          (sum: number, area: { residents: { value: number } }) => sum + area.residents.value,
          0,
        ),
        column.localIncome.population.stateTotal.value,
      );
      if (code === "KY") {
        const schoolLevies = column.localIncome.population.areas.flatMap(
          (area: { levies: { id: string; component: string }[] }) =>
            area.levies.filter(levy => levy.id === "ky-warren-school"),
        );
        assert.ok(schoolLevies.length > 1, "Warren school levy covers city and county areas");
        assert.ok(schoolLevies.every((levy: { component: string }) => levy.component === "county"));
      }
    }
    assert.equal(column.sales.spending.rows.length, 114);
    assert.equal(column.sales.spending.rows[0].value, reference.irsFirstCell);
    assert.equal(column.sales.spending.headingRate.value, reference.irsHeadingRate);
    const cell = column.sales.spending.rows.find(
      (r: { incomeFrom: number; familySizeFrom: number }) => r.incomeFrom === 70_000 && r.familySizeFrom === 1,
    );
    assert.equal(cell.value, reference.irs75000SingleCell);
    assert.equal(cell.value / reference.irsHeadingRate, reference.impliedSpending75000Single);
    assert.equal(column.housing.medianOwnerValue.value, reference.medianOwnerValue);
    assert.equal(column.housing.monthlyGrossRent.value, reference.monthlyGrossRent);
    assert.equal(column.housing.aggregateOwnerTaxes.value, reference.aggregateOwnerTaxes);
    assert.equal(column.housing.aggregateOwnerValue.value, reference.aggregateOwnerValue);
    assert.equal(column.driving.licensedDrivers.value, reference.licensedDrivers);
    assert.equal(column.sales.combinedRate.value, reference.combinedSalesPercent);
    assert.equal(gasoline.periods[0].rate.value, reference.gasolinePerGallon);
    assert.equal(column.housing.ownerEffectiveRate.evidence.estimated, true);
    assert.equal(column.sales.spending.evidence.estimated, true);
    assert.equal(column.sales.spending.headingRate.evidence.estimated, true);
  });
}

test("Texas pilot has independently verified zero state and local wage liability", () => {
  const tx = parse(fs.readFileSync(path.join(collection, "TX.yaml"), "utf8"));
  assert.equal(tx.incomeTax.schedule.programs[0].program, "verified-zero");
  assert.equal(tx.incomeTax.schedule.programs[0].params.amount.value, references.TX.topWageRatePercent);
  for (const key of ["county", "city", "basic"]) {
    assert.equal(tx.localIncome[`${key}EffectivePercentOfGross`].value, 0);
    assert.equal(tx.localIncome[`${key}EffectivePercentOfGross`].evidence.estimated, false);
  }
  for (const example of references.TX.workedCases) assert.equal(example.stateIncomeTax, 0);
});
