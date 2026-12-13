import assert from "node:assert/strict";
import test from "node:test";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { complete, household, near, year } from "../p414-midwest/production.ts";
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

test("ND destination edits preserve a spouse's saved fractional pension and classify only the selected recipient", () => {
  const saved = household("US-TX", { wages: [100000, 80000], status: "married-filing-jointly" });
  Object.assign(saved.filingUnit.adults[0], {
    annualQualifyingPension: 100.35,
    ndPensionExclusions: { railroad: 100.15, military: 0.2 },
  });
  saved.filingUnit.adults[1].annualQualifyingPension = 12000;
  const scenario = wholeDollarScenario(saved);
  const view = viewSchema.parse({ topic: "Retirement", destination: "US-ND" });
  const edit = (field: string, value: string) =>
    applyTopicPending("Retirement", scenario, view, new Map([[field, value]]));
  const fields = fieldsFor("Retirement", scenario, view);
  assert.equal(fields.find(f => f.id === "annualQualifyingPension-1")?.entry, "100.35");
  assert.equal(fields.find(f => f.id === "ndPension-railroad-1")?.entry, "100.15");
  assert.equal(fields.find(f => f.id === "ndPensionExclusions-2")?.effective, "Unclassified");
  edit("ndPension-peaceOfficer-2", "12000");
  assert.deepEqual(scenario.filingUnit.adults[1].ndPensionExclusions, { peaceOfficer: 12000 });
  edit("ndPensionExclusions-2", "none");
  assert.deepEqual(scenario.filingUnit.adults[1].ndPensionExclusions, {});
  edit("annualQualifyingPension-2", "");
  assert.equal(scenario.filingUnit.adults[1].ndPensionExclusions, undefined);
  assert.deepEqual(scenario.filingUnit.adults[0], saved.filingUnit.adults[0]);
});

test("erasing a rejected exclusion preserves a confirmed ordinary pension", () => {
  const scenario = profileScenario(profile, "renter", "US-ND");
  const view = viewSchema.parse({ topic: "Retirement" });
  const edit = (field: string, value: string) => {
    const draft = structuredClone(scenario);
    applyTopicPending("Retirement", draft, view, new Map([[field, value]]));
    Object.assign(scenario, draft);
  };
  edit("ndPensionExclusions-1", "none");
  assert.throws(() => edit("ndPension-military-1", "20001"), /cannot exceed/);
  edit("ndPension-military-1", "");
  assert.deepEqual(scenario.filingUnit.adults[0].ndPensionExclusions, {});
  assert.equal(complete(scenario, nd).tax("state-income"), 979);
});

test("correcting a pension commits an eligible amount entered after reselecting the saved classification", () => {
  const scenario = profileScenario(profile, "renter", "US-ND");
  const view = viewSchema.parse({ topic: "Retirement" });
  const pending = new Map<string, string>();
  const edit = (field: string, value: string) => {
    pending.set(field, value);
    const draft = structuredClone(scenario);
    applyTopicPending("Retirement", draft, view, pending);
    Object.assign(scenario, draft);
    pending.clear();
  };
  edit("ndPension-railroad-1", "10000");
  assert.throws(() => edit("annualQualifyingPension-1", "-1"));
  assert.throws(() => edit("ndPensionExclusions-1", "none"));
  assert.throws(() => edit("ndPensionExclusions-1", "amounts"));
  assert.throws(() => edit("ndPension-military-1", "10000"));
  edit("annualQualifyingPension-1", "20000");
  assert.deepEqual(scenario.filingUnit.adults[0].ndPensionExclusions, { railroad: 10000, military: 10000 });
  assert.equal(complete(scenario, nd).tax("state-income"), 589);
});
