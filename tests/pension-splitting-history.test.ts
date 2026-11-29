import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { pensionBenefitCoordinates } from "../src/engine/household.ts";
import { blank, type Household, household, householdAtPensionElection, type Person } from "../src/engine/index.ts";
import {
  eligibleSplitIncome,
  type PensionElection,
  pensionBenefitBands,
  pensionElectionBounds,
  pensionElectionPeople,
  pensionSearchThresholds,
} from "../src/engine/pension-splitting.ts";

interface Case {
  id: string;
  year: number;
  province: string;
  household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
  election?: PensionElection;
  optimum?: number;
  expected: Record<string, number>;
}
const fixture: { defaults: Omit<Household, "people">; cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/pension-splitting-history.json", import.meta.url), "utf8"),
);
const years = new Map([2019, 2020, 2021, 2022, 2023, 2024].map(year => [year, loadYear(year)]));
const input = (c: Case): Household => ({
  ...fixture.defaults,
  ...c.household,
  people: c.household.people.map(x => ({ ...blank(0), ...x })),
});

for (const c of fixture.cases) {
  test(`historical pension splitting golden: ${c.id}`, () => {
    const y = years.get(c.year);
    const p = y?.provinces.find(p => p.code === c.province);
    assert.ok(y && p);
    const hh = input(c);
    const r = c.election ? householdAtPensionElection(y, p, hh, c.election) : household(y, p, hh);
    for (const [path, expected] of Object.entries(c.expected)) {
      let value: unknown = r;
      for (const key of path.split(".")) {
        assert.ok(value && typeof value === "object" && key in value, path);
        value = (value as Record<string, unknown>)[key];
      }
      assert.equal(typeof value, "number", path);
      assert.ok(Math.abs((value as number) - expected) < 1e-8, `${c.id}: ${path}: ${value} != ${expected}`);
    }
    if (c.optimum !== undefined) {
      assert.ok(r.netTotal >= c.optimum - 1e-8, `${c.id}: below independently calculated minimum`);
      assert.ok(r.netTotal <= c.optimum + 1, `${c.id}: ${r.netTotal} exceeds ${c.optimum} + $1`);
    }
    const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
    assert.equal(r.cash, baseline.cash, "pension cash stays with its original payee");
    assert.equal(r.wh, baseline.wh, "foreign withholding is unchanged");
    if (!c.election) assert.ok(r.netTotal <= baseline.netTotal);
  });
}

test("historical splitting goldens cover every year and all supported receipt/age paths", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const year of years.keys()) {
    const cases = fixture.cases.filter(c => c.year === year);
    for (const path of [
      "cap-rppLifetime-64",
      "cap-rrif-65",
      "cap-rrspAnnuity-65",
      "cap-rrif-64-True",
      "cap-rrspAnnuity-64-True",
      "excluded-rrif",
      "excluded-rrspAnnuity",
      "excluded-rrspWithdrawal",
      "both-reverse",
      "zero-tie",
      "age-64-rppLifetime",
      "age-65-rppLifetime",
      "age-65-rrspWithdrawal",
      "recipient-64-subset",
      "recipient-65-subset",
      "oas-recovery",
      "joint-ftc-explicit",
      "joint-ftc-automatic",
    ])
      assert.ok(
        cases.some(c => c.id.includes(path)),
        `${year}: ${path}`,
      );
  }
});

for (const y of years.values()) {
  test(`${y.year}: caps floor to cents, public pensions are excluded, and recipient age does not bar an election`, () => {
    const p = y.provinces.find(p => p.code === "QC");
    assert.ok(p);
    assert.equal(y.federal.pensionSplitting?.params.maximumShare, 0.5);
    assert.equal(p.pensionSplitting?.params.maximumShare, 0.5);
    assert.equal(p.pensionSplitting?.params.minimumTransferorAge, 65);
    const people = [
      { ...blank(0), age: 65, birthMonth: 12, retirementIncome: [{ type: "rppLifetime" as const, amount: 10000.01 }] },
      { ...blank(0), age: 40, birthMonth: 12, oas: false, cppQpp: 12000 },
    ];
    assert.deepEqual(pensionElectionBounds(y.federal, p, people), { federal: [500000, 0], provincial: [500000, 0] });
    assert.doesNotThrow(() => pensionElectionPeople(y.federal, p, people, { federal: 5000, provincial: 5000 }));
    assert.throws(() => pensionElectionPeople(y.federal, p, people, { federal: 5000.01 }), RangeError);
    assert.throws(() => pensionElectionPeople(y.federal, p, people, { federal: 0, provincial: 5000.01 }), RangeError);
    assert.equal(eligibleSplitIncome(y.federal, people[1]), 0);
    assert.equal(eligibleSplitIncome(y.federal, { ...people[1], age: 70, oas: true }), 0);
    const survivor = {
      ...people[0],
      retirementIncome: [{ type: "rrif" as const, amount: 2000, survivorEligible: true }],
    };
    const elected = pensionElectionPeople(y.federal, p, [survivor, people[1]], { federal: 1000 });
    assert.equal(elected[1].pensionElection?.federalCredit, 1000);
    const hh = { ...fixture.defaults, people };
    assert.throws(() => householdAtPensionElection(y, p, { ...hh, spouse: false }, { federal: 1 }), RangeError);
    assert.equal(household(y, p, { ...hh, spouse: false }).breakdown.pensionSplit, undefined);
  });
}

test("2021 enhanced CARE registers its expanded income edges in household pension-search dispatch", () => {
  const c = fixture.cases.find(c => c.id === "2021-ON-enhanced-care-0");
  const y = years.get(2021);
  const p = y?.provinces.find(p => p.code === "ON");
  assert.ok(c && y && p);
  assert.equal(p.childcareCredit?.program, "ontario-care-enhanced");
  const hh = input(c);
  const ledger = householdAtPensionElection(y, p, hh, { federal: 0 });
  const bands = pensionBenefitBands(y.federal, p);
  const coordinates = pensionBenefitCoordinates(y, p, hh.people, ledger, bands, pensionSearchThresholds(y.federal, p));
  assert.deepEqual(coordinates, [
    { value: 22500, thresholds: bands.care },
    { value: 0, thresholds: [0] },
    { value: 0, thresholds: [0] },
  ]);
  assert.ok(coordinates[0].thresholds.includes(22500));
  assert.ok(coordinates[0].thresholds.includes(45000));
  assert.ok(coordinates[0].thresholds.includes(63600));
  const above = householdAtPensionElection(y, p, hh, { federal: 0.01 });
  assert.ok(ledger.breakdown.childcareCredit && above.breakdown.childcareCredit);
  assert.equal(ledger.breakdown.childcareCredit.applied - above.breakdown.childcareCredit.applied, 192);
});
