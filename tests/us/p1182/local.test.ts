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
for (const { wages, county, city, children, comparison, ages, januaryFirst } of golden) {
  test(`KY ${ages ? `ages ${ages} Jan 1 ${januaryFirst ?? false} ` : ""}${comparison ? "comparison" : "home"} occupational tax on ${wages.join(" + ")}`, () => {
    const scenario = household(comparison ? "US-TX" : "US-KY", {
      wages,
      status: wages.length === 2 ? joint : "single",
      dependents: children ? [child(2), child(7)] : [],
      overrides: comparison ? { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 } : undefined,
    });
    if (ages)
      scenario.filingUnit.adults.forEach((adult, i) => {
        adult.age = ages[i];
        adult.januaryFirstBirthday = januaryFirst ?? false;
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

test("KY publisher rates and resident counts match the full per-worker inventory", () => {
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
    "ky-county-179": [49036, 50, 75],
    "ky-county-107": [45127, 50, 2500],
    "ky-county-149": [9064, 100, 750],
    "ky-county-057": [5992, 125, 750],
    "ky-cumberland-school": [5992, 50, 500],
    "ky-county-183": [23934, 125, 10000],
    "ky-county-099": [20117, 80, 8000],
    "ky-county-041": [11141, 150, 15000],
    "ky-city-80490": [5868, 200, 3690],
    "ky-city-78384": [7937, 200, 3690],
    "ky-city-39952": [2054, 150, 2767.5],
    "ky-city-11098": [1389, 200, 750],
    "ky-city-10000": [656, 175, 900],
    "ky-city-81624": [1402, 150, 15000],
    "ky-city-15742": [1177, 100, 400],
    "ky-city-80706": [1757, 175, 17500],
    "ky-city-02674": [1099, 130, 13000],
    "ky-city-02638": [1742, 150, 5000],
    "ky-city-23968": [1713, 150, 2767.5],
    "ky-city-39664": [1396, 0, 2500],
    "ky-county-125": [63746, 100, 10000],
    "ky-county-147": [17124, 150, 15000],
    "ky-county-199": [67384, 100, 10000],
    "ky-county-203": [16148, 150, 15000],
    "ky-county-217": [26763, 100, 10000],
    "ky-city-12160": [11783, 150, 15000],
    "ky-county-049": [37888, 150, 15000],
    "ky-county-067": [329751, 225, 22500],
    "ky-county-173": [28822, 200, 20000],
    "ky-city-12052": [1051, 200, 20000],
    "ky-city-54174": [2455, 100, 10000],
    "ky-county-209": [62262, 100, 10000],
    "ky-city-30700": [40883, 100, 10000],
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
    assert.equal(workerLevyTax({ grossAnnualWages: 10000, age: 40 }, levies[id]), low, id);
    assert.equal(workerLevyTax({ grossAnnualWages: 1000000, age: 40 }, levies[id]), high, id);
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
      const c = county === undefined ? 3333.669982498 : 3000 * county;
      const t = city === undefined ? 1388.861207869 : 3000 * city;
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
