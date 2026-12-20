import assert from "node:assert/strict";
import test from "node:test";
import type { UsJurisdictionResult } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, near, year } from "../p414-midwest/production.ts";

test("AL uses Tuskegee's published 3% in its 2026 statewide city default (#999)", () => {
  const alabama = year.jurisdictions.find(data => data.jurisdiction === "US-AL");
  assert.ok(alabama);
  const local = alabama.localIncome;
  assert.equal(local.status, "available");
  const tuskegee = local.population?.areas.find(area => area.id === "al-county-087-place-77304");
  assert.ok(tuskegee);
  const levy = tuskegee.levies.find(levy => levy.id === "al-city-77304");
  assert.ok(levy);

  // City brochure and reporting form: 3% × $75,000 of taxable in-city wages = $2,250.
  for (const tax of [tuskegee.cityAnnualTaxAtBenchmark, levy.annualTaxAtBenchmark]) {
    assert.equal(tax.status, "available");
    assert.equal(tax.value, 2_250);
  }
  assert.equal(levy.effectivePercentOfGross.status, "available");
  assert.equal(levy.effectivePercentOfGross.value, 3);

  // Census and League survey with municipal overrides (see docs/verification/2026/us/p999.md).
  // The other cities contribute 531,729 percentage-point residents. Tuskegee adds 3 × 8,644.
  const denominator = 100 * 5_193_088;
  const cityWeight = 531_729 + 3 * 8_644;
  const countyWeight = 8_308;
  assert.equal(local.basicEffectivePercentOfGross.status, "available");
  near(local.basicEffectivePercentOfGross.value, (100 * (cityWeight + countyWeight)) / denominator, "Basic rate");

  for (const gross of [75_000, 1_500_000]) {
    const scenario = household("US-AL", { wages: [gross] });
    const result: UsJurisdictionResult = calculateHousehold(scenario, { ...year, jurisdictions: [alabama] }).results[0];
    const { tax } = result;
    assert.equal(tax.status, "complete");
    const amount = (id: string) => tax.lines.find(line => line.id === id)?.amount;
    near(amount("city-income"), (gross * cityWeight) / denominator, "city tax on gross wages");
    near(amount("county-income"), (gross * countyWeight) / denominator, "county tax on gross wages");
  }
});
