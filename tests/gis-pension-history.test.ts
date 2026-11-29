import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { ElectionBound as Bound } from "../src/engine/election-bounds.ts";
import { pensionBenefitCoordinates } from "../src/engine/household.ts";
import { blank, type Household, household, householdAtPensionElection, type Person } from "../src/engine/index.ts";
import { type PensionElection, pensionBenefitBands, pensionElectionBounds } from "../src/engine/pension-splitting.ts";
import { quebecElectionCostBound } from "../src/engine/quebec-pension-search.ts";

interface Case {
  id: string;
  year: number;
  province: string;
  household: { people: Partial<Person>[] };
  election?: PensionElection;
  optimum?: number;
  baselineNet?: number;
  firstOptimalElection?: number;
  bruteForceElections?: number;
  expected: Record<string, number>;
}
const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/gis-pension-history.json", import.meta.url), "utf8"),
);
const input = (c: Case): Household => ({
  ...fixture.defaults,
  people: c.household.people.map(x => ({ ...blank(0), ...x })),
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
for (const c of fixture.cases) {
  test(`independent historical GIS/pension golden: ${c.id}`, () => {
    const y = loadYear(c.year);
    const p = y.provinces.find(p => p.code === c.province);
    assert.ok(p);
    const h = input(c);
    const r = c.election ? householdAtPensionElection(y, p, h, c.election) : household(y, p, h);
    for (const [path, expected] of Object.entries(c.expected)) {
      let value: unknown = r;
      for (const key of path.split(".")) {
        assert.ok(value && typeof value === "object" && key in value, path);
        value = (value as Record<string, unknown>)[key];
      }
      assert.equal(typeof value, "number");
      near(value as number, expected);
    }
    if (c.optimum !== undefined && c.baselineNet !== undefined && c.firstOptimalElection !== undefined) {
      assert.equal(c.bruteForceElections, 200001);
      assert.ok(r.netTotal >= c.optimum - 1e-8 && r.netTotal <= c.optimum + 1, `${r.netTotal} vs ${c.optimum}`);
      near(householdAtPensionElection(y, p, h, { federal: 0 }).netTotal, c.baselineNet);
      near(householdAtPensionElection(y, p, h, { federal: c.firstOptimalElection }).netTotal, c.optimum);
      const baseline = householdAtPensionElection(y, p, h, { federal: 0 }).breakdown.gisAllowance;
      assert.notDeepEqual(r.breakdown.gisAllowance?.adults, baseline?.adults, "splitting must change GIS receipts");
    }
  });
}

test("historical integration goldens cover every year, both search paths, and the 2020 payment cliff", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const year of [2019, 2020, 2021, 2022, 2023, 2024])
    for (const code of ["ON", "QC"])
      assert.ok(fixture.cases.some(c => c.year === year && c.province === code && c.optimum !== undefined));
  for (const code of ["ON", "QC"]) {
    const cases = fixture.cases.filter(c => c.id.includes(`${code}-june-payment`));
    assert.deepEqual(
      cases.map(c => c.expected["breakdown.gisAllowance.adults.1.oneTimeTaxFree"]),
      [0, 500],
    );
  }
});

test("2020 search coordinates preserve both income profiles on either side of the claimant switch", () => {
  const c = fixture.cases.find(c => c.id === "2020-ON-splitting-changes-gis");
  assert.ok(c);
  const y = loadYear(2020);
  const p = y.provinces.find(p => p.code === "ON");
  assert.ok(p);
  for (const [federal, expected] of [
    [0, [10737.35, 7918.675]],
    [-1500, [9537.35, 6718.675]],
  ] as const) {
    const h = input(c);
    const r = householdAtPensionElection(y, p, h, { federal });
    const coordinates = pensionBenefitCoordinates(y, p, h.people, r, pensionBenefitBands(y.federal, p), []);
    near(coordinates[0].value, expected[0]);
    near(coordinates[1].value, expected[1]);
    assert.deepEqual(
      r.breakdown.gisAllowance?.incomePeriods?.map(p => p.fromMonth),
      [1, 7],
    );
  }
});

test("2020 Quebec GIS search matches all 200,001 legal cent elections and the independent optimum", () => {
  const c = fixture.cases.find(c => c.id === "2020-QC-splitting-changes-gis");
  assert.ok(c && c.optimum !== undefined);
  const y = loadYear(2020);
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p);
  const h = input(c);
  let brute = Infinity;
  for (let cents = -200000; cents <= 0; cents++)
    brute = Math.min(brute, householdAtPensionElection(y, p, h, { federal: cents / 100 }).netTotal);
  near(brute, c.optimum);
  const actual = household(y, p, h).netTotal;
  assert.ok(actual >= brute - 1e-8 && actual <= brute + 1, `${actual} vs brute force ${brute}`);
});

test("historical Quebec point/box objectives enclose recurring benefits and the June tax-free cliff separately", () => {
  for (const c of fixture.cases.filter(c => c.province === "QC")) {
    const y = loadYear(c.year);
    const p = y.provinces.find(p => p.code === "QC");
    assert.ok(p);
    const h = input(c);
    const base = householdAtPensionElection(y, p, h, { federal: 0 });
    const limit = pensionElectionBounds(y.federal, p, h.people);
    const bound = quebecElectionCostBound(y, p, h, h.people, base, limit.federal, 0);
    const points = c.election ? [0, -100, -200, -1500] : [0, -500, -1000, -1500, -2000];
    for (const amount of points) {
      const r = householdAtPensionElection(y, p, h, { federal: amount, provincial: 0 });
      const score = bound(new Bound(amount), new Bound(0));
      assert.ok(score.low <= r.netTotal && score.high >= r.netTotal, `${c.id}: ${amount}: ${r.netTotal} outside bound`);
      // Historical rounding may enclose two adjacent table bands; the enclosure must remain tight.
      assert.ok(score.high - score.low < 1e-6, `${c.id}: unexpected point uncertainty`);
    }
    const box = bound(new Bound(-1000, 1000), new Bound(0));
    for (const amount of points.filter(amount => amount >= -2000)) {
      const r = householdAtPensionElection(y, p, h, { federal: amount, provincial: 0 });
      assert.ok(box.low <= r.netTotal && box.high >= r.netTotal, `${c.id}: region excludes ${r.netTotal}`);
    }
  }
});
