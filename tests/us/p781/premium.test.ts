import assert from "node:assert/strict";
import test from "node:test";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-HI", "US-TX"].includes(j.jurisdiction)) };

function withDefaults(wages: number[], home: "US-HI" | "US-TX" = "US-HI") {
  const scenario = household(home, { wages, status: wages.length === 2 ? "married-filing-jointly" : "single" });
  for (const worker of scenario.filingUnit.adults) {
    delete worker.annualHealthPremium;
    worker.hiDisability = false;
  }
  return scenario;
}

test("Hawaii's default premium flows through both income taxes, FICA, TDI and the separate health cost", () => {
  const expected = golden.single;
  const { quantities, results } = calculateHousehold(withDefaults([expected.wages]), data);
  assert.equal(quantities.workers.status, "complete");
  const [worker] = quantities.workers.value;
  assert.equal(worker.federalIncomeWages, expected.taxableWages);
  const premium = worker.healthPremium;
  assert.ok(premium.status === "available" && premium.origin === "Default");
  assert.ok(premium.evidence.sources.includes("p781-hi-phc") && premium.evidence.sources.includes("p4-fed-kff"));
  for (const result of results) {
    assert.equal(result.healthCost.status, "complete");
    assert.equal(result.healthCost.value.annualEmployeePremium, expected.premium);
  }
  const hi = results.find(r => r.jurisdiction === "US-HI");
  assert.equal(hi?.tax.status, "complete");
  for (const [id, amount] of Object.entries({
    "federal-income": expected.incomeTax,
    "state-income": expected.stateTax,
    "federal-social-security": expected.socialSecurity,
    "federal-medicare": expected.medicare,
    "hi-temporary-disability": expected.tdi,
  }))
    near(hi.tax.lines.find(line => line.id === id)?.amount, amount, id);
  near(hi.tax.netYearlyTax, expected.total, "signed tax");
});

test("Hawaii caps the selected payer's employee-only share and adds the dependent contribution once", () => {
  const scenario = withDefaults(golden.family.wages);
  scenario.filingUnit.defaultPremiumPayerId = scenario.filingUnit.adults[1].id;
  const { quantities, results } = calculateHousehold(scenario, data);
  assert.equal(quantities.workers.status, "complete");
  assert.deepEqual(
    quantities.workers.value.map(w => w.section125Reduction),
    golden.family.premiums,
  );
  const hi = results.find(r => r.jurisdiction === "US-HI");
  near(hi?.tax.lines.find(l => l.id === "hi-temporary-disability")?.amount, golden.family.tdi, "family TDI");
});

test("the coverage threshold and the KFF contribution bound the Hawaii default", () => {
  for (const { wages, premium } of golden.singleDefaults) {
    const { workers } = calculateHousehold(withDefaults([wages]), data).quantities;
    assert.equal(workers.status, "complete");
    assert.equal(workers.value[0].section125Reduction, premium, String(wages));
  }
  const { workers } = calculateHousehold(withDefaults([60000], "US-TX"), data).quantities;
  assert.equal(workers.status, "complete");
  assert.equal(workers.value[0].section125Reduction, 1672);
});

test("Hawaii's default premium is incomplete when its payroll program is missing", () => {
  const federal = structuredClone(data.federal);
  delete federal.defaults.health.hawaiiPrepaidHealth;
  assert.deepEqual(calculateWageBases(withDefaults([60000]), federal), {
    status: "incomplete",
    gaps: [{ path: "healthPremium", reason: "Hawaii Prepaid Health Care rule missing" }],
  });
});

test("direct wage calculations read the sourced rate and allow an entered payment when that rate is missing", () => {
  const federal = structuredClone(data.federal);
  const rules = federal.defaults.health.hawaiiPrepaidHealth;
  assert.equal(rules?.status, "available");
  const params = rules.programs[0].params;
  const rate = params["health-premium-rate-cap"];
  assert.ok(typeof rate === "object" && "status" in rate && rate.status === "available");
  assert.equal(rate.value, 0.015);
  assert.ok(rate.evidence.sources.includes("p781-hi-phc"));
  const scenario = withDefaults([60000]);
  rate.value = 0.01;
  const wages = calculateWageBases(scenario, federal);
  assert.equal(wages.status, "complete");
  assert.equal(wages.value[0].section125Reduction, 600);
  params["health-premium-rate-cap"] = { status: "missing", unit: "fraction", reason: "Missing rate" };
  assert.equal(calculateWageBases(scenario, federal).status, "incomplete");
  scenario.filingUnit.adults[0].annualHealthPremium = 1800;
  const entered = calculateWageBases(scenario, federal);
  assert.equal(entered.status, "complete");
  assert.equal(entered.value[0].section125Reduction, 1800);
});

test("after-tax treatment preserves gross wages and an explicit premium overrides the Hawaii default", () => {
  const scenario = withDefaults([60000]);
  const adult = scenario.filingUnit.adults[0];
  adult.healthPremiumTreatment = "after-tax";
  for (const entry of [undefined, 0, 1800]) {
    adult.annualHealthPremium = entry;
    const { quantities, results } = calculateHousehold(scenario, data);
    assert.equal(quantities.workers.status, "complete");
    const [worker] = quantities.workers.value;
    assert.equal(worker.healthPremium.status, "available");
    assert.equal(worker.healthPremium.value, entry ?? golden.single.premium);
    assert.equal(worker.healthPremium.origin, entry === undefined ? "Default" : "User-entered");
    assert.equal(worker.federalIncomeWages, 60000);
    near(
      results.find(r => r.jurisdiction === "US-HI")?.tax.lines.find(l => l.id === "hi-temporary-disability")?.amount,
      300,
      "after-tax TDI",
    );
  }
});
