import assert from "node:assert/strict";
import test from "node:test";
import { listYears, loadYear } from "../src/data/load.ts";
import { ElectionBound as Bound } from "../src/engine/election-bounds.ts";
import { blank, type Household, householdAtPensionElection, type Person } from "../src/engine/index.ts";
import { pensionElectionBounds } from "../src/engine/pension-splitting.ts";
import { quebecElectionCostBound } from "../src/engine/quebec-pension-search.ts";

const includesRetirement = (amount: number, age: number, inputs: Partial<Person> = {}): Person => ({
  ...blank(0),
  age,
  birthMonth: 1,
  retirementIncome: [{ type: "rppLifetime", amount }],
  ...inputs,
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
    assert.equal(p.childBenefit?.program, "quebec-family-allowance");
    assert.equal(p.childcareCredit?.program, "quebec-childcare");
    assert.equal(p.healthServicesFund?.program, "qc-health-services-fund");
    assert.deepEqual(
      p.credits?.map(r => r.program),
      ["quebec-solidarity-tax-credit", "quebec-work-premium"],
    );
    assert.deepEqual(
      p.propertyRelief?.map(r => r.program) ?? [],
      p.propertyRelief ? ["qc-senior-municipal-tax-increase-grant"] : [],
    );
    assert.deepEqual(
      p.seniorSupplements?.map(r => [r.program, r.reporting.kind]),
      [["qc-senior-assistance", "none"]],
    );
    assert.ok(p.seniorCredits && "program" in p.seniorCredits);
    assert.equal(p.seniorCredits.program, "quebec-age-living-alone-retirement-pool");
    assert.equal(p.seniorCredits.params.creditRate, p.brackets[0][1]);
    assert.equal(y.federal.publicPensions?.program, "oas-current-year-recovery");
  });

  test(`${year}: affine Quebec regions enclose full-ledger scores for each interaction`, () => {
    const input = (people: Person[], fields: Partial<Household> = {}): Household => ({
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
      people,
    });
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
          assert.ok(
            Math.abs(point.center - expected) < 1e-8,
            `${federal},${provincial}: ${point.center} != ${expected}`,
          );
          assert.ok(region.low <= expected + 1e-8 && region.high >= expected - 1e-8);
        }
    }
  });
}
