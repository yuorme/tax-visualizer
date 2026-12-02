import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateJob } from "../../../src/canada/calculation-jobs.ts";
import { canadianResults } from "../../../src/canada/results.ts";
import { loadYear } from "../../../src/data/load.ts";
import { type Scenario, toHousehold } from "../../golden/adapter.ts";
import { SCENARIOS } from "../../golden/scenarios.mjs";

const household = (id: number) => toHousehold(SCENARIOS.find(s => s.id === id) as unknown as Scenario);
const year = loadYear(2026);
function round4(amount: number | null) {
  assert.ok(amount !== null);
  return Math.round(amount * 1e4) / 1e4;
}

test("the adapter carries native amounts, separate wages and signed credits through the province job", () => {
  const baseline = JSON.parse(readFileSync(new URL("../../golden/2026.json", import.meta.url), "utf8"));
  // Low-income family, two wage earners, and a household with both wages and investment income.
  for (const [id, wages] of [
    [4, 28000],
    [9, 120000],
    [21, 150000],
  ]) {
    const hh = household(id);
    const expected = baseline.scenarios.find((s: { id: number }) => s.id === id).results;
    const answer = calculateJob({ kind: "provinces", year, household: hh });
    assert.equal(answer.kind, "provinces");
    assert.deepEqual(
      answer.results.map(row => row.summary.jurisdiction),
      year.provinces.map(p => p.code),
    );
    for (const { summary } of answer.results) {
      const locked = expected[summary.jurisdiction];
      assert.equal(summary.country, "CA");
      assert.equal(summary.currency, "CAD");
      assert.equal(summary.year, 2026);
      assert.equal(summary.grossWages, wages);
      assert.equal(round4(summary.income), locked.cash);
      assert.equal(round4(summary.grossTax), locked.gross);
      assert.equal(round4(summary.netTax), locked.total);
      assert.equal(round4(summary.effectiveRate), locked.avg);
      assert.equal(round4(summary.afterTax), round4(locked.cash - locked.total));
      for (const key of ["fed", "prov", "payroll", "wh", "sales", "property"] as const)
        assert.equal(round4(summary.ledger[key].amount), locked[key]);
      assert.equal(round4(summary.ledger.benefits.amount), 0 - locked.benefits);
      const signedSum = Object.values(summary.ledger).reduce((sum, entry) => sum + (entry.amount ?? 0), 0);
      assert.ok(Math.abs(signedSum - summary.netTax) < 1e-8);
    }
  }
});

test("an entered bill or rate of zero affects only its province", () => {
  const hh = { ...household(24), propertyRates: undefined };
  const defaults = canadianResults(year, hh);
  for (const [override, coverage] of [
    [{ propertyTaxBills: { ON: 0 } }, "calculated"],
    [{ propertyRates: { ON: 0 } }, "estimated"],
  ] as const) {
    const entered = canadianResults(year, { ...hh, ...override });
    for (const [index, { summary }] of entered.entries()) {
      const before = defaults[index].summary;
      if (summary.jurisdiction !== "ON") assert.deepEqual(summary, before);
      else {
        assert.ok((before.ledger.property.amount ?? 0) > 0);
        assert.equal(before.ledger.property.origin, "Default");
        assert.deepEqual(summary.ledger.property, { amount: 0, coverage, origin: "User-entered" });
      }
    }
  }
});

test("benefits coverage is missing for an unmodelled GIS supplement or incomplete property relief", () => {
  const hh = household(1);
  const gis = canadianResults(year, {
    ...hh,
    people: [{ ...hh.people[0], age: 70, birthMonth: 6, oas: true, gis: true }],
    useCredits: false,
  });
  for (const code of ["YT", "PE"])
    assert.equal(gis.find(row => row.p.code === code)?.summary.ledger.benefits.coverage, "missing", code);
  assert.equal(gis.find(row => row.p.code === "BC")?.summary.ledger.benefits.coverage, "estimated");

  // A net Yukon bill omits the grant already applied, so the remaining relief is unknown.
  const owner = canadianResults(year, { ...hh, propertyTaxBills: { YT: 2550 }, propertyBillBasis: { YT: "net" } });
  assert.equal(owner.find(row => row.p.code === "YT")?.summary.ledger.benefits.coverage, "missing");
});

test("a renter with no property bill has an inapplicable property line", () => {
  const renter = { ...household(0), homeValue: 0, rent: 1200 };
  for (const { summary } of canadianResults(year, renter))
    assert.deepEqual(summary.ledger.property, { amount: 0, coverage: "inapplicable", origin: "Default" });
});

test("adding other income to a pensioner's wages increases cash income and preserves gross wages", () => {
  const hh = household(1);
  const pensioner = { ...hh.people[0], age: 70, birthMonth: 6, ord: 4000, cppQpp: 10000 };
  for (const oth of [0, 6000]) {
    for (const { summary } of canadianResults(year, { ...hh, people: [{ ...pensioner, oth }] })) {
      assert.equal(summary.grossWages, 4000);
      assert.equal(summary.income, 14000 + oth);
    }
  }
});

test("missing fuel coverage, calculated zero fuel and an inapplicable carbon charge remain distinguishable", () => {
  const hh = { ...household(0), driving: { km: 0, lPer100km: 9 } };
  const present = canadianResults(year, hh)[0].summary.ledger;
  assert.equal(present.fuel.amount, 0);
  assert.equal(present.fuel.coverage, "estimated");
  assert.deepEqual(present.carbon, { amount: 0, coverage: "inapplicable" });
  const noFuel = { ...year, federal: { ...year.federal, fuelTax: undefined } };
  assert.deepEqual(canadianResults(noFuel, hh)[0].summary.ledger.fuel, { amount: null, coverage: "missing" });
  const historical = canadianResults(loadYear(2024), hh).find(row => row.p.code === "ON")?.summary;
  assert.ok(historical);
  assert.equal(historical.year, 2024);
  assert.equal(historical.ledger.carbon.coverage, "estimated");
  assert.ok((historical.ledger.carbon.amount ?? 0) > 0, "heating still applies with zero distance");
});
