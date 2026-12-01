import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { listYears, loadYear } from "../src/data/load.ts";
import { ElectionBound as Bound, electionChoice } from "../src/engine/election-bounds.ts";
import { registeredRefunds } from "../src/engine/household-tax-terms.ts";
import { blank, type Household, household, householdAtPensionElection, type Person } from "../src/engine/index.ts";
import { minimizeJointPensionElections, pensionElectionBounds } from "../src/engine/pension-splitting.ts";
import { quebecElectionCostBound } from "../src/engine/quebec-pension-search.ts";

const includesRetirement = (amount: number, age: number, inputs: Partial<Person> = {}): Person => ({
  ...blank(0),
  age,
  birthMonth: 1,
  retirementIncome: [{ type: "rppLifetime", amount }],
  ...inputs,
});

const input = (people: Partial<Person>[], fields: Partial<Household> = {}): Household => ({
  active: 0,
  adults: 2,
  spouse: true,
  kids: 0,
  under6: 0,
  useBpa: true,
  useCredits: true,
  whRate: 0.15,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  ...fields,
  people: people.map(x => ({ ...blank(0), age: 68, birthMonth: 1, ...x })),
});

const ledgerSource = readFileSync(new URL("../src/engine/household.ts", import.meta.url), "utf8");

function assertRegisteredLedger(source: string) {
  // The types require both evaluators to supply all named terms. Guard the return from adding a term
  // separately, which would bypass those types and could make the optimizer prune a saving.
  assert.deepEqual(
    source.match(/^\s*netTotal:.*$/gm)?.map(line => line.trim()),
    ["netTotal: householdNetTax(taxTerms, add, subtract),"],
  );
  const terms = source.match(/const taxTerms: HouseholdTaxTerms<number> = \{([\s\S]*?)\n {2}\};/)?.[1];
  assert.deepEqual(
    terms
      ?.trim()
      .split("\n")
      .map(line => line.trim()),
    [
      "taxesAndPayroll: totals.total,",
      "federalChildBenefit: ccb,",
      "provincialChildBenefit: provBen,",
      "refundableCredits: refund,",
      "gisAllowance: gisAllowance?.total ?? 0,",
      "provincialCashSupplements: provincialSupplements?.total ?? 0,",
      "publicPensionTaxFreePayments,",
    ],
  );
  assert.match(
    source,
    /const \{ credits, refund \} = registeredRefunds\(creditTerms\);\r?\n {2}const taxTerms:/,
    "registered refunds must flow directly into the household tax terms",
  );
}

test("the ledger's net tax is assembled from the terms registered in its Quebec bounds", () => {
  assertRegisteredLedger(ledgerSource);
});

test("the structural guard rejects the reviewer's unregistered Quebec credit", () => {
  const posted = "  const { credits, refund } = registeredRefunds(creditTerms);";
  const mutation = `
  if (qc && kids >= 3 && ppl.some(x => x.retirementIncome?.length) && nets[1] >= 40000 && nets[1] < 41000)
    credits.push(["Unregistered Quebec pension benefit", 500]);`;
  const mutated = ledgerSource.replace(posted, posted + mutation);
  assert.notEqual(mutated, ledgerSource);
  assert.throws(() => assertRegisteredLedger(mutated), /registered refunds must flow directly/);
});

test("spreading an unregistered $500 Quebec credit cannot change the refund", () => {
  const terms = {
    incomeTested: [["Income-tested credit", 100]],
    childcare: [["Childcare credit", 200]],
    seniors: [["Senior credit", 50]],
    property: [["Property credit", 25]],
  } as const;
  // This is the extra group produced when the reviewer's conditional benefit applies.
  const unregistered = { pensionBenefit: [["Unregistered Quebec pension benefit", 500]] } as const;
  const posted = registeredRefunds({ ...terms, ...unregistered });
  assert.equal(posted.refund, 375);
  assert.deepEqual(posted.credits, [...terms.incomeTested, ...terms.childcare, ...terms.seniors, ...terms.property]);
});

for (const year of listYears()) {
  const y = loadYear(year);
  if (!y.federal.pensionSplitting) continue;
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p);

  test(`${year}: Quebec election bounds account for each configured provincial rule`, () => {
    // Review the bound when a new program or top-level rule appears, or these branches stop being equivalent.
    assert.deepEqual(Object.keys(p).sort(), [
      "basicPersonalAmount",
      "brackets",
      "childBenefit",
      "childcareCredit",
      "code",
      "credits",
      "dividendTaxCredit",
      "driving",
      "fuelTax",
      "healthServicesFund",
      "name",
      "order",
      "pensionSplitting",
      ...(p.propertyRelief ? ["propertyRelief"] : []),
      "propertyTax",
      "quebec",
      "salesTax",
      "seniorCredits",
      "seniorSupplements",
      "sources",
      "spouseAmount",
      "system",
    ]);
    assert.equal(typeof p.basicPersonalAmount, "number");
    assert.equal(p.spouseAmount, "transfer");
    assert.equal(
      p.childBenefit?.program,
      year === 2019 ? "quebec-family-allowance-by-child" : "quebec-family-allowance",
    );
    assert.equal(p.childcareCredit?.program, "quebec-childcare");
    assert.equal(
      p.healthServicesFund?.program,
      year === 2019 ? "qc-health-services-fund-line-248" : "qc-health-services-fund",
    );
    assert.deepEqual(
      p.credits?.map(r => r.program),
      ["quebec-solidarity-tax-credit", "quebec-work-premium"],
    );
    assert.deepEqual(
      p.propertyRelief?.map(r => r.program) ?? [],
      p.propertyRelief
        ? [
            year === 2019
              ? "qc-senior-municipal-tax-increase-grant-legacy-carryover"
              : "qc-senior-municipal-tax-increase-grant",
          ]
        : [],
    );
    assert.deepEqual(p.seniorSupplements?.map(r => [r.program, r.reporting.kind]) ?? [], [
      ["qc-senior-assistance", "none"],
    ]);
    assert.ok(p.seniorCredits && "program" in p.seniorCredits);
    assert.equal(p.seniorCredits.program, "quebec-age-living-alone-retirement-pool");
    assert.equal(p.seniorCredits.params.creditRate, p.brackets[0][1]);
    assert.equal(y.federal.publicPensions?.program, "oas-current-year-recovery");
  });

  test(`${year}: affine Quebec regions enclose full-ledger scores for each interaction`, () => {
    const childcare = {
      mode: "automatic" as const,
      children: [{ age: 4, expenses: 6000, qcEligibleExpenses: 5900 }],
      earnedIncome: [15000, 3000],
    };
    const cases = [
      input(
        [
          includesRetirement(62000, 68, { fd: 10000, rrsp: 43000 }),
          { ...blank(0), age: 68, birthMonth: 1, oth: 10000, rrsp: 38144.57 },
        ],
        { useBpa: false, useCredits: false },
      ),
      input(
        [
          includesRetirement(60000, 76, { ord: 35000, oas: true, fd: 4000, ed: 4000, rrsp: 5500 }),
          includesRetirement(34000, 70, { oas: true, oth: 2500, nd: 4500, selfEmployment: 11800 }),
        ],
        { childcare },
      ),
      input(
        [
          includesRetirement(7000, 70, { oas: true, gis: true, ed: 18000, oth: 3500 }),
          includesRetirement(2000, 62, { allowance: true, fhsa: 2500, oth: 8000 }),
        ],
        { childcare },
      ),
      input([includesRetirement(25000, 71, { oth: 40000 }), includesRetirement(1, 68, { rrsp: 2000 })], {
        homeValue: 500000,
        propertyReliefFacts: { QC: { qcOwnershipYears: 20, qcPotentialGrant: 200, qcPrecedingRollGrant: 0 } },
      }),
    ];
    for (const hh of cases) {
      if (!y.federal.gisAllowance) {
        for (const x of hh.people) {
          delete x.gis;
          delete x.allowance;
        }
      }
      const zero = householdAtPensionElection(y, p, hh, { federal: 0 });
      const limits = pensionElectionBounds(y.federal, p, hh.people);
      const grant = p.propertyRelief && hh.propertyReliefFacts ? 200 : 0;
      const objective = quebecElectionCostBound(y, p, hh, hh.people, zero, limits.federal, grant);
      const getElection = (bounds: number[], position: number) =>
        Math.round(-bounds[1] + ((bounds[1] + bounds[0]) * position) / 10) / 100;
      for (let fi = 0; fi < 10; fi++)
        for (let qi = 0; qi < 10; qi++) {
          const f = getElection(limits.federal, fi);
          const q = getElection(limits.provincial, qi);
          const fNext = getElection(limits.federal, fi + 1);
          const qNext = getElection(limits.provincial, qi + 1);
          const region = objective(
            new Bound((f + fNext) / 2, (fNext - f) / 2),
            new Bound((q + qNext) / 2, 0, (qNext - q) / 2),
          );
          const federal = Math.round((f + fNext) * 50) / 100;
          const provincial = Math.round((q + qNext) * 50) / 100;
          const expected: number = householdAtPensionElection(y, p, hh, { federal, provincial }).netTotal;
          const point = objective(new Bound(federal), new Bound(provincial));
          if (year >= 2025)
            assert.ok(
              Math.abs(point.center - expected) < 1e-8,
              `${federal},${provincial}: ${point.center} != ${expected}`,
            );
          // Historical points can straddle a childcare table edge after outward rounding. Their
          // midpoint need not equal either ledger branch; require the raw enclosure below.
          assert.ok(
            region.low <= expected && region.high >= expected,
            `${year}: ${expected} outside [${region.low}, ${region.high}]`,
          );
          assert.ok(
            point.low <= expected && point.high >= expected,
            `${year}: ${expected} outside [${point.low}, ${point.high}]`,
          );
        }
    }
  });
}

test("one-time pension terms stay inside historical Quebec election bounds", () => {
  for (const historicalYear of [2020, 2021]) {
    const y = loadYear(historicalYear);
    const p = y.provinces.find(p => p.code === "QC");
    assert.ok(p);
    const hh = input([
      includesRetirement(12000, 76, { oas: true, cppQpp: 12000, oth: 80000 }),
      includesRetirement(2000, 74, { oas: true, birthMonth: 7 }),
    ]);
    const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
    const limits = pensionElectionBounds(y.federal, p, hh.people);
    const objective = quebecElectionCostBound(y, p, hh, hh.people, baseline, limits.federal, 0);
    for (const federal of [0, 2000, 6000])
      for (const provincial of [0, 2000, 6000]) {
        const expected: number = householdAtPensionElection(y, p, hh, { federal, provincial }).netTotal;
        const bound = objective(new Bound(federal), new Bound(provincial));
        assert.ok(Math.abs(bound.center - expected) < 1e-8, `${historicalYear}: ${bound.center} != ${expected}`);
        assert.ok(bound.low <= expected && bound.high >= expected);
      }
  }
});

function checkCentLattice(year: number, hh: Household, expectedPairs?: number) {
  const y = loadYear(year);
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p);
  const limits = pensionElectionBounds(y.federal, p, hh.people);
  const baseline = householdAtPensionElection(y, p, hh, { federal: 0 });
  const automatic = household(y, p, hh);
  let min = Infinity;
  let max = -Infinity;
  let pairs = 0;
  for (let f = -limits.federal[1]; f <= limits.federal[0]; f++) {
    for (let q = -limits.provincial[1]; q <= limits.provincial[0]; q++) {
      const total = householdAtPensionElection(y, p, hh, { federal: f / 100, provincial: q / 100 }).netTotal;
      min = Math.min(min, total);
      max = Math.max(max, total);
      pairs++;
    }
  }
  if (expectedPairs !== undefined) assert.equal(pairs, expectedPairs);
  assert.ok(automatic.netTotal <= min + 1, `${year}: ${automatic.netTotal} vs ${min}`);
  assert.ok(automatic.netTotal <= baseline.netTotal);

  const bound = quebecElectionCostBound(
    y,
    p,
    hh,
    hh.people,
    baseline,
    limits.federal,
    hh.propertyReliefFacts?.QC?.qcPotentialGrant ?? 0,
  );
  const axis = ([hi, lo]: number[]) => [(hi - lo) / 200, (hi + lo) / 200] as const;
  const [f, df] = axis(limits.federal);
  const [q, dq] = axis(limits.provincial);
  const root = bound(new Bound(f, df), new Bound(q, 0, dq));
  assert.ok(root.low <= min && root.high >= max, `[${min}, ${max}] outside [${root.low}, ${root.high}]`);
  return { automatic, baseline, min, pairs };
}

test("2019–2024 Quebec searches stay within one dollar on each annual cent lattice", () => {
  for (const year of [2019, 2020, 2021, 2022, 2023, 2024]) {
    checkCentLattice(
      year,
      input([
        includesRetirement(0.3, 76, { oas: true, cppQpp: 12000, fd: 10000, rrsp: 43000, oth: 50000 }),
        includesRetirement(0.3, 68, { rrsp: 38144.57, oth: 10000 }),
      ]),
      961,
    );
    checkCentLattice(
      year,
      input(
        [
          includesRetirement(0.4, 68, { ord: 45000, oth: 899, ed: 800, cppQpp: 10000 }),
          includesRetirement(0.2, 65, { ord: 13000, rrsp: 14000 }),
        ],
        {
          childcare: {
            mode: "automatic",
            children: [{ age: 4, expenses: 4356, qcEligibleExpenses: 3290 }],
            earnedIncome: [9555, 0],
          },
        },
      ),
      961,
    );
  }
});

test("2025–26 Quebec totals are within one dollar of brute force on seeded small election domains", t => {
  let seed = 16203248;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  };
  const pick = <T>(values: T[]) => values[random(values.length)];
  let pairs = 0;
  for (let i = 0; i < 48; i++) {
    const profile = Math.floor(i / 2) % 12;
    const people = [0, 1].map(adult =>
      includesRetirement((adult ? random(25) : 110 + random(50)) / 100, pick([62, 65, 68, 75]), {
        birthMonth: 1 + random(12),
        fd: pick([0, 0.01, 2.55, 500, 7999, 9000]),
        ed: pick([0, 800, 12000]),
        nd: pick([0, 1.25, 9000]),
        rrsp: pick([0, 14000, 42000]),
        ord: pick([0, 13200, 50000]),
        oth: pick([0, 899, 20500, 89000]),
        cg: pick([-5, 0, 2500]),
        selfEmployment: pick([0, 13000]),
        cppQpp: pick([0, 10000]),
        oas: Boolean(random(2)),
      }),
    );
    people[0].age = pick([68, 70, 75, 80]);
    const hh = input(people, { useBpa: Boolean(random(2)), useCredits: profile < 9, kids: random(4) });
    if ([1, 3, 5, 6].includes(profile)) {
      hh.childcare = {
        mode: "automatic",
        children: [{ age: 4, expenses: 4356, qcEligibleExpenses: 3290 }],
        earnedIncome: [9555, 0],
      };
    }
    if (profile === 2 || profile === 3) {
      Object.assign(hh.people[0], { oas: true, gis: true });
      Object.assign(hh.people[1], profile === 2 ? { age: 62, allowance: true } : { age: 68, oas: true, gis: true });
    }
    if (profile === 7) {
      hh.childcare = {
        mode: "manual",
        children: [{ age: 3, expenses: 6500, qcEligibleExpenses: 5000 }],
        manualClaims: [5500, 500],
      };
    }
    if (profile === 9) hh.useBpa = false;
    if (profile === 10) hh.whRate = 0;
    pairs += checkCentLattice(2025 + (i % 2), hh).pairs;
  }
  assert.ok(pairs >= 200000);
  t.diagnostic(`${pairs.toLocaleString("en-CA")} legal election pairs across 48 households`);
});

const grantFields: Partial<Household> = {
  useBpa: false,
  homeValue: 500000,
  propertyReliefFacts: { QC: { qcOwnershipYears: 20, qcPotentialGrant: 500, qcPrecedingRollGrant: 0 } },
};

const smallerGrants = [
  [1.29, 4485.17, 362.23, 1225.89, 57884.62, 240.8, 4225],
  [1.05, 34330.29, 1722.76, 1095.62, 22958.17, 4092.11, 2809],
  [1.6, 35295.91, 1304.55, 1188.22, 21712.8, 4696.92, 6561],
  [1.6, 11212.14, 1245.71, 2964.49, 44284.69, 4491.37, 6561],
];

for (const [i, [pension, other, foreign, cpp, spouseOther, spouseForeign, pairs]] of smallerGrants.entries()) {
  test(`Quebec grant cutoff reproduction ${i + 1} matches the cent lattice`, () => {
    checkCentLattice(
      2026,
      input(
        [
          includesRetirement(pension, 68, { oth: other, fd: foreign, cppQpp: cpp }),
          { oth: spouseOther, fd: spouseForeign },
        ],
        grantFields,
      ),
      pairs,
    );
  });
}

test("Quebec $500 municipal grant at $64,200 matches all 247,987 Schedule Q amounts", () => {
  const hh = input(
    [
      {
        oth: 12000,
        ed: 322,
        fd: 293,
        cppQpp: 1098.43,
        retirementIncome: [{ type: "rrspWithdrawal", amount: 4959.72 }],
      },
      { oth: 32000, ed: 444, fd: 136, cppQpp: 12655.77 },
    ],
    grantFields,
  );
  const { automatic, min } = checkCentLattice(2026, hh, 247987);
  assert.equal(Math.round(min * 100), 1551343);
  assert.equal(automatic.breakdown.propertyRelief?.lines[0]?.remaining, 500);
});

test("Quebec half-cent senior assistance matches the cent lattice", () => {
  const hh = input(
    [
      includesRetirement(1.34, 75, { oth: 1744.08, fd: 672.47, cppQpp: 3517.83 }),
      { age: 65, oth: 39008.12, fd: 1306.16 },
    ],
    { useBpa: false },
  );
  const { min } = checkCentLattice(2026, hh, 4624);
  assert.equal(Math.round(min * 100), 769566);
});

test("a raw nanodollar Quebec foreign-credit gain keeps the no-split election", () => {
  const hh = input([includesRetirement(1.2, 68, { oth: 500000, rrsp: 470000 }), { oth: 45000, ed: 20, fd: 1 }], {
    useBpa: false,
    useCredits: false,
    whRate: 0.3,
  });
  const { automatic, baseline, min } = checkCentLattice(2026, hh, 3721);
  const rawSaving = baseline.netTotal - min;
  // #213 applies the Quebec credit before the dividend credit, which shrinks the raw gain but keeps it above zero.
  assert.ok(rawSaving > 1e-9 && rawSaving < 2e-9);
  assert.equal(automatic.netTotal, baseline.netTotal);
  assert.equal(automatic.breakdown.pensionSplit?.saving, 0);
});

test("one-dollar pruning keeps larger savings and skips sub-dollar regions", () => {
  for (const saving of [0.99, 1.01]) {
    const best = minimizeJointPensionElections(
      [4000, 0],
      [0, 0],
      f => electionChoice(f.minus(1), new Bound(25), new Bound(25 - saving)),
      f => ({ value: f <= 1 ? 25 : 25 - saving, coordinates: [], result: undefined }),
      1,
    );
    assert.equal(best.sample.value, saving < 1 ? 25 : 25 - saving);
  }
});

test("a balanced 360-billion-pair plateau terminates at no split", { timeout: 2000 }, () => {
  const y = loadYear(2026);
  const p = y.provinces.find(p => p.code === "QC");
  assert.ok(p);
  const senior = includesRetirement(6000, 68, { oth: 32000, fd: 1 });
  const hh = input([senior, senior], { useBpa: false, useCredits: false });
  const result = household(y, p, hh);
  assert.ok(Math.abs(result.netTotal - 19824.9138) < 1e-8);
  assert.equal(result.breakdown.pensionSplit?.saving, 0);
});
