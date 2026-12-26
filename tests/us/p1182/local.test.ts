import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { workerLevyTax, workerOccupationalTax } from "../../../src/us/engine/defaults/worker-occupational.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { child, household, near, year } from "../p414-south-central/production.ts";
import known from "../p1213/golden.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

const ky = year.jurisdictions.find(j => j.jurisdiction === "US-KY");
assert.ok(ky);
const data = { ...year, jurisdictions: [ky] };
const joint = "married-filing-jointly";
const assumption =
  "We estimate local wage taxes from each worker’s pay and age, weighted by where residents live. Some worker limits and city credits are unverified.";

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
      assert.equal(line.householdLocal, true);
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
    "ky-county-081": [26181, (181 * 250 + 184 * 200) / 365, (181 * 25000 + 184 * 20000) / 365],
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

// Give the selected area all the weight without changing any of its levy schedules.
function inArea(id: string, wage = 10000, age = 40, januaryFirstBirthday = false) {
  assert.ok(ky);
  const local = ky.localIncome;
  assert.ok(local.status === "available" && local.population);
  const area = local.population.areas.find(a => a.id === `ky-county-${id}`);
  assert.ok(area && area.residents.status === "available" && area.residents.value > 0);
  const population = { areas: [area], stateTotal: area.residents };
  const column = { ...ky, localIncome: { ...local, population } };
  const adults = household("US-KY", { wages: [wage] }).filingUnit.adults;
  Object.assign(adults[0], { age, januaryFirstBirthday });
  return (component: "county" | "city") => {
    const rate = local[component === "county" ? "countyEffectivePercentOfGross" : "cityEffectivePercentOfGross"];
    assert.equal(rate.status, "available");
    const amount = workerOccupationalTax(column, adults, { ...rate, origin: "Default" }, component);
    assert.equal(amount?.status, "available");
    return amount.value;
  };
}

test("KY excludes only covered areas, preserves their city fees and retains other county wages", () => {
  for (const place of [
    "019-place-02368",
    "019-place-13420",
    "073-place-28900",
    "083-place-50898",
    "101-place-35866",
    "107-place-20224",
    "107-place-23230",
    "107-place-49368",
    "107-place-56910",
    "125-place-17362",
    "195-place-16110",
    "195-place-24382",
    "195-place-60852",
    "211-place-70050",
    "235-place-17362",
  ]) {
    const fee = inArea(place);
    assert.equal(fee("county"), 0, place);
    assert.ok(fee("city") >= 100, place);
    const county = place.slice(0, 3);
    assert.equal(inArea(`${county}-remainder`)("county"), county === "107" ? 50 : 100, place);
  }
  const smithsGrove = inArea("227-place-71454-school");
  assert.equal(smithsGrove("county"), 50); // Warren school charge survives.
  assert.equal(smithsGrove("city"), 100);
  const whitesville = inArea("059-place-82830");
  assert.equal(whitesville("county"), 0);
  assert.equal(whitesville("city"), 115);
  assert.equal(inArea("101-place-17686")("county"), 100);
  assert.equal(inArea("083-place-83856")("county"), 100);
  assert.equal(inArea("211-place-70752")("county"), 100);
  assert.equal(inArea("107-remainder", 2499)("county"), 0);
  assert.equal(inArea("107-remainder", 2500)("county"), 12.5);
  assert.equal(inArea("107-remainder", 600000)("county"), 2500);
});

test("KY Grant rate falls on July 1 even in Dry Ridge", () => {
  const local = ky.localIncome;
  assert.ok(local.status === "available" && local.workerOccupationalSchedules);
  const [tier] = local.workerOccupationalSchedules.levies["ky-county-081"].tiers;
  assert.deepEqual(tier.rateChange, { from: "2026-07-01", rateFraction: 0.02 });
  for (const area of ["081-remainder", "081-place-22582"]) {
    near(inArea(area, 36500)("county"), 181 * 2.5 + 184 * 2, area);
  }
});

test("KY Montgomery credits the actual city fee after the two age tests", () => {
  for (const [age, january, county, city] of [
    [64, true, 0, 300],
    [65, false, 200, 100],
    [65, true, 0, 100],
    [66, false, 0, 100],
  ] as const) {
    const camargo = inArea("173-place-12052", 15000, age, january);
    assert.equal(camargo("county"), county);
    assert.equal(camargo("city"), city);
    assert.equal(inArea("173-place-40240", 15000, age, january)("county"), 0);
    assert.equal(inArea("173-place-54084", 15000, age, january)("county"), county + city);
  }
});

test("KY Somerset uses the lower rate on wages left after Pulaski age relief", () => {
  for (const age of [64, 65]) {
    const fee = inArea("199-place-71688", 10000, age);
    assert.equal(fee("county"), age === 65 ? 64 : 80);
    assert.equal(fee("city"), 120);
    assert.equal(inArea("199-remainder", 10000, age)("county"), age === 65 ? 80 : 100);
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
      const c = county === undefined ? 3234.505531425 : 3000 * county;
      const t = city === undefined ? 1388.861207869 : 3000 * city;
      near(amount("county-income"), c, "county");
      near(amount("city-income"), t, "city");
      for (const [id, rate] of [
        ["county-income", county],
        ["city-income", city],
      ] as const) {
        const bill: TaxLine | undefined = tax.lines.find(l => l.id === id);
        assert.ok(bill && bill.amount !== undefined);
        assert.equal(bill.householdLocal, rate === undefined ? true : undefined);
        assert.equal(bill.assumption, rate === undefined ? assumption : undefined);
      }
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
      // Two workers below the Social Security ceiling. Joint wages trigger Additional Medicare Tax.
      assert.equal(tax.lines.find(l => l.id === "federal-additional-medicare")?.amount, 50000 * 0.009);
      near(tax.knownTaxSubtotal, 23400 + known.KY.county + known.KY.city, "known default bills");
      for (const id of ["county-income", "city-income"]) {
        const bill: TaxLine | undefined = tax.lines.find(l => l.id === id);
        assert.equal(bill?.status, "estimated");
        assert.equal(bill?.householdLocal, true);
        assert.equal(bill?.independentOfReturn, true);
        near(bill?.amount, id === "county-income" ? known.KY.county : known.KY.city, id);
      }
      s.homeOverrides = { home: "US-KY", year: 2026, cityEffectivePercentOfGross: 1 };
      const mixed = price(s).tax;
      assert.equal(mixed.status, "incomplete");
      near(mixed.knownTaxSubtotal, 26400 + known.KY.county, "known county and entered city");
      assert.equal(mixed.lines.find(l => l.id === "city-income")?.amount, 3000);
    } else {
      assert.equal(tax.status, "complete");
      near(tax.netYearlyTax, Math.max(...totals), "ordinary pension");
    }
  }
});
