import assert from "node:assert/strict";
import test from "node:test";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, near, year } from "../p414-midwest/production.ts";
import cases from "./nd-pension.json" with { type: "json" };

const nd = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-ND") };
const profile = loadProfiles(2026).profiles.find(p => p.id === "single-senior-working-pension");
assert.ok(profile);

for (const tenure of ["owner", "renter"] as const) {
  const scenario = profileScenario(profile, tenure, "US-ND");
  test(`2026 ND ${tenure} working senior pays tax on the ordinary portion of the pension`, () => {
    const yearlyTotals = new Map<string, number>();
    for (const { name, exclusions, ndTaxable, ndTax } of cases) {
      scenario.filingUnit.adults[0].ndPensionExclusions = exclusions;
      const { bar, income, tax } = complete(scenario, nd);
      const [base] = income.stateReturn.bases;
      assert.equal(base.returnLines.ndFederalTaxableIncome, 120174, name);
      assert.equal(base.returnLines.ndSocialSecurityExclusion, 20400, name);
      assert.equal(base.returnLines.ndRailroadBenefitsExclusion, exclusions.railroad ?? 0, name);
      assert.equal(base.taxableIncome, ndTaxable, name);
      assert.equal(tax("state-income"), ndTax, name);
      assert.ok(bar.tax.netYearlyTax !== null);
      yearlyTotals.set(name, bar.tax.netYearlyTax);
    }
    const ordinary = yearlyTotals.get("ordinary private");
    const military = yearlyTotals.get("military retirement");
    assert.ok(ordinary !== undefined && military !== undefined);
    near(ordinary - military, 390, "annual household tax difference");
  });
}
