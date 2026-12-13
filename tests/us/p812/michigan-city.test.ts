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
