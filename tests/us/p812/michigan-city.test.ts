import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./mi-city-golden.json" with { type: "json" };

const mi = year.jurisdictions.find(column => column.jurisdiction === "US-MI");
assert.ok(mi);
const data = { ...year, jurisdictions: [mi] };

function city(scenario: ReturnType<typeof household>) {
  const [bar] = calculateHousehold(scenario, data).results;
  const line = bar.tax.lines.find(line => line.id === "city-income");
  assert.ok(line?.amount != null);
  return line.amount;
}

test("Michigan age, blindness and claimable-filer allowances follow the city schedule", () => {
  const scenario = household("US-MI", { wages: [24000], adultAge: 65 });
  const worker = scenario.filingUnit.adults[0];
  worker.legallyBlind = true;
  assert.equal(city(scenario), golden.wageProbes.seniorAndBlind);
  worker.age = 40;
  worker.legallyBlind = false;
  worker.claimableAsDependent = true;
  assert.equal(city(scenario), golden.wageProbes.claimableFiler);
});

for (const tenure of ["owner", "renter"] as const) {
  test(`Michigan ${tenure} city returns use the covered pay and exemptions on the return`, () => {
    const scenario = household("US-MI", {
      tenure,
      wages: [24000],
      status: "head-of-household",
      dependents: [child(3), child(8)],
    });
    const worker = scenario.filingUnit.adults[0];
    worker.annualHealthPremium = 5000;
    worker.traditional401kAnnual = 3000;
    worker.roth401kAnnual = 1000;
    const expected = golden.wageProbes;
    assert.equal(city(scenario), expected.section125AndTraditional);
    worker.healthPremiumTreatment = "after-tax";
    assert.equal(city(scenario), expected.afterTaxAndTraditional);
    worker.healthPremiumTreatment = "section125";
    scenario.filingUnit.dependents = [];
    scenario.filingUnit.filingStatus = "single";
    assert.equal(city(scenario), expected.noDependents);
    assert.equal(city(household("US-MI", { tenure, wages: [16549.5] })), expected.wageLineHalf);
    assert.equal(city(household("US-MI", { tenure, wages: [599] })), expected.zeroFloor);
  });
}

test("Michigan city ledger metadata exposes the priced $36.46 EITC head-of-household basis, not the $59.15 benchmark", () => {
  const scenario = household("US-MI", {
    tenure: "owner",
    wages: [24000],
    adultAge: 29,
    status: "head-of-household",
    dependents: [child(3), child(6)],
  });
  delete scenario.filingUnit.adults[0].annualHealthPremium;
  const [bar] = calculateHousehold(scenario, data).results;
  const miCity = bar.inputs.miCityTax;
  assert.ok(miCity && miCity.tax.status === "available" && miCity.effectivePercentOfGross !== undefined);
  assert.equal(miCity.tax.value.toFixed(2), "36.46");
  assert.equal(((miCity.effectivePercentOfGross / 100) * 24000).toFixed(2), "36.46");
  assert.equal(bar.inputs.cityEffectivePercentOfGross.status, "available");
  assert.equal(((bar.inputs.cityEffectivePercentOfGross.value / 100) * 24000).toFixed(2), "59.15");
  assert.match(miCity.evidence.derivation ?? "", /resident schedules/i);
  assert.doesNotMatch(miCity.evidence.derivation ?? "", /75000/);

  // Explicit wage-only override restores the user-entered percentage path.
  assert.ok(scenario.homeOverrides);
  scenario.homeOverrides.cityEffectivePercentOfGross = 1;
  const [overridden] = calculateHousehold(scenario, data).results;
  assert.equal(overridden.inputs.miCityTax, undefined);

  // Mixed retirement income or zero wages omits a gross-wage percentage.
  delete scenario.homeOverrides.cityEffectivePercentOfGross;
  const retired = household("US-MI", { wages: [0], adultAge: 50 });
  retired.filingUnit.adults[0].annualQualifyingPension = 75000;
  retired.filingUnit.adults[0].miCityQualifiedPension = true;
  const [retiredBar] = calculateHousehold(retired, data).results;
  assert.ok(retiredBar.inputs.miCityTax && retiredBar.inputs.miCityTax.effectivePercentOfGross === undefined);
});
