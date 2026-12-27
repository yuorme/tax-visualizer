// #310: expectations are independent calculations in the historical jurisdiction notes and fixture calc fields.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { scaleHousehold } from "../src/engine/history.ts";
import { PensionSearchCache } from "../src/engine/household.ts";
import { blank, compute, household, propertyReliefOf } from "../src/engine/index.ts";
import type { TerritorialPropertyReliefFacts } from "../src/engine/property-relief.ts";
import type { Household } from "../src/engine/types.ts";

interface Case {
  id: string;
  province: string;
  calc: string;
  input: {
    levy?: number;
    homeValue?: number;
    rent?: number;
    age?: number;
    ages?: number[];
    income?: number;
    kids?: number;
    gis?: number;
    allowance?: number;
    adults?: number;
    totalIncomes?: number[];
    supplied?: boolean;
    basis?: "gross" | "net";
    applied?: Record<string, number>;
    facts?: TerritorialPropertyReliefFacts;
  };
  expect: Record<string, number | [number, number] | "absent" | "incomplete" | "city-bill-required" | "not-modelled">;
}
const years = Array.from({ length: 6 }, (_, i) => loadYear(2019 + i));
for (const year of years) {
  const fixture: { cases: Case[] } = JSON.parse(
    fs.readFileSync(new URL(`./golden/features/property-relief-history/${year.year}.json`, import.meta.url), "utf8"),
  );
  test(`${year.year} historical relief coverage and unique golden ids`, () => {
    assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
    for (const code of ["AB", "SK", "NB", "PE"])
      assert.equal(year.provinces.find(p => p.code === code)?.propertyRelief, undefined);
    for (const code of ["BC", "MB", "ON", "QC", "NS", "NL", "NT", "NU", "YT"])
      assert.ok(year.provinces.find(p => p.code === code)?.propertyRelief?.length);
    assert.equal(
      year.provinces
        .find(p => p.code === "MB")
        ?.propertyRelief?.some(r => r.program === "mb-school-tax-percentage-rebate"),
      year.year >= 2021,
      "percentage school rebate did not exist before 2021",
    );
    assert.equal(
      year.provinces
        .find(p => p.code === "ON")
        ?.propertyRelief?.some(r => r.program === "toronto-co-operative-housing-property-tax-grant"),
      year.year === 2024,
      "Toronto's co-operative grant starts in 2024, not in 2019–2023",
    );
  });
  for (const c of fixture.cases)
    test(`historical relief golden: ${c.id}`, () => {
      const h = c.input;
      const rules = year.provinces.find(p => p.code === c.province)?.propertyRelief;
      assert.ok(rules);
      const ages = h.ages ?? [h.age ?? 70],
        income = h.income ?? 35000;
      const r = propertyReliefOf(rules, {
        bill: {
          amount: h.levy ?? 4000,
          supplied: h.supplied ?? false,
          defaultCity: !h.supplied,
          basis: h.basis ?? "gross",
          applied: h.applied ?? {},
        },
        people: ages.map(age => ({ ...blank(0), age })),
        couple: ages.length > 1,
        kids: h.kids ?? 0,
        famNet: income,
        provincialFamNet: income,
        federalNets: ages.map((_, i) => (i === 0 ? income : 0)),
        totalIncomes: h.totalIncomes ?? [income],
        federalBenefits: ages.map(() => ({ gis: h.gis ?? 1, allowance: h.allowance ?? 0 })),
        homeValue: h.homeValue ?? 300000,
        rent: h.rent ?? 0,
        adults: h.adults,
        existingCredits: {},
        facts: h.facts,
      });
      for (const [id, expected] of Object.entries(c.expect)) {
        const line = r.lines.find(l => l.program === id);
        if (expected === "absent") {
          assert.equal(line, undefined, c.calc);
          continue;
        }
        assert.ok(line, id);
        if (typeof expected === "string")
          assert.deepEqual([line.status, line.entitled, line.remaining], [expected, null, null], c.calc);
        else {
          const entitled = Array.isArray(expected) ? expected[0] : expected;
          const remaining = Array.isArray(expected)
            ? expected[1]
            : Math.round(Math.max(0, entitled - (h.applied?.[id] ?? 0)) * 100) / 100;
          assert.equal(line.status, "modelled", `${c.calc}: ${line.reason}`);
          assert.ok(
            line.entitled !== null && Math.abs(line.entitled - entitled) < 1e-6,
            `${c.calc}: ${line.entitled} != ${entitled}`,
          );
          assert.equal(line.remaining, remaining, c.calc);
        }
      }
    });
}

function input(): Household {
  return {
    people: [{ ...blank(0), age: 70, birthMonth: 6, oas: true, gis: true }],
    active: 0,
    spouse: false,
    adults: 1,
    kids: 0,
    under6: 0,
    useBpa: true,
    useCredits: true,
    whRate: 0,
    homeValue: 300000,
    rent: 0,
    monthlySpending: 0,
  };
}

test("an otherwise eligible Toronto co-operative renter receives no grant in 2023 and $50 in 2024", () => {
  const h: Household = {
    ...input(),
    people: [{ ...blank(0), oth: 35000, age: 70, birthMonth: 6 }],
    homeValue: 0,
    rent: 1000,
    propertyReliefFacts: { ON: { torontoCoopEligible: true } },
  };
  for (const [year, expected] of [
    [2023, 0],
    [2024, 50],
  ] as const) {
    const y = years.find(y => y.year === year);
    const p = y?.provinces.find(p => p.code === "ON");
    assert.ok(y && p);
    const result = household(y, p, h);
    const grant = result.breakdown.propertyRelief?.lines.find(
      r => r.program === "toronto-co-operative-housing-property-tax-grant",
    );
    // Article 13 starts January 1, 2024: no 2023 award. In 2024 this age-70 member has confirmed
    // agreement/residence/account facts and gross income 35,000 < 57,112, so the flat grant is 50.
    assert.equal(grant?.remaining ?? 0, expected);
    assert.equal(
      result.credits.find(([name]) => name === "Toronto co-operative housing property tax grant")?.[1] ?? 0,
      expected,
    );
  }
});

for (const y of years)
  test(`${y.year} actual federal GIS gates St. John's relief and NS keeps its historical timing`, () => {
    const nl = y.provinces.find(p => p.code === "NL");
    const ns = y.provinces.find(p => p.code === "NS");
    assert.ok(nl && ns);
    const h = input();
    const low = household(y, nl, h);
    assert.ok((low.breakdown.gisAllowance?.adults[0]?.gis ?? 0) > 0);
    assert.equal(low.breakdown.propertyRelief?.lines[0]?.entitled, 300000 * nl.propertyTax.rate * 0.25);
    const high = household(y, nl, { ...h, people: [{ ...h.people[0], oth: 100000 }] });
    assert.equal(high.breakdown.gisAllowance?.adults[0]?.gis, 0);
    assert.equal(high.breakdown.propertyRelief?.lines[0]?.entitled, 0);
    const paid = { ...h, propertyTaxBills: { NS: 1600 } };
    const rebate = household(y, ns, paid).breakdown.propertyRelief?.lines.at(-1);
    if (y.year <= 2020) {
      assert.equal(rebate?.status, "incomplete", "annual positive GIS does not prove January eligibility");
      assert.equal(
        household(y, ns, {
          ...paid,
          propertyReliefFacts: { NS: { nsJanuaryBenefit: true } },
        }).breakdown.propertyRelief?.lines.at(-1)?.entitled,
        800,
      );
    } else assert.equal(rebate?.entitled, 800);
  });

test("real history scales the historical advance but retains roll years, eligibility and owner-day counts", () => {
  const h = {
    ...input(),
    propertyReliefFacts: {
      MB: { mbEptcAdvance: 700, mbEligibleDays: 183, mbEligibleAtDueDate: true },
      QC: { qcPrecedingRollEnd: 2016 },
      NS: { nsJanuaryBenefit: true },
    },
  };
  const scaled = scaleHousehold(h, 0.5);
  assert.deepEqual(scaled.propertyReliefFacts, {
    MB: { mbEptcAdvance: 350, mbEligibleDays: 183, mbEligibleAtDueDate: true },
    QC: { qcPrecedingRollEnd: 2016 },
    NS: { nsJanuaryBenefit: true },
  });
  assert.equal(h.propertyReliefFacts.MB.mbEptcAdvance, 700);
});
for (const y of years)
  test(`${y.year} household credits replace historical EPTC without losing its percentage rebate`, () => {
    const p = y.provinces.find(p => p.code === "MB");
    assert.ok(p);
    const h = {
      ...input(),
      people: [{ ...blank(0), age: 60, birthMonth: 6 }],
      propertyTaxBills: { MB: 4000 },
      propertyReliefFacts: { MB: { schoolTax: 750, mbEptcAdvance: 700 } },
    };
    const result = household(y, p, h);
    const E = y.year <= 2020 ? 700 : y.year === 2021 ? 525 : y.year === 2022 ? 437.5 : 350;
    const H = y.year <= 2020 ? 175 : y.year === 2021 ? 37.5 : y.year === 2022 ? 109.375 : 87.5;
    const q = y.year <= 2020 ? 1 : y.year === 2021 ? 0.75 : y.year === 2022 ? 0.625 : 0.5;
    const relief = result.breakdown.propertyRelief;
    assert.ok(relief);
    assert.ok(Math.abs((relief.credited ?? 0) - (E + H + (1 - q) * 750)) < 0.006);
    assert.equal(result.credits.filter(([name]) => name === "Education property tax credit").length, 1);
    assert.equal(
      result.credits.some(([name]) => name.includes("Education property tax credit &")),
      false,
    );
    assert.equal(household(y, p, { ...h, useCredits: false }).breakdown.propertyRelief, undefined);
  });

test("historical relief facts and rule edits invalidate pension search; Quebec legacy grant participates in the objective", () => {
  const y = years[0],
    p = y.provinces.find(p => p.code === "QC");
  assert.ok(p);
  const h: Household = {
    ...input(),
    people: [
      { ...blank(0), age: 70, birthMonth: 6, retirementIncome: [{ type: "rppLifetime", amount: 50000 }] },
      { ...blank(0), age: 70, birthMonth: 6 },
    ],
    spouse: true,
    adults: 2,
    propertyReliefFacts: {
      QC: { qcOwnershipYears: 15, qcPotentialGrant: 500, qcPrecedingRollGrant: 700, qcPrecedingRollEnd: 2016 },
    },
  };
  const cache = new PensionSearchCache();
  const first = compute(y, p, h, cache);
  assert.equal(first.breakdown.propertyRelief?.lines[0]?.entitled, 1000);
  h.propertyReliefFacts = { QC: { ...h.propertyReliefFacts?.QC, qcPrecedingRollEnd: 2018 } };
  assert.deepEqual(compute(y, p, h, cache), compute(y, p, h));
  assert.equal(compute(y, p, h, cache).breakdown.propertyRelief?.lines[0]?.entitled, 1200);
  const edited = structuredClone(p);
  const rule = edited.propertyRelief?.find(
    r => r.program === "qc-senior-municipal-tax-increase-grant-legacy-carryover",
  );
  assert.ok(rule);
  rule.params.familyIncomeLimit = 0;
  assert.deepEqual(compute(y, edited, h, cache), compute(y, edited, h));
  assert.equal(compute(y, edited, h, cache).breakdown.propertyRelief?.lines[0]?.entitled, 0);
});

test("2019 Halifax half-up floors reach the household total once in every band (#1066)", () => {
  const y = years[0];
  const ns = y.provinces.find(p => p.code === "NS");
  assert.ok(ns);
  // $35,000 × 1.196% = $418.60. Each scheduled maximum exceeds the bill less the floor.
  for (const [income, award] of [
    [20000, 308.6],
    [24000, 178.6],
    [27000, 148.6],
    [30000, 118.6],
    [33000, 88.6],
  ]) {
    const h = { ...input(), people: [{ ...blank(0), age: 45, birthMonth: 6, oth: income }], homeValue: 35000 };
    const city = compute(y, ns, h);
    const custom = compute(y, ns, { ...h, propertyTaxBills: { NS: 418.6 } });
    assert.equal(city.breakdown.propertyRelief?.lines[0]?.entitled, award);
    assert.ok(Math.abs(custom.total - city.total - award) < 1e-6);
  }
});
