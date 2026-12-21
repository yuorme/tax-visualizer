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
