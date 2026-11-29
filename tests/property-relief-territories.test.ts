import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { scaleHousehold } from "../src/engine/history.ts";
import { blank, compute, type Household, type Person, propertyReliefOf } from "../src/engine/index.ts";
import type { TerritorialPropertyReliefFacts } from "../src/engine/property-relief.ts";

const year = loadYear(2026);
const province = (code: string) => {
  const p = year.provinces.find(p => p.code === code);
  assert.ok(p);
  return p;
};
const Y = "yukon-home-owners-grant";
const N = "nwt-yellowknife-senior-property-relief";
interface Case {
  id: string;
  province: string;
  calc: string;
  input: {
    levy?: number;
    people?: Partial<Person>[];
    homeValue?: number;
    supplied?: boolean;
    rateOverride?: boolean;
    income?: number;
    basis?: "gross" | "net";
    applied?: Record<string, number>;
    facts?: TerritorialPropertyReliefFacts;
  };
  expect: number | "incomplete" | "city-bill-required" | "not-modelled";
}
const fixture: { cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/property-relief-territories.json", import.meta.url), "utf8"),
);
const evaluate = (code: string, h: Case["input"] = {}) => {
  const rules = province(code).propertyRelief;
  assert.ok(rules);
  const people = (h.people ?? [{ age: 65 }]).map(x => ({ ...blank(0), ...x }));
  return propertyReliefOf(rules, {
    bill: {
      amount: h.levy ?? 3000,
      supplied: h.supplied ?? false,
      defaultCity: !h.supplied && !h.rateOverride,
      basis: h.basis ?? "gross",
      applied: h.applied ?? {},
    },
    people,
    couple: people.length > 1,
    kids: 0,
    famNet: h.income ?? 30000,
    provincialFamNet: h.income ?? 30000,
    federalNets: [h.income ?? 30000],
    homeValue: h.homeValue ?? 300000,
    rent: h.homeValue === 0 && !h.supplied ? 12000 : 0,
    existingCredits: {},
    facts: h.facts,
  });
};
for (const c of fixture.cases)
  test(`territorial relief golden: ${c.id}`, () => {
    const result = evaluate(c.province, c.input);
    const line = result.lines[0];
    assert.ok(line);
    if (typeof c.expect === "number") {
      assert.equal(line.status, "modelled", `${c.calc}: ${line.reason}`);
      assert.equal(line.entitled, c.expect, c.calc);
      assert.equal(line.remaining, Math.max(0, c.expect - (c.input.applied?.[line.program] ?? 0)), c.calc);
    } else {
      assert.deepEqual([line.status, line.entitled, line.remaining], [c.expect, null, null], c.calc);
      if (c.expect === "not-modelled") {
        assert.equal(result.complete, false);
        assert.match(line.reason ?? "", /Iqaluit.*general-area/);
        assert.match(line.reason ?? "", /neither current award percentage nor cap/);
      }
    }
  });

test("territorial programs are declared in 2026, with one combined id for each modelled grant", () => {
  assert.deepEqual(
    province("YT").propertyRelief?.map(r => [r.program, r.scope]),
    [[Y, "provincial"]],
  );
  assert.deepEqual(
    province("NT").propertyRelief?.map(r => [r.program, r.scope]),
    [[N, "municipal"]],
  );
  assert.deepEqual(
    province("NU").propertyRelief?.map(r => r.program),
    ["property-relief-not-modelled"],
  );
  for (const p of loadYear(2024).provinces)
    assert.equal(!!p.propertyRelief?.length, !["AB", "SK", "NB", "PE"].includes(p.code), `2024 ${p.code}`);
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
});

const hh = (age = 65): Household => ({
  people: [{ ...blank(30000), age, birthMonth: 6 }],
  active: 0,
  adults: 1,
  spouse: true,
  kids: 0,
  under6: 0,
  useBpa: true,
  useCredits: true,
  whRate: 0,
  homeValue: 300000,
  rent: 0,
  monthlySpending: 0,
});

test("Yukon gross, ordinary-net and fully-net custom bills reach identical household burdens", () => {
  const h = hh();
  const computeBill = (bill: number, applied?: number) =>
    compute(year, province("YT"), {
      ...h,
      homeValue: 0, // a supplied bill alone still establishes ownership
      propertyTaxBills: { YT: bill },
      ...(applied === undefined
        ? {}
        : {
            propertyBillBasis: { YT: "net" as const },
            propertyReliefApplied: { YT: { [Y]: applied } },
          }),
    });
  const gross = computeBill(3000);
  const ordinary = computeBill(2550, 450);
  const full = computeBill(2500, 500);
  assert.equal(gross.total, ordinary.total);
  assert.equal(full.total, gross.total);
  assert.equal(ordinary.breakdown.propertyRelief?.credited, 50);
  assert.equal(full.breakdown.propertyRelief?.credited, 0);
  assert.equal(gross.total, computeBill(3000, 0).total);
  assert.equal(computeBill(2550).total, gross.total - 450, "an old bill retains its gross meaning");
});

test("plausible wrong readings fail: no senior floor, no OAS condition, one territorial match", () => {
  const senior = evaluate("YT", { levy: 100, people: [{ age: 65, oas: false }] });
  assert.equal(senior.lines[0].entitled, 75);
  assert.notEqual(senior.lines[0].entitled, Math.max(0, 100 - 100), "ordinary floor cannot survive the override");
  assert.equal(evaluate("YT", { levy: 150, people: [{ age: 64 }] }).lines[0].entitled, 50);
  assert.equal(evaluate("NT").lines[0].entitled, 2000);
  assert.notEqual(evaluate("NT").lines[0].entitled, 1000, "territorial payment is required");
  assert.notEqual(evaluate("NT").lines[0].entitled, 3000, "no extra full territorial exemption");
});

test("Yellowknife combined relief is once, gated on custom bills and rate overrides", () => {
  const h = hh();
  const defaultBill = compute(year, province("NT"), h);
  const custom = compute(year, province("NT"), { ...h, propertyTaxBills: { NT: 3000 } });
  const net = compute(year, province("NT"), {
    ...h,
    propertyTaxBills: { NT: 1000 },
    propertyBillBasis: { NT: "net" },
    propertyReliefApplied: { NT: { [N]: 2000 } },
  });
  assert.equal(custom.total - defaultBill.total, 2000);
  assert.ok(Math.abs(net.total - defaultBill.total) < 1e-8);
  assert.equal(net.breakdown.propertyRelief?.grossLevy, 3000);
  assert.equal(net.breakdown.propertyRelief?.lines[0].status, "city-bill-required");
  assert.equal(
    compute(year, province("NT"), { ...h, propertyRates: { NT: 0.01 } }).breakdown.propertyRelief?.lines[0].status,
    "city-bill-required",
  );
});

test("territorial facts survive history copying and relief follows the credits switch", () => {
  const facts: TerritorialPropertyReliefFacts = {
    yukonResidence: "days",
    yukonResidenceDays: 184,
    yukonTaxStatus: "deferred",
    yukonSurvivor: true,
    yukonDeceasedReceivedSeniorGrant: true,
    yukonRemarried: false,
    nwtOwnership: "eligible",
  };
  const h = { ...hh(60), propertyReliefFacts: { YT: facts } };
  assert.deepEqual(scaleHousehold(h, 0.5).propertyReliefFacts?.YT, facts);
  assert.equal(compute(year, province("YT"), h).breakdown.propertyRelief?.credited, 500);
  for (const code of ["YT", "NT", "NU"])
    assert.equal(compute(year, province(code), { ...hh(), useCredits: false }).breakdown.propertyRelief, undefined);
});
