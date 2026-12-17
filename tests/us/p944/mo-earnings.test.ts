import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, householdWithoutHousingClaim, near, year } from "../p414-midwest/production.ts";

const mo = { ...year, jurisdictions: year.jurisdictions.filter(d => d.jurisdiction === "US-MO") };
const launch = loadProfiles(2026);
// The two cities each charge 1%. All remaining Missouri residents have zero city tax.
const statewide = (covered: number) => ((covered / 100) * (521220 + 278144)) / 6270541;

for (const [tenure, total] of [
  ["renter", "10346.28"],
  ["owner", "12581.21"],
] as const) {
  test(`MO mfj-two-children ${tenure} excludes both workers' traditional deferrals and the family premium`, () => {
    const profile = launch.profiles.find(p => p.id === "mfj-two-children");
    const edit = launch.editableInputs.edits.find(e => e.id === "traditional-401k");
    assert.ok(profile && edit);
    const base = profileScenario(profile, tenure, "US-MO");
    near(complete(base, mo).tax("city-income"), statewide(92529), "§125 only");
    const edited = editedScenario(base, edit);
    assert.ok(!("invalid" in edited));
    const result = complete(edited, mo);
    near(result.tax("city-income"), statewide(72529), "covered wages");
    assert.equal(result.tax("city-income")?.toFixed(2), "92.46");
    assert.equal(result.bar.tax.netYearlyTax?.toFixed(2), total);
  });
}

test("MO taxes Roth and after-tax premiums, and excludes only accepted traditional contributions", () => {
  const s = householdWithoutHousingClaim("US-MO", { wages: [100000] });
  const adult = s.filingUnit.adults[0];
  assert.equal(complete(s, mo).tax("city-income")?.toFixed(2), "127.48");
  Object.assign(adult, { annualHealthPremium: 7471, healthPremiumTreatment: "after-tax", roth401kAnnual: 6000 });
  near(complete(s, mo).tax("city-income"), statewide(100000), "after-tax payments");
  adult.traditional401kAnnual = 30000;
  near(complete(s, mo).tax("city-income"), statewide(75500), "elective deferral limit");
  adult.grossAnnualWages = 12000;
  assert.equal(complete(s, mo).tax("city-income"), 0);
});

test("missing wage reductions block only the default city base, leaving gross overrides usable", () => {
  const data = structuredClone(mo);
  data.federal.defaults.traditional401kAnnual = { status: "missing", unit: "USD/year", reason: "Unknown deferral" };
  const s = householdWithoutHousingClaim("US-MO", { wages: [100000], overrides: { countyEffectivePercentOfGross: 1 } });
  const lines = () => calculateHousehold(s, data).results[0].tax.lines;
  const initial = lines();
  assert.equal(initial.find(l => l.id === "city-income")?.status, "missing");
  assert.equal(initial.find(l => l.id === "county-income")?.amount, 1000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.cityEffectivePercentOfGross = 1;
  assert.equal(lines().find(l => l.id === "city-income")?.amount, 1000);
});

for (const [override, city] of [
  [undefined, statewide(80000)],
  [1, 1000],
  [0, 0],
] as const) {
  test(`Schedule A and MO-A retain the same city remittance at ${override ?? "default"} percent`, () => {
    const s = householdWithoutHousingClaim("US-MO", {
      wages: [100000],
      tenure: "owner",
      entries: { annualMortgageInterest: 25000 },
      overrides: { annualPropertyBill: 5000 },
    });
    s.filingUnit.adults[0].traditional401kAnnual = 20000;
    assert.ok(s.homeOverrides);
    s.homeOverrides.cityEffectivePercentOfGross = override;
    const { tax, income } = complete(s, mo);
    assert.deepEqual(income.elections, { federal: "itemized-income-tax", state: "itemized" });
    near(tax("city-income"), city, "traditional only or explicit percent of gross");
    near(income.estimatedStateLocalIncomeTaxPaid.value, 1810 + city, "preliminary remittance");
    near(income.federal.deduction, 31810 + city, "Schedule A");
    assert.equal(income.stateReturn.bases[0].deduction, 37650 + Math.round(city));
  });
}
