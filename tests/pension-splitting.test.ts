import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { ElectionBound as Bound, electionChoice, electionRange } from "../src/engine/election-bounds.ts";
import { quebecPensionElectionsAreSeparable } from "../src/engine/household.ts";
import {
  blank,
  compute,
  type Household,
  household,
  householdAtPensionElection,
  type Person,
} from "../src/engine/index.ts";
import {
  eligibleSplitIncome,
  minimizeJointPensionElections,
  minimizePensionElection,
  type PensionElection,
  pensionElectionBounds,
  pensionElectionPeople,
} from "../src/engine/pension-splitting.ts";

const years = [loadYear(2025), loadYear(2026)];
const input = (people: Partial<Person>[], extra: Partial<Household> = {}): Household => ({
  active: 0,
  spouse: true,
  adults: people.length,
  kids: 0,
  under6: 0,
  useBpa: true,
  useCredits: false,
  whRate: 0,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  ...extra,
  people: people.map(x => ({ ...blank(0), ...x })),
});
const senior = (amount: number, age = 68): Partial<Person> => ({
  age,
  birthMonth: 1,
  retirementIncome: [{ type: "rppLifetime", amount }],
});
const province = (y: (typeof years)[number], code: string) => {
  const p = y.provinces.find(p => p.code === code);
  assert.ok(p);
  return p;
};

const fixture: {
  defaults: Omit<Household, "people">;
  cases: {
    id: string;
    year: number;
    province: string;
    household: Omit<Partial<Household>, "people"> & { people: Partial<Person>[] };
    election?: PensionElection;
    expected: Record<string, number>;
  }[];
} = JSON.parse(fs.readFileSync(new URL("./golden/features/pension-splitting.json", import.meta.url), "utf8"));
for (const c of fixture.cases)
  test(`pension splitting golden: ${c.id}`, () => {
    const y = years.find(y => y.year === c.year);
    assert.ok(y);
    const p = province(y, c.province);
    const hh = input(c.household.people, { ...fixture.defaults, ...c.household } as Partial<Household>);
    const r = c.election ? householdAtPensionElection(y, p, hh, c.election) : household(y, p, hh);
    for (const [path, expected] of Object.entries(c.expected)) {
      let value: unknown = r;
      for (const key of path.split(".")) {
        assert.ok(value && typeof value === "object" && key in value, path);
        value = (value as Record<string, unknown>)[key];
      }
      assert.equal(typeof value, "number");
      assert.ok(Math.abs((value as number) - expected) < 1e-8, `${c.id}: ${path}: ${value} != ${expected}`);
    }
  });

for (const y of [...[2019, 2020, 2021, 2022, 2023, 2024].map(loadYear), ...years]) {
  test(`${y.year}: eligible receipts at both age boundaries, exclusions and survivor exception`, () => {
    for (const age of [64, 65]) {
      const x = {
        ...blank(0),
        age,
        birthMonth: 1,
        oth: 9000,
        cppQpp: 8000,
        oas: true,
        retirementIncome: [
          { type: "rppLifetime" as const, amount: 1000 },
          { type: "rrif" as const, amount: 2000 },
          { type: "rrspAnnuity" as const, amount: 3000 },
          { type: "rrspWithdrawal" as const, amount: 4000 },
          { type: "rrif" as const, amount: 500, survivorEligible: true },
        ],
      };
      assert.equal(eligibleSplitIncome(y.federal, x), age === 64 ? 1500 : 6500);
    }
  });

  test(`${y.year}: younger recipient credit uses its qualifying subset cap, not pro-rata RRIF`, () => {
    const people = input([
      {
        ...senior(1000, 65),
        retirementIncome: [
          { type: "rppLifetime", amount: 1000 },
          { type: "rrif", amount: 9000 },
        ],
      },
      { age: 64, birthMonth: 1 },
    ]).people;
    const p = province(y, "BC");
    const elected = pensionElectionPeople(y.federal, p, people, { federal: 2000 });
    assert.equal(elected[0].pensionElection?.federalCredit, -2000);
    assert.equal(elected[1].pensionElection?.federalCredit, 500);
    const older = pensionElectionPeople(y.federal, p, [people[0], { ...people[1], age: 65 }], { federal: 2000 });
    assert.equal(older[1].pensionElection?.federalCredit, 2000);
    const survivor = pensionElectionPeople(
      y.federal,
      p,
      [{ ...people[0], retirementIncome: [{ type: "rrif", amount: 10000, survivorEligible: true }] }, people[1]],
      { federal: 2000 },
    );
    assert.equal(survivor[1].pensionElection?.federalCredit, 2000);
    assert.equal(elected[0].retirementIncome, people[0].retirementIncome, "cash receipt stays with its payee");
  });

  test(`${y.year}: zero and both directions never lose against no election across all provinces`, () => {
    const households = [
      input([{ oth: 50000 }, { oth: 10000 }]),
      input([senior(40000), { age: 64, birthMonth: 1 }]),
      input([senior(5000), { ...senior(20000), oth: 70000 }], { useCredits: true, homeValue: 300000 }),
      ...(y.federal.gisAllowance
        ? [
            input(
              [
                { ...senior(12000), oas: true, gis: true },
                { ...senior(2000, 62), allowance: true },
              ],
              { useCredits: true },
            ),
          ]
        : []),
    ];
    for (const p of y.provinces)
      for (const hh of households) {
        const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
        const optimized = household(y, p, hh);
        assert.ok(optimized.netTotal <= baseline.netTotal, `${p.code}: optimized result cannot exceed no split`);
        assert.equal(optimized.cash, baseline.cash, `${p.code}: cash is conserved`);
        assert.equal(optimized.wh, baseline.wh);
        const split = optimized.breakdown.pensionSplit;
        if (split) {
          assert.ok(split.federal.share <= 0.5);
          assert.ok(!split.provincial || split.provincial.share <= 0.5);
        }
      }
  });
}

test("Quebec's election includes ordinary withdrawals and requires an older transferor", () => {
  const y = years[1];
  const p = province(y, "QC");
  const hh = input([{ ...senior(20000, 64), oth: 200000 }, {}], { useBpa: false });
  const under65 = household(y, p, hh).breakdown.pensionSplit;
  assert.ok(under65 && under65.federal.amount > 0);
  assert.equal(under65.provincial?.amount, 0);
  hh.people[0] = { ...hh.people[0], age: 65, retirementIncome: [{ type: "rrspWithdrawal", amount: 20000 }] };
  const ordinary = household(y, p, hh).breakdown.pensionSplit;
  assert.equal(ordinary?.federal.amount, 0);
  assert.equal(ordinary?.provincial?.amount, 10000);
});

test("the search includes inclusive cliffs narrower than its global mesh", () => {
  const chosen = minimizePensionElection([1000000, 0], [1234.56], amount => ({
    value: amount <= 1234.56 ? -amount : 10000 - amount,
    coordinates: [amount],
    result: amount,
  }));
  assert.equal(chosen.amount, 1234.56);
});

test("all-cent differential oracle for a small election with a non-convex step", () => {
  const evaluate = (amount: number) => ({
    value: Math.abs(amount - 2.17) + (amount > 1.83 && amount <= 1.97 ? -5 : 0),
    coordinates: [amount],
    result: amount,
  });
  const chosen = minimizePensionElection([300, 100], [1.83, 1.97, 2.17], evaluate);
  const oracle = Array.from({ length: 401 }, (_, i) => (i - 100) / 100)
    .map(evaluate)
    .sort((a, b) => a.value - b.value)[0];
  assert.equal(chosen.sample.value, oracle.value);
});

test("property relief cliff beats the tax-only optimum and its inclusive boundary is exact", () => {
  const c = fixture.cases.find(c => c.id === "2026-ON-property-cliff");
  assert.ok(c);
  const y = years[1],
    p = province(y, "ON");
  const hh = input(c.household.people, { ...fixture.defaults, ...c.household } as Partial<Household>);
  const best = household(y, p, hh);
  const taxOnly = household(y, p, { ...hh, useCredits: false });
  assert.ok((taxOnly.breakdown.pensionSplit?.federal.amount ?? 0) > 4000);
  const across = householdAtPensionElection(y, p, hh, { federal: 4000.01 });
  assert.ok(across.netTotal > best.netTotal + 3799.99);
});

test("production optimizer matches every cent across a small property cliff", () => {
  const y = years[1],
    p = province(y, "ON");
  const hh = input(
    [
      { ...senior(6, 70), oth: 61992 },
      { age: 64, birthMonth: 1 },
    ],
    { useBpa: false, useCredits: true, homeValue: 500000, propertyReliefFacts: { ON: { torontoPriorYearLevy: 0 } } },
  );
  const r = household(y, p, hh);
  const oracle = Array.from(
    { length: 301 },
    (_, i) => householdAtPensionElection(y, p, hh, { federal: i / 100 }).netTotal,
  );
  assert.ok(Math.abs(r.netTotal - Math.min(...oracle)) < 1e-8);
  assert.equal(r.breakdown.pensionSplit?.federal.amount, 2);
});

test("joint elections search every direction and refine a different federal/provincial optimum", () => {
  const abs = (v: Bound) => v.max(v.times(-1));
  const result = minimizeJointPensionElections(
    [500, 500],
    [500, 500],
    (f, q) => abs(f.plus(1.23)).plus(abs(q.minus(2.17))),
    (f, q) => ({ value: Math.abs(f + 1.23) + Math.abs(q - 2.17), coordinates: [f, q], result: [f, q] }),
  );
  assert.equal(result.federal, -1.23);
  assert.equal(result.provincial, 2.17);
});

test("the joint minimum can require both axes to move together", () => {
  const chosen = minimizeJointPensionElections(
    [10000, 0],
    [10000, 0],
    (f, q) => {
      const d = f.minus(q);
      const absolute = f.minus(42.5);
      const lo = d.low <= 0 && d.high >= 0 ? 0 : Math.min(d.low ** 2, d.high ** 2);
      return electionRange(lo, Math.max(d.low ** 2, d.high ** 2))
        .times(1000)
        .plus(absolute.max(absolute.times(-1)));
    },
    (f, q) => ({ value: 1000 * (f - q) ** 2 + Math.abs(f - 42.5), coordinates: [], result: undefined }),
  );
  assert.deepEqual([chosen.federal, chosen.provincial, chosen.sample.value], [42.5, 42.5, 0]);
});

test("a small Quebec joint search exhausts the cent lattice, including isolated interior points", () => {
  const chosen = minimizeJointPensionElections(
    [60, 40],
    [7, 3],
    () => new Bound(-100),
    (f, q) => ({
      value: f === 0.59 && q === 0.05 ? -100 : 0,
      coordinates: [],
      result: undefined,
    }),
  );
  assert.deepEqual([chosen.federal, chosen.provincial, chosen.sample.value], [0.59, 0.05, -100]);
});

test("a collapsed Quebec axis still exhausts a small cent domain", () => {
  const chosen = minimizeJointPensionElections(
    [2000, 0],
    [0, 0],
    () => new Bound(-100),
    f => ({ value: f === 12.34 ? -100 : 0, coordinates: [], result: undefined }),
  );
  assert.deepEqual([chosen.federal, chosen.provincial, chosen.sample.value], [12.34, 0, -100]);
});

test("both Quebec half-caps floor odd cents, including explicit elections", () => {
  const y = years[1],
    p = province(y, "QC");
  const hh = input([senior(10000.01), {}]);
  assert.doesNotThrow(() => householdAtPensionElection(y, p, hh, { federal: 5000, provincial: 5000 }));
  for (const election of [{ federal: 5000.01 }, { federal: 0, provincial: 5000.01 }])
    assert.throws(() => householdAtPensionElection(y, p, hh, election), /exceeds eligible income or its cap/);
});

test("an automatic childcare claimant switch keeps Quebec on the joint search path", () => {
  const y = years[1],
    p = province(y, "QC");
  const c = fixture.cases.find(c => c.id === "2026-QC-childcare-claimant-switch");
  assert.ok(c);
  const hh = input(c.household.people, { ...fixture.defaults, ...c.household } as Partial<Household>);
  const bounds = pensionElectionBounds(y.federal, p, hh.people);
  const zero = householdAtPensionElection(y, p, hh, { federal: 0 });
  assert.equal(quebecPensionElectionsAreSeparable(y, p, hh, hh.people, bounds.federal, zero), false);
  const before = householdAtPensionElection(y, p, hh, { federal: 2499.99 });
  const at = householdAtPensionElection(y, p, hh, { federal: 2500 });
  assert.deepEqual(before.childcare.claims, [0, 0]);
  assert.deepEqual(at.childcare.claims, [6000, 0]);
  assert.ok(Math.abs(before.netTotal - at.netTotal - 1121.4) < 1e-8);
});

test("Manitoba junior benefit includes the exact lower edge of the couple's next band", () => {
  const y = years[1],
    p = province(y, "MB");
  const hh = input([senior(10925.96, 60), { age: 50, birthMonth: 1, oth: 3553.25 }]);
  // The signed transfers cancel before the floor: $10,925.96 + $3,553.25 = $14,479.21 at either election.
  for (const federal of [0, 5458.1]) {
    const result = householdAtPensionElection(y, p, hh, { federal });
    assert.deepEqual(result.breakdown.provincialSupplements?.payments[0].recipients, [678.4, 0]);
  }
  // Redistribute 21¢ into the donor's CPP. The family's income and band are identical.
  hh.people[0].cppQpp = 0.21;
  hh.people[1].oth = 3553.04;
  for (const result of [0, 0.01, 0.02, 5458.1]
    .map(federal => householdAtPensionElection(y, p, hh, { federal }))
    .concat(household(y, p, hh))) {
    assert.deepEqual(result.breakdown.provincialSupplements?.payments[0].recipients, [678.4, 0]);
  }
});

test("Quebec jointly optimizes the audit household at the provincial FTC limit", () => {
  const y = years[1],
    p = province(y, "QC");
  const c = fixture.cases.find(c => c.id === "2026-QC-foreign-credit-joint");
  assert.ok(c);
  const hh = input(c.household.people, { ...fixture.defaults, ...c.household } as Partial<Household>);
  const prior = householdAtPensionElection(y, p, hh, { federal: 22586, provincial: 15638.59 });
  const witness = householdAtPensionElection(y, p, hh, { federal: 23000, provincial: 15292.9 });
  const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
  assert.ok(Math.abs(prior.netTotal - 10127.0303223) < 1e-8);
  assert.ok(Math.abs(witness.netTotal - 10123.5734223) < 1e-8);
  assert.ok(Math.abs(baseline.netTotal - 14880.35) < 1e-8);
  for (const result of [household(y, p, hh), compute(y, p, hh)]) {
    const split = result.breakdown.pensionSplit;
    assert.equal(split?.federal.amount, 23000);
    assert.equal(split.provincial?.amount, 15292.9);
    assert.ok(Math.abs(result.netTotal - witness.netTotal) < 1e-8);
    assert.ok(result.netTotal < baseline.netTotal);
  }
});

test("Quebec stays within one dollar of the independently verified review minimum", () => {
  const y = years[1];
  const p = province(y, "QC");
  const c = fixture.cases.find(c => c.id === "2026-QC-review-joint-zero-tax");
  assert.ok(c);
  const hh = input(c.household.people, { ...fixture.defaults, ...c.household } as Partial<Household>);
  const prior = householdAtPensionElection(y, p, hh, { federal: 28039.3, provincial: 19087.9 });
  const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
  assert.ok(Math.abs(prior.netTotal - 1755.879) < 1e-8);
  assert.ok(Math.abs(baseline.netTotal - 7676.55) < 1e-8);
  const computed = compute(y, p, hh);
  assert.ok(c.election);
  const witness = householdAtPensionElection(y, p, hh, c.election);
  assert.equal(witness.list[0].x.pensionElection?.federal, -28144.57);
  assert.equal(witness.list[0].x.pensionElection?.provincial, -19000);
  assert.ok(Math.abs(witness.netTotal - 1755) < 1e-8);
  // Audit the cent neighbours independently of the bound or the candidate order.
  let best = Infinity;
  let count = 0;
  for (let f = 2814427; f <= 2814487; f++) {
    for (let q = 1899950; q <= 1900050; q++) {
      const total = householdAtPensionElection(y, p, hh, { federal: f / 100, provincial: q / 100 }).netTotal;
      best = Math.min(best, total);
      if (Math.abs(total - 1755) < 1e-8) count++;
    }
  }
  assert.equal(count, 1);
  assert.ok(Math.abs(witness.netTotal - best) < 1e-8);
  assert.ok(computed.netTotal <= best + 1);
});

test("an unavailable Quebec axis still searches the other axis's narrow benefit cliff", () => {
  for (const federalOnly of [true, false]) {
    const result = minimizeJointPensionElections(
      federalOnly ? [1000000, 0] : [0, 0],
      federalOnly ? [0, 0] : [1000000, 0],
      (f, q) => {
        const amount = federalOnly ? f : q;
        return electionChoice(amount.minus(1234.56), amount.times(-1), amount.times(-1).plus(10000));
      },
      (f, q) => {
        const amount = federalOnly ? f : q;
        return { value: amount <= 1234.56 ? -amount : 10000 - amount, coordinates: [amount], result: amount };
      },
    );
    assert.equal(federalOnly ? result.federal : result.provincial, 1234.56);
  }
});

test("joint bounds retain an exact-tie election on an otherwise flat surface", () => {
  const chosen = minimizeJointPensionElections(
    [1000000, 0],
    [1000000, 0],
    f =>
      electionChoice(
        f.minus(1234.56 + 1e-8),
        electionChoice(f.minus(1234.56 - 1e-8), new Bound(0), new Bound(-100)),
        new Bound(0),
      ),
    (f, q) => ({
      value: Math.abs(f - 1234.56) < 1e-8 ? -100 : 0,
      coordinates: [f, q],
      result: [f, q],
    }),
  );
  assert.equal(chosen.federal, 1234.56);
  assert.equal(chosen.sample.value, -100);
});

test("Alberta's actual OAS and split bases respect #147's independently derived bound", () => {
  for (const y of years) {
    const p = province(y, "AB"),
      pension = y.year === 2025 ? 1719 : 1753;
    const hh = input([
      { ...senior(pension, 66), ord: 71300, oas: true, rrsp: 9814 },
      { ...senior(pension, 66), oas: true, rrsp: pension },
    ]);
    const result = household(y, p, hh);
    const usable = result.list.reduce((sum, r) => {
      const c = r.breakdown.seniorCredits;
      const base =
        r.pAmt +
        r.pSpFull / 0.08 +
        r.pay.base +
        r.pay.ei +
        c.provincialAge +
        c.provincialPension +
        c.provincialTransfer;
      return sum + Math.min(r.prov, 0.25 * Math.max(0, 0.08 * base - (y.year === 2025 ? 4800 : 4896)));
    }, 0);
    assert.equal(usable, 0, "the original sizing household loses supplement capacity with full OAS");
    assert.ok(result.breakdown.pensionSplit);
  }
});

test("Quebec joint optimizer is within one dollar of a complete cent grid with OAS recovery", () => {
  const y = years[1],
    p = province(y, "QC");
  const hh = input(
    [
      { ...senior(2, 66), oth: 100000, oas: true },
      { ...senior(1, 65), oth: 15000 },
    ],
    { useCredits: true },
  );
  const result = household(y, p, hh);
  let best = Infinity;
  for (let f = -50; f <= 100; f++)
    for (let q = -50; q <= 100; q++)
      best = Math.min(best, householdAtPensionElection(y, p, hh, { federal: f / 100, provincial: q / 100 }).netTotal);
  const witness = householdAtPensionElection(y, p, hh, { federal: 1, provincial: 1 });
  assert.ok(Math.abs(witness.netTotal - best) < 1e-8);
  assert.ok(result.netTotal <= best + 1);
});

test("one shared search retains each counterfactual's independently optimized result", () => {
  const y = years[1];
  for (const code of ["ON", "QC"]) {
    const p = province(y, code);
    const hh = input(
      [
        { ...senior(2, 66), oth: 100000, oas: true },
        { ...senior(1, 65), oth: 15000 },
      ],
      { useCredits: true, whRate: 0.15 },
    );
    const actual = compute(y, p, hh);
    const primary = household(y, p, hh);
    assert.ok(Math.abs(actual.netTotal - primary.netTotal) < 1e-8);
    for (const key of ["ord", "cg", "ed", "nd", "fd", "oth"] as const) {
      const changed = household(
        y,
        p,
        hh,
        hh.people.map((x, i) => (i === hh.active ? { ...x, [key]: (x[key] ?? 0) + 100 } : x)),
      );
      const expected = (changed.netTotal - primary.netTotal) / 100;
      const marginal = key === "oth" ? actual.breakdown.margOther : actual.margBy[key];
      assert.ok(Math.abs(marginal - expected) < 1e-9, `${code} ${key}: each counterfactual keeps its own optimum`);
    }
  }
});

test("a batched scalar search refines every objective's distinct basin", () => {
  let evaluations = 0;
  const best = minimizePensionElection([500, 0], [1.23, 3.17], amount => {
    evaluations++;
    return {
      value: Math.abs(amount - 1.23),
      values: [Math.abs(amount - 1.23), Math.abs(amount - 3.17)],
      coordinates: [amount],
      result: amount,
    };
  });
  assert.deepEqual(
    best.choices.map(c => c.amount),
    [1.23, 3.17],
  );
  assert.ok(evaluations < 200, "the objectives share their mesh and boundary samples");
});
