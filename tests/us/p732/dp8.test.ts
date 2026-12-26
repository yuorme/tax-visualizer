import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { type Fields, number, rows } from "../../../src/us/engine/federal/parameters.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { column, near, stateResult } from "../p414-northeast/production.ts";

const reference = parse(readFileSync(new URL("../../../data/us/2026/local/nh/dp8.yaml", import.meta.url), "utf8"));
const town = reference.manchester[2026];
const profiles = loadProfiles(2026).profiles;

test("NH DP-8 Tables 1–3 distinguish warrant rates, local rates and assessment ratios", () => {
  const credits = column("US-NH").housingCredits;
  assert.ok(credits.status === "available");
  const rule = credits.programs.find(p => p.id === reference.program);
  assert.ok(rule);
  const cap = number(rule.params, "homestead-equalized-value-cap", "USD");
  assert.equal(cap, reference.equalizedCap);
  for (const [key, table] of [
    ["single", reference.single],
    ["joint-head", reference.jointHead],
  ] as const) {
    assert.equal(number(rule.params, `${key}-income-cap`, "USD/year"), table.cap);
    const bands: Fields[] = rows(rule.params[`${key}-bands`], key).filter(b => number(b, "rate", "percent") > 0);
    assert.deepEqual(
      bands.map(b => number(b, "from", "USD/year")),
      table.from,
    );
    assert.deepEqual(
      bands.map(b => number(b, "rate", "percent") / 100),
      reference.factors,
    );
  }
  const prior = reference.manchester[2025];
  assert.equal(prior.localCap, 142340);
  assert.equal(prior.localCap / cap, prior.impliedRatio.value);
  assert.equal(prior.stateEducationTaxPerThousand, 1.51);
  assert.deepEqual([reference.warrants[2025].perThousand, reference.warrants[2026].perThousand], [1.12, 1.03]);
  assert.equal(town.equalizationRatio.value, town.medianSalesRatioPercent / 100);
  assert.equal(town.stateEducationTaxPerThousand, 0.99);
});

// Independent line 17 amounts from p732.md. Change only the qualifying share for each pair.
for (const [id, agi, low, full] of [
  ["single-eitc", 13328, 48.22, 215.62],
  ["hoh-eitc-two-children", 16529, 48.22, 215.62],
  ["hoh-child-care", 34529, 28.93, 129.37],
  ["mfj-eitc-two-children", 20529, 48.22, 215.62],
] as const) {
  test(`NH ${id} signed annual total depends materially on the missing DP-8 share (#732)`, () => {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    const total = (share: number, expected: number) => {
      const scenario = profileScenario(profile, "owner", "US-NH");
      scenario.homeOverrides = {
        ...scenario.homeOverrides,
        home: scenario.home,
        year: scenario.year,
        nhHomesteadRelief: {
          assessedValueAfterExemptions: town.assessedValueAfterExemptions.value,
          qualifyingHomesteadPercent: share,
          equalizationRatio: town.equalizationRatio.value,
          stateEducationTaxPerThousand: town.stateEducationTaxPerThousand,
        },
      };
      const result = stateResult(scenario);
      assert.equal(result.income.federal.adjustedGrossIncome, agi);
      assert.equal(result.credit(reference.program), expected);
      const tax = result.bar.tax.netYearlyTax;
      assert.ok(tax !== null);
      return tax;
    };
    const shares = town.qualifyingHomesteadPercent;
    near(total(shares.low, low) - total(shares.full, full), full - low, id);
    assert.ok(full - low > 2 * 15);
  });
}

// Parse the four side-by-side A/B/C groups independently of the local YAML.
function table(year: number) {
  const source = readFileSync(
    new URL(`../../../docs/verification/2026/sources/p732-nh-table-${year}.txt`, import.meta.url),
    "utf8",
  );
  const entries = new Map<string, { rate: number; cap: number; cents: number }>();
  for (const row of source.split("\n")) {
    const cells = row.split(" | ");
    if (cells.length !== 12) continue;
    for (let i = 0; i < cells.length; i += 3) {
      const name = cells[i].toUpperCase().replace("FRANCETOWN", "FRANCESTOWN");
      const cap = Number(cells[i + 2].replace(",", ""));
      const rateCents = Number(cells[i + 1].replace(".", ""));
      entries.set(name, { rate: rateCents / 100, cap, cents: Math.round((cap * rateCents) / 1000) });
    }
  }
  assert.equal(entries.size, 260);
  return entries;
}

test("NH DP-8 options match incorporated Table 3 entries within $15 year over year (#732)", () => {
  const previous = table(2024);
  const current = table(2025);
  // NH's List of Unincorporated Places, using Table 3 abbreviations.
  for (const name of [
    "ATKINSON & GILMANTON",
    "BEAN'S GRANT",
    "BEAN'S PURCHASE",
    "CAMBRIDGE",
    "CHANDLER'S PURCHASE",
    "CRAWFORD'S PURCHASE",
    "CUTT'S GRANT",
    "DIX GRANT",
    "DIXVILLE",
    "ERVING'S GRANT",
    "GREEN'S GRANT",
    "HADLEY'S PURCHASE",
    "HALE'S LOCATION",
    "KILKENNY",
    "LIVERMORE",
    "LOW & BURBANK GR",
    "MARTIN'S LOCATION",
    "MILLSFIELD",
    "ODELL",
    "PINKHAM'S GRANT",
    "SARGENT'S PURCHASE",
    "SECOND COLLEGE GRANT",
    "SUCCESS",
    "THOM & MES PURCHASE",
    "WENTWORTH LOCATION",
  ])
    assert.ok(current.delete(name), name);
  assert.equal(current.size, 235);
  const archive = (name: string) =>
    readFileSync(new URL(`../../../docs/verification/2026/sources/p732-nh-${name}.txt`, import.meta.url), "utf8");
  const rates = new Map<string, number>();
  for (const row of archive("rates-2026").split("\n")) {
    const cells = row.split(" | ");
    if (cells[1] === "2026" && cells.length === 7) rates.set(cells[0].toUpperCase(), Number(cells[6].slice(1)));
  }
  assert.equal(rates.size, 139);
  const districts = archive("concord")
    .split("\n")
    .filter(row => row.startsWith("2026 |"))
    .map(row => Number(row.split(" | ")[4]));
  assert.deepEqual(districts, [1.09, 1.03]);
  rates.set("CONCORD (CONCSCHDIST)", districts[0]);
  rates.set("CONCORD (MERRVLYSCHDIST)", districts[1]);
  const expected = [];
  for (const [name, { rate, cap, cents }] of current) {
    const prior = previous.get(name);
    assert.ok(prior, name);
    if (Math.abs(prior.cents - cents) > 1500) continue;
    const label = name
      .toLowerCase()
      .replace(/\b[a-z]/g, c => c.toUpperCase())
      .replace("Concschdist", "ConcSchDist")
      .replace("Merrvlyschdist", "MerrVlySchDist");
    // Manchester has a 2026 city rate and a post-revaluation ratio, checked separately above.
    const city = name === "MANCHESTER";
    expected.push({
      label,
      id: city
        ? "manchester"
        : `nh-${name
            .toLowerCase()
            .replace(/[^a-z]+/g, "-")
            .replace(/-$/, "")}`,
      stateEducationTaxPerThousand: rates.get(name) ?? rate,
      equalizationRatio: city ? 0.99 : cap / 220000,
      estimated: true,
    });
  }
  assert.equal(expected.length, 110);
  assert.deepEqual(
    column("US-NH").nhDp8Towns,
    expected.sort((a, b) => a.label.localeCompare(b.label)),
  );
});

// Line 17 arithmetic and extrema in p732-towns.md. Full qualifying share and income factor.
for (const [townId, assessment, expected] of [
  ["nh-sugar-hill", 300000, 246.1],
  ["nh-windsor", 300000, 106.78],
  ["nh-alton", 100000, 186],
  ["nh-orange", 100000, 82],
  ["nh-concord-concschdist", 200000, 147.48],
  ["nh-concord-merrvlyschdist", 200000, 139.36],
  ["nh-charlestown", 300000, 121.53],
  ["nh-lempster", 300000, 222.79],
] as const) {
  test(`NH DP-8 ${townId} at $${assessment}`, () => {
    const profile = profiles.find(p => p.id === "single-eitc");
    assert.ok(profile);
    const scenario = profileScenario(profile, "owner", "US-NH");
    scenario.nhHomesteadRelief = {
      town: townId,
      assessedValueAfterExemptions: assessment,
      qualifyingHomesteadPercent: 100,
    };
    assert.equal(stateResult(scenario).credit("nh-low-moderate-property-relief"), expected);
  });
}
