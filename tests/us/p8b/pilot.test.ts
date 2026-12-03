import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import households from "./households.json" with { type: "json" };

function pilotFile(file: string) {
  const url = new URL(`../p8a/inputs/2026/${file}.yaml.gz`, import.meta.url);
  return parse(gunzipSync(readFileSync(url)).toString());
}
const original = validateYear({
  year: 2026,
  sources: pilotFile("sources"),
  federal: pilotFile("federal"),
  jurisdictions: ["west/CA", "south-central/TX", "northeast/NY"].map(pilotFile),
});
// The published IT-213/214 supplements are tracked in P6c's input manifest.
const nyCredits = jurisdictionDataSchema.parse(
  parse(readFileSync(new URL("../p6c/inputs/2026/northeast/NY.yaml", import.meta.url), "utf8")),
);
const pilot = validateYear({
  ...original,
  jurisdictions: original.jurisdictions.map(j =>
    j.jurisdiction === "US-NY"
      ? {
          ...j,
          incomeTax: { ...j.incomeTax, credits: nyCredits.incomeTax.credits },
          housingCredits: nyCredits.housingCredits,
        }
      : j,
  ),
});
const destinations = ["US-CA", "US-NY", "US-TX"] as const;

function near(actual: number | undefined | null, expected: number, field: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-8, `${field}: ${actual} != ${expected}`);
}

for (const household of households) {
  test(`pilot comparison: ${household.id}`, async t => {
    const scenario = parseScenario(household.scenario);
    const { results } = calculateHousehold(scenario, pilot);
    assert.deepEqual(results.map(r => r.jurisdiction).sort(), destinations);
    for (const code of destinations) {
      await t.test(code, () => {
        const bar = results.find(r => r.jurisdiction === code);
        assert.ok(bar);
        const expected = household.expected[code];
        if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
        const winner = bar.incomeTax.value;
        near(winner.score, expected.score, "combined income tax");
        assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
        near(winner.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
        near(winner.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
        assert.deepEqual(
          winner.stateReturn.bases.map(b => b.taxableIncome),
          [expected.stateTaxable],
        );
        assert.deepEqual(
          winner.stateReturn.bases.map(b => b.federalTaxSubtraction),
          [0],
        );

        const lines: Record<string, number> = { ...household.commonLines, ...expected.lines };
        assert.deepEqual(bar.tax.lines.map(l => l.id).sort(), Object.keys(lines).sort());
        for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
        assert.equal(bar.tax.status, "complete");
        assert.equal(bar.tax.eligibleForRanking, true);
        near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
        near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
        assert.equal(bar.healthCost.status, "complete");
        assert.equal(bar.healthCost.value.annualEmployeePremium, household.annualHealthPremium);
      });
    }
  });

  test(`unsupplemented NY pilot preserves its credit gap: ${household.id}`, () => {
    const { results } = calculateHousehold(parseScenario(household.scenario), original);
    const ny = results.find(r => r.jurisdiction === "US-NY");
    assert.ok(ny);
    assert.equal(ny.incomeTax.status, "incomplete");
    assert.deepEqual(
      ny.incomeTax.gaps.map(g => g.path),
      [household.unsupplementedNyGap],
    );
    assert.equal(ny.selectedElections.status, "incomplete");
    assert.equal(ny.tax.status, "incomplete");
    assert.equal(ny.tax.eligibleForRanking, false);
    assert.equal(ny.tax.netYearlyTax, null);
    const { netYearlyTax, lines } = household.expected["US-NY"];
    near(ny.tax.knownTaxSubtotal, netYearlyTax - lines["federal-income"] - lines["state-income"], "known NY subtotal");
  });
}
