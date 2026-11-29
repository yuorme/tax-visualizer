// #232: 2025 parameters exercised against independent arithmetic, never engine-captured expectations.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { blank, compute, type Household, household, propertyReliefOf } from "../src/engine/index.ts";
import type { TerritorialPropertyReliefFacts } from "../src/engine/property-relief.ts";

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
  expect: Record<string, number | [number, number] | "incomplete" | "city-bill-required" | "not-modelled">;
  eligible?: Record<string, Record<string, number>>;
}
const year = loadYear(2025);
const fixture: { cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/property-relief-2025.json", import.meta.url), "utf8"),
);
for (const c of fixture.cases)
  test(`2025 relief golden: ${c.id}`, () => {
    const h = c.input;
    const rules = year.provinces.find(p => p.code === c.province)?.propertyRelief;
    assert.ok(rules, c.province);
    const ages = h.ages ?? [h.age ?? 70];
    const income = h.income ?? 35000;
    const relief = propertyReliefOf(rules, {
      bill: {
        amount: h.levy ?? 4000,
        supplied: h.supplied ?? false,
        defaultCity: !h.supplied,
        basis: h.basis ?? "gross",
        applied: h.applied ?? {},
      },
      people: ages.map(age => ({ ...blank(0), age })),
      adults: h.adults,
      couple: ages.length > 1,
      kids: h.kids ?? 0,
      famNet: income,
      provincialFamNet: income,
      federalNets: ages.map((_, i) => (i === 0 ? income : 0)),
      totalIncomes: h.totalIncomes ?? [income],
      federalBenefits: ages.map(() => ({ gis: h.gis ?? 1, allowance: h.allowance ?? 0 })),
      homeValue: h.homeValue ?? 300000,
      rent: h.rent ?? 0,
      existingCredits: {},
      facts: h.facts,
    });
    for (const [id, expected] of Object.entries(c.expect)) {
      const line = relief.lines.find(l => l.program === id);
      assert.ok(line, id);
      if (typeof expected === "string") {
        assert.deepEqual([line.status, line.entitled, line.remaining], [expected, null, null], c.calc);
      } else {
        const [entitled, remaining] = Array.isArray(expected)
          ? expected
          : [expected, Math.round(Math.max(0, expected - (h.applied?.[id] ?? 0)) * 100) / 100];
        assert.equal(line.status, "modelled", `${c.calc}: ${line.reason}`);
        assert.ok(line.entitled !== null && Math.abs(line.entitled - entitled) < 1e-6, c.calc);
        assert.equal(line.remaining, remaining, c.calc);
      }
    }
    for (const [id, fields] of Object.entries(c.eligible ?? {}))
      for (const [key, expected] of Object.entries(fields))
        assert.equal(relief.lines.find(l => l.program === id)?.eligible[key], expected, `${id} ${key}`);
  });

for (const [earnings, expected] of [
  [22000, 1400],
  [38000, 840],
] as const)
  test(`2025 NS investment tax includes the $${expected} counterfactual exemption at earnings ${earnings}`, () => {
    const p = year.provinces.find(p => p.code === "NS");
    assert.ok(p);
    const h: Household = {
      people: [{ ...blank(earnings), cg: 50000, ed: 40000, fd: 20000 }],
      active: 0,
      spouse: false,
      adults: 1,
      kids: 0,
      under6: 0,
      useBpa: true,
      useCredits: true,
      whRate: 0,
      homeValue: 1500000,
      rent: 0,
      monthlySpending: 0,
    };
    const withRelief = compute(year, p, h);
    const withoutRelief = compute(year, { ...p, propertyRelief: undefined }, h);
    assert.equal(withRelief.breakdown.propertyRelief?.lines[0]?.entitled, 0, "actual income exceeds 49000");
    // Without investments, 22,000 gets the full 1,400; 38,000 gets 60% = 840. Actual relief is zero,
    // so investment tax increases by that forgone award, despite an unchanged actual household total.
    assert.equal(Math.round((withRelief.invTax - withoutRelief.invTax) * 10000) / 10000, expected);
  });

test("2025 relief cases have unique ids and preserve the no-program jurisdictions", () => {
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
  for (const code of ["AB", "SK", "NB", "PE"])
    assert.equal(year.provinces.find(p => p.code === code)?.propertyRelief, undefined, code);
});

// Public household integration verifies replacement credits, actual federal eligibility and the bill ledger.
for (const [code, program, expected] of [
  ["BC", "bc-home-owner-grant", 845],
  ["MB", "mb-senior-school-tax-rebate", 235],
  ["ON", "ontario-energy-property-tax-credit-senior-overlap", 1291],
  ["QC", "qc-senior-municipal-tax-increase-grant", 620],
  ["NL", "stjohns-senior-property-reduction", 682.5],
  ["YT", "yukon-home-owners-grant", 500],
  ["NT", "nwt-yellowknife-senior-property-relief", 2000],
  ["NS", "ns-senior-property-rebate", 365],
] as const)
  test(`2025 household integration: ${code}`, () => {
    const p = year.provinces.find(p => p.code === code);
    assert.ok(p);
    const h: Household = {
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
      // Municipal NL/NT and NS's ordered default-city calculation retain the reference-city bill.
      propertyTaxBills: ["NL", "NT", "NS"].includes(code) ? undefined : { [code]: 4000 },
      propertyReliefFacts: {
        MB: { schoolTax: 2000 },
        QC: { qcOwnershipYears: 15, qcPotentialGrant: 500, qcPrecedingRollGrant: 120 },
      },
    };
    const result = household(year, p, h);
    const line = result.breakdown.propertyRelief?.lines.find(l => l.program === program);
    assert.equal(line?.entitled, expected);
    assert.equal(result.credits.filter(([n, v]) => n === line?.name && v === expected).length, 1);
    assert.equal(new Set(result.credits.map(([n]) => n)).size, result.credits.length);
    assert.equal(household(year, p, { ...h, useCredits: false }).breakdown.propertyRelief, undefined);
  });
