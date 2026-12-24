import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { workerLevyTax } from "../../../src/us/engine/defaults/worker-occupational.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { child, household, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const ky = year.jurisdictions.find(j => j.jurisdiction === "US-KY");
assert.ok(ky);
const data = { ...year, jurisdictions: [ky] };
const joint = "married-filing-jointly";
const assumption = "We average local wage taxes by where residents live. Some taxes have a limit for each worker.";

// Independent population products and household calculations in p1182-ky.md.
for (const { wages, county, city, children, comparison } of golden) {
  test(`KY ${comparison ? "comparison" : "home"} occupational tax on ${wages.join(" + ")}`, () => {
    const scenario = household(comparison ? "US-TX" : "US-KY", {
      wages,
      status: wages.length === 2 ? joint : "single",
      dependents: children ? [child(2), child(7)] : [],
      overrides: comparison ? { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 } : undefined,
    });
    const result = wageComparison({ scenario, destination: comparison ? "US-KY" : undefined }, year);
    const bar = comparison ? result.destination : result.home;
    assert.equal(bar.status, "available");
    assert.equal(bar.tax.status, "complete");
    for (const [id, value] of [
      ["county-income", county],
      ["city-income", city],
    ] as const) {
      const line: TaxLine | undefined = bar.tax.lines.find(l => l.id === id);
      assert.ok(line && line.amount !== undefined);
      near(line.amount, value, id);
      assert.equal(line.assumption, assumption);
    }
  });
}

test("KY publisher rates and resident counts include only the 15 limited levies", () => {
  const local = ky.localIncome;
  assert.equal(local.status, "available");
  assert.ok(local.workerOccupationalSchedules && local.population);
  const { levies } = local.workerOccupationalSchedules;
  const areas: typeof local.population.areas = local.population.areas;
  // Residents and per-employee fees at $10,000 and $1 million.
  const examples: Record<string, number[]> = {
    "ky-county-015": [145316, 95, 660.95],
    "ky-county-117": [175779, 69.97, 1290.95],
    "ky-county-037": [95441, 105, 1870],
    "ky-city-17848": [41847, 245, 4520.25],
    "ky-city-27982": [34018, 200, 3690],
    "ky-city-55884": [13998, 250, 4612.5],
    "ky-city-00802": [10994, 150, 2767.5],
    "ky-city-36604": [6341, 150, 2767.5],
    "ky-city-83172": [3108, 225, 4151.25],
    "ky-city-16372": [6640, 100, 1845],
    "ky-city-28612": [6240, 99, 1826.55],
    "ky-city-18442": [3301, 115, 2121.75],
    "ky-city-80706": [1757, 100, 1845],
    "ky-city-81930": [895, 100, 500],
    "ky-city-09226": [3003, 0, 666],
  };
  assert.deepEqual(Object.keys(levies).sort(), Object.keys(examples).sort());
  for (const [id, [people, low, high]] of Object.entries(examples)) {
    let residents = 0;
    for (const area of areas) {
      if (!area.levies.some(l => l.id === id)) continue;
      assert.equal(area.residents.status, "available");
      residents += area.residents.value;
    }
    assert.equal(residents, people, id);
    assert.equal(workerLevyTax(10000, levies[id]), low, id);
    assert.equal(workerLevyTax(1000000, levies[id]), high, id);
  }
});

function price(s: UsScenario) {
  return calculateHousehold(s, data).results[0];
}

test("KY overrides replace each component independently and Schedule A counts each payment once", () => {
  for (const county of [undefined, 0, 1]) {
    for (const city of [undefined, 0, 2]) {
      const s = household("US-KY", {
        wages: [300000],
        traditional401k: 5000,
        entries: { annualCharitableGifts: 20000 },
        overrides: { countyEffectivePercentOfGross: county, cityEffectivePercentOfGross: city },
      });
      s.filingUnit.adults[0].annualHealthPremium = 4000;
      const { tax, incomeTax } = price(s);
      assert.equal(tax.status, "complete");
      assert.equal(incomeTax.status, "complete");
      const amount = (id: string) => tax.lines.find(l => l.id === id)?.amount;
      const c = county === undefined ? 3358.467393492 : 3000 * county;
      const t = city === undefined ? 1399.017789982 : 3000 * city;
      near(amount("county-income"), c, "county");
      near(amount("city-income"), t, "city");
      const state = amount("state-income");
      assert.ok(state);
      near(incomeTax.value.federal.allowedSalt, state + c + t, "Schedule A");
    }
  }
});

test("KY combines both blank pension exemptions before applying the $15 annual limit", () => {
  for (const [first, second, spread] of [
    [31310, 31310, 14],
    [31310, 31330, 15],
    [31330, 31330, 16],
  ]) {
    const s = household("US-KY", { status: joint, wages: [150000, 150000] });
    const [a, b] = s.filingUnit.adults;
    a.annualQualifyingPension = first;
    b.annualQualifyingPension = second;
    const totals: number[] = [];
    for (const x of [0, first])
      for (const y of [0, second]) {
        a.kyExemptPension = x;
        b.kyExemptPension = y;
        const { tax } = price(s);
        assert.equal(tax.status, "complete");
        totals.push(tax.netYearlyTax);
      }
    near(Math.max(...totals) - Math.min(...totals), spread, "exemption spread");
    delete a.kyExemptPension;
    assert.equal(price(s).tax.status, "complete");
    delete b.kyExemptPension;
    const { tax } = price(s);
    if (spread > 15) {
      assert.equal(tax.status, "incomplete");
      assert.equal(tax.netYearlyTax, null);
      assert.match(JSON.stringify(tax.gaps), /pension/i);
    } else {
      assert.equal(tax.status, "complete");
      near(tax.netYearlyTax, Math.max(...totals), "ordinary pension");
    }
  }
});
