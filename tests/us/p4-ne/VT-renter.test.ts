import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";

interface County {
  fields: {
    county: string;
    "monthly-fair-market-rents": { value: number }[];
    "maximum-awards": { value: number }[];
    "full-credit-income-limits": { value: number }[];
    "partial-credit-income-limits": { value: number }[];
  };
}

const file = new URL("../../../data/us/2026/northeast/VT.yaml", import.meta.url);
const { programs } = parse(readFileSync(file, "utf8")).housingCredits;
const renter = programs.find((program: { id: string }) => program.id === "vt-renter-credit");
const counties: County[] = renter.params["county-schedule"];

test("Vermont's highest one-person ceiling uses the June 2026 HUD limit", () => {
  assert.equal(counties.length, 14);
  const ceilings = counties.map(({ fields }) => fields["partial-credit-income-limits"][0].value);
  assert.equal(Math.max(...ceilings), 43650 * 1.3);
  assert.ok(ceilings.every(ceiling => ceiling < 59090));
});

test("Chittenden keeps the uncapped three-bedroom rent for partially phased-out credits", () => {
  const chittenden = counties.find(({ fields }) => fields.county === "Chittenden")?.fields;
  assert.ok(chittenden);
  assert.equal(chittenden["monthly-fair-market-rents"][2].value, 2745);
  assert.equal(chittenden["maximum-awards"][2].value, 3250);
  assert.equal(chittenden["full-credit-income-limits"][2].value, 33700);
  assert.equal(chittenden["partial-credit-income-limits"][2].value, 72995);
});

test("Franklin and Grand Isle use Vermont's 12-area means", () => {
  // Sums of the 12 distinct HUD one-bedroom, one-person ELI, and one-person VLI entries.
  for (const county of ["Franklin", "Grand Isle"]) {
    const row = counties.find(({ fields }) => fields.county === county)?.fields;
    assert.ok(row);
    assert.equal(row["monthly-fair-market-rents"][0].value, 13538 / 12);
    assert.equal(row["full-credit-income-limits"][0].value, 273950 / 12);
    assert.ok(Math.abs(row["partial-credit-income-limits"][0].value - (456400 * 1.3) / 12) < 1e-9);
  }
});
